import { besitztage, inBesitz, type Gegenstand } from '../domain/gegenstand.ts';
import type { Nutzung } from '../domain/nutzung.ts';
import type { Verlaufseintrag } from '../domain/verlauf.ts';
import type { Kalendertag } from '../time/kalender.ts';

/** Ungeteilter Wert. Geteilt und gerundet wird erst für Sortierung und Anzeige. */
export interface Anteil {
  readonly cent: number;
  readonly tage: number;
}

export interface Kosten {
  /** Negativ, wenn der Verkauf mehr eingebracht hat als alles gekostet hat. */
  readonly gesamtCent: number;
  readonly proBesitztag: Anteil | null;
  /** null bedeutet „noch nicht genutzt“. */
  readonly proNutzungstag: Anteil | null;
}

export interface Kennzahlen {
  readonly besitztage: number;
  readonly nutzungstage: number;
  readonly einfach: Kosten;
  readonly echt: Kosten;
}

export function kennzahlen(
  gegenstand: Gegenstand,
  verlauf: readonly Verlaufseintrag[],
  nutzungen: readonly Nutzung[],
  heute: Kalendertag,
): Kennzahlen {
  const tageBesitz = besitztage(gegenstand, heute);
  const tageNutzung = new Set(
    nutzungen.filter((n) => !n.entfernt && inBesitz(gegenstand, n.datum)).map((n) => n.datum),
  ).size;
  const folgekosten = verlauf.reduce((summe, e) => summe + (e.betragCent ?? 0), 0);

  const kosten = (gesamtCent: number): Kosten => ({
    gesamtCent,
    proBesitztag: anteil(gesamtCent, tageBesitz),
    proNutzungstag: anteil(gesamtCent, tageNutzung),
  });

  return {
    besitztage: tageBesitz,
    nutzungstage: tageNutzung,
    einfach: kosten(gegenstand.kaufpreisCent),
    echt: kosten(gegenstand.kaufpreisCent + folgekosten - abzug(gegenstand)),
  };
}

function anteil(cent: number, tage: number): Anteil | null {
  return tage === 0 ? null : { cent, tage };
}

function abzug(gegenstand: Gegenstand): number {
  switch (gegenstand.status) {
    case 'aktiv':
      return gegenstand.restwertCent ?? 0;
    case 'verkauft':
    case 'kaputt':
      return gegenstand.verkaufspreisCent ?? 0;
    default:
      return 0;
  }
}
