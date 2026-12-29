import { ArrowDownWideNarrow, ArrowUpNarrowWide, BellRing } from 'lucide-react';
import { useState } from 'react';
import { api, type AusloeserEintrag, type Hinweis, type Uebersicht as Eintrag } from '../api.ts';
import { Auswahl, Karte, Ladezustand, Preisschild, useLaden, useMelder } from '../bausteine.tsx';
import { hinweisText, tageText } from '../format.ts';
import { Link } from '../router.tsx';
import { sortiere, type Kennzahl, type Richtung } from '../sortierung.ts';
import { Marke } from './DetailFristen.tsx';

function Faellig({ hinweise }: { hinweise: Hinweis[] }) {
  if (hinweise.length === 0) return null;
  return (
    <Karte symbol={BellRing} titel="Fällig">
      <ul className="eintraege">
        {hinweise.map((h) => (
          <li key={h.kennung}>
            <Link href={`/gegenstand/${h.gegenstandId}`} className="eintrag">
              <span>
                {h.gegenstandName}
                <small>{h.titel}</small>
              </span>
              <span className={`marke-${h.zustand}`}>{hinweisText(h)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Karte>
  );
}

function Zeile({ eintrag, nach, faellig }: { eintrag: Eintrag; nach: Kennzahl; faellig: Hinweis[] }) {
  const { gegenstand: g, kennzahlen: k, verliehenAn } = eintrag;
  const info = [
    g.status !== 'aktiv' && g.status,
    verliehenAn !== null && g.status === 'aktiv' && `ausgeliehen an ${verliehenAn}`,
    g.kategorie,
    nach === 'proBesitztag' && `${tageText(k.besitztage)} in Besitz`,
    nach === 'proNutzungstag' && k.nutzungstage > 0 && `${tageText(k.nutzungstage)} genutzt`,
  ].filter(Boolean);
  return (
    <li>
      <Link href={`/gegenstand/${g.id}`} className="zeile">
        <span className="wer">
          <strong>{g.name}</strong>
          <small>{info.join(' · ')}</small>
          {[...new Set(faellig.map((h) => h.art))].map((art) => (
            <Marke key={art} art={art} />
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
  const gezeigt = sortiert.filter((u) => (u.gegenstand.status === 'aktiv') === (bestand === 'aktiv'));
  const Pfeil = richtung === 'teuer' ? ArrowDownWideNarrow : ArrowUpNarrowWide;

  return (
    <main>
      <h1 className="nur-vorlesen">Übersicht</h1>
      <Schnellknoepfe liste={ausloeser} neuLaden={neuLaden} />
      <Faellig hinweise={hinweise} />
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
            faellig={hinweise.filter((h) => h.zustand === 'faellig' && h.gegenstandId === u.gegenstand.id)}
          />
        ))}
      </ul>
    </main>
  );
}
