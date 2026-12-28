import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { AUFRUF } from './eingabe.ts';
import { oeffneLogin, type LoginEinstellungen } from '@follow/auth';

export interface Konsole {
  readonly fragePasswort: () => Promise<string>;
  readonly melde: (text: string) => void;
}

const BEFEHLE = ['add', 'password', 'reset-2fa', 'make-admin', 'remove-admin'];

const HILFE = `Befehle:
  ${AUFRUF} user add <email> <name>     neues Konto, das erste wird Admin
  ${AUFRUF} user password <email>       Passwort neu setzen
  ${AUFRUF} user reset-2fa <email>      zweiten Faktor neu einrichten lassen
  ${AUFRUF} user make-admin <email>     zum Admin machen
  ${AUFRUF} user remove-admin <email>   Adminrechte entziehen`;

/** Konten verwalten, auch bei laufendem Server. */
export async function fuehreKontobefehlAus(
  [befehl, email, ...namensteile]: readonly string[],
  einstellungen: LoginEinstellungen,
  { fragePasswort, melde }: Konsole,
): Promise<void> {
  const name = namensteile.join(' ');
  if (!email || !BEFEHLE.includes(befehl ?? '') || (befehl === 'add' && name.trim() === '')) {
    throw new Error(HILFE);
  }
  await mkdir(path.dirname(einstellungen.datei), { recursive: true });
  const login = await oeffneLogin(einstellungen);
  try {
    switch (befehl) {
      case 'add':
        await login.verwaltung.kontoAnlegen({ name, email, passwort: await fragePasswort() });
        melde('Konto angelegt. Beim ersten Anmelden wird der zweite Faktor eingerichtet.');
        break;
      case 'password':
        await login.verwaltung.passwortSetzen(email, await fragePasswort());
        melde('Passwort gesetzt. Alle Geräte sind abgemeldet.');
        break;
      case 'reset-2fa':
        await login.verwaltung.zweitenFaktorZuruecksetzen(email);
        melde('Zweiter Faktor entfernt. Alle Geräte sind abgemeldet.');
        break;
      case 'make-admin':
        login.verwaltung.adminSetzen(email, true);
        melde(`${email} ist jetzt Admin.`);
        break;
      default:
        login.verwaltung.adminSetzen(email, false);
        melde(`${email} ist kein Admin mehr.`);
    }
  } finally {
    await login.schliesse();
  }
}
