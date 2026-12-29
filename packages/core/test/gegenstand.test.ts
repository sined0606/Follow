import { describe, expect, test } from 'vitest';
import { besitztage, inBesitz, pruefeGegenstand, type Status } from '../src/domain/gegenstand.ts';
import { pruefeVerlaufseintrag } from '../src/domain/verlauf.ts';
import { eintrag, gegenstand, tag } from './hilfen.ts';

const HEUTE = tag('2026-04-10');
const ENDE: Status[] = ['ausgemustert', 'kaputt', 'verloren', 'verschenkt'];

describe('Besitztage', () => {
  test('Kauf heute ist Besitztag 1', () => {
    expect(besitztage(gegenstand({ kaufdatum: HEUTE }), HEUTE)).toBe(1);
  });

  test('aktiver Gegenstand zählt bis heute', () => {
    expect(besitztage(gegenstand(), HEUTE)).toBe(100);
  });

  test('nach dem Verkauf zählt kein Tag mehr, der Verkaufstag noch mit', () => {
    const g = gegenstand({ status: 'verkauft', enddatum: tag('2026-01-10'), verkaufspreisCent: 1 });
    expect(besitztage(g, HEUTE)).toBe(10);
  });

  test.each(ENDE)('Status „%s“ beendet den Besitz genauso', (status) => {
    expect(besitztage(gegenstand({ status, enddatum: tag('2026-01-10') }), HEUTE)).toBe(10);
  });

  test('im Besitz vom Kauftag bis einschließlich Endtag', () => {
    const g = gegenstand({ status: 'kaputt', enddatum: tag('2026-01-10') });
    expect(
      ['2025-12-31', '2026-01-01', '2026-01-10', '2026-01-11'].map((t) => inBesitz(g, [], tag(t))),
    ).toEqual([false, true, true, false]);
  });
});

describe('Gegenstand prüfen', () => {
  const pruefe = (teil: Parameters<typeof gegenstand>[0]) => pruefeGegenstand(gegenstand(teil), HEUTE);

  test('nimmt gültige Angaben an und entfernt Leerraum', () => {
    expect(pruefe({ name: '  Rucksack ', kategorie: ' Wandern ' })).toMatchObject({
      name: 'Rucksack',
      kategorie: 'Wandern',
    });
  });

  test.each([
    ['leerer Name', { name: '  ' }, 'Name fehlt'],
    ['negativer Preis', { kaufpreisCent: -1 }, 'Kaufpreis'],
    ['halbe Cent', { kaufpreisCent: 10.5 }, 'Kaufpreis'],
    ['Restwert ungültig', { restwertCent: -1 }, 'Restwert'],
    ['Kauf in der Zukunft', { kaufdatum: tag('2026-04-11') }, 'Zukunft'],
    ['aktiv mit Enddatum', { enddatum: HEUTE }, 'Enddatum'],
    ['aktiv mit Verkaufspreis', { verkaufspreisCent: 5 }, 'Verkaufspreis'],
    ['verkauft ohne Enddatum', { status: 'verkauft', verkaufspreisCent: 5 }, 'Enddatum'],
    ['verkauft ohne Preis', { status: 'verkauft', enddatum: HEUTE }, 'Verkaufspreis'],
    ['verloren mit Verkaufspreis', { status: 'verloren', enddatum: HEUTE, verkaufspreisCent: 5 }, 'Verkaufspreis'],
    ['kaputt mit negativer Erstattung', { status: 'kaputt', enddatum: HEUTE, verkaufspreisCent: -1 }, 'Erstattung'],
    ['Ende vor Kauf', { status: 'kaputt', enddatum: tag('2025-12-31') }, 'vor dem Kaufdatum'],
    ['Ende in der Zukunft', { status: 'kaputt', enddatum: tag('2026-04-11') }, 'Zukunft'],
  ] as const)('lehnt ab: %s', (_name, teil, meldung) => {
    expect(() => pruefe(teil)).toThrow(meldung);
  });

  test('„kaputt“ darf eine Erstattung haben', () => {
    expect(pruefe({ status: 'kaputt', enddatum: HEUTE, verkaufspreisCent: 120_00 }).verkaufspreisCent).toBe(120_00);
  });

  test.each(ENDE)('„%s“ mit Enddatum ist gültig', (status) => {
    expect(pruefe({ status, enddatum: HEUTE }).status).toBe(status);
  });
});

describe('Verlaufseintrag prüfen', () => {
  test('mit und ohne Betrag gültig', () => {
    expect(pruefeVerlaufseintrag(eintrag({ betragCent: 45_00 }), HEUTE).betragCent).toBe(45_00);
    expect(pruefeVerlaufseintrag(eintrag(), HEUTE).betragCent).toBeNull();
  });

  test.each([
    ['negativer Betrag', { betragCent: -1 }, 'Betrag'],
    ['Zukunft', { datum: tag('2026-04-11') }, 'Zukunft'],
    ['weder Text noch Betrag', { text: ' ' }, 'Text oder Betrag'],
  ] as const)('lehnt ab: %s', (_name, teil, meldung) => {
    expect(() => pruefeVerlaufseintrag(eintrag(teil), HEUTE)).toThrow(meldung);
  });
});
