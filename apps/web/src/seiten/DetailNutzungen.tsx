import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { api, type Nutzung } from '../api.ts';
import { Feld, Fenster, Formular, Karte, Ladezustand, useLaden, useMelder, wert } from '../bausteine.tsx';
import { datumText, heute } from '../format.ts';
import type { AbschnittProps } from './Detail.tsx';

const KURZ = 5;

function Umbuchen({ nutzung, fertig }: { nutzung: Nutzung; fertig: () => Promise<void> }) {
  const { daten, fehler, neuLaden } = useLaden(api.uebersicht);
  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const andere = daten.map((u) => u.gegenstand).filter((g) => g.id !== nutzung.gegenstandId);
  if (andere.length === 0) return <p>Es gibt keinen anderen Gegenstand.</p>;
  return (
    <Formular
      knopf="Umbuchen"
      senden={async (f) => {
        await api.umbuchen(nutzung.id, wert(f, 'ziel'));
        await fertig();
      }}
    >
      <div className="feld">
        <label htmlFor="umbuchen-ziel">Es war eigentlich</label>
        <select id="umbuchen-ziel" name="ziel">
          {andere.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
    </Formular>
  );
}

export function Nutzungen({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [alle, setAlle] = useState(false);
  const [offen, setOffen] = useState<Nutzung | 'nachtragen' | null>(null);
  const { gegenstand: g, nutzungen, vertrag } = d;
  const letzterTag = g.enddatum ?? (vertrag?.abgelaufen ? vertrag.laeuftBis : heute());
  const abWann = `Ab dem ${vertrag ? 'Beginn' : 'Kaufdatum'} ${datumText(g.kaufdatum)}.`;
  const fertig = async () => {
    setOffen(null);
    await neuLaden();
  };

  return (
    <Karte symbol={CalendarCheck} titel="Nutzungen" aktion={<button type="button" className="still" onClick={() => setOffen('nachtragen')}>
          Nachtragen
        </button>}>
      {nutzungen.length === 0 && <p className="leer">Noch keine Nutzung</p>}
      <ul className="eintraege">
        {nutzungen.slice(0, alle ? undefined : KURZ).map((n) => (
          <li key={n.id}>
            <span>
              {datumText(n.datum)}
              <small>{n.herkunft === 'hand' ? 'von Hand' : 'durch Auslöser'}</small>
            </span>
            <button type="button" className="still" onClick={() => setOffen(n)}>
              Umbuchen
            </button>
            <button
              type="button"
              className="still"
              onClick={() => void versuche(() => api.nutzungEntfernen(n.id).then(neuLaden))}
            >
              Entfernen
            </button>
          </li>
        ))}
      </ul>
      {!alle && nutzungen.length > KURZ && (
        <button type="button" className="still" onClick={() => setAlle(true)}>
          Alle {String(nutzungen.length)} zeigen
        </button>
      )}
      {offen === 'nachtragen' && (
        <Fenster titel="Nutzung nachtragen" schliessen={() => setOffen(null)}>
          <Formular
            knopf="Eintragen"
            senden={async (f) => {
              await api.nachtragen(g.id, wert(f, 'datum'));
              await fertig();
            }}
          >
            <Feld titel="Tag" name="datum" type="date" min={g.kaufdatum} max={letzterTag} defaultValue={letzterTag} hinweis={`${abWann} Stimmt es nicht, ändere es ${vertrag ? 'unter „Vertrag“' : 'über den Stift oben'}.`} required />
          </Formular>
        </Fenster>
      )}
      {offen !== null && offen !== 'nachtragen' && (
        <Fenster titel={`Nutzung vom ${datumText(offen.datum)}`} schliessen={() => setOffen(null)}>
          <Umbuchen nutzung={offen} fertig={fertig} />
        </Fenster>
      )}
    </Karte>
  );
}
