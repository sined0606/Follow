import type { Kalendertag } from '../time/kalender.ts';
import { inBesitz, type Gegenstand } from './gegenstand.ts';
import type { Vertrag } from './vertrag.ts';

export type Herkunft = 'ausloesung' | 'hand';

export interface Nutzung {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
  readonly datum: Kalendertag;
  readonly herkunft: Herkunft;
  /** Nur bei Herkunft „ausloesung“ gesetzt. */
  readonly ausloesungId: string | null;
  readonly zuordnungId: string | null;
  /** Von Hand umgebucht oder entfernt: bleibt beim Neuberechnen erhalten. */
  readonly korrigiert: boolean;
  /** Zählt nicht, verhindert aber, dass die Nutzung neu entsteht. */
  readonly entfernt: boolean;
}

/** Die Tage, die zählen: jeder nur einmal, ohne Entferntes und nur aus der Besitzzeit. */
export function nutzungstage(
  gegenstand: Gegenstand,
  vertraege: readonly Vertrag[],
  nutzungen: readonly Nutzung[],
): Kalendertag[] {
  const gezaehlt = nutzungen.filter((n) => !n.entfernt && inBesitz(gegenstand, vertraege, n.datum));
  return [...new Set(gezaehlt.map((n) => n.datum))];
}
