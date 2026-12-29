import { sql, type Kysely } from 'kysely';
import { amGegenstand } from './001_start.ts';

const SCHRITTE = [
  amGegenstand(
    'fristen',
    [
      'titel TEXT NOT NULL',
      `art TEXT NOT NULL CHECK (art IN ('alter', 'wartung'))`,
      'dauer INTEGER',
      `einheit TEXT CHECK (einheit IN ('tage', 'monate', 'jahre'))`,
      'nutzungen INTEGER',
      'zaehlt_ab TEXT NOT NULL',
      'zuletzt_erledigt TEXT',
      'vorwarn_tage INTEGER NOT NULL',
    ],
    ['CHECK ((dauer IS NULL) = (einheit IS NULL))'],
  ),
  'CREATE INDEX fristen_gegenstand ON fristen (user_id, gegenstand_id)',
];

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const schritt of SCHRITTE) await sql.raw(schritt).execute(db);
}
