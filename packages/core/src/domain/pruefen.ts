import type { Kalendertag } from '../time/kalender.ts';
import { FachFehler } from './fehler.ts';

export function ungueltig(nachricht: string): never {
  throw new FachFehler('ungueltig', nachricht);
}

export function pflichttext(text: string, feld: string): string {
  const sauber = text.trim();
  return sauber === '' ? ungueltig(`${feld} fehlt`) : sauber;
}

export function pruefeCent(cent: number, feld: string): void {
  if (!Number.isSafeInteger(cent) || cent < 0) {
    ungueltig(`${feld} muss in ganzen Cent und darf nicht negativ sein`);
  }
}

export function pruefeNichtZukunft(datum: Kalendertag, heute: Kalendertag, feld: string): void {
  if (datum > heute) ungueltig(`${feld} liegt in der Zukunft`);
}

export function ganzzahl(wert: number, von: number, bis: number, feld: string): void {
  if (!Number.isInteger(wert) || wert < von || wert > bis) {
    ungueltig(`${feld} muss eine ganze Zahl von ${String(von)} bis ${String(bis)} sein`);
  }
}
