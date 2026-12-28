import { useState } from 'react';
import { api } from '../api.ts';
import { Eingabefehler, Feld, Formular, Ladezustand, passwortAus, useLaden, wert } from '../bausteine.tsx';
import { gehe } from '../router.tsx';

/** Der Code steht hinter dem #. So schickt ihn der Browser nie in einer Adresse mit. */
export function Einladung({ fertig }: { fertig: () => Promise<void> }) {
  const [code] = useState(() => location.hash.slice(1));
  const { daten: gueltig, fehler, neuLaden } = useLaden(() => api.einladung(code).then(() => true));

  if (!gueltig) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  return (
    <main className="tuer">
      <h1>
        Willkommen bei Follow
        <small>Leg dein Konto an</small>
      </h1>
      <Formular
        knopf="Konto erstellen"
        senden={async (f) => {
          const passwort = passwortAus(f);
          if (passwort !== passwortAus(f, 'nochmal')) throw new Eingabefehler('Die Passwörter sind verschieden');
          const email = wert(f, 'email');
          await api.einladungAnnehmen(code, { name: wert(f, 'name'), email, passwort });
          await api.anmelden(email, passwort);
          await fertig();
          gehe('/', { ersetzen: true });
        }}
      >
        <Feld titel="Name" name="name" autoComplete="name" maxLength={80} required autoFocus />
        <Feld titel="E-Mail" name="email" type="email" autoComplete="username" required hinweis="Damit meldest du dich später an." />
        <Feld titel="Passwort" name="passwort" type="password" autoComplete="new-password" minLength={12} required hinweis="Mindestens 12 Zeichen" />
        <Feld titel="Passwort wiederholen" name="nochmal" type="password" autoComplete="new-password" required />
      </Formular>
    </main>
  );
}
