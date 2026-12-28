import { Handshake } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.ts';
import { Feld, Fenster, Formular, Karte, useMelder, wert } from '../bausteine.tsx';
import { datumText, heute } from '../format.ts';
import type { AbschnittProps } from './Detail.tsx';

/** Steht an der Stelle von „Heute benutzt“, solange der Gegenstand verliehen ist. */
export function Zurueckbekommen({ d, neuLaden }: AbschnittProps) {
  const [offen, setOffen] = useState(false);
  const leihe = d.ausleihen.find((a) => a.zurueckAm === null);
  if (!leihe) return null;
  return (
    <>
      <button type="button" className="heute" onClick={() => setOffen(true)}>
        Zurückbekommen
      </button>
      {offen && (
        <Fenster titel={`Zurück von ${leihe.anWen}`} schliessen={() => setOffen(false)}>
          <Formular
            knopf="Ist wieder da"
            senden={async (f) => {
              await api.zurueck(leihe.id, wert(f, 'datum'));
              setOffen(false);
              await neuLaden();
            }}
          >
            <Feld titel="Seit" name="datum" type="date" min={leihe.von} max={heute()} defaultValue={heute()} required />
          </Formular>
        </Fenster>
      )}
    </>
  );
}

export function Ausleihen({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [offen, setOffen] = useState(false);
  const { gegenstand: g, ausleihen, verliehenAn } = d;
  const kannVerleihen = g.status === 'aktiv' && verliehenAn === null;
  if (!kannVerleihen && ausleihen.length === 0) return null;

  return (
    <Karte symbol={Handshake} titel="Ausgeliehen" aktion={kannVerleihen && (
          <button type="button" className="still" onClick={() => setOffen(true)}>
            Verleihen
          </button>
        )}>
      {ausleihen.length === 0 && <p className="leer">Noch nie verliehen</p>}
      <ul className="eintraege">
        {ausleihen.map((a) => (
          <li key={a.id}>
            <span>
              {a.anWen}
              <small>
                {a.zurueckAm === null ? `seit ${datumText(a.von)}` : `${datumText(a.von)} bis ${datumText(a.zurueckAm)}`}
              </small>
            </span>
            <button type="button" className="still" onClick={() => void versuche(() => api.ausleiheLoeschen(a.id).then(neuLaden))}>
              Entfernen
            </button>
          </li>
        ))}
      </ul>
      {offen && (
        <Fenster titel={`${g.name} verleihen`} schliessen={() => setOffen(false)}>
          <Formular
            knopf="Verleihen"
            senden={async (f) => {
              await api.verleihen(g.id, wert(f, 'anWen'), wert(f, 'von'));
              setOffen(false);
              await neuLaden();
            }}
          >
            <Feld titel="An wen" name="anWen" autoComplete="off" required />
            <Feld titel="Seit" name="von" type="date" min={g.kaufdatum} max={heute()} defaultValue={heute()} hinweis={`Ab dem Kaufdatum ${datumText(g.kaufdatum)}. Stimmt es nicht, ändere es über den Stift oben.`} required />
          </Formular>
        </Fenster>
      )}
    </Karte>
  );
}
