import {
  EINHEITEN,
  type Anteil,
  type Benachrichtigung,
  type Einheit,
  type FristDaten,
  type Hinweis,
} from './api.ts';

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

const nutzungenText = (anzahl: number): string => `${String(anzahl)} ${anzahl === 1 ? 'Nutzung' : 'Nutzungen'}`;

export const tagDanach = (tag: string): string => {
  const danach = new Date(`${tag}T00:00:00Z`);
  danach.setUTCDate(danach.getUTCDate() + 1);
  return danach.toISOString().slice(0, 10);
};

/** „1 Jahr“ oder „3 Monate“ */
export const laufzeitText = (dauer: number, einheit: Einheit): string =>
  `${String(dauer)} ${EINHEITEN[einheit][dauer === 1 ? 0 : 1]}`;
/** „jeden Monat“ oder „alle 3 Monate“ */
export const zahlweiseText = (dauer: number, einheit: Einheit): string =>
  dauer === 1 ? EINHEITEN[einheit][2] : `alle ${laufzeitText(dauer, einheit)}`;
/** „Preis pro Monat“ oder „Preis alle 3 Monate“ */
export const preisText = (dauer: number, einheit: Einheit): string =>
  dauer <= 1 ? `Preis pro ${EINHEITEN[einheit][0]}` : `Preis ${zahlweiseText(dauer, einheit)}`;

/** z. B. „nach 10 Jahren“ oder „alle 6 Monate oder 50 Nutzungen“ */
export function intervallText({ art, dauer, einheit, nutzungen }: FristDaten): string {
  const [einzahl, mehrzahl] = EINHEITEN[einheit ?? 'tage'];
  const nutzung = nutzungen === null ? [] : [nutzungenText(nutzungen)];
  if (art === 'alter') {
    const zeit = dauer === null ? [] : [`${String(dauer)} ${dauer === 1 ? einzahl : dativ(mehrzahl)}`];
    return `nach ${[...zeit, ...nutzung].join(' oder ')}`;
  }
  if (dauer === null) return nutzungen === 1 ? 'jede Nutzung' : `alle ${nutzung.join('')}`;
  return [zahlweiseText(dauer, einheit ?? 'tage'), ...nutzung].join(' oder ');
}
const dativ = (mehrzahl: string): string => `${mehrzahl}n`;

/** Rot: zu alt. Orange: etwas zu tun. Blau: nur eine Vorwarnung. */
export type Ton = 'rot' | 'orange' | 'blau';
export function tonVon({ art, zustand }: Pick<Hinweis, 'art' | 'zustand'>): Ton {
  if (art === 'kuendigen') return 'orange';
  if (zustand === 'bald') return 'blau';
  return art === 'alter' ? 'rot' : 'orange';
}

const BALD: Record<Hinweis['art'], string> = {
  alter: 'Bald zu alt',
  wartung: 'Bald zu warten',
  kuendigen: 'Bald kündigen',
  ablauf: 'Läuft bald ab',
};

/** Mit festen Daten statt „seit 3 Tagen“, denn der Eintrag bleibt für immer stehen. */
export function benachrichtigungText(b: Benachrichtigung): { was: string; wann: string } {
  const vertrag = b.art === 'kuendigen' || b.art === 'ablauf';
  const teile = [
    b.titel,
    b.faelligAm !== null && `${vertrag ? 'bis' : 'fällig am'} ${datumText(b.faelligAm)}`,
    b.zustand === 'bald' && b.nochNutzungen !== null && `noch ${nutzungenText(b.nochNutzungen)}`,
    // Nur ohne Fälligkeit, sonst stünden zwei Daten da.
    b.faelligAm === null && zeitpunktText(b.entstandenAm),
  ];
  return {
    was: `${b.gegenstandName}: ${b.zustand === 'bald' ? BALD[b.art] : markeText(b)}`,
    wann: teile.filter(Boolean).join(' · '),
  };
}

/** Kurz für die Markierung in der Liste */
export function markeText({ art, faelligAm }: Pick<Hinweis, 'art' | 'faelligAm'>): string {
  const tag = faelligAm === null ? '' : datumText(faelligAm);
  return { alter: 'Zu alt', wartung: 'Zu warten', kuendigen: `Kündigen bis ${tag}`, ablauf: `Läuft ab am ${tag}` }[art];
}
