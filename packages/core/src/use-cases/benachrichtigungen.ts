import type { Benachrichtigung } from '../domain/benachrichtigung.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { gefunden, heuteInBerlin } from './gemeinsam.ts';
import { sammleHinweise } from './hinweise.ts';

const schluessel = (b: Pick<Benachrichtigung, 'kennung' | 'zustand'>) => `${b.zustand} ${b.kennung}`;

export function benachrichtigungen({ speicher, uhr, ids }: Umgebung) {
  return {
    /** Neueste zuerst. Hält dabei fest, was seit dem letzten Mal dazugekommen ist. */
    liste(userId: string): Promise<Benachrichtigung[]> {
      return speicher.transaktion(async (r) => {
        const alle = await r.benachrichtigungen.liste(userId);
        const bekannt = new Set(alle.map(schluessel));
        for (const hinweis of await sammleHinweise(r, userId, heuteInBerlin(uhr))) {
          if (bekannt.has(schluessel(hinweis))) continue;
          const neu = { id: ids.neu(), userId, ...hinweis, entstandenAm: uhr.jetzt(), gelesenAm: null };
          await r.benachrichtigungen.speichere(userId, neu);
          alle.push(neu);
        }
        const vorhanden = new Set((await r.gegenstaende.liste(userId)).map((g) => g.id));
        return alle
          .toSorted((a, b) => b.entstandenAm.localeCompare(a.entstandenAm))
          .map((b) =>
            b.gegenstandId !== null && vorhanden.has(b.gegenstandId) ? b : { ...b, gegenstandId: null },
          );
      });
    },

    /** Der erste Lesezeitpunkt bleibt. Löschen gibt es bewusst nicht. */
    alsGelesen(userId: string, welche: readonly string[]): Promise<void> {
      return speicher.transaktion(async (r) => {
        for (const id of welche) {
          const b = await gefunden(r.benachrichtigungen.finde(userId, id), 'Benachrichtigung');
          if (b.gelesenAm !== null) continue;
          await r.benachrichtigungen.speichere(userId, { ...b, gelesenAm: uhr.jetzt() });
        }
      });
    },
  };
}
