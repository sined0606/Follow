import { describe, expect, test } from 'vitest';
import { kennzahlen } from '../src/costs/kennzahlen.ts';
import { eintrag, gegenstand, nutzung, tag } from './hilfen.ts';

const HEUTE = tag('2026-04-10'); // 100. Besitztag
const nutzungen = Array.from({ length: 15 }, (_, i) => nutzung(`2026-03-${String(i + 1).padStart(2, '0')}`));

describe('Kennzahlen', () => {
  test('nachgerechnetes Beispiel: 180 € Kauf, 45 € Sohle, 30 € Restwert', () => {
    const k = kennzahlen(
      gegenstand({ restwertCent: 30_00 }),
      [eintrag({ betragCent: 45_00 }), eintrag({ id: 'v2', art: 'pflege', text: 'geputzt' })],
      nutzungen,
      HEUTE,
    );
    expect(k).toEqual({
      besitztage: 100,
      nutzungstage: 15,
      einfach: {
        gesamtCent: 180_00,
        proBesitztag: { cent: 180_00, tage: 100 },
        proNutzungstag: { cent: 180_00, tage: 15 },
      },
      echt: {
        gesamtCent: 195_00,
        proBesitztag: { cent: 195_00, tage: 100 },
        proNutzungstag: { cent: 195_00, tage: 15 },
      },
    });
  });

  test('ohne Nutzung gibt es keine Kosten pro Nutzungstag', () => {
    const k = kennzahlen(gegenstand(), [], [], HEUTE);
    expect(k.nutzungstage).toBe(0);
    expect(k.einfach.proNutzungstag).toBeNull();
    expect(k.echt.proNutzungstag).toBeNull();
  });

  test('zwei Nutzungen am selben Tag sind ein Nutzungstag', () => {
    const doppelt = [nutzung('2026-03-01'), nutzung('2026-03-01', { id: 'x', herkunft: 'ausloesung' })];
    expect(kennzahlen(gegenstand(), [], doppelt, HEUTE).nutzungstage).toBe(1);
  });

  test('entfernte Nutzungen und solche außerhalb der Besitzzeit zählen nicht', () => {
    const liste = [
      nutzung('2026-03-01', { entfernt: true }),
      nutzung('2025-12-31'),
      nutzung('2026-01-11'),
      nutzung('2026-01-10'),
    ];
    const g = gegenstand({ status: 'verloren', enddatum: tag('2026-01-10') });
    expect(kennzahlen(g, [], liste, HEUTE).nutzungstage).toBe(1);
  });

  test('nach Verkauf gilt der Verkaufspreis statt des Restwerts', () => {
    const g = gegenstand({
      restwertCent: 30_00,
      status: 'verkauft',
      enddatum: HEUTE,
      verkaufspreisCent: 80_00,
    });
    expect(kennzahlen(g, [], [], HEUTE).echt.gesamtCent).toBe(100_00);
  });

  test('Erstattung nach einer Reklamation senkt nur die echten Kosten', () => {
    const g = gegenstand({ restwertCent: 30_00, status: 'kaputt', enddatum: HEUTE, verkaufspreisCent: 120_00 });
    const k = kennzahlen(g, [], [], HEUTE);
    expect(k.echt.gesamtCent).toBe(60_00);
    expect(k.einfach.gesamtCent).toBe(180_00);
  });

  test('Verkauf mit Gewinn ergibt negative echte Kosten', () => {
    const g = gegenstand({ status: 'verkauft', enddatum: HEUTE, verkaufspreisCent: 200_00 });
    const k = kennzahlen(g, [], [], HEUTE);
    expect(k.echt.gesamtCent).toBe(-20_00);
    expect(k.einfach.gesamtCent).toBe(180_00);
  });

  test.each(['ausgemustert', 'kaputt', 'verloren', 'verschenkt'] as const)(
    'bei „%s“ entfällt der Restwert',
    (status) => {
      const g = gegenstand({ restwertCent: 30_00, status, enddatum: HEUTE });
      expect(kennzahlen(g, [], [], HEUTE).echt.gesamtCent).toBe(180_00);
    },
  );
});
