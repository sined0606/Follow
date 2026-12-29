import { kennzahlen, type Kennzahlen } from '../costs/kennzahlen.ts';
import type { Ausleihe } from '../domain/ausleihe.ts';
import type { Dokument } from '../domain/dokument.ts';
import { pruefeGegenstand, type Gegenstand, type GegenstandDaten } from '../domain/gegenstand.ts';
import type { Nutzung } from '../domain/nutzung.ts';
import type { Verlaufseintrag } from '../domain/verlauf.ts';
import type { Repositories } from '../ports/speicher.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { werteAlleAus } from '../triggers/auswertung.ts';
import type { Kalendertag } from '../time/kalender.ts';
import { mitStand, type FristMitStand } from './fristen.ts';
import { gefunden, heuteInBerlin } from './gemeinsam.ts';

export interface GegenstandUebersicht {
  readonly gegenstand: Gegenstand;
  readonly kennzahlen: Kennzahlen;
  /** Name der Person, solange der Gegenstand verliehen ist. */
  readonly verliehenAn: string | null;
}

export interface GegenstandDetails extends GegenstandUebersicht {
  /** Neueste zuerst, ohne entfernte. */
  readonly nutzungen: Nutzung[];
  readonly verlauf: Verlaufseintrag[];
  readonly fristen: FristMitStand[];
  readonly ausleihen: Ausleihe[];
  readonly dokumente: Dokument[];
}

const neuesteZuerst = <T>(liste: T[], datum: (eintrag: T) => string): T[] =>
  liste.toSorted((a, b) => datum(b).localeCompare(datum(a)));

async function ladeDetails(
  r: Repositories,
  gegenstand: Gegenstand,
  heute: Kalendertag,
): Promise<GegenstandDetails> {
  const { id, userId } = gegenstand;
  const nutzungen = await r.nutzungen.fuerGegenstand(userId, id);
  const verlauf = await r.verlauf.fuerGegenstand(userId, id);
  const ausleihen = await r.ausleihen.fuerGegenstand(userId, id);
  return {
    gegenstand,
    kennzahlen: kennzahlen(gegenstand, verlauf, nutzungen, heute),
    verliehenAn: ausleihen.find((a) => a.zurueckAm === null)?.anWen ?? null,
    nutzungen: neuesteZuerst(nutzungen.filter((n) => !n.entfernt), (n) => n.datum),
    verlauf: neuesteZuerst(verlauf, (e) => e.datum),
    fristen: (await r.fristen.fuerGegenstand(userId, id)).map((f) => mitStand(gegenstand, f, nutzungen, heute)),
    ausleihen: neuesteZuerst(ausleihen, (a) => a.von),
    dokumente: neuesteZuerst(await r.dokumente.fuerGegenstand(userId, id), (d) => d.hochgeladenAm),
  };
}

export function gegenstaende({ speicher, dateien, uhr, ids }: Umgebung) {
  return {
    anlegen(userId: string, daten: GegenstandDaten): Promise<Gegenstand> {
      return speicher.transaktion(async (r) => {
        const gegenstand = { id: ids.neu(), userId, ...pruefeGegenstand(daten, heuteInBerlin(uhr)) };
        await r.gegenstaende.speichere(userId, gegenstand);
        return gegenstand;
      });
    },

    aendern(userId: string, id: string, daten: GegenstandDaten): Promise<Gegenstand> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.gegenstaende.finde(userId, id), 'Gegenstand');
        const gegenstand = { id, userId, ...pruefeGegenstand(daten, heuteInBerlin(uhr)) };
        await r.gegenstaende.speichere(userId, gegenstand);
        await werteAlleAus(r, ids, userId);
        return gegenstand;
      });
    },

    async loeschen(userId: string, id: string): Promise<void> {
      const dokumente = await speicher.transaktion(async (r) => {
        await gefunden(r.gegenstaende.finde(userId, id), 'Gegenstand');
        const betroffen = await r.dokumente.fuerGegenstand(userId, id);
        await r.gegenstaende.loesche(userId, id);
        return betroffen;
      });
      for (const dokument of dokumente) await dateien.loesche(userId, dokument.id);
    },

    uebersicht(userId: string): Promise<GegenstandUebersicht[]> {
      return speicher.transaktion(async (r) => {
        const heute = heuteInBerlin(uhr);
        const liste: GegenstandUebersicht[] = [];
        for (const g of await r.gegenstaende.liste(userId)) {
          const { gegenstand, kennzahlen, verliehenAn } = await ladeDetails(r, g, heute);
          liste.push({ gegenstand, kennzahlen, verliehenAn });
        }
        return liste;
      });
    },

    details(userId: string, id: string): Promise<GegenstandDetails> {
      return speicher.transaktion(async (r) =>
        ladeDetails(
          r,
          await gefunden(r.gegenstaende.finde(userId, id), 'Gegenstand'),
          heuteInBerlin(uhr),
        ),
      );
    },
  };
}
