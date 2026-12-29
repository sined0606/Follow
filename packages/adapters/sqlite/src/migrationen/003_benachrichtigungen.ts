import { sql, type Kysely } from 'kysely';
import { tabelle } from './001_start.ts';

// gegenstand_id bewusst ohne Verweis: Die Benachrichtigung überlebt den Gegenstand.
const TABELLE = tabelle(
  'benachrichtigungen',
  [
    'kennung TEXT NOT NULL',
    'gegenstand_id TEXT',
    'gegenstand_name TEXT NOT NULL',
    'titel TEXT NOT NULL',
    `art TEXT NOT NULL CHECK (art IN ('alter', 'wartung'))`,
    `zustand TEXT NOT NULL CHECK (zustand IN ('bald', 'faellig'))`,
    'faellig_am TEXT',
    'noch_nutzungen INTEGER',
    'entstanden_am TEXT NOT NULL',
    'gelesen_am TEXT',
  ],
  ['UNIQUE (user_id, kennung, zustand)'],
);

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(TABELLE).execute(db);
}
