import { describe, expect, test } from 'vitest';
import type { Kosten, Uebersicht } from '../src/api.ts';
import { centAusText, centAlsEingabe, datumText, kostenText } from '../src/format.ts';
import { sortiere } from '../src/sortierung.ts';

const nbsp = (text: string) => text.replaceAll('\u00a0', ' ');

describe('Beträge lesen', () => {
  test.each([
    ['180', 180_00],
    ['180,5', 180_50],
    ['1.234,56', 1234_56],
    ['1.234', 1234_00],
    ['12.50', 12_50],
    [' 45,00 € ', 45_00],
    ['0', 0],
    ['0,07', 7],
    ['19,99', 19_99],
  ])('%s', (text, cent) => {
    expect(centAusText(text)).toBe(cent);
  });

  test.each(['', 'abc', '-5', '1,234', '1,2,3', '1.23.456', '12,'])('lehnt „%s“ ab', (text) => {
    expect(centAusText(text)).toBeNull();
  });

  test('Bearbeiten zeigt denselben Betrag wieder an', () => {
    for (const cent of [0, 7, 180_00, 1234_56]) expect(centAusText(centAlsEingabe(cent))).toBe(cent);
    expect(centAlsEingabe(null)).toBe('');
  });
});

describe('Kosten anzeigen', () => {
  test.each([
    [{ cent: 195_00, tage: 15 }, '13,00 €'],
    [{ cent: 100_00, tage: 3 }, '33,33 €'],
    [{ cent: 200_00, tage: 3 }, '66,67 €'],
    [{ cent: 10, tage: 100 }, 'unter 1 Cent'],
    [{ cent: 0, tage: 5 }, '0,00 €'],
    [{ cent: -20_00, tage: 10 }, '2,00 € Gewinn'],
    [null, 'noch nicht genutzt'],
  ])('%j', (anteil, text) => {
    expect(nbsp(kostenText(anteil))).toBe(text);
  });

  test('Datum auf Deutsch', () => {
    expect(datumText('2026-04-01')).toBe('01.04.2026');
  });
});

describe('Übersicht sortieren', () => {
  const ding = (name: string, proBesitztag: number, proNutzungstag: number | null) => {
    const echt: Kosten = {
      gesamtCent: 1,
      proBesitztag: { cent: proBesitztag, tage: 1 },
      proNutzungstag: proNutzungstag === null ? null : { cent: proNutzungstag, tage: 1 },
    };
    return { gegenstand: { name }, kennzahlen: { echt, einfach: echt } } as unknown as Uebersicht;
  };
  const liste = [ding('B', 5, null), ding('A', 9, 3), ding('C', 1, 8)];
  const namen = (l: Uebersicht[]) => l.map((u) => u.gegenstand.name).join('');

  test('teuerste zuerst oder günstigste zuerst', () => {
    expect(namen(sortiere(liste, 'proBesitztag', 'teuer'))).toBe('ABC');
    expect(namen(sortiere(liste, 'proBesitztag', 'guenstig'))).toBe('CBA');
  });

  test('noch nicht Genutztes steht immer am Ende', () => {
    expect(namen(sortiere(liste, 'proNutzungstag', 'teuer'))).toBe('CAB');
    expect(namen(sortiere(liste, 'proNutzungstag', 'guenstig'))).toBe('ACB');
  });
});
