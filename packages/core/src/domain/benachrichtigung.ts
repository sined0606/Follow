import type { Hinweis } from '../ports/benachrichtigung.ts';
import type { Zeitpunkt } from '../time/kalender.ts';

/**
 * Ein Hinweis, wie er beim ersten Auftauchen aussah. Bleibt für immer stehen,
 * auch wenn die Warnung erledigt oder der Gegenstand gelöscht ist.
 */
export interface Benachrichtigung extends Omit<Hinweis, 'gegenstandId'> {
  readonly id: string;
  readonly userId: string;
  /** Beim Lesen null, wenn es den Gegenstand nicht mehr gibt. */
  readonly gegenstandId: string | null;
  readonly entstandenAm: Zeitpunkt;
  readonly gelesenAm: Zeitpunkt | null;
}
