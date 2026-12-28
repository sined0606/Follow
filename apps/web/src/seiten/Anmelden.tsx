import { useState } from 'react';
import { api } from '../api.ts';
import { Feld, Formular, passwortAus, wert } from '../bausteine.tsx';

export function Anmelden({ fertig }: { fertig: () => Promise<void> }) {
  const [schritt, setSchritt] = useState<'passwort' | 'totp' | 'backup'>('passwort');

  return (
    <main className="tuer">
      <h1>
        Follow
        <small>Item Cost Tracker</small>
      </h1>
      {schritt === 'passwort' ? (
        <Formular
          key="passwort"
          knopf="Anmelden"
          senden={async (f) => {
            const { naechsterSchritt } = await api.anmelden(wert(f, 'email'), passwortAus(f));
            if (naechsterSchritt === 'code') setSchritt('totp');
            else await fertig();
          }}
        >
          <Feld titel="E-Mail" name="email" type="email" autoComplete="username" required autoFocus />
          <Feld titel="Passwort" name="passwort" type="password" autoComplete="current-password" required />
        </Formular>
      ) : (
        <>
          <Formular
            key={schritt}
            knopf="Bestätigen"
            senden={async (f) => {
              await api.code(schritt, wert(f, 'code').replace(schritt === 'totp' ? /\s/g : /^\s+/, ''));
              await fertig();
            }}
          >
            {schritt === 'totp' ? (
              <Feld titel="Code aus der App" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus />
            ) : (
              <Feld titel="Backup-Code" name="code" autoComplete="off" autoCapitalize="none" required autoFocus hinweis="Jeder Code gilt nur einmal." />
            )}
          </Formular>
          <button type="button" className="still" onClick={() => setSchritt(schritt === 'totp' ? 'backup' : 'totp')}>
            {schritt === 'totp' ? 'Backup-Code verwenden' : 'Code aus der App verwenden'}
          </button>
          <button type="button" className="still" onClick={() => setSchritt('passwort')}>
            Zurück
          </button>
        </>
      )}
    </main>
  );
}
