import type { Speicher } from '@follow/core';
import Database from 'better-sqlite3';
import { CamelCasePlugin, Kysely, SqliteDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import * as start from './migrationen/001_start.ts';
import * as fristen from './migrationen/002_fristen.ts';
import * as benachrichtigungen from './migrationen/003_benachrichtigungen.ts';
import * as vertraege from './migrationen/004_vertraege.ts';
import { repositories } from './repositories.ts';

export interface SqliteSpeicher {
  readonly speicher: Speicher;
  schliesse(): Promise<void>;
}

async function migriere(db: Kysely<unknown>): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: {
      getMigrations: () =>
        Promise.resolve({
          '001_start': start,
          '002_fristen': fristen,
          '003_benachrichtigungen': benachrichtigungen,
          '004_vertraege': vertraege,
        }),
    },
    // Eigene Namen, damit nichts mit anderen Werkzeugen auf derselben Datei kollidiert.
    migrationTableName: 'follow_migration',
    migrationLockTableName: 'follow_migration_lock',
  });
  const { error } = await migrator.migrateToLatest();
  if (error !== undefined) throw new Error('Migration fehlgeschlagen', { cause: error });
}

/** Öffnet die Datenbank (auch ':memory:') und bringt sie auf den neuesten Stand. */
export async function oeffneSqlite(datei: string): Promise<SqliteSpeicher> {
  const verbindung = new Database(datei);
  for (const pragma of [
    'foreign_keys = ON',
    'journal_mode = WAL',
    'busy_timeout = 5000',
    'synchronous = NORMAL',
  ]) {
    verbindung.pragma(pragma);
  }
  const db = new Kysely<unknown>({ dialect: new SqliteDialect({ database: verbindung }) });
  try {
    await migriere(db);
  } catch (fehler) {
    await db.destroy();
    verbindung.close();
    throw fehler;
  }
  const mitNamen = db.withPlugin(new CamelCasePlugin());

  return {
    speicher: {
      // Es gibt nur eine Verbindung: Kysely lässt Transaktionen nacheinander laufen.
      transaktion: (arbeit) => mitNamen.transaction().execute((trx) => arbeit(repositories(trx))),
    },
    schliesse: () => db.destroy(),
  };
}
