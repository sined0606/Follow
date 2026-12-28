import { useMemo, useState } from 'react';
import { encode } from 'uqr';
import { api, type Einrichtung } from '../api.ts';
import { Feld, Formular, passwortAus, wert } from '../bausteine.tsx';
import { BackupCodes } from './BackupCodes.tsx';

function QrCode({ inhalt }: { inhalt: string }) {
  const { size, data } = useMemo(() => encode(inhalt, { border: 2 }), [inhalt]);
  const punkte = data.flatMap((zeile, y) => zeile.flatMap((an, x) => (an ? [`M${String(x)} ${String(y)}h1v1h-1z`] : [])));
  return (
    <svg className="qr" role="img" aria-label="QR-Code" viewBox={`0 0 ${String(size)} ${String(size)}`} shapeRendering="crispEdges">
      <path d={punkte.join('')} />
    </svg>
  );
}

/** Erste Anmeldung: Ohne zweiten Faktor geht es nicht weiter. */
export function Einrichten({ fertig }: { fertig: () => Promise<void> }) {
  const [daten, setDaten] = useState<Einrichtung | null>(null);

  return (
    <main className="tuer">
      <h1>
        Zweiter Faktor
        <small>Einmal einrichten, dann geht es los</small>
      </h1>
      {daten === null ? (
        <Formular key="passwort" knopf="Weiter" senden={async (f) => setDaten(await api.einrichten(passwortAus(f)))}>
          <Feld titel="Passwort" name="passwort" type="password" autoComplete="current-password" required autoFocus hinweis="Zur Sicherheit noch einmal." />
        </Formular>
      ) : (
        <>
          <section>
            <h2>Mit der Authenticator-App verbinden</h2>
            <a className="knopf" href={daten.totpAdresse}>
              Auf diesem Handy öffnen
            </a>
            <p>Oder mit einem anderen Gerät scannen:</p>
            <QrCode inhalt={daten.totpAdresse} />
            <p>
              Von Hand: <code>{new URL(daten.totpAdresse).searchParams.get('secret')}</code>
            </p>
          </section>
          <BackupCodes codes={daten.backupCodes} />
          <Formular
            key="code"
            knopf="Codes gesichert, fertig"
            senden={async (f) => {
              await api.code('totp', wert(f, 'code').replace(/\s/g, ''));
              await fertig();
            }}
          >
            <Feld titel="Code aus der App" name="code" inputMode="numeric" autoComplete="one-time-code" required />
          </Formular>
        </>
      )}
      <button type="button" className="still" onClick={() => void api.abmelden().finally(() => void fertig())}>
        Abmelden
      </button>
    </main>
  );
}
