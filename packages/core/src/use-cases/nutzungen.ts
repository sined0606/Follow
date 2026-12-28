import type { Nutzung } from '../domain/nutzung.ts';
import { pruefeNichtZukunft } from '../domain/pruefen.ts';
import type { Repositories } from '../ports/speicher.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import type { Kalendertag } from '../time/kalender.ts';
import { gefunden, heuteInBerlin, verlangeNutzbar } from './gemeinsam.ts';

export interface EingetrageneNutzung {
  readonly nutzung: Nutzung;
  /** false, wenn es die Nutzung an dem Tag schon gab. */
  readonly neu: boolean;
}

async function vonHand(
  r: Repositories,
  userId: string,
  gegenstandId: string,
  datum: Kalendertag,
): Promise<Nutzung | undefined> {
  const alle = await r.nutzungen.fuerGegenstand(userId, gegenstandId);
  return alle.find((n) => n.herkunft === 'hand' && n.datum === datum);
}

async function sichtbare(r: Repositories, userId: string, id: string): Promise<Nutzung> {
  const nutzung = await r.nutzungen.finde(userId, id);
  return gefunden(Promise.resolve(nutzung?.entfernt ? null : nutzung), 'Nutzung');
}

export function nutzungen({ speicher, uhr, ids }: Umgebung) {
  function eintragen(
    userId: string,
    gegenstandId: string,
    datum: Kalendertag,
  ): Promise<EingetrageneNutzung> {
    return speicher.transaktion(async (r) => {
      pruefeNichtZukunft(datum, heuteInBerlin(uhr), 'Datum');
      await verlangeNutzbar(r, userId, gegenstandId, datum);
      const vorhanden = await vonHand(r, userId, gegenstandId, datum);
      if (vorhanden) return { nutzung: vorhanden, neu: false };

      const nutzung: Nutzung = {
        id: ids.neu(),
        userId,
        gegenstandId,
        datum,
        herkunft: 'hand',
        ausloesungId: null,
        zuordnungId: null,
        korrigiert: false,
        entfernt: false,
      };
      await r.nutzungen.speichere(userId, nutzung);
      return { nutzung, neu: true };
    });
  }

  return {
    eintragen,

    heuteBenutzt: (userId: string, gegenstandId: string): Promise<EingetrageneNutzung> =>
      eintragen(userId, gegenstandId, heuteInBerlin(uhr)),

    /** Auch für „Rückgängig“. */
    entfernen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        const nutzung = await sichtbare(r, userId, id);
        if (nutzung.herkunft === 'hand') {
          await r.nutzungen.loesche(userId, id);
        } else {
          await r.nutzungen.speichere(userId, { ...nutzung, korrigiert: true, entfernt: true });
        }
      });
    },

    umbuchen(userId: string, id: string, gegenstandId: string): Promise<Nutzung> {
      return speicher.transaktion(async (r) => {
        const nutzung = await sichtbare(r, userId, id);
        await verlangeNutzbar(r, userId, gegenstandId, nutzung.datum);

        if (nutzung.herkunft === 'hand') {
          const vorhanden = await vonHand(r, userId, gegenstandId, nutzung.datum);
          if (vorhanden && vorhanden.id !== id) {
            await r.nutzungen.loesche(userId, id);
            return vorhanden;
          }
        }
        const umgebucht = { ...nutzung, gegenstandId, korrigiert: true };
        await r.nutzungen.speichere(userId, umgebucht);
        return umgebucht;
      });
    },
  };
}
