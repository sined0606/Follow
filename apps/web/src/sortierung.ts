import type { Uebersicht } from './api.ts';

export type Kennzahl = 'proBesitztag' | 'proNutzungstag';
export type Richtung = 'teuer' | 'guenstig';

/** Nach echten Kosten. Noch nicht Genutztes steht immer am Ende. */
export function sortiere(liste: readonly Uebersicht[], nach: Kennzahl, richtung: Richtung): Uebersicht[] {
  const wert = (u: Uebersicht): number | null => {
    const anteil = u.kennzahlen.echt[nach];
    return anteil && anteil.cent / anteil.tage;
  };
  return liste.toSorted((a, b) => {
    const [x, y] = [wert(a), wert(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return richtung === 'teuer' ? y - x : x - y;
  });
}
