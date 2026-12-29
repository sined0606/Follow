import type { Frist } from '../domain/frist.ts';
import type { Benachrichtigungskanal, Hinweis } from '../ports/benachrichtigung.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { mitStand } from './fristen.ts';
import { heuteInBerlin } from './gemeinsam.ts';

const kennungVon = (f: Frist): string =>
  ['frist', f.id, f.zuletztErledigt ?? f.zaehltAb, f.dauer, f.einheit, f.nutzungen]
    .map((teil) => teil ?? '-')
    .join(':');

// Fälliges zuerst, darin das Älteste. Ohne Datum ans Ende.
const reihenfolge = (h: Hinweis): string =>
  `${h.zustand === 'faellig' ? '0' : '1'}${h.faelligAm ?? '9999-12-31'}`;

export function hinweise({ speicher, uhr }: Umgebung) {
  const liste = (userId: string): Promise<Hinweis[]> =>
    speicher.transaktion(async (r) => {
      const heute = heuteInBerlin(uhr);
      const alle: Hinweis[] = [];
      for (const gegenstand of await r.gegenstaende.liste(userId)) {
        const fristen = await r.fristen.fuerGegenstand(userId, gegenstand.id);
        if (fristen.length === 0) continue;
        const nutzungen = await r.nutzungen.fuerGegenstand(userId, gegenstand.id);
        for (const frist of fristen) {
          const { stand } = mitStand(gegenstand, frist, nutzungen, heute);
          if (stand === null || stand.zustand === 'ok') continue;
          alle.push({
            kennung: kennungVon(frist),
            gegenstandId: gegenstand.id,
            gegenstandName: gegenstand.name,
            titel: frist.titel,
            art: frist.art,
            zustand: stand.zustand,
            faelligAm: stand.faelligAm,
            nochNutzungen:
              frist.nutzungen === null ? null : Math.max(0, frist.nutzungen - stand.nutzungen),
          });
        }
      }
      return alle.toSorted((a, b) => reihenfolge(a).localeCompare(reihenfolge(b)));
    });

  return {
    liste,

    /** Gibt alles, was gerade ansteht, an einen Kanal weiter. */
    async melde(userId: string, kanal: Benachrichtigungskanal): Promise<void> {
      const anstehend = await liste(userId);
      if (anstehend.length > 0) await kanal.sende(userId, anstehend);
    },
  };
}
