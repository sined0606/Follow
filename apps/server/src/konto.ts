import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { oeffneLogin, type LoginEinstellungen } from '@follow/auth';

export interface Konsole {
  readonly fragePasswort: () => Promise<string>;
  readonly melde: (text: string) => void;
}

const HILFE = `Befehle:
  pnpm konto anlegen <email>             neues Konto
  pnpm konto passwort <email>            Passwort neu setzen
  pnpm konto 2fa-zuruecksetzen <email>   zweiten Faktor neu einrichten lassen`;

/** Konten verwalten, auch bei laufendem Server. */
export async function fuehreKontobefehlAus(
  [befehl, email]: readonly string[],
  einstellungen: LoginEinstellungen,
  { fragePasswort, melde }: Konsole,
): Promise<void> {
  if (!email || !['anlegen', 'passwort', '2fa-zuruecksetzen'].includes(befehl ?? '')) {
    throw new Error(HILFE);
  }
  await mkdir(path.dirname(einstellungen.datei), { recursive: true });
  const login = await oeffneLogin(einstellungen);
  try {
    switch (befehl) {
      case 'anlegen':
        await login.verwaltung.kontoAnlegen(email, await fragePasswort());
        melde('Konto angelegt. Beim ersten Anmelden wird der zweite Faktor eingerichtet.');
        break;
      case 'passwort':
        await login.verwaltung.passwortSetzen(email, await fragePasswort());
        melde('Passwort gesetzt. Alle Geräte sind abgemeldet.');
        break;
      default:
        await login.verwaltung.zweitenFaktorZuruecksetzen(email);
        melde('Zweiter Faktor entfernt. Alle Geräte sind abgemeldet.');
    }
  } finally {
    await login.schliesse();
  }
}
