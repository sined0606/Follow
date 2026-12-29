import { BellRing } from 'lucide-react';
import { useState } from 'react';
import { api, EINHEITEN, FRISTARTEN, type Einheit, type Frist, type FristDaten, type FristMitStand } from '../api.ts';
import { Feld, Fenster, Formular, Karte, useMelder, wert } from '../bausteine.tsx';
import { datumText, heute, intervallText } from '../format.ts';
import type { AbschnittProps } from './Detail.tsx';
import { betragOderLeer } from './GegenstandFormular.tsx';

const zahlOderLeer = (f: HTMLFormElement, name: string): number | null =>
  wert(f, name) === '' ? null : Number(wert(f, name));

export const Marke = ({ art }: { art: Frist['art'] }) => <span className="marke-faellig">{FRISTARTEN[art]}</span>;

function Zeile({ frist, stand, oeffne, erledige }: FristMitStand & { oeffne: () => void; erledige: () => void }) {
  const info = [
    intervallText(frist),
    stand && frist.nutzungen !== null && `${String(stand.nutzungen)} von ${String(frist.nutzungen)}`,
    stand?.faelligAm && `${stand.zustand === 'faellig' ? 'fällig seit' : 'bis'} ${datumText(stand.faelligAm)}`,
  ].filter(Boolean);
  return (
    <li>
      <button type="button" className="eintrag" onClick={oeffne}>
        <span>
          {frist.titel}
          <small>{info.join(' · ')}</small>
        </span>
        {stand?.zustand === 'faellig' && <Marke art={frist.art} />}
        {stand?.zustand === 'bald' && <span className="marke-bald">Bald</span>}
      </button>
      {stand && frist.art === 'wartung' && (
        <button type="button" className="still" onClick={erledige}>
          Erledigt
        </button>
      )}
    </li>
  );
}

function Eingaben({ alt, kaufdatum }: { alt: Frist | null; kaufdatum: string }) {
  const [art, setArt] = useState<Frist['art']>(alt?.art ?? 'wartung');
  return (
    <>
      <Feld titel="Was" name="titel" placeholder="z. B. Imprägnieren" defaultValue={alt?.titel} required />
      <div className="feld">
        <label htmlFor="frist-art">Art</label>
        <select id="frist-art" name="art" value={art} onChange={(e) => setArt(e.target.value as Frist['art'])}>
          <option value="wartung">Zu warten (wiederholt sich)</option>
          <option value="alter">Zu alt (einmalig)</option>
        </select>
      </div>
      <div className="paar">
        <Feld titel="Dauer" name="dauer" type="number" min={1} placeholder="optional" defaultValue={alt?.dauer ?? ''} />
        <div className="feld">
          <label htmlFor="frist-einheit">Einheit</label>
          <select id="frist-einheit" name="einheit" defaultValue={alt?.einheit ?? 'monate'}>
            {Object.entries(EINHEITEN).map(([einheit, [, name]]) => (
              <option key={einheit} value={einheit}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Feld
        titel="Nutzungen"
        name="nutzungen"
        type="number"
        min={1}
        placeholder="optional"
        hinweis="Mit Dauer gilt, was zuerst erreicht ist."
        defaultValue={alt?.nutzungen ?? ''}
      />
      <div className="paar">
        <Feld
          titel="Zählt ab"
          name="zaehltAb"
          type="date"
          max={heute()}
          {...(art === 'alter' ? { hinweis: 'z. B. das Herstellungsdatum' } : {})}
          defaultValue={alt?.zaehltAb ?? kaufdatum}
          required
        />
        {art === 'wartung' && (
          <Feld titel="Zuletzt erledigt" name="zuletztErledigt" type="date" max={heute()} defaultValue={alt?.zuletztErledigt ?? ''} />
        )}
      </div>
      <Feld
        titel="Vorwarnung in Tagen"
        name="vorwarnTage"
        type="number"
        min={0}
        hinweis="Höchstens das halbe Intervall. Bei Nutzungen warnen die letzten 10 %."
        defaultValue={alt?.vorwarnTage ?? 30}
        required
      />
    </>
  );
}

export function Fristen({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [offen, setOffen] = useState<Frist | 'neu' | null>(null);
  const [erledigt, setErledigt] = useState<Frist | null>(null);
  const alt = offen === 'neu' ? null : offen;
  const fertig = async () => {
    setOffen(null);
    setErledigt(null);
    await neuLaden();
  };

  async function senden(f: HTMLFormElement) {
    const dauer = zahlOderLeer(f, 'dauer');
    const daten: FristDaten = {
      titel: wert(f, 'titel'),
      art: wert(f, 'art') as Frist['art'],
      dauer,
      einheit: dauer === null ? null : (wert(f, 'einheit') as Einheit),
      nutzungen: zahlOderLeer(f, 'nutzungen'),
      zaehltAb: wert(f, 'zaehltAb'),
      zuletztErledigt: wert(f, 'zuletztErledigt') || null,
      vorwarnTage: Number(wert(f, 'vorwarnTage')),
    };
    await (alt ? api.fristAendern(alt.id, daten) : api.fristAnlegen(d.gegenstand.id, daten));
    await fertig();
  }

  return (
    <Karte
      symbol={BellRing}
      titel="Warnungen"
      aktion={
        <button type="button" className="still" aria-label="Warnung hinzufügen" onClick={() => setOffen('neu')}>
          Hinzufügen
        </button>
      }
    >
      {d.fristen.length === 0 && <p className="leer">Keine, z. B. „nach 10 Jahren zu alt“</p>}
      <ul className="eintraege">
        {d.fristen.map((f) => (
          <Zeile key={f.frist.id} {...f} oeffne={() => setOffen(f.frist)} erledige={() => setErledigt(f.frist)} />
        ))}
      </ul>
      {offen !== null && (
        <Fenster titel={alt ? 'Warnung bearbeiten' : 'Neue Warnung'} schliessen={() => setOffen(null)}>
          <Formular knopf="Speichern" senden={senden}>
            <Eingaben alt={alt} kaufdatum={d.gegenstand.kaufdatum} />
          </Formular>
          {alt && (
            <button type="button" className="still gefahr" onClick={() => void versuche(() => api.fristLoeschen(alt.id).then(fertig))}>
              Warnung löschen
            </button>
          )}
        </Fenster>
      )}
      {erledigt && (
        <Fenster titel={`${erledigt.titel} erledigt`} schliessen={() => setErledigt(null)}>
          <Formular
            knopf="Eintragen"
            senden={async (f) => {
              await api.fristErledigen(erledigt.id, wert(f, 'datum'), betragOderLeer(f, 'betrag', 'Betrag'));
              await fertig();
            }}
          >
            <div className="paar">
              <Feld titel="Tag" name="datum" type="date" min={d.gegenstand.kaufdatum} max={heute()} defaultValue={heute()} required />
              <Feld titel="Betrag" name="betrag" inputMode="decimal" placeholder="optional" />
            </div>
            <p className="leer">Steht danach auch im Verlauf unter „Pflege“.</p>
          </Formular>
        </Fenster>
      )}
    </Karte>
  );
}
