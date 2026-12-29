import { plus, tageInklusive, type Einheit, type Kalendertag } from '../time/kalender.ts';
import { ganzzahl, pruefeCent, ungueltig } from './pruefen.ts';

export const LAUFZEITEINHEITEN = ['monate', 'jahre'] as const;
export type Laufzeiteinheit = (typeof LAUFZEITEINHEITEN)[number];

export interface VertragDaten {
  readonly von: Kalendertag;
  /** So lange bist du gebunden. Mit „automatisch“ verlängert es sich jeweils um dieselbe Zeit. */
  readonly dauer: number;
  readonly einheit: Laufzeiteinheit;
  /** So oft wird gezahlt, z. B. monatlich bei einem Jahr Bindung. */
  readonly zahlDauer: number;
  readonly zahlEinheit: Laufzeiteinheit;
  /** Je Zahlung */
  readonly betragCent: number;
  readonly automatisch: boolean;
  /** Dauer und Einheit gibt es nur zusammen und nur bei automatischer Verlängerung. */
  readonly fristDauer: number | null;
  readonly fristEinheit: Einheit | null;
  /** null erinnert nicht an Kündigung oder Ablauf. */
  readonly vorwarnTage: number | null;
}

export interface Vertrag extends VertragDaten {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
  /** Letzter Tag. null, solange es sich automatisch verlängert. */
  readonly bis: Kalendertag | null;
}

export interface PreisDaten {
  /** Bei „einmalig“ der erste Tag der Zahlung, sonst gilt der Preis ab der nächsten Zahlung. */
  readonly ab: Kalendertag;
  readonly betragCent: number;
  readonly einmalig: boolean;
}

export interface Preis extends PreisDaten {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
}

/** Alles, was einen wiederkehrenden Gegenstand ausmacht. Bei Einmaligem sind beide leer. */
export interface Laufend {
  readonly vertraege: readonly Vertrag[];
  readonly preise: readonly Preis[];
}
export const EINMALIG: Laufend = { vertraege: [], preise: [] };

export interface Zahlung {
  readonly von: Kalendertag;
  readonly bis: Kalendertag;
  readonly betragCent: number;
}

export interface VertragStand {
  /** Ende der laufenden Bindung oder, wenn beendet, der letzte Tag. */
  readonly laeuftBis: Kalendertag;
  readonly verlaengertSich: boolean;
  readonly gekuendigt: boolean;
  readonly abgelaufen: boolean;
  /** Nächster Tag, an dem Kündigen noch reicht, und das Ende, das dann gilt. */
  readonly kuendigenBis: Kalendertag | null;
  readonly kuendbarZum: Kalendertag | null;
}

export function pruefeVertrag(daten: VertragDaten): VertragDaten {
  const { von, dauer, einheit, zahlDauer, zahlEinheit, betragCent, automatisch, fristDauer, fristEinheit, vorwarnTage } = daten;
  ganzzahl(dauer, 1, 1_200, 'Laufzeit');
  ganzzahl(zahlDauer, 1, 1_200, 'Zahlung');
  const monate = (anzahl: number, e: Laufzeiteinheit) => (e === 'jahre' ? anzahl * 12 : anzahl);
  if (monate(dauer, einheit) > 1_200) ungueltig('Laufzeit ist zu lang');
  if (monate(zahlDauer, zahlEinheit) > monate(dauer, einheit)) {
    ungueltig('Der Zahlungsabstand ist länger als die Laufzeit');
  }
  pruefeCent(betragCent, 'Preis');
  if ((fristDauer === null) !== (fristEinheit === null)) ungueltig('Kündigungsfrist ist unvollständig');
  if (fristDauer !== null) {
    if (!automatisch) ungueltig('Eine Kündigungsfrist gibt es nur bei automatischer Verlängerung');
    ganzzahl(fristDauer, 1, 365, 'Kündigungsfrist');
  }
  if (vorwarnTage !== null) ganzzahl(vorwarnTage, 0, 365, 'Vorwarnung');
  return { von, dauer, einheit, zahlDauer, zahlEinheit, betragCent, automatisch, fristDauer, fristEinheit, vorwarnTage };
}

/** Immer vom ersten Tag aus gerechnet, damit der Stichtag am Monatsende nicht wandert. */
const beginnVon = (von: Kalendertag, dauer: number, einheit: Einheit, nummer: number) =>
  plus(von, dauer * nummer, einheit);
const endeVon = (von: Kalendertag, dauer: number, einheit: Einheit, nummer: number) =>
  plus(beginnVon(von, dauer, einheit, nummer + 1), -1, 'tage');

export const endeDerLaufzeit = (v: VertragDaten): Kalendertag => endeVon(v.von, v.dauer, v.einheit, 0);

export const nachBeginn = (vertraege: readonly Vertrag[]): Vertrag[] =>
  vertraege.toSorted((a, b) => a.von.localeCompare(b.von));

export const laeuftAm = (v: Vertrag, tag: Kalendertag): boolean =>
  v.von <= tag && (v.bis === null || tag <= v.bis);

function* zahlungenVon(v: Vertrag, preise: readonly Preis[]): Generator<Zahlung, void> {
  const eigene = preise.filter((p) => laeuftAm(v, p.ab)).toSorted((a, b) => a.ab.localeCompare(b.ab));
  for (let nummer = 0; ; nummer++) {
    const von = beginnVon(v.von, v.zahlDauer, v.zahlEinheit, nummer);
    if (v.bis !== null && von > v.bis) return;
    const ende = endeVon(v.von, v.zahlDauer, v.zahlEinheit, nummer);
    const preis =
      eigene.find((p) => p.einmalig && p.ab === von) ??
      eigene.findLast((p) => !p.einmalig && p.ab <= von) ??
      v;
    yield { von, bis: v.bis !== null && v.bis < ende ? v.bis : ende, betragCent: preis.betragCent };
  }
}

/** Alle begonnenen Zahlungen, älteste zuerst. Begonnen heißt: zählt voll. */
export function zahlungen({ vertraege, preise }: Laufend, heute: Kalendertag): Zahlung[] {
  const alle: Zahlung[] = [];
  for (const v of nachBeginn(vertraege)) {
    for (const zahlung of zahlungenVon(v, preise)) {
      if (zahlung.von > heute) break;
      alle.push(zahlung);
    }
  }
  return alle;
}

export function naechsteZahlung({ vertraege, preise }: Laufend, heute: Kalendertag): Zahlung | null {
  for (const v of nachBeginn(vertraege)) {
    if (v.bis !== null && v.bis <= heute) continue;
    for (const zahlung of zahlungenVon(v, preise)) if (zahlung.von > heute) return zahlung;
  }
  return null;
}

export const bezahlteTage = (alle: readonly Zahlung[]): number =>
  alle.reduce((summe, z) => summe + tageInklusive(z.von, z.bis), 0);

function letzterKuendigungstag(v: Vertrag, ende: Kalendertag): Kalendertag {
  return v.fristDauer === null || v.fristEinheit === null ? ende : plus(ende, -v.fristDauer, v.fristEinheit);
}

/** null bei Einmaligem. */
export function vertragStand(vertraege: readonly Vertrag[], heute: Kalendertag): VertragStand | null {
  const v = nachBeginn(vertraege).at(-1);
  if (!v) return null;
  if (v.bis !== null) {
    return {
      laeuftBis: v.bis,
      verlaengertSich: false,
      gekuendigt: v.automatisch,
      abgelaufen: v.bis < heute,
      kuendigenBis: null,
      kuendbarZum: null,
    };
  }
  let nummer = 0;
  const ende = () => endeVon(v.von, v.dauer, v.einheit, nummer);
  while (ende() < heute) nummer++;
  const laeuftBis = ende();
  while (letzterKuendigungstag(v, ende()) < heute) nummer++;
  return {
    laeuftBis,
    verlaengertSich: true,
    gekuendigt: false,
    abgelaufen: false,
    kuendigenBis: letzterKuendigungstag(v, ende()),
    kuendbarZum: ende(),
  };
}
