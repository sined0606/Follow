import { FachFehler } from '../domain/fehler.ts';
import {
  fristStand,
  pruefeFrist,
  type Frist,
  type FristDaten,
  type FristStand,
} from '../domain/frist.ts';
import { inBesitz, type Gegenstand } from '../domain/gegenstand.ts';
import { nutzungstage, type Nutzung } from '../domain/nutzung.ts';
import { ungueltig } from '../domain/pruefen.ts';
import { pruefeVerlaufseintrag } from '../domain/verlauf.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import type { Vertrag } from '../domain/vertrag.ts';
import type { Kalendertag } from '../time/kalender.ts';
import { gefunden, heuteInBerlin, nichtDa } from './gemeinsam.ts';

export interface FristMitStand {
  readonly frist: Frist;
  /** null, wenn der Gegenstand nicht mehr aktiv ist: Dann warnt nichts mehr. */
  readonly stand: FristStand | null;
}

export function mitStand(
  gegenstand: Gegenstand,
  frist: Frist,
  vertraege: readonly Vertrag[],
  nutzungen: readonly Nutzung[],
  heute: Kalendertag,
): FristMitStand {
  const aktiv = gegenstand.status === 'aktiv';
  return {
    frist,
    stand: aktiv ? fristStand(frist, nutzungstage(gegenstand, vertraege, nutzungen), heute) : null,
  };
}

export function fristen({ speicher, uhr, ids }: Umgebung) {
  return {
    anlegen(userId: string, gegenstandId: string, daten: FristDaten): Promise<Frist> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
        const geprueft = pruefeFrist(daten, heuteInBerlin(uhr));
        const frist = { id: ids.neu(), userId, gegenstandId, ...geprueft };
        await r.fristen.speichere(userId, frist);
        return frist;
      });
    },

    aendern(userId: string, id: string, daten: FristDaten): Promise<Frist> {
      return speicher.transaktion(async (r) => {
        const { gegenstandId } = await gefunden(r.fristen.finde(userId, id), 'Warnung');
        const frist = { id, userId, gegenstandId, ...pruefeFrist(daten, heuteInBerlin(uhr)) };
        await r.fristen.speichere(userId, frist);
        return frist;
      });
    },

    /** Beginnt das Intervall neu und hält es im Verlauf fest. */
    erledigen(
      userId: string,
      id: string,
      { datum, betragCent }: { readonly datum: Kalendertag; readonly betragCent: number | null },
    ): Promise<Frist> {
      return speicher.transaktion(async (r) => {
        const alt = await gefunden(r.fristen.finde(userId, id), 'Warnung');
        const { gegenstandId, titel, zuletztErledigt } = alt;
        const heute = heuteInBerlin(uhr);
        if (zuletztErledigt !== null && datum <= zuletztErledigt) {
          throw new FachFehler('konflikt', 'Für diesen Tag oder später ist es schon erledigt');
        }
        const gegenstand = await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
        const vertraege = await r.vertraege.fuerGegenstand(userId, gegenstandId);
        if (!inBesitz(gegenstand, vertraege, datum)) ungueltig(nichtDa(vertraege));

        const frist = { ...alt, ...pruefeFrist({ ...alt, zuletztErledigt: datum }, heute) };
        const eintrag = pruefeVerlaufseintrag({ datum, art: 'pflege', text: titel, betragCent }, heute);
        await r.fristen.speichere(userId, frist);
        await r.verlauf.speichere(userId, { id: ids.neu(), userId, gegenstandId, ...eintrag });
        return frist;
      });
    },

    loeschen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.fristen.finde(userId, id), 'Warnung');
        await r.fristen.loesche(userId, id);
      });
    },
  };
}
