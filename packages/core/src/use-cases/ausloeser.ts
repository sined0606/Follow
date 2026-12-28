import type { Ausloeser, Ausloesung, Meldung, Verknuepfung } from '../domain/ausloeser.ts';
import { FachFehler } from '../domain/fehler.ts';
import type { Nutzung } from '../domain/nutzung.ts';
import { pflichttext, pruefeNichtZukunft, ungueltig } from '../domain/pruefen.ts';
import type { Repositories } from '../ports/speicher.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { tagInBerlin } from '../time/kalender.ts';
import { geltendeZuordnungen, werteAlleAus, werteAus } from '../triggers/auswertung.ts';
import { gefunden, heuteInBerlin } from './gemeinsam.ts';

/** Quelle für den Knopf in der App. Das Signal ist die ID des Auslösers. */
export const QUELLE_APP = 'app';

export interface AusloeserMitGegenstaenden {
  readonly ausloeser: Ausloeser;
  readonly gegenstandIds: string[];
}

export interface AufgenommeneMeldung {
  readonly ausloesung: Ausloesung;
  readonly nutzungen: Nutzung[];
  /** false, wenn dieselbe Meldung schon da war. */
  readonly neu: boolean;
}

function pruefeMeldung(meldung: Meldung): Meldung {
  const { beginn, ende, rohdaten } = meldung;
  if (ende !== null && ende < beginn) ungueltig('Ende liegt vor dem Beginn');
  return {
    quelle: pflichttext(meldung.quelle, 'Quelle'),
    externeId: pflichttext(meldung.externeId, 'Externe ID'),
    signal: pflichttext(meldung.signal, 'Signal'),
    beginn,
    ende,
    rohdaten,
  };
}

async function aktiver(r: Repositories, userId: string, id: string): Promise<Ausloeser> {
  const ausloeser = await r.ausloeser.finde(userId, id);
  return gefunden(Promise.resolve(ausloeser?.archiviert ? null : ausloeser), 'Auslöser');
}

async function offeneZuordnungen(r: Repositories, userId: string, ausloeserId: string) {
  const alle = await r.zuordnungen.fuerAusloeser(userId, ausloeserId);
  return alle.filter((z) => z.gueltigBis === null);
}

export function ausloeser({ speicher, uhr, ids }: Umgebung) {
  /** Beendet weggefallene und beginnt neue Zuordnungen. Frühere Auslösungen bleiben, wie sie sind. */
  async function setzeZuordnungen(
    r: Repositories,
    userId: string,
    ausloeserId: string,
    gegenstandIds: ReadonlySet<string>,
  ): Promise<void> {
    const jetzt = uhr.jetzt();
    const offen = await offeneZuordnungen(r, userId, ausloeserId);
    for (const zuordnung of offen) {
      if (!gegenstandIds.has(zuordnung.gegenstandId)) {
        await r.zuordnungen.speichere(userId, { ...zuordnung, gueltigBis: jetzt });
      }
    }
    for (const gegenstandId of gegenstandIds) {
      await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
      if (offen.some((z) => z.gegenstandId === gegenstandId)) continue;
      await r.zuordnungen.speichere(userId, {
        id: ids.neu(),
        userId,
        ausloeserId,
        gegenstandId,
        gueltigAb: jetzt,
        gueltigBis: null,
      });
    }
  }

  return {
    anlegen(userId: string, name: string): Promise<Ausloeser> {
      return speicher.transaktion(async (r) => {
        const neu = { id: ids.neu(), userId, name: pflichttext(name, 'Name'), archiviert: false };
        await r.ausloeser.speichere(userId, neu);
        await r.verknuepfungen.speichere(userId, {
          id: ids.neu(),
          userId,
          quelle: QUELLE_APP,
          signal: neu.id,
          ausloeserId: neu.id,
        });
        return neu;
      });
    },

    umbenennen(userId: string, id: string, name: string): Promise<Ausloeser> {
      return speicher.transaktion(async (r) => {
        const geaendert = { ...(await aktiver(r, userId, id)), name: pflichttext(name, 'Name') };
        await r.ausloeser.speichere(userId, geaendert);
        return geaendert;
      });
    },

    /** Zählt ab jetzt nichts mehr. Bisherige Nutzungen bleiben erhalten. */
    loeschen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        const alt = await aktiver(r, userId, id);
        await setzeZuordnungen(r, userId, id, new Set());
        await r.ausloeser.speichere(userId, { ...alt, archiviert: true });
      });
    },

    liste(userId: string): Promise<AusloeserMitGegenstaenden[]> {
      return speicher.transaktion(async (r) => {
        const liste: AusloeserMitGegenstaenden[] = [];
        for (const a of await r.ausloeser.liste(userId)) {
          if (a.archiviert) continue;
          const offen = await offeneZuordnungen(r, userId, a.id);
          liste.push({ ausloeser: a, gegenstandIds: offen.map((z) => z.gegenstandId) });
        }
        return liste;
      });
    },

    /** Legt fest, welche Gegenstände ab jetzt hochzählen. */
    zuordnen(userId: string, id: string, gegenstandIds: readonly string[]): Promise<void> {
      return speicher.transaktion(async (r) => {
        await aktiver(r, userId, id);
        await setzeZuordnungen(r, userId, id, new Set(gegenstandIds));
      });
    },

    /** Verbindet das Signal einer Quelle mit einem Auslöser. */
    verknuepfen(userId: string, id: string, quelle: string, signal: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        await aktiver(r, userId, id);
        const neu: Verknuepfung = {
          id: ids.neu(),
          userId,
          quelle: pflichttext(quelle, 'Quelle'),
          signal: pflichttext(signal, 'Signal'),
          ausloeserId: id,
        };
        const vorhanden = await r.verknuepfungen.finde(userId, neu.quelle, neu.signal);
        if (vorhanden?.ausloeserId === id) return;
        if (vorhanden) {
          throw new FachFehler('konflikt', 'Signal gehört schon zu einem anderen Auslöser');
        }
        await r.verknuepfungen.speichere(userId, neu);
        await werteAlleAus(r, ids, userId);
      });
    },

    /** Einziger Eingang für alle Adapter. Dieselbe Meldung zählt nur einmal. */
    aufnehmen(userId: string, meldung: Meldung): Promise<AufgenommeneMeldung> {
      return speicher.transaktion(async (r) => {
        const geprueft = pruefeMeldung(meldung);
        const vorhanden = await r.ausloesungen.findeExtern(userId, geprueft.quelle, geprueft.externeId);
        let ausloesung = vorhanden;
        if (!ausloesung) {
          pruefeNichtZukunft(tagInBerlin(geprueft.beginn), heuteInBerlin(uhr), 'Beginn');
          ausloesung = { id: ids.neu(), userId, ...geprueft };
          await r.ausloesungen.anlegen(userId, ausloesung);
          await werteAus(r, ids, userId, ausloesung);
        }
        const alle = await r.nutzungen.fuerAusloesung(userId, ausloesung.id);
        return { ausloesung, nutzungen: alle.filter((n) => !n.entfernt), neu: !vorhanden };
      });
    },

    /** Nimmt alle Nutzungen einer Auslösung zurück, auch dauerhaft gegen Neuberechnen. */
    rueckgaengig(userId: string, ausloesungId: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        const ausloesung = await gefunden(r.ausloesungen.finde(userId, ausloesungId), 'Auslösung');
        const vorhanden = await r.nutzungen.fuerAusloesung(userId, ausloesungId);
        for (const nutzung of vorhanden) {
          await r.nutzungen.speichere(userId, { ...nutzung, korrigiert: true, entfernt: true });
        }
        // Auch für Gegenstände ohne Nutzung (z. B. verliehen), sonst kämen sie später dazu.
        for (const zuordnung of await geltendeZuordnungen(r, userId, ausloesung)) {
          if (vorhanden.some((n) => n.zuordnungId === zuordnung.id)) continue;
          await r.nutzungen.speichere(userId, {
            id: ids.neu(),
            userId,
            gegenstandId: zuordnung.gegenstandId,
            datum: tagInBerlin(ausloesung.beginn),
            herkunft: 'ausloesung',
            ausloesungId,
            zuordnungId: zuordnung.id,
            korrigiert: true,
            entfernt: true,
          });
        }
      });
    },

    neuBerechnen(userId: string): Promise<void> {
      return speicher.transaktion((r) => werteAlleAus(r, ids, userId));
    },
  };
}
