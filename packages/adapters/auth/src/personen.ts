import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface Konto {
  readonly id: string;
  readonly email: string;
  readonly admin: boolean;
  /** false, solange der zweite Faktor fehlt. */
  readonly eingerichtet: boolean;
  readonly angelegtAm: string;
}

export interface OffeneEinladung {
  readonly id: string;
  readonly email: string;
  readonly gueltigBis: string;
}

const EINLADUNG_MS = 7 * 86_400_000;

/** Der Code hat 256 Bit Zufall, deshalb genügt ein schneller Hash. */
const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const jetzt = () => new Date().toISOString();

/** Rollen und Einladungen. Passwörter und Sitzungen bleiben bei Better Auth. */
export function personen(db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS einladung (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    codeHash TEXT NOT NULL UNIQUE,
    gueltigBis TEXT NOT NULL
  ) STRICT`);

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
        .prepare('SELECT id, email, admin, twoFactorEnabled, createdAt FROM user ORDER BY createdAt, rowid')
        .all() as { id: string; email: string; admin: number | null; twoFactorEnabled: number | null; createdAt: string }[];
      return zeilen.map((z) => ({
        id: z.id,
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

    /** Ersetzt eine frühere Einladung an dieselbe E-Mail. */
    ladeEin(email: string): { code: string; gueltigBis: string } {
      const code = randomBytes(32).toString('base64url');
      const gueltigBis = new Date(Date.now() + EINLADUNG_MS).toISOString();
      db.prepare(
        'INSERT OR REPLACE INTO einladung (id, email, codeHash, gueltigBis) VALUES (?, ?, ?, ?)',
      ).run(randomUUID(), email, hash(code), gueltigBis);
      return { code, gueltigBis };
    },

    offene: (): OffeneEinladung[] =>
      db
        .prepare('SELECT id, email, gueltigBis FROM einladung WHERE gueltigBis > ? ORDER BY email')
        .all(jetzt()) as OffeneEinladung[],

    finde(code: string): string | null {
      const zeile = db
        .prepare('SELECT email FROM einladung WHERE codeHash = ? AND gueltigBis > ?')
        .get(hash(code), jetzt()) as { email: string } | undefined;
      return zeile?.email ?? null;
    },

    /** Löst den Code ein. Nur der erste Aufruf bekommt true. */
    verbrauche: (code: string): boolean =>
      db.prepare('DELETE FROM einladung WHERE codeHash = ? AND gueltigBis > ?').run(hash(code), jetzt())
        .changes === 1,

    loesche: (feld: 'id' | 'email', wert: string): boolean =>
      db.prepare(`DELETE FROM einladung WHERE ${feld} = ?`).run(wert).changes === 1,
  };
}

export type Personen = ReturnType<typeof personen>;
