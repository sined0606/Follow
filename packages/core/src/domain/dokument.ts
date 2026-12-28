import type { Zeitpunkt } from '../time/kalender.ts';

/** Angaben zu einer Datei. Der Inhalt liegt außerhalb der Datenbank. */
export interface Dokument {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
  readonly dateiname: string;
  readonly dateityp: string;
  readonly groesse: number;
  readonly hochgeladenAm: Zeitpunkt;
}
