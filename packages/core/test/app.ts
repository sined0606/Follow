import type { GegenstandDaten } from '../src/domain/gegenstand.ts';
import { erstelleFollow } from '../src/follow.ts';
import { dateienImArbeitsspeicher } from '../src/testing/dateien.ts';
import { speicherImArbeitsspeicher } from '../src/testing/speicher.ts';
import { zeitpunkt } from '../src/time/kalender.ts';
import { tag } from './hilfen.ts';

export const DATEN: GegenstandDaten = {
  name: 'Wanderschuhe',
  kategorie: 'Wandern',
  kaufpreisCent: 200_00,
  kaufdatum: tag('2026-01-01'),
  restwertCent: null,
  status: 'aktiv',
  enddatum: null,
  verkaufspreisCent: null,
  notiz: '',
};

/** App mit stellbarer Uhr, ohne Datenbank und Server. */
export function testApp(start = '2026-04-10T10:00:00Z') {
  let jetzt = zeitpunkt(start);
  let nummer = 0;
  const dateien = dateienImArbeitsspeicher();
  const follow = erstelleFollow({
    dateien,
    speicher: speicherImArbeitsspeicher(),
    uhr: { jetzt: () => jetzt },
    ids: { neu: () => `id-${String(++nummer)}` },
  });
  return {
    ...follow,
    dateien,
    stelleUhr: (text: string) => {
      jetzt = zeitpunkt(text);
    },
    neuerGegenstand: (teil: Partial<GegenstandDaten> = {}, userId = 'anna') =>
      follow.gegenstaende.anlegen(userId, { ...DATEN, ...teil }),
    nutzungstage: async (gegenstandId: string, userId = 'anna') =>
      (await follow.gegenstaende.details(userId, gegenstandId)).kennzahlen.nutzungstage,
  };
}
