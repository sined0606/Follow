import { useState } from 'react';
import { api, type Details, type Kosten } from '../api.ts';
import { Fenster, Formular, Ladezustand, Preisschild, useLaden, useMelder } from '../bausteine.tsx';
import { datumText, euro, heute, kostenText } from '../format.ts';
import { gehe, Link } from '../router.tsx';
import { Ausleihen, Zurueckbekommen } from './DetailAusleihen.tsx';
import { Dokumente } from './DetailDokumente.tsx';
import { Nutzungen } from './DetailNutzungen.tsx';
import { Verlauf } from './DetailVerlauf.tsx';
import { STATUSNAMEN } from './GegenstandFormular.tsx';

export interface AbschnittProps {
  d: Details;
  neuLaden: () => Promise<void>;
}

function Heute({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [laeuft, setLaeuft] = useState(false);
  const { gegenstand: g, nutzungen, verliehenAn } = d;
  if (g.status !== 'aktiv') return null;
  if (verliehenAn !== null) return <Zurueckbekommen d={d} neuLaden={neuLaden} />;

  const heutige = nutzungen.filter((n) => n.datum === heute());
  async function tippe() {
    setLaeuft(true);
    await versuche(async () => {
      if (heutige.length === 0) await api.heuteBenutzt(g.id);
      for (const n of heutige) await api.nutzungEntfernen(n.id);
      await neuLaden();
    });
    setLaeuft(false);
  }
  return (
    <button type="button" className={heutige.length > 0 ? 'heute gezaehlt' : 'heute'} disabled={laeuft} onClick={() => void tippe()}>
      {heutige.length > 0 ? (
        <>
          Heute gezählt <small>Rückgängig</small>
        </>
      ) : (
        'Heute benutzt'
      )}
    </button>
  );
}

function Kennzahlen({ d: { kennzahlen: k, gegenstand: g } }: { d: Details }) {
  const zeile = (titel: string, was: string, kosten: Kosten) => (
    <tr>
      <th scope="row">
        {titel}
        <small>{was}</small>
      </th>
      <td>{kostenText(kosten.proNutzungstag)}</td>
      <td>{kostenText(kosten.proBesitztag)}</td>
    </tr>
  );
  const gesamt = k.echt.gesamtCent;
  return (
    <section className="kennzahlen">
      <Preisschild anteil={k.echt.proNutzungstag} einheit="pro Nutzung" />
      <p>
        {`An ${String(k.nutzungstage)} von ${String(k.besitztage)} ${k.besitztage === 1 ? 'Tag' : 'Tagen'} genutzt`}
      </p>
      <table>
        <thead>
          <tr>
            <td />
            <th scope="col">Pro Nutzung</th>
            <th scope="col">Pro Tag</th>
          </tr>
        </thead>
        <tbody>
          {zeile('Echt', gesamt < 0 ? `${euro(-gesamt)} Gewinn` : `${euro(gesamt)} gesamt`, k.echt)}
          {zeile('Einfach', `${euro(g.kaufpreisCent)} Kaufpreis`, k.einfach)}
        </tbody>
      </table>
    </section>
  );
}

export function Detail({ id }: { id: string }) {
  const { daten: d, fehler, neuLaden } = useLaden(() => api.details(id));
  const [loeschen, setLoeschen] = useState(false);
  if (!d) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const { gegenstand: g } = d;

  const info = [
    g.kategorie,
    `gekauft am ${datumText(g.kaufdatum)}`,
    g.enddatum !== null && `${STATUSNAMEN[g.status]} am ${datumText(g.enddatum)}`,
    d.verliehenAn !== null && g.status === 'aktiv' && `ausgeliehen an ${d.verliehenAn}`,
  ].filter(Boolean);

  return (
    <main className="detail">
      <nav className="kopf">
        <Link href="/">Zurück</Link>
        <Link href={`/gegenstand/${g.id}/bearbeiten`}>Bearbeiten</Link>
      </nav>
      <h1>{g.name}</h1>
      <p className="info">{info.join(' · ')}</p>
      <Kennzahlen d={d} />
      <Heute d={d} neuLaden={neuLaden} />
      {g.notiz && (
        <section>
          <h2>Notiz</h2>
          <p className="notiz">{g.notiz}</p>
        </section>
      )}
      <Nutzungen d={d} neuLaden={neuLaden} />
      <Verlauf d={d} neuLaden={neuLaden} />
      <Dokumente d={d} neuLaden={neuLaden} />
      <Ausleihen d={d} neuLaden={neuLaden} />
      <button type="button" className="still gefahr" onClick={() => setLoeschen(true)}>
        Gegenstand löschen
      </button>
      {loeschen && (
        <Fenster titel={`${g.name} löschen?`} schliessen={() => setLoeschen(false)}>
          <p>Nutzungen, Verlauf und Dokumente werden mit gelöscht. Das lässt sich nicht rückgängig machen.</p>
          <Formular
            knopf="Endgültig löschen"
            gefaehrlich
            senden={async () => {
              await api.loeschen(g.id);
              gehe('/', { ersetzen: true });
            }}
          />
        </Fenster>
      )}
    </main>
  );
}
