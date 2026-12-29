import { besitztage, type Gegenstand } from '../domain/gegenstand.ts';
import { nutzungstage, type Nutzung } from '../domain/nutzung.ts';
import { bezahlteTage, EINMALIG, zahlungen, type Laufend } from '../domain/vertrag.ts';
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
  /** Bei Wiederkehrendem die Tage der begonnenen Zahlungen. */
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
  laufend: Laufend = EINMALIG,
): Kennzahlen {
  const wiederkehrend = laufend.vertraege.length > 0;
  const bezahlt = zahlungen(laufend, heute);
  // Bei Wiederkehrendem verteilt sich das Bezahlte auf den bezahlten Zeitraum, auch wenn er noch läuft.
  const tageBesitz = wiederkehrend ? bezahlteTage(bezahlt) : besitztage(gegenstand, heute);
  const anschaffung = wiederkehrend
    ? bezahlt.reduce((summe, z) => summe + z.betragCent, 0)
    : gegenstand.kaufpreisCent;
  const tageNutzung = nutzungstage(gegenstand, laufend.vertraege, nutzungen).length;
  const folgekosten = verlauf.reduce((summe, e) => summe + (e.betragCent ?? 0), 0);

  const kosten = (gesamtCent: number): Kosten => ({
    gesamtCent,
    proBesitztag: anteil(gesamtCent, tageBesitz),
    proNutzungstag: anteil(gesamtCent, tageNutzung),
  });

  return {
    besitztage: tageBesitz,
    nutzungstage: tageNutzung,
    einfach: kosten(anschaffung),
    echt: kosten(anschaffung + folgekosten - abzug(gegenstand)),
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
