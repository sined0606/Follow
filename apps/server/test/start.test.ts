import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { liesKonfiguration } from '../src/konfiguration.ts';
import { starte } from '../src/start.ts';

let ordner = '';
beforeEach(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-server-'));
});
afterEach(() => rm(ordner, { recursive: true }));

test('Daten und Dokumente überleben einen Neustart', async () => {
  const konfiguration = { datenordner: path.join(ordner, 'daten'), port: 0, testnutzer: 'anna' };
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

  const erster = await starte(konfiguration);
  expect(new URL(erster.adresse).hostname).toBe('127.0.0.1');
  const sende = async (pfad: string, body?: unknown) => {
    const antwort = await fetch(`${erster.adresse}/api${pfad}`, {
      method: 'POST',
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    expect(antwort.status).toBe(201);
    return (await antwort.json()) as { id: string };
  };
  const schuhe = await sende('/gegenstaende', {
    name: 'Wanderschuhe', kategorie: 'Wandern', kaufpreisCent: 200_00, kaufdatum: heute,
    restwertCent: null, status: 'aktiv', enddatum: null, verkaufspreisCent: null, notiz: '',
  });
  await sende(`/gegenstaende/${schuhe.id}/heute-benutzt`);
  const upload = await fetch(`${erster.adresse}/api/gegenstaende/${schuhe.id}/dokumente?dateiname=R.pdf`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: '%PDF-1.7 Rechnung',
  });
  const dokument = (await upload.json()) as { id: string };
  await erster.stoppe();

  const zweiter = await starte(konfiguration);
  const details = await fetch(`${zweiter.adresse}/api/gegenstaende/${schuhe.id}`);
  expect(await details.json()).toMatchObject({
    gegenstand: { name: 'Wanderschuhe' },
    kennzahlen: { besitztage: 1, nutzungstage: 1 },
  });
  const datei = await fetch(`${zweiter.adresse}/api/dokumente/${dokument.id}`);
  expect(await datei.text()).toBe('%PDF-1.7 Rechnung');
  await zweiter.stoppe();
  expect((await readdir(konfiguration.datenordner)).sort()).toEqual(['dokumente', 'follow.db']);
});

test('Konfiguration hat sichere Vorgaben und prüft den Port', () => {
  expect(liesKonfiguration({})).toEqual({ datenordner: 'data', port: 3000, testnutzer: 'test' });
  expect(liesKonfiguration({ FOLLOW_DATEN: '/srv/f', FOLLOW_PORT: '8080', FOLLOW_TESTNUTZER: 'bert' })).toEqual({
    datenordner: '/srv/f', port: 8080, testnutzer: 'bert',
  });
  expect(() => liesKonfiguration({ FOLLOW_PORT: 'abc' })).toThrow();
});

test('ohne echten Login startet der Server nicht produktiv', () => {
  expect(() => liesKonfiguration({ NODE_ENV: 'production' })).toThrow('Login');
});
