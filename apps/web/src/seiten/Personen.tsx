import { MailPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.ts';
import { Feld, Fenster, Formular, Karte, Ladezustand, passwortAus, useLaden, useMelder, wert } from '../bausteine.tsx';
import { zeitpunktText } from '../format.ts';

function Einladungslink({ link }: { link: string }) {
  const [kopiert, setKopiert] = useState(false);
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
  const [offen, setOffen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const { konten, einladungen } = daten;

  const einladen = () =>
    versuche(async () => {
      const { code } = await api.einladen();
      setLink(`${location.origin}/einladung#${code}`);
      await neuLaden();
    });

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
          <button type="button" onClick={() => setOffen(true)}>
            Konto anlegen
          </button>
        }
      >
        <ul className="eintraege">
          {konten.map((k) => (
            <li key={k.id}>
              <span className="avatar">{k.name.charAt(0).toUpperCase()}</span>
              <span className="wer">
                {k.name}
                {k.email !== k.name && <small>{k.email}</small>}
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
          <button type="button" onClick={() => void einladen()}>
            Einladen
          </button>
        }
      >
        {einladungen.length === 0 && <p className="leer">Keine offene Einladung</p>}
        <ul className="eintraege">
          {einladungen.map((e) => (
            <li key={e.id}>
              <span className="wer">
                Offener Link
                <small>gilt bis {zeitpunktText(e.gueltigBis)}</small>
              </span>
              <button type="button" className="still" onClick={() => void versuche(() => api.einladungZurueckziehen(e.id).then(neuLaden))}>
                Zurückziehen
              </button>
            </li>
          ))}
        </ul>
      </Karte>
      {link !== null && (
        <Fenster titel="Person einladen" schliessen={() => setLink(null)}>
          <Einladungslink link={link} />
        </Fenster>
      )}
      {offen && (
        <Fenster titel="Konto direkt anlegen" schliessen={() => setOffen(false)}>
          <Formular
            knopf="Anlegen"
            senden={async (f) => {
              await api.kontoAnlegen({ name: wert(f, 'name'), email: wert(f, 'email'), passwort: passwortAus(f) });
              setOffen(false);
              await neuLaden();
            }}
          >
            <Feld titel="Name" name="name" autoComplete="off" maxLength={80} required />
            <Feld titel="E-Mail" name="email" type="email" autoComplete="off" required />
            <Feld titel="Startpasswort" name="passwort" type="password" autoComplete="new-password" minLength={12} required hinweis="Mindestens 12 Zeichen. Du kennst es dann auch, eine Einladung ist sicherer." />
          </Formular>
        </Fenster>
      )}
    </main>
  );
}
