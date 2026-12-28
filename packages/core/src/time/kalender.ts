import { Temporal } from 'temporal-polyfill';
import { FachFehler } from '../domain/fehler.ts';

/** Kalendertag als YYYY-MM-DD. Lässt sich als Text vergleichen und sortieren. */
export type Kalendertag = string & { readonly __art: 'Kalendertag' };

/** Zeitpunkt in UTC auf die Millisekunde. Feste Länge, daher als Text vergleichbar. */
export type Zeitpunkt = string & { readonly __art: 'Zeitpunkt' };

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
  const abstand = Temporal.PlainDate.from(von).until(bis, { largestUnit: 'day' }).days;
  return Math.max(0, abstand + 1);
}
