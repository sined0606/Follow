import type { Kalendertag } from '../time/kalender.ts';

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
