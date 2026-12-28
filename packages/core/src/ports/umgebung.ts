import type { Zeitpunkt } from '../time/kalender.ts';
import type { Speicher } from './speicher.ts';

export interface Uhr {
  jetzt(): Zeitpunkt;
}

export interface IdErzeuger {
  neu(): string;
}

export interface Umgebung {
  readonly speicher: Speicher;
  readonly uhr: Uhr;
  readonly ids: IdErzeuger;
}
