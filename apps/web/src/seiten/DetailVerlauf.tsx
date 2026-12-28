import { Wrench } from 'lucide-react';
import { useState } from 'react';
import { api, VERLAUFSARTEN, type VerlaufDaten, type Verlaufseintrag } from '../api.ts';
import { Feld, Fenster, Formular, Karte, useMelder, wert } from '../bausteine.tsx';
import { centAlsEingabe, datumText, euro, heute } from '../format.ts';
import type { AbschnittProps } from './Detail.tsx';
import { betragOderLeer } from './GegenstandFormular.tsx';

export function Verlauf({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [offen, setOffen] = useState<Verlaufseintrag | 'neu' | null>(null);
  const alt = offen === 'neu' ? null : offen;
  const fertig = async () => {
    setOffen(null);
    await neuLaden();
  };

  async function senden(f: HTMLFormElement) {
    const daten: VerlaufDaten = {
      datum: wert(f, 'datum'),
      art: wert(f, 'art') as VerlaufDaten['art'],
      text: wert(f, 'text'),
      betragCent: betragOderLeer(f, 'betrag', 'Betrag'),
    };
    await (alt ? api.verlaufAendern(alt.id, daten) : api.verlaufAnlegen(d.gegenstand.id, daten));
    await fertig();
  }

  return (
    <Karte symbol={Wrench} titel="Pflege und Folgekosten" aktion={<button type="button" className="still" onClick={() => setOffen('neu')}>
          Hinzufügen
        </button>}>
      {d.verlauf.length === 0 && <p className="leer">Noch keine Einträge</p>}
      <ul className="eintraege">
        {d.verlauf.map((e) => (
          <li key={e.id}>
            <button type="button" className="eintrag" onClick={() => setOffen(e)}>
              <span>
                {e.text || VERLAUFSARTEN[e.art]}
                <small>
                  {datumText(e.datum)} · {VERLAUFSARTEN[e.art]}
                </small>
              </span>
              {e.betragCent !== null && <strong>{euro(e.betragCent)}</strong>}
            </button>
          </li>
        ))}
      </ul>
      {offen !== null && (
        <Fenster titel={alt ? 'Eintrag bearbeiten' : 'Neuer Eintrag'} schliessen={() => setOffen(null)}>
          <Formular knopf="Speichern" senden={senden}>
            <Feld titel="Was" name="text" placeholder="z. B. Neubesohlung" defaultValue={alt?.text} />
            <div className="feld">
              <label htmlFor="verlauf-art">Art</label>
              <select id="verlauf-art" name="art" defaultValue={alt?.art}>
                {Object.entries(VERLAUFSARTEN).map(([art, name]) => (
                  <option key={art} value={art}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="paar">
              <Feld titel="Betrag" name="betrag" inputMode="decimal" placeholder="optional" defaultValue={centAlsEingabe(alt?.betragCent ?? null)} />
              <Feld titel="Tag" name="datum" type="date" max={heute()} defaultValue={alt?.datum ?? heute()} required />
            </div>
          </Formular>
          {alt && (
            <button type="button" className="still gefahr" onClick={() => void versuche(() => api.verlaufLoeschen(alt.id).then(fertig))}>
              Eintrag löschen
            </button>
          )}
        </Fenster>
      )}
    </Karte>
  );
}
