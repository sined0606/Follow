import { EINHEITEN, FRISTARTEN, type Anteil, type Benachrichtigung, type FristDaten, type Hinweis } from './api.ts';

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

/** Nach „in“ und „seit“ */
const tagenText = (anzahl: number): string => (anzahl === 1 ? '1 Tag' : `${String(anzahl)} Tagen`);

const nutzungenText = (anzahl: number): string => `${String(anzahl)} ${anzahl === 1 ? 'Nutzung' : 'Nutzungen'}`;

/** z. B. „nach 10 Jahren“ oder „alle 6 Monate oder 50 Nutzungen“ */
export function intervallText({ art, dauer, einheit, nutzungen }: FristDaten): string {
  const [einzahl, mehrzahl, jedes] = EINHEITEN[einheit ?? 'tage'];
  const nutzung = nutzungen === null ? [] : [nutzungenText(nutzungen)];
  if (art === 'alter') {
    const zeit = dauer === null ? [] : [`${String(dauer)} ${dauer === 1 ? einzahl : dativ(mehrzahl)}`];
    return `nach ${[...zeit, ...nutzung].join(' oder ')}`;
  }
  if (dauer === null) return nutzungen === 1 ? 'jede Nutzung' : `alle ${nutzung.join('')}`;
  return [dauer === 1 ? jedes : `alle ${String(dauer)} ${mehrzahl}`, ...nutzung].join(' oder ');
}
const dativ = (mehrzahl: string): string => `${mehrzahl}n`;

/** z. B. „Zu alt seit 3 Tagen“ oder „Bald: in 12 Tagen“ */
export function hinweisText({ art, zustand, faelligAm, nochNutzungen }: Hinweis): string {
  const abstand = faelligAm === null ? null : Math.round((Date.parse(faelligAm) - Date.parse(heute())) / 86_400_000);
  if (zustand === 'faellig') {
    const seit =
      faelligAm === null || abstand === null || abstand === 0
        ? 'heute'
        : abstand < -60
          ? datumText(faelligAm)
          : tagenText(-abstand);
    return `${FRISTARTEN[art]} seit ${seit}`;
  }
  const rest = [
    abstand !== null && `in ${tagenText(abstand)}`,
    nochNutzungen !== null && `noch ${nutzungenText(nochNutzungen)}`,
  ].filter(Boolean);
  return `Bald: ${rest.join(' oder ')}`;
}

/** Ohne „heute“ und „seit“, denn der Eintrag bleibt für immer stehen. */
export function benachrichtigungText(b: Benachrichtigung): { was: string; wann: string } {
  const art = FRISTARTEN[b.art];
  const teile = [
    b.titel,
    b.faelligAm !== null && `fällig am ${datumText(b.faelligAm)}`,
    b.zustand === 'bald' && b.nochNutzungen !== null && `noch ${nutzungenText(b.nochNutzungen)}`,
  ];
  return {
    was: `${b.gegenstandName}: ${b.zustand === 'faellig' ? art : `Bald ${art.toLowerCase()}`}`,
    wann: teile.filter(Boolean).join(' · '),
  };
}
