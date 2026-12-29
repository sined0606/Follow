import { sql, type Kysely } from 'kysely';

// Jede Tabelle hat UNIQUE (user_id, id), damit Verweise nur auf Zeilen desselben Nutzers zeigen.
const KOPF = `id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL`;
const verweis = (spalte: string, ziel: string) =>
  `FOREIGN KEY (user_id, ${spalte}) REFERENCES ${ziel} (user_id, id)`;
// SQLite verlangt alle Spalten vor den Tabellenregeln.
export const tabelle = (name: string, spalten: string[], regeln: string[] = []) =>
  `CREATE TABLE ${name} (${[KOPF, ...spalten, 'UNIQUE (user_id, id)', ...regeln].join(', ')}) STRICT`;
export const amGegenstand = (name: string, spalten: string[], regeln: string[] = []) =>
  tabelle(
    name,
    ['gegenstand_id TEXT NOT NULL', ...spalten],
    [`${verweis('gegenstand_id', 'gegenstaende')} ON DELETE CASCADE`, ...regeln],
  );
export const jaNein = (spalte: string) => `${spalte} INTEGER NOT NULL CHECK (${spalte} IN (0, 1))`;

const SCHRITTE = [
  tabelle('gegenstaende', [
    'name TEXT NOT NULL',
    'kategorie TEXT NOT NULL',
    'kaufpreis_cent INTEGER NOT NULL',
    'kaufdatum TEXT NOT NULL',
    'restwert_cent INTEGER',
    `status TEXT NOT NULL CHECK (status IN
      ('aktiv', 'verkauft', 'ausgemustert', 'kaputt', 'verloren', 'verschenkt'))`,
    'enddatum TEXT',
    'verkaufspreis_cent INTEGER',
    'notiz TEXT NOT NULL',
  ]),
  amGegenstand('verlauf', [
    'datum TEXT NOT NULL',
    `art TEXT NOT NULL CHECK (art IN ('reparatur', 'pflege', 'zubehoer', 'sonstiges'))`,
    'text TEXT NOT NULL',
    'betrag_cent INTEGER',
  ]),
  amGegenstand('dokumente', [
    'dateiname TEXT NOT NULL',
    'dateityp TEXT NOT NULL',
    'groesse INTEGER NOT NULL',
    'hochgeladen_am TEXT NOT NULL',
  ]),
  amGegenstand('ausleihen', [
    'an_wen TEXT NOT NULL',
    'von TEXT NOT NULL',
    'zurueck_am TEXT',
  ]),
  tabelle('ausloeser', ['name TEXT NOT NULL', jaNein('archiviert')]),
  amGegenstand(
    'zuordnungen',
    ['ausloeser_id TEXT NOT NULL', 'gueltig_ab TEXT NOT NULL', 'gueltig_bis TEXT'],
    [verweis('ausloeser_id', 'ausloeser')],
  ),
  tabelle('verknuepfungen', [
    'quelle TEXT NOT NULL',
    'signal TEXT NOT NULL',
    'ausloeser_id TEXT NOT NULL',
  ], ['UNIQUE (user_id, quelle, signal)', verweis('ausloeser_id', 'ausloeser')]),
  tabelle('ausloesungen', [
    'quelle TEXT NOT NULL',
    'externe_id TEXT NOT NULL',
    'signal TEXT NOT NULL',
    'beginn TEXT NOT NULL',
    'ende TEXT',
    'rohdaten TEXT NOT NULL',
  ], ['UNIQUE (user_id, quelle, externe_id)']),
  // zuordnung_id bewusst ohne Verweis: Eine korrigierte Nutzung darf die Zuordnung überleben.
  amGegenstand(
    'nutzungen',
    [
      'datum TEXT NOT NULL',
      `herkunft TEXT NOT NULL CHECK (herkunft IN ('ausloesung', 'hand'))`,
      'ausloesung_id TEXT',
      'zuordnung_id TEXT',
      jaNein('korrigiert'),
      jaNein('entfernt'),
    ],
    ['UNIQUE (ausloesung_id, zuordnung_id)', verweis('ausloesung_id', 'ausloesungen')],
  ),
  `CREATE TRIGGER ausloesungen_unveraenderlich BEFORE UPDATE ON ausloesungen
    BEGIN SELECT RAISE(ABORT, 'Auslösung ist unveränderlich'); END`,
  `CREATE UNIQUE INDEX nutzungen_hand ON nutzungen (user_id, gegenstand_id, datum)
    WHERE herkunft = 'hand'`,
  `CREATE UNIQUE INDEX ausleihen_offen ON ausleihen (gegenstand_id) WHERE zurueck_am IS NULL`,
  'CREATE INDEX verlauf_gegenstand ON verlauf (user_id, gegenstand_id)',
  'CREATE INDEX dokumente_gegenstand ON dokumente (user_id, gegenstand_id)',
  'CREATE INDEX ausleihen_gegenstand ON ausleihen (user_id, gegenstand_id)',
  'CREATE INDEX nutzungen_gegenstand ON nutzungen (user_id, gegenstand_id)',
  'CREATE INDEX nutzungen_ausloesung ON nutzungen (user_id, ausloesung_id)',
  'CREATE INDEX zuordnungen_gegenstand ON zuordnungen (user_id, gegenstand_id)',
  'CREATE INDEX zuordnungen_ausloeser ON zuordnungen (user_id, ausloeser_id)',
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const schritt of SCHRITTE) await sql.raw(schritt).execute(db);
}
