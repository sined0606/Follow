import { useState } from 'react';
import { api, type AusloeserEintrag, type Uebersicht as Eintrag } from '../api.ts';
import { Ladezustand, Preisschild, useLaden, useMelder } from '../bausteine.tsx';
import { tageText } from '../format.ts';
import { Link } from '../router.tsx';
import { sortiere, type Kennzahl, type Richtung } from '../sortierung.ts';

function Zeile({ eintrag, nach }: { eintrag: Eintrag; nach: Kennzahl }) {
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
    const [gegenstaende, ausloeser] = await Promise.all([api.uebersicht(), api.ausloeser()]);
    return { gegenstaende, ausloeser };
  });
  const [nach, setNach] = useState<Kennzahl>('proNutzungstag');
  const [richtung, setRichtung] = useState<Richtung>('teuer');

  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const { gegenstaende, ausloeser } = daten;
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
  const aktive = sortiert.filter((u) => u.gegenstand.status === 'aktiv');
  const fruehere = sortiert.filter((u) => u.gegenstand.status !== 'aktiv');
  const wahl = (k: Kennzahl, text: string) => (
    <button type="button" aria-pressed={nach === k} onClick={() => setNach(k)}>
      {text}
    </button>
  );

  return (
    <main>
      <header className="kopf">
        <h1>Follow</h1>
        <Link href="/neu" className="neu">
          Neu
        </Link>
      </header>
      <Schnellknoepfe liste={ausloeser} neuLaden={neuLaden} />
      <div className="sortieren">
        <div className="wahl" role="group" aria-label="Kosten anzeigen">
          {wahl('proNutzungstag', 'Pro Nutzung')}
          {wahl('proBesitztag', 'Pro Tag')}
        </div>
        <button type="button" className="still" onClick={() => setRichtung(richtung === 'teuer' ? 'guenstig' : 'teuer')}>
          {richtung === 'teuer' ? 'Teuerste zuerst' : 'Günstigste zuerst'}
        </button>
      </div>
      <ul className="liste">
        {aktive.map((u) => (
          <Zeile key={u.gegenstand.id} eintrag={u} nach={nach} />
        ))}
      </ul>
      {fruehere.length > 0 && (
        <section className="frueher">
          <h2>Nicht mehr da</h2>
          <ul className="liste">
            {fruehere.map((u) => (
              <Zeile key={u.gegenstand.id} eintrag={u} nach={nach} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
