import { sql, type Kysely, type RawBuilder } from 'kysely';

/*
 * Spalten heißen wie die Felder, nur in snake_case (CamelCasePlugin).
 * sql.ref und sql.table werden mit übersetzt, freier SQL-Text nicht.
 */

export type Wert = string | number | null;
export type Zeile = Readonly<Record<string, Wert>>;

interface Datensatz {
  readonly id: string;
  readonly userId: string;
}

/** Wie ein Datensatz in eine Zeile übersetzt wird und zurück. */
export interface Abbildung<T> {
  readonly tabelle: string;
  zuZeile(datensatz: T): Zeile;
  vonZeile(zeile: Zeile): T;
}

/** Für Datensätze, deren Felder schon Spaltenwerte sind. */
export function unveraendert<T extends Datensatz>(tabelle: string): Abbildung<T> {
  return {
    tabelle,
    zuZeile: (datensatz) => ({ ...datensatz }) as unknown as Zeile,
    vonZeile: (zeile) => ({ ...zeile }) as unknown as T,
  };
}

function werte(userId: string, datensatz: Datensatz, zeile: Zeile) {
  if (datensatz.userId !== userId) throw new Error('Datensatz gehört einem anderen Nutzer');
  const felder = Object.keys(zeile);
  return {
    felder,
    spalten: sql.join(felder.map((feld) => sql.ref(feld))),
    inhalt: sql.join(Object.values(zeile)),
  };
}

export function zugriff<T extends Datensatz>(db: Kysely<unknown>, abbildung: Abbildung<T>) {
  const tabelle = sql.table(abbildung.tabelle);

  /** Immer auf den Nutzer beschränkt, in Reihenfolge des Anlegens. */
  async function suche(userId: string, ...bedingungen: (readonly [string, string])[]): Promise<T[]> {
    const filter: RawBuilder<unknown>[] = [['userId', userId] as const, ...bedingungen].map(
      ([feld, wert]) => sql`${sql.ref(feld)} = ${wert}`,
    );
    const { rows } = await sql<Zeile>`
      SELECT * FROM ${tabelle} WHERE ${sql.join(filter, sql` AND `)} ORDER BY rowid
    `.execute(db);
    return rows.map((zeile) => abbildung.vonZeile(zeile));
  }

  return {
    suche,
    erste: async (userId: string, ...bedingungen: (readonly [string, string])[]): Promise<T | null> => {
      return (await suche(userId, ...bedingungen))[0] ?? null;
    },
    anlegen: async (userId: string, datensatz: T): Promise<void> => {
      const { spalten, inhalt } = werte(userId, datensatz, abbildung.zuZeile(datensatz));
      await sql`INSERT INTO ${tabelle} (${spalten}) VALUES (${inhalt})`.execute(db);
    },
    /** Upsert über die ID. INSERT OR REPLACE würde das kaskadierende Löschen auslösen. */
    speichere: async (userId: string, datensatz: T): Promise<void> => {
      const { felder, spalten, inhalt } = werte(userId, datensatz, abbildung.zuZeile(datensatz));
      const neu = sql.join(
        felder.map((feld) => sql`${sql.ref(feld)} = ${sql.ref(`excluded.${feld}`)}`),
      );
      const { numAffectedRows } = await sql`
        INSERT INTO ${tabelle} (${spalten}) VALUES (${inhalt})
        ON CONFLICT (id) DO UPDATE SET ${neu}
        WHERE ${sql.ref(`${abbildung.tabelle}.userId`)} = ${userId}
      `.execute(db);
      if (!numAffectedRows) throw new Error('Datensatz gehört einem anderen Nutzer');
    },
    loesche: async (userId: string, id: string): Promise<void> => {
      await sql`DELETE FROM ${tabelle} WHERE ${sql.ref('userId')} = ${userId} AND id = ${id}`.execute(db);
    },
  };
}
