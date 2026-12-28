import type { Anteil } from './api.ts';

const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const TAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

export const euro = (cent: number): string => EURO.format(cent / 100);

/** Heutiger Kalendertag in Berlin als YYYY-MM-DD. */
export const heute = (): string => TAG.format(new Date());

export const datumText = (tag: string): string => tag.split('-').reverse().join('.');
export const zeitpunktText = (zeit: string): string => datumText(TAG.format(new Date(zeit)));

/** Erst hier wird geteilt und gerundet. */
export function kostenText(anteil: Anteil | null): string {
  if (anteil === null) return 'noch nicht genutzt';
  const cent = anteil.cent / anteil.tage;
  if (cent < 0) return `${euro(Math.round(-cent))} Gewinn`;
  if (cent > 0 && cent < 1) return 'unter 1 Cent';
  return euro(Math.round(cent));
}

/** Liest deutsche Schreibweise ohne Umweg über Kommazahlen. null, wenn unklar. */
export function centAusText(text: string): number | null {
  const sauber = text.replace(/[\s€]/g, '');
  const treffer =
    /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(sauber) ?? /^(\d+)\.(\d{1,2})$/.exec(sauber);
  if (!treffer) return null;
  const [, ganz = '', rest = ''] = treffer;
  return Number(ganz.replaceAll('.', '')) * 100 + Number(rest.padEnd(2, '0'));
}

export const centAlsEingabe = (cent: number | null): string =>
  cent === null
    ? ''
    : `${String(Math.trunc(cent / 100))},${String(cent % 100).padStart(2, '0')}`;

export const tageText = (anzahl: number): string => (anzahl === 1 ? '1 Tag' : `${String(anzahl)} Tage`);
