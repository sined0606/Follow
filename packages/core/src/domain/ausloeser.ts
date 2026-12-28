import type { Zeitpunkt } from '../time/kalender.ts';

export interface Ausloeser {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  /** Gelöschte Auslöser bleiben gespeichert, damit alte Nutzungen erhalten bleiben. */
  readonly archiviert: boolean;
}

/** Welcher Gegenstand durch einen Auslöser hochzählt, und in welchem Zeitraum. */
export interface Zuordnung {
  readonly id: string;
  readonly userId: string;
  readonly ausloeserId: string;
  readonly gegenstandId: string;
  readonly gueltigAb: Zeitpunkt;
  /** Ab diesem Zeitpunkt gilt die Zuordnung nicht mehr. */
  readonly gueltigBis: Zeitpunkt | null;
}

/** Übersetzt das Signal einer Quelle in einen Auslöser. */
export interface Verknuepfung {
  readonly id: string;
  readonly userId: string;
  readonly quelle: string;
  readonly signal: string;
  readonly ausloeserId: string;
}

/** Das liefert jeder Adapter. Mehr muss er über den Kern nicht wissen. */
export interface Meldung {
  readonly quelle: string;
  readonly externeId: string;
  readonly signal: string;
  readonly beginn: Zeitpunkt;
  readonly ende: Zeitpunkt | null;
  /** Unveränderte Daten der Quelle, als JSON darstellbar. */
  readonly rohdaten: unknown;
}

/** Gespeicherte Meldung. Wird nie geändert. */
export interface Ausloesung extends Meldung {
  readonly id: string;
  readonly userId: string;
}
