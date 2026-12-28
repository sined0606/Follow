import {
  pruefeVerlaufseintrag,
  type Verlaufseintrag,
  type VerlaufseintragDaten,
} from '../domain/verlauf.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { gefunden, heuteInBerlin } from './gemeinsam.ts';

export function verlauf({ speicher, uhr, ids }: Umgebung) {
  return {
    anlegen(
      userId: string,
      gegenstandId: string,
      daten: VerlaufseintragDaten,
    ): Promise<Verlaufseintrag> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
        const geprueft = pruefeVerlaufseintrag(daten, heuteInBerlin(uhr));
        const eintrag = { id: ids.neu(), userId, gegenstandId, ...geprueft };
        await r.verlauf.speichere(userId, eintrag);
        return eintrag;
      });
    },

    aendern(userId: string, id: string, daten: VerlaufseintragDaten): Promise<Verlaufseintrag> {
      return speicher.transaktion(async (r) => {
        const { gegenstandId } = await gefunden(r.verlauf.finde(userId, id), 'Eintrag');
        const geprueft = pruefeVerlaufseintrag(daten, heuteInBerlin(uhr));
        const eintrag = { id, userId, gegenstandId, ...geprueft };
        await r.verlauf.speichere(userId, eintrag);
        return eintrag;
      });
    },

    loeschen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.verlauf.finde(userId, id), 'Eintrag');
        await r.verlauf.loesche(userId, id);
      });
    },
  };
}
