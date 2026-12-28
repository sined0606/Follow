import { ChevronRight, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { useState } from 'react';
import { api, type Anmeldestand } from '../api.ts';
import { Feld, Fenster, Formular, Karte, Ladezustand, passwortAus, useLaden, useMelder, wert } from '../bausteine.tsx';
import { zeitpunktText } from '../format.ts';
import { gehe, Link } from '../router.tsx';
import { BackupCodes } from './BackupCodes.tsx';

/** Kurzer Name aus der Browserkennung, nur zur Wiedererkennung. */
function geraetename(kennung: string): string {
  const finde = (paare: [RegExp, string][]) => paare.find(([muster]) => muster.test(kennung))?.[1];
  const browser = finde([[/Edg/, 'Edge'], [/Firefox/, 'Firefox'], [/Chrome/, 'Chrome'], [/Safari/, 'Safari']]);
  const system = finde([[/Android/, 'Android'], [/iPhone|iPad/, 'iOS'], [/Windows/, 'Windows'], [/Mac/, 'Mac'], [/Linux/, 'Linux']]);
  return [browser, system].filter(Boolean).join(' auf ') || 'Unbekanntes Gerät';
}

export function Konto({ stand, neuLaden: standNeuLaden }: { stand: Anmeldestand; neuLaden: () => Promise<void> }) {
  const { daten: geraete, fehler, neuLaden } = useLaden(api.geraete);
  const { versuche } = useMelder();
  const [codes, setCodes] = useState<string[] | 'fragen' | null>(null);
  const [umbenennen, setUmbenennen] = useState(false);
  const name = stand.name ?? '';

  return (
    <main>
      <header className="kopf">
        <h1>Konto</h1>
      </header>
      <ul className="liste">
        <li className="zeile">
          <span className="wer">
            <strong>{name}</strong>
            {stand.email !== name && <small>{stand.email}</small>}
          </span>
          <button type="button" className="still" onClick={() => setUmbenennen(true)}>
            Name ändern
          </button>
        </li>
      </ul>
      {stand.admin && (
        <ul className="liste">
          <li>
            <Link href="/admin" className="zeile">
              <span className="symbol">
                <Users aria-hidden size={18} />
              </span>
              <span className="wer">
                <strong>Administration</strong>
                <small>Personen und Einladungen</small>
              </span>
              <ChevronRight aria-hidden size={18} />
            </Link>
          </li>
        </ul>
      )}
      <Karte symbol={Smartphone} titel="Aktive Geräte">
        {!geraete && <Ladezustand fehler={fehler} neuLaden={neuLaden} />}
        <ul className="eintraege">
          {geraete?.map((g) => (
            <li key={g.id}>
              <span>
                {geraetename(g.browser)}
                <small>{g.aktuell ? 'dieses Gerät' : `zuletzt ${zeitpunktText(g.zuletztAktiv)} · ${g.ip}`}</small>
              </span>
              {!g.aktuell && (
                <button type="button" className="still" onClick={() => void versuche(() => api.geraetAbmelden(g.id).then(neuLaden))}>
                  Abmelden
                </button>
              )}
            </li>
          ))}
        </ul>
      </Karte>
      <Karte symbol={ShieldCheck} titel="Sicherheit">
        <div className="knoepfe">
        <button type="button" onClick={() => setCodes('fragen')}>
          Neue Backup-Codes
        </button>
        <button
          type="button"
          onClick={() =>
            void versuche(async () => {
              await api.abmelden();
              gehe('/', { ersetzen: true });
              await standNeuLaden();
            })
          }
        >
          Abmelden
        </button>
        </div>
      </Karte>
      <p className="info">
        <a href="https://github.com/sined0606/Follow" target="_blank" rel="noreferrer">
          Quellcode (AGPL-3.0)
        </a>
      </p>
      {umbenennen && (
        <Fenster titel="Name ändern" schliessen={() => setUmbenennen(false)}>
          <Formular
            knopf="Speichern"
            senden={async (f) => {
              await api.umbenennen(wert(f, 'name'));
              await standNeuLaden();
              setUmbenennen(false);
            }}
          >
            <Feld titel="Name" name="name" autoComplete="name" maxLength={80} defaultValue={name} required />
          </Formular>
        </Fenster>
      )}
      {codes !== null && (
        <Fenster titel="Neue Backup-Codes" schliessen={() => setCodes(null)}>
          {codes === 'fragen' ? (
            <Formular knopf="Codes erzeugen" senden={async (f) => setCodes((await api.backupCodes(passwortAus(f))).backupCodes)}>
              <Feld titel="Passwort" name="passwort" type="password" autoComplete="current-password" required hinweis="Die alten Codes gelten danach nicht mehr." />
            </Formular>
          ) : (
            <BackupCodes codes={codes} />
          )}
        </Fenster>
      )}
    </main>
  );
}
