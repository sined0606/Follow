import { ChevronRight, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api.ts';
import { Feld, Fenster, Formular, Karte, Ladezustand, passwortAus, useLaden, useMelder } from '../bausteine.tsx';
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

export function Konto({ email, admin, abgemeldet }: { email: string; admin: boolean; abgemeldet: () => Promise<void> }) {
  const { daten: geraete, fehler, neuLaden } = useLaden(api.geraete);
  const { versuche } = useMelder();
  const [codes, setCodes] = useState<string[] | 'fragen' | null>(null);

  return (
    <main>
      <header className="kopf">
        <h1>Konto</h1>
      </header>
      <p className="info">{email}</p>
      {admin && (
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
              await abgemeldet();
            })
          }
        >
          Abmelden
        </button>
        </div>
      </Karte>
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
