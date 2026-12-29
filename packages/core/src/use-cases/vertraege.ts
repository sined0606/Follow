import type { Gegenstand } from '../domain/gegenstand.ts';
import { pflichttext, pruefeCent, pruefeNichtZukunft, ungueltig } from '../domain/pruefen.ts';
import {
  endeDerLaufzeit,
  laeuftAm,
  nachBeginn,
  pruefeVertrag,
  zahlungen,
  type Laufend,
  type Preis,
  type PreisDaten,
  type Vertrag,
  type VertragDaten,
} from '../domain/vertrag.ts';
import type { Repositories } from '../ports/speicher.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { werteAlleAus } from '../triggers/auswertung.ts';
import { plus, type Kalendertag } from '../time/kalender.ts';
import { gefunden, heuteInBerlin, ladeLaufend } from './gemeinsam.ts';

/** Was ein wiederkehrender Gegenstand neben dem Vertrag braucht. */
export interface WiederkehrendDaten {
  readonly name: string;
  readonly kategorie: string;
  readonly notiz: string;
}

const hatZahlungAm = (laufend: Laufend, tag: Kalendertag) =>
  zahlungen(laufend, tag).some((z) => z.von === tag);

const passtNoch = (laufend: Laufend, p: PreisDaten) =>
  p.einmalig ? hatZahlungAm(laufend, p.ab) : laufend.vertraege.some((v) => laeuftAm(v, p.ab));

/** Verträge eines Gegenstands folgen aufeinander, nur der letzte darf offen sein. */
function verlangeReihenfolge(vertraege: readonly Vertrag[]): void {
  const reihe = nachBeginn(vertraege);
  reihe.forEach((v, i) => {
    if (v.bis !== null && v.bis < v.von) ungueltig('Ende liegt vor dem Beginn');
    const danach = reihe[i + 1];
    if (danach && (v.bis === null || v.bis >= danach.von)) {
      ungueltig('Der Zeitraum überschneidet sich mit einem anderen');
    }
  });
}

export function vertraege({ speicher, uhr, ids }: Umgebung) {
  async function mitReihe(r: Repositories, userId: string, id: string) {
    const vertrag = await gefunden(r.vertraege.finde(userId, id), 'Vertrag');
    const laufend = await ladeLaufend(r, userId, vertrag.gegenstandId);
    return { vertrag, laufend, reihe: nachBeginn(laufend.vertraege) };
  }

  /** Speichert, hält Beginn und Preis am Gegenstand gleich und zählt Auslösungen neu. */
  async function uebernimm(r: Repositories, userId: string, neu: Vertrag, andere: readonly Vertrag[]) {
    const alle = [...andere, neu];
    verlangeReihenfolge(alle);
    await r.vertraege.speichere(userId, neu);
    await gleicheAb(r, userId, neu.gegenstandId, alle);
  }

  async function gleicheAb(r: Repositories, userId: string, gegenstandId: string, alle: readonly Vertrag[]) {
    const [erster] = nachBeginn(alle);
    const g = await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
    if (erster) {
      await r.gegenstaende.speichere(userId, { ...g, kaufdatum: erster.von, kaufpreisCent: erster.betragCent });
    }
    const { preise } = await ladeLaufend(r, userId, gegenstandId);
    for (const p of preise) {
      if (!passtNoch({ vertraege: alle, preise: [] }, p)) await r.preise.loesche(userId, p.id);
    }
    await werteAlleAus(r, ids, userId);
  }

  const ohne = (reihe: readonly Vertrag[], v: Vertrag) => reihe.filter((x) => x.id !== v.id);
  const verlangeLetzten = (reihe: readonly Vertrag[], v: Vertrag) => {
    if (reihe.at(-1)?.id !== v.id) ungueltig('Das geht nur beim letzten Vertrag');
  };

  return {
    /** Legt Gegenstand und ersten Vertrag zusammen an. */
    anlegen(userId: string, info: WiederkehrendDaten, daten: VertragDaten): Promise<Gegenstand> {
      return speicher.transaktion(async (r) => {
        const geprueft = pruefeVertrag(daten);
        pruefeNichtZukunft(geprueft.von, heuteInBerlin(uhr), 'Beginn');
        const gegenstand: Gegenstand = {
          id: ids.neu(),
          userId,
          name: pflichttext(info.name, 'Name'),
          kategorie: info.kategorie.trim(),
          notiz: info.notiz,
          kaufpreisCent: geprueft.betragCent,
          kaufdatum: geprueft.von,
          restwertCent: null,
          status: 'aktiv',
          enddatum: null,
          verkaufspreisCent: null,
        };
        await r.gegenstaende.speichere(userId, gegenstand);
        await r.vertraege.speichere(userId, {
          id: ids.neu(),
          userId,
          gegenstandId: gegenstand.id,
          ...geprueft,
          bis: geprueft.automatisch ? null : endeDerLaufzeit(geprueft),
        });
        return gegenstand;
      });
    },

    /** Neuer Vertrag nach dem Ende des letzten, nahtlos oder mit Lücke. */
    verlaengern(userId: string, gegenstandId: string, daten: VertragDaten): Promise<Vertrag> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
        const { vertraege: alle } = await ladeLaufend(r, userId, gegenstandId);
        const letzter = nachBeginn(alle).at(-1);
        if (!letzter) ungueltig('Einmaliges lässt sich nicht verlängern');
        if (letzter.bis === null) ungueltig('Der Vertrag läuft noch und verlängert sich von selbst');
        const geprueft = pruefeVertrag(daten);
        if (geprueft.von > plus(letzter.bis, 1, 'tage')) {
          pruefeNichtZukunft(geprueft.von, heuteInBerlin(uhr), 'Beginn');
        }
        const bis = geprueft.automatisch ? null : endeDerLaufzeit(geprueft);
        const neu = { id: ids.neu(), userId, gegenstandId, ...geprueft, bis };
        await uebernimm(r, userId, neu, alle);
        return neu;
      });
    },

    /** Berichtigt einen Vertrag rückwirkend. Eine Kündigung bleibt bestehen. */
    aendern(userId: string, id: string, daten: VertragDaten): Promise<Vertrag> {
      return speicher.transaktion(async (r) => {
        const { vertrag: alt, reihe } = await mitReihe(r, userId, id);
        const geprueft = pruefeVertrag(daten);
        const davor = reihe[reihe.findIndex((v) => v.id === id) - 1];
        if (!davor?.bis || geprueft.von > plus(davor.bis, 1, 'tage')) {
          pruefeNichtZukunft(geprueft.von, heuteInBerlin(uhr), 'Beginn');
        }
        const bis = geprueft.automatisch ? (alt.automatisch ? alt.bis : null) : endeDerLaufzeit(geprueft);
        const neu = { ...alt, ...geprueft, bis };
        await uebernimm(r, userId, neu, ohne(reihe, alt));
        return neu;
      });
    },

    kuendigen(userId: string, id: string, zum: Kalendertag): Promise<Vertrag> {
      return speicher.transaktion(async (r) => {
        const { vertrag, reihe } = await mitReihe(r, userId, id);
        verlangeLetzten(reihe, vertrag);
        if (!vertrag.automatisch) ungueltig('Der Vertrag endet von selbst');
        if (zum < vertrag.von) ungueltig('Das Ende liegt vor dem Beginn');
        const neu = { ...vertrag, bis: zum };
        await uebernimm(r, userId, neu, ohne(reihe, vertrag));
        return neu;
      });
    },

    kuendigungZuruecknehmen(userId: string, id: string): Promise<Vertrag> {
      return speicher.transaktion(async (r) => {
        const { vertrag, reihe } = await mitReihe(r, userId, id);
        verlangeLetzten(reihe, vertrag);
        if (!vertrag.automatisch) ungueltig('Der Vertrag ist nicht gekündigt');
        const neu = { ...vertrag, bis: null };
        await uebernimm(r, userId, neu, ohne(reihe, vertrag));
        return neu;
      });
    },

    /** Nimmt die letzte Verlängerung zurück. */
    loeschen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        const { vertrag, reihe } = await mitReihe(r, userId, id);
        if (reihe.length === 1) ungueltig('Der erste Vertrag gehört zum Gegenstand');
        verlangeLetzten(reihe, vertrag);
        await r.vertraege.loesche(userId, id);
        await gleicheAb(r, userId, vertrag.gegenstandId, ohne(reihe, vertrag));
      });
    },

    /** Neuer Preis ab einem Tag oder Korrektur einer einzelnen Zahlung. Ersetzt den bisherigen. */
    preisSetzen(userId: string, gegenstandId: string, daten: PreisDaten): Promise<Preis> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
        const { ab, betragCent, einmalig } = daten;
        pruefeCent(betragCent, 'Preis');
        const laufend = await ladeLaufend(r, userId, gegenstandId);
        if (!passtNoch(laufend, daten)) {
          ungueltig(einmalig ? 'An diesem Tag beginnt keine Zahlung' : 'An diesem Tag läuft kein Vertrag');
        }
        const alt = laufend.preise.find((p) => p.ab === ab && p.einmalig === einmalig);
        const preis = { id: alt?.id ?? ids.neu(), userId, gegenstandId, ab, betragCent, einmalig };
        await r.preise.speichere(userId, preis);
        return preis;
      });
    },

    preisLoeschen(userId: string, id: string): Promise<void> {
      return speicher.transaktion(async (r) => {
        await gefunden(r.preise.finde(userId, id), 'Preis');
        await r.preise.loesche(userId, id);
      });
    },
  };
}
