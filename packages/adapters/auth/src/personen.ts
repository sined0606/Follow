import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface Konto {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly admin: boolean;
  /** false, solange der zweite Faktor fehlt. */
  readonly eingerichtet: boolean;
  readonly angelegtAm: string;
}

export interface OffeneEinladung {
  readonly id: string;
  readonly gueltigBis: string;
}

const EINLADUNG_MS = 7 * 86_400_000;

/** Der Code hat 256 Bit Zufall, deshalb genügt ein schneller Hash. */
const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const jetzt = () => new Date().toISOString();

/** Früher gehörte jede Einladung zu einer E-Mail. Verschickte Links gelten weiter. */
function loeseEmailVonEinladungen(db: Database.Database): void {
  db.transaction(() => {
    const alt = db.prepare("SELECT 1 FROM pragma_table_info('einladung') WHERE name = 'email'").get();
    if (!alt) return;
    db.exec(`CREATE TABLE einladung_neu (
        id TEXT PRIMARY KEY,
        codeHash TEXT NOT NULL UNIQUE,
        gueltigBis TEXT NOT NULL
      ) STRICT;
      INSERT INTO einladung_neu SELECT id, codeHash, gueltigBis FROM einladung;
      DROP TABLE einladung;
      ALTER TABLE einladung_neu RENAME TO einladung`);
  }).immediate();
}

/** Rollen und Einladungen. Passwörter und Sitzungen bleiben bei Better Auth. */
export function personen(db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS einladung (
    id TEXT PRIMARY KEY,
    codeHash TEXT NOT NULL UNIQUE,
    gueltigBis TEXT NOT NULL
  ) STRICT`);
  loeseEmailVonEinladungen(db);

  /** Ohne Admin käme niemand mehr an die Verwaltung. Dann ist es das älteste Konto. */
  function sichereAdmin(): void {
    db.exec(`UPDATE user SET admin = 1
      WHERE id = (SELECT id FROM user ORDER BY createdAt, rowid LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM user WHERE admin = 1)`);
  }
  sichereAdmin();

  return {
    sichereAdmin,

    konten(): Konto[] {
      const zeilen = db
        .prepare('SELECT id, name, email, admin, twoFactorEnabled, createdAt FROM user ORDER BY createdAt, rowid')
        .all() as { id: string; name: string; email: string; admin: number | null; twoFactorEnabled: number | null; createdAt: string }[];
      return zeilen.map((z) => ({
        id: z.id,
        name: z.name,
        email: z.email,
        admin: z.admin === 1,
        eingerichtet: z.twoFactorEnabled === 1,
        angelegtAm: new Date(z.createdAt).toISOString(),
      }));
    },

    /** false, wenn sonst kein Admin übrig bliebe. */
    setzeAdmin(userId: string, admin: boolean): boolean {
      return (
        db
          .prepare(
            `UPDATE user SET admin = @admin WHERE id = @userId
              AND (@admin = 1 OR EXISTS (SELECT 1 FROM user WHERE admin = 1 AND id <> @userId))`,
          )
          .run({ userId, admin: admin ? 1 : 0 }).changes === 1
      );
    },

    ladeEin(): { code: string; gueltigBis: string } {
      const code = randomBytes(32).toString('base64url');
      const gueltigBis = new Date(Date.now() + EINLADUNG_MS).toISOString();
      db.prepare('INSERT INTO einladung (id, codeHash, gueltigBis) VALUES (?, ?, ?)')
        .run(randomUUID(), hash(code), gueltigBis);
      return { code, gueltigBis };
    },

    offene: (): OffeneEinladung[] =>
      db
        .prepare('SELECT id, gueltigBis FROM einladung WHERE gueltigBis > ? ORDER BY gueltigBis, rowid')
        .all(jetzt()) as OffeneEinladung[],

    gilt: (code: string): boolean =>
      db.prepare('SELECT 1 FROM einladung WHERE codeHash = ? AND gueltigBis > ?').get(hash(code), jetzt()) !==
      undefined,

    /** Löst den Code ein. Nur der erste Aufruf bekommt true. */
    verbrauche: (code: string): boolean =>
      db.prepare('DELETE FROM einladung WHERE codeHash = ? AND gueltigBis > ?').run(hash(code), jetzt())
        .changes === 1,

    loesche: (id: string): boolean =>
      db.prepare('DELETE FROM einladung WHERE id = ?').run(id).changes === 1,
  };
}

export type Personen = ReturnType<typeof personen>;
