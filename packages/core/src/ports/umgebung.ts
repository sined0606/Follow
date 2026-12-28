import type { Zeitpunkt } from '../time/kalender.ts';
import type { Dateispeicher } from './dateien.ts';
import type { Speicher } from './speicher.ts';

export interface Uhr {
  jetzt(): Zeitpunkt;
}

export interface IdErzeuger {
  neu(): string;
}

export interface Umgebung {
  readonly speicher: Speicher;
  readonly dateien: Dateispeicher;
  readonly uhr: Uhr;
  readonly ids: IdErzeuger;
}
