import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';
import { useState } from 'react';
import { api, istDa, type AusloeserEintrag, type Hinweis, type Uebersicht as Eintrag } from '../api.ts';
import { Auswahl, Ladezustand, Preisschild, useLaden, useMelder } from '../bausteine.tsx';
import { datumText, tageText } from '../format.ts';
import { Link } from '../router.tsx';
import { sortiere, type Kennzahl, type Richtung } from '../sortierung.ts';
import { Marke } from './DetailFristen.tsx';

function Zeile({ eintrag, nach, faellig }: { eintrag: Eintrag; nach: Kennzahl; faellig: Hinweis[] }) {
  const { gegenstand: g, kennzahlen: k, verliehenAn, vertrag } = eintrag;
  const info = [
    g.status !== 'aktiv' && g.status,
    vertrag?.abgelaufen && 'abgelaufen',
    vertrag?.gekuendigt && !vertrag.abgelaufen && `gekündigt zum ${datumText(vertrag.laeuftBis)}`,
    verliehenAn !== null && g.status === 'aktiv' && `ausgeliehen an ${verliehenAn}`,
    g.kategorie,
    nach === 'proBesitztag' && `${tageText(k.besitztage)} ${vertrag ? 'bezahlt' : 'in Besitz'}`,
    nach === 'proNutzungstag' && k.nutzungstage > 0 && `${tageText(k.nutzungstage)} genutzt`,
  ].filter(Boolean);
  return (
    <li>
      <Link href={`/gegenstand/${g.id}`} className="zeile">
        <span className="wer">
          <strong>{g.name}</strong>
          <small>{info.join(' · ')}</small>
          {faellig
            .filter((h, i) => faellig.findIndex((x) => x.art === h.art) === i)
            .map((h) => (
              <Marke key={h.art} h={h} />
            ))}
        </span>
        <Preisschild anteil={k.echt[nach]} einheit={nach === 'proNutzungstag' ? 'pro Nutzung' : 'pro Tag'} />
      </Link>
    </li>
  );
}

function Schnellknoepfe({ liste, neuLaden }: { liste: AusloeserEintrag[]; neuLaden: () => Promise<void> }) {
  const { melde, versuche } = useMelder();
  const [laeuft, setLaeuft] = useState(false);
  const mitGegenstaenden = liste.filter((a) => a.gegenstandIds.length > 0);
  if (mitGegenstaenden.length === 0) return null;

  async function ausloesen({ id, name }: AusloeserEintrag['ausloeser']) {
    setLaeuft(true);
    await versuche(async () => {
      const { ausloesungId, nutzungen } = await api.ausloesen(id, crypto.randomUUID());
      melde({
        text: nutzungen.length === 1 ? `${name}: 1 Gegenstand gezählt` : `${name}: ${String(nutzungen.length)} Gegenstände gezählt`,
        zurueck: async () => {
          await api.ausloesungZurueck(ausloesungId);
          await neuLaden();
        },
      });
      await neuLaden();
    });
    setLaeuft(false);
  }

  return (
    <section className="schnell" aria-label="Heute gemacht">
      <h2>Heute gemacht?</h2>
      <div>
        {mitGegenstaenden.map(({ ausloeser: a }) => (
          <button key={a.id} type="button" disabled={laeuft} onClick={() => void ausloesen(a)}>
            {a.name}
          </button>
        ))}
      </div>
    </section>
  );
}

export function Uebersicht() {
  const { daten, fehler, neuLaden } = useLaden(async () => {
    const [gegenstaende, ausloeser, hinweise] = await Promise.all([api.uebersicht(), api.ausloeser(), api.hinweise()]);
    return { gegenstaende, ausloeser, hinweise };
  });
  const [nach, setNach] = useState<Kennzahl>('proNutzungstag');
  const [bestand, setBestand] = useState<'aktiv' | 'frueher'>('aktiv');
  const [richtung, setRichtung] = useState<Richtung>('teuer');

  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const { gegenstaende, ausloeser, hinweise } = daten;
  if (gegenstaende.length === 0) {
    return (
      <main className="leerstand">
        <h1>Was hast du dir gegönnt?</h1>
        <p>Trag etwas Teures ein. Mit jeder Nutzung wird es günstiger.</p>
        <Link href="/neu" className="haupt">
          Ersten Gegenstand anlegen
        </Link>
      </main>
    );
  }

  const sortiert = sortiere(gegenstaende, nach, richtung);
  const gezeigt = sortiert.filter((u) => istDa(u) === (bestand === 'aktiv'));
  // Vorwarnungen stehen nur in der Glocke, Verträge kennen aber nichts anderes.
  const markiert = hinweise.filter((h) => h.zustand === 'faellig' || h.art === 'kuendigen' || h.art === 'ablauf');
  const Pfeil = richtung === 'teuer' ? ArrowDownWideNarrow : ArrowUpNarrowWide;

  return (
    <main>
      <h1 className="nur-vorlesen">Übersicht</h1>
      <Schnellknoepfe liste={ausloeser} neuLaden={neuLaden} />
      <div className="filter">
        <Auswahl titel="Bestand" werte={{ aktiv: 'Aktiv', frueher: 'Nicht mehr da' }} wert={bestand} waehle={setBestand} />
        <Auswahl titel="Kosten anzeigen" werte={{ proNutzungstag: 'Pro Nutzung', proBesitztag: 'Pro Tag' }} wert={nach} waehle={setNach} />
        <button
          type="button"
          className="rund"
          aria-label={richtung === 'teuer' ? 'Teuerste zuerst' : 'Günstigste zuerst'}
          title={richtung === 'teuer' ? 'Teuerste zuerst' : 'Günstigste zuerst'}
          onClick={() => setRichtung(richtung === 'teuer' ? 'guenstig' : 'teuer')}
        >
          <Pfeil aria-hidden size={20} />
        </button>
      </div>
      {gezeigt.length === 0 && <p className="hinweis">{bestand === 'aktiv' ? 'Gerade nichts Aktives.' : 'Noch alles da.'}</p>}
      <ul className="liste">
        {gezeigt.map((u) => (
          <Zeile
            key={u.gegenstand.id}
            eintrag={u}
            nach={nach}
            faellig={markiert.filter((h) => h.gegenstandId === u.gegenstand.id)}
          />
        ))}
      </ul>
    </main>
  );
}
