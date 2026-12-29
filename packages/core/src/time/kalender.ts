import { Temporal } from 'temporal-polyfill';
import { FachFehler } from '../domain/fehler.ts';

/** Kalendertag als YYYY-MM-DD. Lässt sich als Text vergleichen und sortieren. */
export type Kalendertag = string & { readonly __art: 'Kalendertag' };

/** Zeitpunkt in UTC auf die Millisekunde. Feste Länge, daher als Text vergleichbar. */
export type Zeitpunkt = string & { readonly __art: 'Zeitpunkt' };

/** Einheiten für Zeitspannen */
export const EINHEITEN = ['tage', 'monate', 'jahre'] as const;
export type Einheit = (typeof EINHEITEN)[number];

const ZEITZONE = 'Europe/Berlin';

export function kalendertag(text: string): Kalendertag {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    try {
      return Temporal.PlainDate.from(text).toString() as Kalendertag;
    } catch {
      // z. B. 30. Februar, Meldung folgt unten
    }
  }
  throw new FachFehler('ungueltig', `Kein gültiges Datum: „${text}“`);
}

export function zeitpunkt(text: string): Zeitpunkt {
  try {
    return Temporal.Instant.from(text).toString({ smallestUnit: 'millisecond' }) as Zeitpunkt;
  } catch {
    throw new FachFehler('ungueltig', `Kein gültiger Zeitpunkt: „${text}“`);
  }
}

export function tagInBerlin(zeit: Zeitpunkt): Kalendertag {
  return Temporal.Instant.from(zeit)
    .toZonedDateTimeISO(ZEITZONE)
    .toPlainDate()
    .toString() as Kalendertag;
}

/** Anzahl der Tage von „von“ bis „bis“, beide mitgezählt. 0, wenn „bis“ davor liegt. */
export function tageInklusive(von: Kalendertag, bis: Kalendertag): number {
  return Math.max(0, tageZwischen(von, bis) + 1);
}

export function tageZwischen(von: Kalendertag, bis: Kalendertag): number {
  return Temporal.PlainDate.from(von).until(bis, { largestUnit: 'day' }).days;
}

/** Fehlt der Tag im Zielmonat, gilt dessen letzter: 31. Januar plus 1 Monat ist der 28. Februar. */
export function plus(tag: Kalendertag, dauer: number, einheit: Einheit): Kalendertag {
  const spanne = { tage: { days: dauer }, monate: { months: dauer }, jahre: { years: dauer } }[einheit];
  return Temporal.PlainDate.from(tag).add(spanne).toString() as Kalendertag;
}
