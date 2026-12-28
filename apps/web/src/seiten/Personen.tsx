import { MailPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.ts';
import { Feld, Fenster, Formular, Karte, Ladezustand, passwortAus, useLaden, useMelder, wert } from '../bausteine.tsx';
import { zeitpunktText } from '../format.ts';

function Einladen({ fertig }: { fertig: () => Promise<void> }) {
  const [link, setLink] = useState('');
  const [kopiert, setKopiert] = useState(false);

  if (link === '') {
    return (
      <Formular
        knopf="Link erstellen"
        senden={async (f) => {
          const { code } = await api.einladen(wert(f, 'email'));
          setLink(`${location.origin}/einladung#${code}`);
          await fertig();
        }}
      >
        <Feld titel="E-Mail" name="email" type="email" autoComplete="off" required hinweis="Damit meldet sich die Person später an." />
      </Formular>
    );
  }
  return (
    <div className="formular">
      <p>Schick diesen Link selbst weiter. Er gilt 7 Tage und nur einmal. Du siehst ihn nur jetzt.</p>
      <code>{link}</code>
      <button
        type="button"
        className="haupt"
        onClick={() => void navigator.clipboard.writeText(link).then(() => setKopiert(true))}
      >
        {kopiert ? 'Kopiert' : 'Link kopieren'}
      </button>
    </div>
  );
}

/** Nur für Admins. */
export function Administration() {
  const { daten, fehler, neuLaden } = useLaden(api.personen);
  const { versuche } = useMelder();
  const [offen, setOffen] = useState<'einladen' | 'anlegen' | null>(null);
  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const { konten, einladungen } = daten;

  return (
    <main>
      <header className="kopf">
        <h1>Administration</h1>
      </header>
      <Karte
        symbol={Users}
        titel="Personen"
        hinweis={konten.length === 1 ? '1 Konto' : `${String(konten.length)} Konten`}
        aktion={
          <button type="button" onClick={() => setOffen('anlegen')}>
            Konto anlegen
          </button>
        }
      >
        <ul className="eintraege">
          {konten.map((k) => (
            <li key={k.id}>
              <span className="avatar">{k.email.charAt(0).toUpperCase()}</span>
              <span className="wer">
                {k.email}
                <small>
                  dabei seit {zeitpunktText(k.angelegtAm)}
                  {!k.eingerichtet && ' · zweiter Faktor fehlt noch'}
                </small>
              </span>
              {k.admin && <span className="marker">Admin</span>}
            </li>
          ))}
        </ul>
      </Karte>
      <Karte
        symbol={MailPlus}
        titel="Einladungen"
        hinweis="Links für neue Personen"
        aktion={
          <button type="button" onClick={() => setOffen('einladen')}>
            Einladen
          </button>
        }
      >
        {einladungen.length === 0 && <p className="leer">Keine offene Einladung</p>}
        <ul className="eintraege">
          {einladungen.map((e) => (
            <li key={e.id}>
              <span className="wer">
                {e.email}
                <small>gilt bis {zeitpunktText(e.gueltigBis)}</small>
              </span>
              <button type="button" className="still" onClick={() => void versuche(() => api.einladungZurueckziehen(e.id).then(neuLaden))}>
                Zurückziehen
              </button>
            </li>
          ))}
        </ul>
      </Karte>
      {offen === 'einladen' && (
        <Fenster titel="Person einladen" schliessen={() => setOffen(null)}>
          <Einladen fertig={neuLaden} />
        </Fenster>
      )}
      {offen === 'anlegen' && (
        <Fenster titel="Konto direkt anlegen" schliessen={() => setOffen(null)}>
          <Formular
            knopf="Anlegen"
            senden={async (f) => {
              await api.kontoAnlegen(wert(f, 'email'), passwortAus(f));
              setOffen(null);
              await neuLaden();
            }}
          >
            <Feld titel="E-Mail" name="email" type="email" autoComplete="off" required />
            <Feld titel="Startpasswort" name="passwort" type="password" autoComplete="new-password" minLength={12} required hinweis="Mindestens 12 Zeichen. Du kennst es dann auch, eine Einladung ist sicherer." />
          </Formular>
        </Fenster>
      )}
    </main>
  );
}
