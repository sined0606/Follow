import { sql, type Kysely } from 'kysely';
import { amGegenstand, jaNein, tabelle } from './001_start.ts';

const LAUFZEIT = `('monate', 'jahre')`;

const SCHRITTE = [
  amGegenstand(
    'vertraege',
    [
      'von TEXT NOT NULL',
      'bis TEXT',
      'dauer INTEGER NOT NULL',
      `einheit TEXT NOT NULL CHECK (einheit IN ${LAUFZEIT})`,
      'zahl_dauer INTEGER NOT NULL',
      `zahl_einheit TEXT NOT NULL CHECK (zahl_einheit IN ${LAUFZEIT})`,
      'betrag_cent INTEGER NOT NULL',
      jaNein('automatisch'),
      'frist_dauer INTEGER',
      `frist_einheit TEXT CHECK (frist_einheit IN ('tage', 'monate', 'jahre'))`,
      'vorwarn_tage INTEGER',
    ],
    ['CHECK ((frist_dauer IS NULL) = (frist_einheit IS NULL))'],
  ),
  amGegenstand(
    'preise',
    ['ab TEXT NOT NULL', 'betrag_cent INTEGER NOT NULL', jaNein('einmalig')],
    ['UNIQUE (gegenstand_id, ab, einmalig)'],
  ),
  'CREATE INDEX vertraege_gegenstand ON vertraege (user_id, gegenstand_id)',
  'CREATE INDEX preise_gegenstand ON preise (user_id, gegenstand_id)',

  // SQLite kann eine CHECK-Regel nicht ändern: neue Tabelle mit zwei weiteren Arten, Zeilen umziehen.
  tabelle(
    'benachrichtigungen_neu',
    [
      'kennung TEXT NOT NULL',
      'gegenstand_id TEXT',
      'gegenstand_name TEXT NOT NULL',
      'titel TEXT NOT NULL',
      `art TEXT NOT NULL CHECK (art IN ('alter', 'wartung', 'kuendigen', 'ablauf'))`,
      `zustand TEXT NOT NULL CHECK (zustand IN ('bald', 'faellig'))`,
      'faellig_am TEXT',
      'noch_nutzungen INTEGER',
      'entstanden_am TEXT NOT NULL',
      'gelesen_am TEXT',
    ],
    ['UNIQUE (user_id, kennung, zustand)'],
  ),
  'INSERT INTO benachrichtigungen_neu SELECT * FROM benachrichtigungen ORDER BY rowid',
  'DROP TABLE benachrichtigungen',
  'ALTER TABLE benachrichtigungen_neu RENAME TO benachrichtigungen',
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const schritt of SCHRITTE) await sql.raw(schritt).execute(db);
}
