import { readFileSync } from 'node:fs';
import { erstelleFollow, kalendertag, zeitpunkt } from '@follow/core';
import { dateienImArbeitsspeicher, speicherImArbeitsspeicher } from '@follow/core/testing';
import { expect, test } from 'vitest';
import { aktivitaetMeldung, KLETTERN, QUELLE, WANDERN } from '../src/index.ts';

const lies = (name: string) =>
  JSON.parse(readFileSync(new URL(`./beispiele/${name}.json`, import.meta.url), 'utf8')) as object;
const wandern = lies('wandern');

test('übersetzt eine Aktivität, Rohdaten unverändert', () => {
  expect(aktivitaetMeldung(wandern)).toEqual({
    quelle: QUELLE,
    externeId: '5f0c2f0e-6a53-4f0b-9d3b-0a4c6f1f2b11',
    signal: WANDERN,
    beginn: '2026-04-11T07:15:00.000Z',
    ende: '2026-04-11T12:40:30.000Z',
    rohdaten: wandern,
  });
  expect(aktivitaetMeldung(lies('klettern')).signal).toBe(KLETTERN);
});

test.each([
  ['leere ID: noch nicht in Health Connect gespeichert', { metadata: { id: '' } }],
  ['Aktivität als Text', { exerciseType: 'hiking' }],
  ['Zeit ohne Zeitzone', { startTime: '2026-04-11T07:15:00' }],
  ['Route dabei, die nie gespeichert werden soll', { exerciseRouteResult: {} }],
])('lehnt ab: %s', (_, teil) => {
  expect(() => aktivitaetMeldung({ ...wandern, ...teil })).toThrow(
    expect.objectContaining({ art: 'ungueltig' }) as Error,
  );
});

test('„Wandern“ zählt Schuhe und Rucksack, andere Aktivitäten zählen nichts', async () => {
  let jetzt = zeitpunkt('2026-04-01T08:00:00Z');
  let nummer = 0;
  const follow = erstelleFollow({
    speicher: speicherImArbeitsspeicher(),
    dateien: dateienImArbeitsspeicher(),
    uhr: { jetzt: () => jetzt },
    ids: { neu: () => `id-${String(++nummer)}` },
  });
  const lege = (name: string) =>
    follow.gegenstaende.anlegen('anna', {
      name, kategorie: '', kaufpreisCent: 180_00, kaufdatum: kalendertag('2026-03-01'),
      restwertCent: null, status: 'aktiv', enddatum: null, verkaufspreisCent: null, notiz: '',
    });
  const ids = [(await lege('Schuhe')).id, (await lege('Rucksack')).id];
  const ausloeser = await follow.ausloeser.anlegen('anna', 'Wandern');
  await follow.ausloeser.verknuepfen('anna', ausloeser.id, QUELLE, WANDERN);
  await follow.ausloeser.zuordnen('anna', ausloeser.id, ids);
  jetzt = zeitpunkt('2026-04-20T08:00:00Z');

  const erste = await follow.ausloeser.aufnehmen('anna', aktivitaetMeldung(wandern));
  expect(erste.nutzungen.map((n) => [n.gegenstandId, n.datum])).toEqual(ids.map((id) => [id, '2026-04-11']));
  expect((await follow.ausloeser.aufnehmen('anna', aktivitaetMeldung(wandern))).neu).toBe(false);
  expect((await follow.ausloeser.aufnehmen('anna', aktivitaetMeldung(lies('klettern')))).nutzungen).toEqual([]);
});
