import { readFileSync } from 'node:fs';
import { erstelleFollow, kalendertag, zeitpunkt } from '@follow/core';
import { dateienImArbeitsspeicher, speicherImArbeitsspeicher } from '@follow/core/testing';
import { describe, expect, test } from 'vitest';
import { QUELLE, zonenMeldungen, type Regel } from '../src/index.ts';

const beispiel = JSON.parse(
  readFileSync(new URL('./beispiele/klettern.json', import.meta.url), 'utf8'),
) as unknown[];

const HALLE: Regel = { entityId: 'person.anna', zone: 'zone.kletterarena', mindestMinuten: 45 };

const ereignis = (event: 'enter' | 'leave', zeit: string, zone = HALLE.zone, wer = HALLE.entityId) => ({
  entity_id: wer,
  event,
  zone: { entity_id: zone },
  to_state: { last_updated: zeit },
});
const besuch = (von: string, bis: string) => [ereignis('enter', von), ereignis('leave', bis)];

describe('Mindestdauer', () => {
  test.each([
    ['44 Minuten', '2026-04-10T16:44:00+00:00', 0],
    ['eine Millisekunde zu kurz', '2026-04-10T16:44:59.999+00:00', 0],
    ['45 Minuten', '2026-04-10T16:45:00+00:00', 1],
  ])('%s', (_, bis, anzahl) => {
    expect(zonenMeldungen(besuch('2026-04-10T16:00:00+00:00', bis), [HALLE])).toHaveLength(anzahl);
  });

  test.each([
    // Die Uhr springt von 2 auf 3: sieht nach 90 Minuten aus, waren aber 30.
    ['März', '2026-03-29T01:50:00+01:00', '2026-03-29T03:20:00+02:00', 0],
    // Die Uhr springt von 3 auf 2: sieht nach minus 10 Minuten aus, waren aber 50.
    ['Oktober', '2026-10-25T02:40:00+02:00', '2026-10-25T02:30:00+01:00', 1],
  ])('zählt echte Minuten bei der Zeitumstellung im %s', (_, von, bis, anzahl) => {
    expect(zonenMeldungen(besuch(von, bis), [HALLE])).toHaveLength(anzahl);
  });
});

describe('Betreten und Verlassen zuordnen', () => {
  const [rein, raus] = besuch('2026-04-10T16:00:00+00:00', '2026-04-10T18:00:00+00:00');

  test('Beispieldaten ergeben eine Meldung ab dem Betreten, Rohdaten unverändert', () => {
    expect(zonenMeldungen(beispiel, [HALLE])).toEqual([
      {
        quelle: QUELLE,
        externeId: 'person.anna|zone.kletterarena|2026-04-10T16:02:11.482Z',
        signal: 'zone.kletterarena',
        beginn: '2026-04-10T16:02:11.482Z',
        ende: '2026-04-10T18:31:47.120Z',
        rohdaten: { betreten: beispiel[0], verlassen: beispiel[1] },
      },
    ]);
  });

  test('solange das Verlassen fehlt, wird nichts gemeldet', () => {
    expect(zonenMeldungen([rein], [HALLE])).toEqual([]);
    expect(zonenMeldungen([raus], [HALLE])).toEqual([]);
  });

  test('vertauschte und doppelt gelieferte Ereignisse ändern nichts', () => {
    const richtig = zonenMeldungen([rein, raus], [HALLE]);
    expect(richtig).toHaveLength(1);
    expect(zonenMeldungen([raus, rein], [HALLE])).toEqual(richtig);
    expect(zonenMeldungen([raus, raus, rein, rein], [HALLE])).toEqual(richtig);
  });

  test('ging ein Verlassen verloren, gilt das spätere Betreten', () => {
    const meldungen = zonenMeldungen([ereignis('enter', '2026-04-07T16:00:00+00:00'), rein, raus], [HALLE]);
    expect(meldungen.map((m) => m.beginn)).toEqual(['2026-04-10T16:00:00.000Z']);
  });

  test('Personen und Zonen werden nicht vermischt, ohne Regel zählt nichts', () => {
    const ereignisse = [
      rein,
      ereignis('enter', '2026-04-10T16:30:00+00:00', HALLE.zone, 'person.ben'),
      ereignis('leave', '2026-04-10T16:31:00+00:00', 'zone.home'),
      ereignis('leave', '2026-04-10T17:50:00+00:00', HALLE.zone, 'person.ben'),
      raus,
    ];
    expect(zonenMeldungen(ereignisse, [HALLE]).map((m) => m.externeId)).toEqual([
      'person.anna|zone.kletterarena|2026-04-10T16:00:00.000Z',
    ]);
    expect(zonenMeldungen(ereignisse, [])).toEqual([]);
  });
});

test.each([
  ['unbekanntes Ereignis', { ...ereignis('enter', '2026-04-10T16:00:00Z'), event: 'dwell' }],
  ['Zeit ohne Zeitzone', ereignis('enter', '2026-04-10T16:00:00')],
  ['fehlende Zone', { ...ereignis('enter', '2026-04-10T16:00:00Z'), zone: undefined }],
  [
    'Standort dabei, der nie gespeichert werden soll',
    { ...ereignis('enter', '2026-04-10T16:00:00Z'), to_state: { last_updated: '2026-04-10T16:00:00Z', latitude: 49.1 } },
  ],
])('lehnt ab: %s', (_, daten) => {
  expect(() => zonenMeldungen([daten], [HALLE])).toThrow(expect.objectContaining({ art: 'ungueltig' }) as Error);
});

test('45 Minuten Kletterarena zählen die Kletterschuhe, über Mitternacht nur am Starttag', async () => {
  let jetzt = zeitpunkt('2026-04-01T08:00:00Z');
  let nummer = 0;
  const follow = erstelleFollow({
    speicher: speicherImArbeitsspeicher(),
    dateien: dateienImArbeitsspeicher(),
    uhr: { jetzt: () => jetzt },
    ids: { neu: () => `id-${String(++nummer)}` },
  });
  const schuhe = await follow.gegenstaende.anlegen('anna', {
    name: 'Kletterschuhe', kategorie: '', kaufpreisCent: 120_00, kaufdatum: kalendertag('2026-03-01'),
    restwertCent: null, status: 'aktiv', enddatum: null, verkaufspreisCent: null, notiz: '',
  });
  const klettern = await follow.ausloeser.anlegen('anna', 'Klettern');
  await follow.ausloeser.verknuepfen('anna', klettern.id, QUELLE, HALLE.zone);
  await follow.ausloeser.zuordnen('anna', klettern.id, [schuhe.id]);
  jetzt = zeitpunkt('2026-04-20T08:00:00Z');

  // 23:30 bis 00:40 in Berlin
  const [meldung] = zonenMeldungen(besuch('2026-04-10T21:30:00+00:00', '2026-04-10T22:40:00+00:00'), [HALLE]);
  if (!meldung) throw new Error('Meldung fehlt');
  const erste = await follow.ausloeser.aufnehmen('anna', meldung);
  expect(erste.nutzungen.map((n) => [n.gegenstandId, n.datum])).toEqual([[schuhe.id, '2026-04-10']]);
  expect((await follow.ausloeser.aufnehmen('anna', meldung)).neu).toBe(false);
});
