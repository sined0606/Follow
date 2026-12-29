import type {
  Ausleihe,
  Ausloeser,
  Ausloesung,
  Benachrichtigung,
  Dokument,
  Frist,
  Gegenstand,
  Nutzung,
  Preis,
  Repositories,
  Verknuepfung,
  Verlaufseintrag,
  Vertrag,
  Zuordnung,
} from '@follow/core';
import type { Kysely } from 'kysely';
import { unveraendert, zugriff, type Abbildung } from './abfragen.ts';

const ausloeser: Abbildung<Ausloeser> = {
  tabelle: 'ausloeser',
  zuZeile: (a) => ({ ...a, archiviert: Number(a.archiviert) }),
  vonZeile: (z) => ({ ...(z as unknown as Ausloeser), archiviert: z.archiviert === 1 }),
};

const nutzungen: Abbildung<Nutzung> = {
  tabelle: 'nutzungen',
  zuZeile: (n) => ({ ...n, korrigiert: Number(n.korrigiert), entfernt: Number(n.entfernt) }),
  vonZeile: (z) => ({
    ...(z as unknown as Nutzung),
    korrigiert: z.korrigiert === 1,
    entfernt: z.entfernt === 1,
  }),
};

const vertraege: Abbildung<Vertrag> = {
  tabelle: 'vertraege',
  zuZeile: (v) => ({ ...v, automatisch: Number(v.automatisch) }),
  vonZeile: (z) => ({ ...(z as unknown as Vertrag), automatisch: z.automatisch === 1 }),
};

const preise: Abbildung<Preis> = {
  tabelle: 'preise',
  zuZeile: (p) => ({ ...p, einmalig: Number(p.einmalig) }),
  vonZeile: (z) => ({ ...(z as unknown as Preis), einmalig: z.einmalig === 1 }),
};

const ausloesungen: Abbildung<Ausloesung> = {
  tabelle: 'ausloesungen',
  zuZeile: (a) => ({ ...a, rohdaten: JSON.stringify(a.rohdaten ?? null) }),
  vonZeile: (z) => ({
    ...(z as unknown as Ausloesung),
    rohdaten: JSON.parse(String(z.rohdaten)) as unknown,
  }),
};

export function repositories(db: Kysely<unknown>): Repositories {
  const ablage = <T extends { id: string; userId: string }>(abbildung: Abbildung<T>) => {
    const z = zugriff(db, abbildung);
    return {
      ...z,
      finde: (userId: string, id: string) => z.erste(userId, ['id', id]),
      liste: (userId: string) => z.suche(userId),
    };
  };
  const jeGegenstand = <T extends { id: string; userId: string; gegenstandId: string }>(
    abbildung: Abbildung<T>,
  ) => {
    const a = ablage(abbildung);
    return {
      ...a,
      fuerGegenstand: (userId: string, gegenstandId: string) =>
        a.suche(userId, ['gegenstandId', gegenstandId]),
    };
  };

  const nutzung = jeGegenstand(nutzungen);
  const zuordnung = ablage(unveraendert<Zuordnung>('zuordnungen'));
  const verknuepfung = ablage(unveraendert<Verknuepfung>('verknuepfungen'));
  const ausloesung = ablage(ausloesungen);

  return {
    gegenstaende: ablage(unveraendert<Gegenstand>('gegenstaende')),
    verlauf: jeGegenstand(unveraendert<Verlaufseintrag>('verlauf')),
    dokumente: jeGegenstand(unveraendert<Dokument>('dokumente')),
    vertraege: jeGegenstand(vertraege),
    preise: jeGegenstand(preise),
    fristen: jeGegenstand(unveraendert<Frist>('fristen')),
    ausleihen: jeGegenstand(unveraendert<Ausleihe>('ausleihen')),
    nutzungen: {
      ...nutzung,
      fuerAusloesung: (userId, ausloesungId) => nutzung.suche(userId, ['ausloesungId', ausloesungId]),
    },
    benachrichtigungen: ablage(unveraendert<Benachrichtigung>('benachrichtigungen')),
    ausloeser: ablage(ausloeser),
    zuordnungen: {
      ...zuordnung,
      fuerAusloeser: (userId, ausloeserId) => zuordnung.suche(userId, ['ausloeserId', ausloeserId]),
    },
    verknuepfungen: {
      finde: (userId, quelle, signal) =>
        verknuepfung.erste(userId, ['quelle', quelle], ['signal', signal]),
      speichere: verknuepfung.speichere,
    },
    ausloesungen: {
      anlegen: ausloesung.anlegen,
      finde: ausloesung.finde,
      findeExtern: (userId, quelle, externeId) =>
        ausloesung.erste(userId, ['quelle', quelle], ['externeId', externeId]),
      liste: ausloesung.liste,
    },
  };
}
