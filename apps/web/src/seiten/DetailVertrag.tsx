import { ReceiptText, Repeat } from 'lucide-react';
import { useState } from 'react';
import { api, type Preis, type Vertrag as VertragEintrag, type VertragStand, type Zahlung } from '../api.ts';
import { betrag, Feld, Fenster, Formular, Karte, useMelder, wert } from '../bausteine.tsx';
import { centAlsEingabe, datumText, euro, heute, laufzeitText, preisText, tagDanach, zahlweiseText } from '../format.ts';
import type { AbschnittProps } from './Detail.tsx';
import { vertragAus, VertragFelder } from './VertragFelder.tsx';

const KURZ = 5;
const zeitraum = ({ von, bis }: { von: string; bis: string | null }) =>
  bis === null ? `seit ${datumText(von)}` : `${datumText(von)} – ${datumText(bis)}`;

function standText({ laeuftBis, verlaengertSich, gekuendigt, abgelaufen }: VertragStand): string {
  const tag = datumText(laeuftBis);
  if (abgelaufen) return `Abgelaufen am ${tag}`;
  if (gekuendigt) return `Gekündigt, läuft bis ${tag}`;
  return verlaengertSich ? `Läuft bis ${tag}, verlängert sich dann` : `Läuft ab am ${tag}`;
}

type Offen = 'kuendigen' | 'verlaengern' | 'preis' | VertragEintrag;

function VertragFenster({ offen, d, stand, letzter, fertig, schliessen }: {
  offen: Offen;
  d: AbschnittProps['d'];
  stand: VertragStand;
  letzter: VertragEintrag;
  fertig: () => Promise<void>;
  schliessen: () => void;
}) {
  const { versuche } = useMelder();
  const gId = d.gegenstand.id;
  if (offen === 'kuendigen') {
    return (
      <Fenster titel="Kündigen" schliessen={schliessen}>
        <Formular knopf="Kündigung eintragen" senden={(f) => api.kuendigen(letzter.id, wert(f, 'zum')).then(fertig)}>
          <Feld titel="Letzter Tag" name="zum" type="date" min={letzter.von} defaultValue={stand.kuendbarZum ?? stand.laeuftBis} hinweis="Vorgeschlagen ist das nächste mögliche Ende." required />
          <p className="leer">Follow merkt sich das nur. Beim Anbieter kündigst du selbst.</p>
        </Formular>
      </Fenster>
    );
  }
  if (offen === 'preis') {
    return (
      <Fenster titel="Neuer Preis" schliessen={schliessen}>
        <Formular
          knopf="Speichern"
          senden={(f) =>
            api.preisSetzen(gId, { ab: wert(f, 'ab'), betragCent: betrag(f, 'betrag', 'Preis'), einmalig: false }).then(fertig)
          }
        >
          <div className="paar">
            <Feld titel={preisText(letzter.zahlDauer, letzter.zahlEinheit)} name="betrag" inputMode="decimal" placeholder="0,00" required />
            <Feld titel="Gilt ab" name="ab" type="date" min={letzter.von} defaultValue={d.naechsteZahlung?.von ?? heute()} hinweis="Zählt ab der nächsten Zahlung an oder nach diesem Tag." required />
          </div>
        </Formular>
      </Fenster>
    );
  }
  if (offen === 'verlaengern') {
    return (
      <Fenster titel="Verlängern" schliessen={schliessen}>
        <Formular knopf="Speichern" senden={(f) => api.verlaengern(gId, vertragAus(f)).then(fertig)}>
          <VertragFelder alt={letzter} von={tagDanach(stand.laeuftBis)} />
        </Formular>
      </Fenster>
    );
  }
  return (
    <Fenster titel="Vertrag ändern" schliessen={schliessen}>
      <Formular knopf="Speichern" senden={(f) => api.vertragAendern(offen.id, vertragAus(f)).then(fertig)}>
        <p className="leer">Gilt rückwirkend für den ganzen Vertrag. Hat sich nur der Preis geändert, nimm „Neuer Preis“.</p>
        <VertragFelder alt={offen} />
      </Formular>
      {offen.id === letzter.id && d.vertraege.length > 1 && (
        <button type="button" className="still gefahr" onClick={() => void versuche(() => api.vertragLoeschen(offen.id).then(fertig))}>
          Verlängerung löschen
        </button>
      )}
    </Fenster>
  );
}

export function Vertrag({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [offen, setOffen] = useState<Offen | null>(null);
  const { vertrag: stand, naechsteZahlung: naechste } = d;
  const [letzter] = d.vertraege;
  if (!stand || !letzter) return null;
  const fertig = async () => {
    setOffen(null);
    await neuLaden();
  };
  // Vergangene Preise stecken schon in den Zahlungen.
  const [begonnen] = d.zahlungen;
  const kommende = d.preise.filter((p) => !p.einmalig && (!begonnen || p.ab > begonnen.von));

  return (
    <Karte symbol={Repeat} titel="Vertrag">
      <p className="stand">
        <strong>{standText(stand)}</strong>
        {stand.kuendigenBis !== null && <span>Kündigen bis {datumText(stand.kuendigenBis)}</span>}
        {naechste && (
          <small>
            Nächste Zahlung am {datumText(naechste.von)}: {euro(naechste.betragCent)}
          </small>
        )}
      </p>
      <ul className="eintraege">
        {kommende.map((p) => (
          <li key={p.id}>
            <span>
              {euro(p.betragCent)} ab {datumText(p.ab)}
              <small>Neuer Preis</small>
            </span>
            <button type="button" className="still" aria-label="Preis entfernen" onClick={() => void versuche(() => api.preisLoeschen(p.id).then(neuLaden))}>
              Entfernen
            </button>
          </li>
        ))}
        {d.vertraege.map((v) => (
          <li key={v.id}>
            <button type="button" className="eintrag" onClick={() => setOffen(v)}>
              <span>
                {zeitraum(v)}
                <small>
                  {euro(v.betragCent)} {zahlweiseText(v.zahlDauer, v.zahlEinheit)} · Laufzeit {laufzeitText(v.dauer, v.einheit)}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="knoepfe">
        {stand.verlaengertSich && (
          <button type="button" onClick={() => setOffen('kuendigen')}>
            Kündigen
          </button>
        )}
        {stand.gekuendigt && (
          <button type="button" onClick={() => void versuche(() => api.kuendigungZuruecknehmen(letzter.id).then(neuLaden))}>
            Kündigung zurücknehmen
          </button>
        )}
        {!stand.verlaengertSich && (
          <button type="button" onClick={() => setOffen('verlaengern')}>
            Verlängern
          </button>
        )}
        {naechste && (
          <button type="button" onClick={() => setOffen('preis')}>
            Neuer Preis
          </button>
        )}
      </div>
      {offen !== null && (
        <VertragFenster offen={offen} d={d} stand={stand} letzter={letzter} fertig={fertig} schliessen={() => setOffen(null)} />
      )}
    </Karte>
  );
}

/** Alle begonnenen Zahlungen. Jede lässt sich einzeln korrigieren, z. B. nach einer Erstattung. */
export function Zahlungen({ d, neuLaden }: AbschnittProps) {
  const { versuche } = useMelder();
  const [alle, setAlle] = useState(false);
  const [offen, setOffen] = useState<Zahlung | null>(null);
  if (!d.vertrag) return null;
  const fertig = async () => {
    setOffen(null);
    await neuLaden();
  };
  const korrektur = (z: Zahlung): Preis | undefined => d.preise.find((p) => p.einmalig && p.ab === z.von);
  const alt = offen && korrektur(offen);

  return (
    <Karte symbol={ReceiptText} titel="Zahlungen">
      <ul className="eintraege">
        {d.zahlungen.slice(0, alle ? undefined : KURZ).map((z) => (
          <li key={z.von}>
            <button type="button" className="eintrag" onClick={() => setOffen(z)}>
              <span>
                {zeitraum(z)}
                {korrektur(z) && <small>korrigiert</small>}
              </span>
              <strong>{euro(z.betragCent)}</strong>
            </button>
          </li>
        ))}
      </ul>
      {!alle && d.zahlungen.length > KURZ && (
        <button type="button" className="still" onClick={() => setAlle(true)}>
          Alle {String(d.zahlungen.length)} zeigen
        </button>
      )}
      {offen && (
        <Fenster titel={`Zahlung vom ${datumText(offen.von)}`} schliessen={() => setOffen(null)}>
          <Formular
            knopf="Speichern"
            senden={(f) =>
              api.preisSetzen(d.gegenstand.id, { ab: offen.von, betragCent: betrag(f, 'betrag', 'Betrag'), einmalig: true }).then(fertig)
            }
          >
            <Feld titel="Betrag" name="betrag" inputMode="decimal" defaultValue={centAlsEingabe(offen.betragCent)} hinweis="Gilt nur für diese Zahlung, z. B. nach einer Teilerstattung." required />
          </Formular>
          {alt && (
            <button type="button" className="still gefahr" onClick={() => void versuche(() => api.preisLoeschen(alt.id).then(fertig))}>
              Korrektur zurücknehmen
            </button>
          )}
        </Fenster>
      )}
    </Karte>
  );
}
