import { tageInklusive, type Kalendertag } from '../time/kalender.ts';
import { laeuftAm, type Vertrag } from './vertrag.ts';
import { pflichttext, pruefeCent, pruefeNichtZukunft, ungueltig } from './pruefen.ts';

export const STATUS = [
  'aktiv',
  'verkauft',
  'ausgemustert',
  'kaputt',
  'verloren',
  'verschenkt',
] as const;
export type Status = (typeof STATUS)[number];

export interface GegenstandDaten {
  readonly name: string;
  readonly kategorie: string;
  readonly kaufpreisCent: number;
  readonly kaufdatum: Kalendertag;
  readonly restwertCent: number | null;
  readonly status: Status;
  /** Letzter Besitztag. Bei „aktiv“ immer null. */
  readonly enddatum: Kalendertag | null;
  /** Was du am Ende zurückbekommen hast: Verkaufspreis bei „verkauft“, Erstattung bei „kaputt“. */
  readonly verkaufspreisCent: number | null;
  readonly notiz: string;
}

export interface Gegenstand extends GegenstandDaten {
  readonly id: string;
  readonly userId: string;
}

export function pruefeGegenstand(daten: GegenstandDaten, heute: Kalendertag): GegenstandDaten {
  const { kaufpreisCent, kaufdatum, restwertCent, status, enddatum, verkaufspreisCent, notiz } = daten;
  const name = pflichttext(daten.name, 'Name');
  const kategorie = daten.kategorie.trim();

  pruefeCent(kaufpreisCent, 'Kaufpreis');
  if (restwertCent !== null) pruefeCent(restwertCent, 'Restwert');
  pruefeNichtZukunft(kaufdatum, heute, 'Kaufdatum');

  if (status === 'aktiv') {
    if (enddatum !== null) ungueltig('Ein aktiver Gegenstand hat kein Enddatum');
  } else {
    if (enddatum === null) ungueltig(`Enddatum fehlt für Status „${status}“`);
    if (enddatum < kaufdatum) ungueltig('Enddatum liegt vor dem Kaufdatum');
    pruefeNichtZukunft(enddatum, heute, 'Enddatum');
  }

  if (status === 'verkauft') {
    if (verkaufspreisCent === null) ungueltig('Verkaufspreis fehlt');
    pruefeCent(verkaufspreisCent, 'Verkaufspreis');
  } else if (status === 'kaputt') {
    if (verkaufspreisCent !== null) pruefeCent(verkaufspreisCent, 'Erstattung');
  } else if (verkaufspreisCent !== null) {
    ungueltig('Verkaufspreis gibt es nur bei Status „verkauft“');
  }

  return { name, kategorie, kaufpreisCent, kaufdatum, restwertCent, status, enddatum, verkaufspreisCent, notiz };
}

export function besitztage(gegenstand: GegenstandDaten, heute: Kalendertag): number {
  return tageInklusive(gegenstand.kaufdatum, gegenstand.enddatum ?? heute);
}

/** Wiederkehrendes zählt nur an Tagen, an denen ein Vertrag läuft. */
export function inBesitz(
  gegenstand: GegenstandDaten,
  vertraege: readonly Vertrag[],
  tag: Kalendertag,
): boolean {
  if (vertraege.length > 0) return vertraege.some((v) => laeuftAm(v, tag));
  return tag >= gegenstand.kaufdatum && (gegenstand.enddatum === null || tag <= gegenstand.enddatum);
}
