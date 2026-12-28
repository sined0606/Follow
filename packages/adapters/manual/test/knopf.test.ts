import { erstelleFollow, zeitpunkt } from '@follow/core';
import { dateienImArbeitsspeicher, speicherImArbeitsspeicher } from '@follow/core/testing';
import { expect, test } from 'vitest';
import { knopfMeldung } from '../src/index.ts';

test('Knopf zählt über denselben Weg wie jeder andere Adapter, Doppelklick nur einmal', async () => {
  const jetzt = zeitpunkt('2026-04-10T10:00:00Z');
  let nummer = 0;
  const follow = erstelleFollow({
    speicher: speicherImArbeitsspeicher(),
    dateien: dateienImArbeitsspeicher(),
    uhr: { jetzt: () => jetzt },
    ids: { neu: () => `id-${String(++nummer)}` },
  });
  const wandern = await follow.ausloeser.anlegen('anna', 'Wandern');
  const meldung = knopfMeldung(wandern.id, 'klick-1', jetzt);
  expect(meldung).toMatchObject({ externeId: 'klick-1', signal: wandern.id, beginn: jetzt, ende: null });
  expect((await follow.ausloeser.aufnehmen('anna', meldung)).neu).toBe(true);
  expect((await follow.ausloeser.aufnehmen('anna', meldung)).neu).toBe(false);
});
