import type { Kalendertag } from '../time/kalender.ts';

export interface Ausleihe {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
  readonly anWen: string;
  readonly von: Kalendertag;
  /** null, solange der Gegenstand noch verliehen ist. */
  readonly zurueckAm: Kalendertag | null;
}
