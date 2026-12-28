import { useState } from 'react';
import { api } from '../api.ts';
import { Eingabefehler, Feld, Formular, Ladezustand, passwortAus, useLaden } from '../bausteine.tsx';
import { gehe } from '../router.tsx';

/** Der Code steht hinter dem #. So schickt ihn der Browser nie in einer Adresse mit. */
export function Einladung({ fertig }: { fertig: () => Promise<void> }) {
  const [code] = useState(() => location.hash.slice(1));
  const { daten, fehler, neuLaden } = useLaden(() => api.einladung(code));

  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  return (
    <main className="tuer">
      <h1>
        Willkommen bei Follow
        <small>Konto für {daten.email}</small>
      </h1>
      <Formular
        knopf="Konto erstellen"
        senden={async (f) => {
          const passwort = passwortAus(f);
          if (passwort !== passwortAus(f, 'nochmal')) throw new Eingabefehler('Die Passwörter sind verschieden');
          await api.einladungAnnehmen(code, passwort);
          await api.anmelden(daten.email, passwort);
          await fertig();
          gehe('/', { ersetzen: true });
        }}
      >
        <input type="email" name="email" autoComplete="username" value={daten.email} readOnly hidden />
        <Feld titel="Passwort" name="passwort" type="password" autoComplete="new-password" minLength={12} required autoFocus hinweis="Mindestens 12 Zeichen" />
        <Feld titel="Passwort wiederholen" name="nochmal" type="password" autoComplete="new-password" required />
      </Formular>
    </main>
  );
}
