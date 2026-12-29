import type { Ausleihe } from '../domain/ausleihe.ts';
import type { Ausloeser, Ausloesung, Verknuepfung, Zuordnung } from '../domain/ausloeser.ts';
import type { Benachrichtigung } from '../domain/benachrichtigung.ts';
import type { Dokument } from '../domain/dokument.ts';
import type { Frist } from '../domain/frist.ts';
import type { Gegenstand } from '../domain/gegenstand.ts';
import type { Nutzung } from '../domain/nutzung.ts';
import type { Preis, Vertrag } from '../domain/vertrag.ts';
import type { Verlaufseintrag } from '../domain/verlauf.ts';

/*
 * Jede Methode verlangt die userId. Fremde Datensätze verhalten sich beim Lesen
 * und Löschen, als gäbe es sie nicht. Beim Schreiben führen sie zu einem Fehler.
 */

export interface Ablage<T> {
  finde(userId: string, id: string): Promise<T | null>;
  /** Legt an oder ersetzt. */
  speichere(userId: string, datensatz: T): Promise<void>;
  loesche(userId: string, id: string): Promise<void>;
}

export interface AblageJeGegenstand<T> extends Ablage<T> {
  fuerGegenstand(userId: string, gegenstandId: string): Promise<T[]>;
}

export interface Repositories {
  /** Löschen entfernt auch alles, was am Gegenstand hängt. */
  readonly gegenstaende: Ablage<Gegenstand> & { liste(userId: string): Promise<Gegenstand[]> };
  readonly verlauf: AblageJeGegenstand<Verlaufseintrag>;
  readonly dokumente: AblageJeGegenstand<Dokument>;
  /** Leer bei Einmaligem. */
  readonly vertraege: AblageJeGegenstand<Vertrag>;
  /** Eindeutig: Gegenstand + Tag + einmalig. */
  readonly preise: AblageJeGegenstand<Preis>;
  readonly fristen: AblageJeGegenstand<Frist>;
  /** Höchstens eine offene Ausleihe je Gegenstand. */
  readonly ausleihen: AblageJeGegenstand<Ausleihe>;
  /** Eindeutig: Auslösung + Zuordnung, bei Hand-Nutzungen Gegenstand + Tag. */
  readonly nutzungen: AblageJeGegenstand<Nutzung> & {
    fuerAusloesung(userId: string, ausloesungId: string): Promise<Nutzung[]>;
  };
  /** Ohne Löschen. Eindeutig: Kennung + Zustand. */
  readonly benachrichtigungen: Omit<Ablage<Benachrichtigung>, 'loesche'> & {
    liste(userId: string): Promise<Benachrichtigung[]>;
  };
  readonly ausloeser: Omit<Ablage<Ausloeser>, 'loesche'> & {
    liste(userId: string): Promise<Ausloeser[]>;
  };
  readonly zuordnungen: Omit<Ablage<Zuordnung>, 'loesche'> & {
    fuerAusloeser(userId: string, ausloeserId: string): Promise<Zuordnung[]>;
  };
  /** Eindeutig: Quelle + Signal. */
  readonly verknuepfungen: {
    finde(userId: string, quelle: string, signal: string): Promise<Verknuepfung | null>;
    speichere(userId: string, datensatz: Verknuepfung): Promise<void>;
  };
  /** Nur anlegen und lesen. Eindeutig: Quelle + externe ID. */
  readonly ausloesungen: {
    anlegen(userId: string, datensatz: Ausloesung): Promise<void>;
    finde(userId: string, id: string): Promise<Ausloesung | null>;
    findeExtern(userId: string, quelle: string, externeId: string): Promise<Ausloesung | null>;
    liste(userId: string): Promise<Ausloesung[]>;
  };
}

export interface Speicher {
  /** Alles oder nichts: Wirft die Arbeit einen Fehler, bleibt keine Änderung. */
  transaktion<T>(arbeit: (r: Repositories) => Promise<T>): Promise<T>;
}
