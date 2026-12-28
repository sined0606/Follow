import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { neuesSchluesselpaar, sichere, sichereWennFaellig, stelleWiederHer } from '../src/index.ts';

const ERSTE_NACHT = new Date('2026-12-28T03:00:00.000Z');
const spaeter = (stunden: number) => new Date(ERSTE_NACHT.getTime() + stunden * 3_600_000);

let ordner = '';
let daten = '';
let ziel = '';
let paar: { geheim: string; oeffentlich: string };

function schreibe(datei: string, text: string): void {
  const db = new Database(path.join(daten, datei));
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS t (text TEXT)');
  db.prepare('INSERT INTO t VALUES (?)').run(text);
  db.close();
}
function lies(ort: string, datei: string): unknown[] {
  const db = new Database(path.join(ort, datei), { readonly: true });
  try {
    return db.prepare('SELECT text FROM t').pluck().all();
  } finally {
    db.close();
  }
}

beforeEach(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-backup-'));
  daten = path.join(ordner, 'daten');
  ziel = path.join(ordner, 'ziel');
  await mkdir(path.join(daten, 'dokumente', 'anna'), { recursive: true });
  await mkdir(ziel);
  schreibe('follow.db', 'Wanderschuhe');
  schreibe('login.db', 'anna@example.org');
  await writeFile(path.join(daten, 'dokumente', 'anna', 'd1'), '%PDF-1.7 Rechnung');
  paar = await neuesSchluesselpaar();
});
afterEach(async () => {
  await rm(ordner, { recursive: true });
});

const auftrag = (teil: object = {}) => ({ datenordner: daten, zielordner: ziel, schluessel: paar.oeffentlich, ...teil });

describe('Sichern und wiederherstellen', () => {
  test('beide Datenbanken und die Dokumente kommen zurück', async () => {
    const datei = await sichere(auftrag(), ERSTE_NACHT);
    expect(await readdir(ziel)).toEqual(['follow-20261228T030000Z.tar.gz.age']);
    const neu = path.join(ordner, 'neu');
    await stelleWiederHer({ datei, datenordner: neu, schluessel: paar.geheim });
    expect((await readdir(neu)).sort()).toEqual(['dokumente', 'follow.db', 'login.db']);
    expect(lies(neu, 'follow.db')).toEqual(['Wanderschuhe']);
    expect(lies(neu, 'login.db')).toEqual(['anna@example.org']);
    expect(await readFile(path.join(neu, 'dokumente', 'anna', 'd1'), 'utf8')).toBe('%PDF-1.7 Rechnung');
  });

  test('sichert auch, was bei offener Datenbank noch nur im WAL steht', async () => {
    const offen = new Database(path.join(daten, 'follow.db'));
    offen.prepare('INSERT INTO t VALUES (?)').run('Rucksack');
    const datei = await sichere(auftrag(), ERSTE_NACHT);
    offen.close();
    const neu = path.join(ordner, 'neu');
    await stelleWiederHer({ datei, datenordner: neu, schluessel: paar.geheim });
    expect(lies(neu, 'follow.db')).toEqual(['Wanderschuhe', 'Rucksack']);
  });

  test('die Datei ist mit age verschlüsselt, unverschlüsselte Kopien bleiben nicht liegen', async () => {
    const inhalt = await readFile(await sichere(auftrag(), ERSTE_NACHT), 'latin1');
    expect(inhalt.startsWith('age-encryption.org/v1\n')).toBe(true);
    for (const klartext of ['Wanderschuhe', 'anna', 'dokumente', paar.geheim]) expect(inhalt).not.toContain(klartext);
    expect((await readdir(daten)).sort()).toEqual(['dokumente', 'follow.db', 'login.db']);
  });

  test('räumt Reste eines abgebrochenen Laufs weg, aber keinen laufenden', async () => {
    const alt = path.join(daten, '.backup-alt');
    await mkdir(alt);
    await mkdir(path.join(daten, '.backup-laeuft'));
    await writeFile(path.join(ziel, 'follow-20261227T030000Z.tar.gz.age.teil'), 'halb');
    const gestern = new Date(Date.now() - 25 * 3_600_000);
    const vorEinerStunde = new Date(Date.now() - 3_600_000);
    await utimes(path.join(daten, '.backup-laeuft'), vorEinerStunde, vorEinerStunde);
    await utimes(alt, gestern, gestern);
    await utimes(path.join(ziel, 'follow-20261227T030000Z.tar.gz.age.teil'), gestern, gestern);
    await sichere(auftrag(), ERSTE_NACHT);
    expect((await readdir(daten)).filter((n) => n.startsWith('.'))).toEqual(['.backup-laeuft']);
    expect(await readdir(ziel)).toEqual(['follow-20261228T030000Z.tar.gz.age']);
  });

  test('ohne Dokumente geht es auch', async () => {
    await rm(path.join(daten, 'dokumente'), { recursive: true });
    const datei = await sichere(auftrag(), ERSTE_NACHT);
    await stelleWiederHer({ datei, datenordner: path.join(ordner, 'neu'), schluessel: paar.geheim });
    expect(lies(path.join(ordner, 'neu'), 'follow.db')).toEqual(['Wanderschuhe']);
  });

  test('ein fehlender Zielordner wird gemeldet, nicht angelegt', async () => {
    await rm(ziel, { recursive: true });
    await expect(sichere(auftrag(), ERSTE_NACHT)).rejects.toThrow('Backup-Ordner');
    expect(await readdir(ordner)).toEqual(['daten']);
    expect((await readdir(daten)).sort()).toEqual(['dokumente', 'follow.db', 'login.db']);
  });
});

describe('Wiederherstellen lehnt ab und ändert nichts', () => {
  test('wenn der Datenordner schon Daten hat', async () => {
    const datei = await sichere(auftrag(), ERSTE_NACHT);
    schreibe('follow.db', 'danach');
    await expect(stelleWiederHer({ datei, datenordner: daten, schluessel: paar.geheim })).rejects.toThrow('schon Daten');
    expect(lies(daten, 'follow.db')).toEqual(['Wanderschuhe', 'danach']);
  });

  test('bei falschem Schlüssel und bei beschädigter Datei', async () => {
    const datei = await sichere(auftrag(), ERSTE_NACHT);
    const neu = path.join(ordner, 'neu');
    const fremd = (await neuesSchluesselpaar()).geheim;
    await expect(stelleWiederHer({ datei, datenordner: neu, schluessel: fremd })).rejects.toThrow('passt nicht');
    await expect(stelleWiederHer({ datei, datenordner: neu, schluessel: 'quatsch' })).rejects.toThrow('AGE-SECRET-KEY');
    const inhalt = await readFile(datei);
    await writeFile(datei, inhalt.subarray(0, inhalt.length - 20));
    await expect(stelleWiederHer({ datei, datenordner: neu, schluessel: paar.geheim })).rejects.toThrow('beschädigt');
    expect(await readdir(neu)).toEqual([]);
  });
});

describe('Zeitplan', () => {
  test('höchstens ein Backup am Tag, die ältesten gehen, fremde Dateien bleiben', async () => {
    await writeFile(path.join(ziel, 'follow-notiz.txt'), 'meins');
    const faellig = (stunden: number) => sichereWennFaellig({ ...auftrag(), anzahl: 2 }, spaeter(stunden));
    expect(await faellig(0)).toMatch(/20261228T030000Z/);
    expect(await faellig(23)).toBeNull();
    expect(await faellig(24)).toMatch(/20261229T030000Z/);
    expect(await faellig(49)).toMatch(/20261230T040000Z/);
    expect((await readdir(ziel)).sort()).toEqual([
      'follow-20261229T030000Z.tar.gz.age',
      'follow-20261230T040000Z.tar.gz.age',
      'follow-notiz.txt',
    ]);
  });
});
