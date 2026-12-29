import type { Ausleihe } from '../domain/ausleihe.ts';
import { FachFehler } from '../domain/fehler.ts';
import { inBesitz } from '../domain/gegenstand.ts';
import { pflichttext, pruefeNichtZukunft, ungueltig } from '../domain/pruefen.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import type { Kalendertag } from '../time/kalender.ts';
import { werteAlleAus } from '../triggers/auswertung.ts';
import { gefunden, heuteInBerlin } from './gemeinsam.ts';

export function ausleihen({ speicher, uhr, ids }: Umgebung) {
  return {
    verleihen(
      userId: string,
      gegenstandId: string,
      anWen: string,
      von: Kalendertag,
    ): Promise<Ausleihe> {
      return speicher.transaktion(async (r) => {
        const gegenstand = await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
        const person = pflichttext(anWen, 'Name der Person');
        if (gegenstand.status !== 'aktiv') ungueltig('Nur aktive Gegenstände lassen sich verleihen');
        const vertraege = await r.vertraege.fuerGegenstand(userId, gegenstandId);
        if (vertraege.length > 0) ungueltig('Wiederkehrendes lässt sich nicht verleihen');
        pruefeNichtZukunft(von, heuteInBerlin(uhr), 'Verleihdatum');
        if (!inBesitz(gegenstand, vertraege, von)) ungueltig('Gegenstand war an diesem Tag nicht in Besitz');

        for (const andere of await r.ausleihen.fuerGegenstand(userId, gegenstandId)) {
          if (andere.zurueckAm === null) {
            throw new FachFehler('konflikt', `Gegenstand ist schon verliehen an ${andere.anWen}`);
          }
          if (von < andere.zurueckAm) {
            throw new FachFehler('konflikt', 'Zeitraum überschneidet sich mit einer früheren Ausleihe');
          }
        }

        const ausleihe = { id: ids.neu(), userId, gegenstandId, anWen: person, von, zurueckAm: null };
        await r.ausleihen.speichere(userId, ausleihe);
        await werteAlleAus(r, ids, userId);
        return ausleihe;
      });
    },

    zurueckbekommen(userId: string, id: string, zurueckAm: Kalendertag): Promise<Ausleihe> {
      return speicher.transaktion(async (r) => {
        const ausleihe = await gefunden(r.ausleihen.finde(userId, id), 'Ausleihe');
        if (ausleihe.zurueckAm !== null) {
          throw new FachFehler('konflikt', 'Gegenstand ist schon zurück');
        }
        if (zurueckAm < ausleihe.von) ungueltig('Rückgabe liegt vor dem Verleihdatum');
        pruefeNichtZukunft(zurueckAm, heuteInBerlin(uhr), 'Rückgabedatum');

        const beendet = { ...ausleihe, zurueckAm };
        await r.ausleihen.speichere(userId, beendet);
        await werteAlleAus(r, ids, userId);
        return beendet;
      });
    },

    loeschen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.ausleihen.finde(userId, id), 'Ausleihe');
        await r.ausleihen.loesche(userId, id);
        await werteAlleAus(r, ids, userId);
      });
    },
  };
}
