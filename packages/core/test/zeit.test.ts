import { describe, expect, test } from 'vitest';
import { kalendertag, tagInBerlin, tageInklusive, zeitpunkt } from '../src/time/kalender.ts';

describe('Kalendertag in Europe/Berlin', () => {
  test.each([
    ['Winterzeit kurz vor Mitternacht', '2026-01-15T22:59:59Z', '2026-01-15'],
    ['Winterzeit Mitternacht', '2026-01-15T23:00:00Z', '2026-01-16'],
    ['Sommerzeit kurz vor Mitternacht', '2026-07-15T21:59:59Z', '2026-07-15'],
    ['Sommerzeit Mitternacht', '2026-07-15T22:00:00Z', '2026-07-16'],
    ['Beginn des Umstellungstags im März (noch UTC+1)', '2026-03-28T23:00:00Z', '2026-03-29'],
    ['Ende des Umstellungstags im März (schon UTC+2)', '2026-03-29T22:00:00Z', '2026-03-30'],
    ['Beginn des Umstellungstags im Oktober (noch UTC+2)', '2026-10-24T22:00:00Z', '2026-10-25'],
    ['Ende des Umstellungstags im Oktober (schon UTC+1)', '2026-10-25T22:59:59Z', '2026-10-25'],
  ])('%s', (_name, utc, erwartet) => {
    expect(tagInBerlin(zeitpunkt(utc))).toBe(erwartet);
  });
});

describe('Tage zählen, beide Enden inklusive', () => {
  test.each([
    ['derselbe Tag', '2026-05-01', '2026-05-01', 1],
    ['über die Umstellung im März', '2026-03-28', '2026-03-30', 3],
    ['über die Umstellung im Oktober', '2026-10-24', '2026-10-26', 3],
    ['über den Schalttag', '2028-02-28', '2028-03-01', 3],
    ['Ende vor Beginn', '2026-05-02', '2026-05-01', 0],
    ['Ende weit vor Beginn', '2026-05-09', '2026-05-01', 0],
  ])('%s', (_name, von, bis, erwartet) => {
    expect(tageInklusive(kalendertag(von), kalendertag(bis))).toBe(erwartet);
  });
});

describe('Eingaben prüfen', () => {
  test.each(['2026-02-30', '2026-2-3', '01.02.2026', '', '2026-01-01T00:00:00Z', '20260101'])(
    'lehnt den Tag „%s“ ab',
    (text) => {
      expect(() => kalendertag(text)).toThrow('Kein gültiges Datum');
    },
  );

  test.each(['2026-01-01', '2026-01-01T10:00:00', 'gestern'])(
    'lehnt den Zeitpunkt „%s“ ohne Zeitzone ab',
    (text) => {
      expect(() => zeitpunkt(text)).toThrow('Kein gültiger Zeitpunkt');
    },
  );

  test('speichert Zeitpunkte als UTC mit fester Länge, damit sie als Text sortierbar sind', () => {
    expect(zeitpunkt('2026-07-15T12:00:00+02:00')).toBe('2026-07-15T10:00:00.000Z');
    expect(zeitpunkt('2026-07-15T10:00:00.5Z')).toBe('2026-07-15T10:00:00.500Z');
  });
});
