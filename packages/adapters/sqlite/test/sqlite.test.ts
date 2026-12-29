import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as warte } from 'node:timers/promises';
import { erstelleFollow, kalendertag, zeitpunkt, type Gegenstand } from '@follow/core';
import { dateienImArbeitsspeicher } from '@follow/core/testing';
import { speicherVertrag } from '@follow/core/vertrag';
import Database from 'better-sqlite3';
import { Kysely, sql, SqliteDialect } from 'kysely';
import { afterEach, describe, expect, test } from 'vitest';
import { oeffneSqlite, type SqliteSpeicher } from '../src/index.ts';
import * as start from '../src/migrationen/001_start.ts';
import * as fristen from '../src/migrationen/002_fristen.ts';
import * as benachrichtigungen from '../src/migrationen/003_benachrichtigungen.ts';
import * as vertraege from '../src/migrationen/004_vertraege.ts';

const offen: (() => unknown)[] = [];
const ordner: string[] = [];

afterEach(async () => {
  for (const schliesse of offen.splice(0)) await schliesse();
  for (const o of ordner.splice(0)) await rm(o, { recursive: true, force: true });
});

async function oeffne(datei = ':memory:'): Promise<SqliteSpeicher> {
  const db = await oeffneSqlite(datei);
  offen.push(() => db.schliesse());
  return db;
}

async function tempDatei(): Promise<string> {
  const o = await mkdtemp(path.join(tmpdir(), 'follow-sqlite-'));
  ordner.push(o);
  return path.join(o, 'follow.db');
}

/** Zweite Verbindung am Speicher vorbei. */
function roh(datei: string) {
  const db = new Database(datei);
  offen.push(() => db.close());
  return db;
}

speicherVertrag('SQLite', async () => (await oeffne()).speicher);

const ding: Gegenstand = {
  id: 'g1',
  userId: 'anna',
  name: 'Seil',
  kategorie: 'Klettern',
  kaufpreisCent: 100_00,
  kaufdatum: kalendertag('2026-01-01'),
  restwertCent: null,
  status: 'aktiv',
  enddatum: null,
  verkaufspreisCent: null,
  notiz: '',
};

const meldung = {
  id: 'a1',
  userId: 'anna',
  quelle: 'test',
  externeId: 'e1',
  signal: 'wandern',
  beginn: zeitpunkt('2026-03-01T10:00:00Z'),
  ende: null,
  rohdaten: null,
};

describe('SQLite', () => {
  test('Daten überleben Schließen und Öffnen, Migrationen laufen nur einmal', async () => {
    const datei = await tempDatei();
    const erste = await oeffneSqlite(datei);
    await erste.speicher.transaktion(async (r) => {
      await r.gegenstaende.speichere('anna', ding);
      await r.ausloesungen.anlegen('anna', meldung);
    });
    await erste.schliesse();

    const { speicher } = await oeffne(datei);
    await speicher.transaktion(async (r) => {
      expect(await r.gegenstaende.liste('anna')).toEqual([ding]);
      expect(await r.ausloesungen.finde('anna', 'a1')).toEqual(meldung);
    });
    const db = roh(datei);
    expect(db.prepare('SELECT name FROM follow_migration').all()).toEqual([
      { name: '001_start' },
      { name: '002_fristen' },
      { name: '003_benachrichtigungen' },
      { name: '004_vertraege' },
    ]);
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
  });

  test('eine Datenbank aus v0.1.0 bekommt neue Tabellen und behält ihre Daten', async () => {
    const datei = await tempDatei();
    const erste = await oeffneSqlite(datei);
    await erste.speicher.transaktion((r) => r.gegenstaende.speichere('anna', ding));
    await erste.schliesse();
    const alt = new Database(datei);
    alt.exec("DROP TABLE fristen; DROP TABLE benachrichtigungen; DROP TABLE vertraege; DROP TABLE preise; DELETE FROM follow_migration WHERE name <> '001_start'");
    alt.close();

    const { speicher } = await oeffne(datei);
    await speicher.transaktion(async (r) => {
      expect(await r.gegenstaende.liste('anna')).toEqual([ding]);
      expect(await r.fristen.fuerGegenstand('anna', 'g1')).toEqual([]);
    });
  });

  test('Benachrichtigungen überstehen den Umbau für Verträge', async () => {
    const datei = await tempDatei();
    const alt = new Kysely<unknown>({ dialect: new SqliteDialect({ database: new Database(datei) }) });
    for (const schritt of [start, fristen, benachrichtigungen]) await schritt.up(alt);
    const zeile = "'b1','anna','k','g1','Seil','Alter','alter','faellig','2026-01-01',NULL,'2026-01-01T10:00:00.000Z','2026-01-02T10:00:00.000Z'";
    await sql.raw(`INSERT INTO benachrichtigungen VALUES (${zeile})`).execute(alt);
    await vertraege.up(alt);
    const { rows } = await sql`SELECT id, gelesen_am FROM benachrichtigungen`.execute(alt);
    expect(rows).toEqual([{ id: 'b1', gelesen_am: '2026-01-02T10:00:00.000Z' }]);
    await sql.raw(`INSERT INTO benachrichtigungen VALUES (${zeile.replace("'b1'", "'b2'").replace("'alter'", "'ablauf'").replace("'k'", "'k2'")})`).execute(alt);
    await alt.destroy();
  });

  test('eine Auslösung lässt sich auch per SQL nicht ändern', async () => {
    const datei = await tempDatei();
    const { speicher } = await oeffne(datei);
    await speicher.transaktion((r) => r.ausloesungen.anlegen('anna', meldung));
    const db = roh(datei);
    expect(() => db.prepare("UPDATE ausloesungen SET signal = 'x'").run()).toThrow('unveränderlich');
  });

  test('Verweise auf Datensätze anderer Nutzer sind unmöglich', async () => {
    const { speicher } = await oeffne();
    await speicher.transaktion((r) => r.gegenstaende.speichere('anna', ding));
    await expect(
      speicher.transaktion((r) =>
        r.verlauf.speichere('bert', {
          id: 'v1',
          userId: 'bert',
          gegenstandId: 'g1',
          datum: kalendertag('2026-02-01'),
          art: 'pflege',
          text: 'x',
          betragCent: null,
        }),
      ),
    ).rejects.toThrow('FOREIGN KEY');
  });

  test('parallele Transaktionen laufen nacheinander', async () => {
    const { speicher } = await oeffne();
    const ablauf: string[] = [];
    const lauf = (id: string, abbruch: boolean) =>
      speicher.transaktion(async (r) => {
        ablauf.push(`${id} beginnt`);
        await r.gegenstaende.speichere('anna', { ...ding, id });
        await warte(10);
        ablauf.push(`${id} endet`);
        if (abbruch) throw new Error('Abbruch');
      });
    const ergebnisse = await Promise.allSettled([lauf('a', false), lauf('b', true), lauf('c', false)]);
    expect(ergebnisse.map((e) => e.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(ablauf).toEqual(['a beginnt', 'a endet', 'b beginnt', 'b endet', 'c beginnt', 'c endet']);
    const liste = await speicher.transaktion((r) => r.gegenstaende.liste('anna'));
    expect(liste.map((g) => g.id)).toEqual(['a', 'c']);
  });

  test('Durchlauf mit dem Kern: Auslöser zählt drei Gegenstände', async () => {
    const { speicher } = await oeffne();
    let nummer = 0;
    const jetzt = zeitpunkt('2026-04-10T10:00:00Z');
    const follow = erstelleFollow({
      speicher,
      dateien: dateienImArbeitsspeicher(),
      uhr: { jetzt: () => jetzt },
      ids: { neu: () => `id-${String(++nummer)}` },
    });
    const ids: string[] = [];
    for (const name of ['Schuhe', 'Hose', 'Rucksack']) {
      ids.push((await follow.gegenstaende.anlegen('anna', { ...ding, name })).id);
    }
    const wandern = await follow.ausloeser.anlegen('anna', 'Wandern');
    await follow.ausloeser.zuordnen('anna', wandern.id, ids);
    const ergebnis = await follow.ausloeser.aufnehmen('anna', {
      quelle: 'app',
      externeId: 'k1',
      signal: wandern.id,
      beginn: jetzt,
      ende: null,
      rohdaten: {},
    });
    expect(ergebnis.nutzungen).toHaveLength(3);

    const tage = async () =>
      (await follow.gegenstaende.uebersicht('anna')).map((e) => e.kennzahlen.nutzungstage);
    expect(await tage()).toEqual([1, 1, 1]);
    await follow.ausloeser.neuBerechnen('anna');
    expect(await tage()).toEqual([1, 1, 1]);

    await follow.gegenstaende.loeschen('anna', ids[0] ?? '');
    expect(await tage()).toEqual([1, 1]);
  });
});
