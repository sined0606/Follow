import { plus, tageZwischen, type Einheit, type Kalendertag } from '../time/kalender.ts';
import { pflichttext, pruefeNichtZukunft, ungueltig } from './pruefen.ts';

/** „alter“ läuft einmal ab, „wartung“ beginnt nach jedem Erledigen neu. */
export const FRISTARTEN = ['alter', 'wartung'] as const;
export type Fristart = (typeof FRISTARTEN)[number];

export interface FristDaten {
  readonly titel: string;
  readonly art: Fristart;
  /** Dauer und Einheit gibt es nur zusammen. */
  readonly dauer: number | null;
  readonly einheit: Einheit | null;
  /** Fällig nach so vielen Nutzungstagen. Mit Dauer gilt, was zuerst erreicht ist. */
  readonly nutzungen: number | null;
  /** Bei „alter“ z. B. das Herstellungsdatum, darf also vor dem Kauf liegen. */
  readonly zaehltAb: Kalendertag;
  readonly zuletztErledigt: Kalendertag | null;
  readonly vorwarnTage: number;
}

export interface Frist extends FristDaten {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
}

export type Fristzustand = 'ok' | 'bald' | 'faellig';

export interface FristStand {
  readonly zustand: Fristzustand;
  /** null, wenn nur Nutzungen zählen und noch welche übrig sind. */
  readonly faelligAm: Kalendertag | null;
  /** Nutzungstage im laufenden Intervall. */
  readonly nutzungen: number;
}

const HOECHSTDAUER: Record<Einheit, number> = { tage: 36_500, monate: 1_200, jahre: 100 };

const ganzzahl = (wert: number, von: number, bis: number, feld: string): void => {
  if (!Number.isInteger(wert) || wert < von || wert > bis) {
    ungueltig(`${feld} muss eine ganze Zahl von ${String(von)} bis ${String(bis)} sein`);
  }
};

export function pruefeFrist(daten: FristDaten, heute: Kalendertag): FristDaten {
  const { art, dauer, einheit, nutzungen, zaehltAb, zuletztErledigt, vorwarnTage } = daten;
  const titel = pflichttext(daten.titel, 'Titel');

  if (dauer === null && einheit === null && nutzungen === null) ungueltig('Intervall fehlt');
  if (dauer !== null) {
    if (einheit === null) ungueltig('Einheit fehlt');
    ganzzahl(dauer, 1, HOECHSTDAUER[einheit], 'Dauer');
  } else if (einheit !== null) {
    ungueltig('Dauer fehlt');
  }
  if (nutzungen !== null) ganzzahl(nutzungen, 1, 100_000, 'Nutzungen');
  ganzzahl(vorwarnTage, 0, 3_650, 'Vorwarnung');
  pruefeNichtZukunft(zaehltAb, heute, 'Start');

  if (zuletztErledigt !== null) {
    if (art === 'alter') ungueltig('Was zu alt ist, lässt sich nicht als „Erledigt“ eintragen');
    pruefeNichtZukunft(zuletztErledigt, heute, 'Erledigt');
    if (zuletztErledigt < zaehltAb) ungueltig('Erledigt liegt vor dem Start');
  }
  return { titel, art, dauer, einheit, nutzungen, zaehltAb, zuletztErledigt, vorwarnTage };
}

/** „tage“ sind die gezählten Nutzungstage des Gegenstands, jeder einmal, Reihenfolge egal. */
export function fristStand(
  frist: Frist,
  tage: readonly Kalendertag[],
  heute: Kalendertag,
): FristStand {
  const { zaehltAb, zuletztErledigt, dauer, einheit, nutzungen: grenze } = frist;
  const beginn = zuletztErledigt ?? zaehltAb;
  const benutzt = tage
    .filter((t) => (zuletztErledigt === null ? t >= beginn : t > beginn))
    .toSorted();

  const nachZeit = dauer !== null && einheit !== null ? plus(beginn, dauer, einheit) : null;
  const nachNutzung = grenze === null ? null : (benutzt[grenze - 1] ?? null);
  const faelligAm =
    nachZeit !== null && nachNutzung !== null
      ? nachZeit < nachNutzung
        ? nachZeit
        : nachNutzung
      : (nachZeit ?? nachNutzung);

  const zustand = (): Fristzustand => {
    if (faelligAm !== null && faelligAm <= heute) return 'faellig';
    // Die letzten 10 Prozent der Nutzungen
    if (grenze !== null && benutzt.length * 10 >= grenze * 9) return 'bald';
    if (nachZeit !== null && heute >= vorwarnungAb(beginn, nachZeit, frist.vorwarnTage)) return 'bald';
    return 'ok';
  };
  return { zustand: zustand(), faelligAm, nutzungen: benutzt.length };
}

/** Höchstens das halbe Intervall vorher, sonst stünde Kurzes immer auf „bald“. */
function vorwarnungAb(beginn: Kalendertag, ende: Kalendertag, vorwarnTage: number): Kalendertag {
  const halb = Math.floor(tageZwischen(beginn, ende) / 2);
  return plus(ende, -Math.min(vorwarnTage, halb), 'tage');
}
