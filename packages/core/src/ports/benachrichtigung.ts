import type { Fristart, Fristzustand } from '../domain/frist.ts';
import type { Kalendertag } from '../time/kalender.ts';

/** Bei Verträgen: „kuendigen“ nennt den letzten Kündigungstag, „ablauf“ den letzten Tag. */
export const HINWEISARTEN = ['alter', 'wartung', 'kuendigen', 'ablauf'] as const satisfies readonly (Fristart | 'kuendigen' | 'ablauf')[];
export type Hinweisart = (typeof HINWEISARTEN)[number];

/** Etwas ist fällig oder bald fällig. */
export interface Hinweis {
  /**
   * Bleibt gleich, solange es um dieselbe Fälligkeit geht, auch von „bald“ zu „faellig“.
   * Wer Hinweise verschickt, erkennt daran, was schon raus ist.
   */
  readonly kennung: string;
  readonly gegenstandId: string;
  readonly gegenstandName: string;
  readonly titel: string;
  readonly art: Hinweisart;
  readonly zustand: Exclude<Fristzustand, 'ok'>;
  readonly faelligAm: Kalendertag | null;
  /** null, wenn Nutzungen keine Rolle spielen. */
  readonly nochNutzungen: number | null;
}

/** Vorbereitet für E-Mail und Push. Noch gibt es keinen Adapter dafür. */
export interface Benachrichtigungskanal {
  sende(userId: string, hinweise: readonly Hinweis[]): Promise<void>;
}
