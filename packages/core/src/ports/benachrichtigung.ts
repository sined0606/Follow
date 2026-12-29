import type { Fristart, Fristzustand } from '../domain/frist.ts';
import type { Kalendertag } from '../time/kalender.ts';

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
  readonly art: Fristart;
  readonly zustand: Exclude<Fristzustand, 'ok'>;
  readonly faelligAm: Kalendertag | null;
  /** null, wenn Nutzungen keine Rolle spielen. */
  readonly nochNutzungen: number | null;
}

/** Vorbereitet für E-Mail und Push. Noch gibt es keinen Adapter dafür. */
export interface Benachrichtigungskanal {
  sende(userId: string, hinweise: readonly Hinweis[]): Promise<void>;
}
