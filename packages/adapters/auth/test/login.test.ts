import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { oeffneLogin, type Login, type LoginEinstellungen } from '../src/index.ts';
import { cookieGlas, totpCode } from './totp.ts';

const EMAIL = 'anna@example.org';
const PASSWORT = 'ein langes Passwort';

let ordner = '';
let einstellungen: LoginEinstellungen;
let login: Login;

beforeEach(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-login-'));
  einstellungen = {
    datei: path.join(ordner, 'login.db'),
    adresse: 'https://follow.example',
    geheimnis: 'x'.repeat(40),
    sitzungTage: 30,
  };
  login = await oeffneLogin(einstellungen);
  await login.verwaltung.kontoAnlegen({ name: 'Test', email: EMAIL, passwort: PASSWORT });
});
afterEach(async () => {
  await login.schliesse();
  await rm(ordner, { recursive: true });
});

/** Ein Gerät mit eigenem Cookie-Speicher und eigener IP. */
function geraet(ip: string, browser = 'Testbrowser') {
  const glas = cookieGlas();
  const wer = () => ({ cookie: glas.kopf(), ip, browser });
  const merke = <T extends { cookies: readonly string[] }>(antwort: T): T => {
    glas.nimm(antwort.cookies);
    return antwort;
  };
  return {
    wer,
    anmelden: async (passwort = PASSWORT, email = EMAIL) =>
      merke(await login.anmelden(wer(), email, passwort)),
    code: async (code: string) => merke(await login.bestaetigen(wer(), 'totp', code)),
    backup: async (code: string) => merke(await login.bestaetigen(wer(), 'backup', code)),
    einrichten: async (passwort = PASSWORT) => merke(await login.einrichten(wer(), passwort)),
    sitzung: () => login.sitzung(wer()),
  };
}

async function eingerichtet() {
  const handy = geraet('10.0.0.1', 'Handy');
  await handy.anmelden();
  const { totpAdresse, backupCodes } = await handy.einrichten();
  await handy.code(totpCode(totpAdresse));
  return { handy, totpAdresse, backupCodes };
}

describe('Konto', () => {
  test('Passwort braucht mindestens 12 Zeichen', async () => {
    await expect(login.verwaltung.kontoAnlegen({ name: 'Test', email: 'b@example.org', passwort: '12345678901' })).rejects.toThrow('12');
    await login.verwaltung.kontoAnlegen({ name: 'Test', email: 'b@example.org', passwort: '123456789012' });
  });

  test('dieselbe E-Mail gibt es nur einmal, auch bei anderer Schreibweise', async () => {
    await expect(login.verwaltung.kontoAnlegen({ name: 'Test', email: 'Anna@Example.org', passwort: PASSWORT })).rejects.toThrow('gibt es schon');
  });

  test('ungültige E-Mail wird abgelehnt', async () => {
    await expect(login.verwaltung.kontoAnlegen({ name: 'Test', email: 'anna', passwort: PASSWORT })).rejects.toThrow('E-Mail');
  });
});

describe('Anmelden', () => {
  test('falsches Passwort und unbekannte E-Mail sind nicht unterscheidbar', async () => {
    const falsch = await geraet('10.0.0.1').anmelden('falsches Passwort');
    const unbekannt = await geraet('10.0.0.2').anmelden(PASSWORT, 'x@example.org');
    expect(falsch).toEqual({ ergebnis: 'abgelehnt', cookies: [] });
    expect(unbekannt).toEqual(falsch);
  });

  test('ohne 2FA gibt es eine Sitzung, die als nicht eingerichtet gilt', async () => {
    const g = geraet('10.0.0.1');
    expect((await g.anmelden()).ergebnis).toBe('angemeldet');
    expect(await g.sitzung()).toMatchObject({ email: EMAIL, eingerichtet: false });
  });

  test('Cookie ist HttpOnly, Secure, SameSite und gilt die eingestellten Tage', async () => {
    const { cookies } = await geraet('10.0.0.1').anmelden();
    const sitzung = cookies.find((c) => c.includes('session_token'));
    for (const teil of ['HttpOnly', 'Secure', 'SameSite=Lax', `Max-Age=${String(30 * 86_400)}`]) {
      expect(sitzung).toContain(teil);
    }
  });

  test('Sitzungsdauer ist einstellbar', async () => {
    await login.schliesse();
    login = await oeffneLogin({ ...einstellungen, sitzungTage: 7 });
    const { cookies } = await geraet('10.0.0.1').anmelden();
    expect(cookies.join()).toContain(`Max-Age=${String(7 * 86_400)}`);
  });

  test('zu viele Versuche werden je IP gebremst, auch nach einem Neustart', async () => {
    const angreifer = geraet('10.0.0.66');
    const ergebnisse: string[] = [];
    for (let i = 0; i < 6; i++) ergebnisse.push((await angreifer.anmelden('falsch falsch')).ergebnis);
    expect(ergebnisse).toEqual([...Array<string>(5).fill('abgelehnt'), 'gebremst']);
    await login.schliesse();
    login = await oeffneLogin(einstellungen);
    expect((await angreifer.anmelden()).ergebnis).toBe('gebremst');
    expect((await geraet('10.0.0.1').anmelden()).ergebnis).toBe('angemeldet');
  });
});

describe('Zweiter Faktor', () => {
  test('Einrichten gilt erst nach dem ersten richtigen Code', async () => {
    const g = geraet('10.0.0.1');
    await g.anmelden();
    expect((await g.einrichten('falsches Passwort')).ergebnis).toBe('abgelehnt');
    const { totpAdresse, backupCodes } = await g.einrichten();
    expect(totpAdresse).toMatch(/^otpauth:\/\/totp\/Follow/);
    expect(backupCodes).toHaveLength(10);
    expect((await g.code('000000')).ergebnis).toBe('abgelehnt');
    expect((await g.sitzung())?.eingerichtet).toBe(false);
    expect((await g.code(totpCode(totpAdresse))).ergebnis).toBe('angemeldet');
    expect((await g.sitzung())?.eingerichtet).toBe(true);
  });

  test('Einrichten beendet ältere Sitzungen, die nur das Passwort kannten', async () => {
    const alt = geraet('10.0.0.9');
    await alt.anmelden();
    await eingerichtet();
    expect(await alt.sitzung()).toBeNull();
  });

  test('Passwort ohne zweiten Faktor reicht nicht', async () => {
    await eingerichtet();
    const g = geraet('10.0.0.2');
    expect((await g.anmelden()).ergebnis).toBe('zweiter_faktor');
    expect(await g.sitzung()).toBeNull();
    expect((await g.einrichten()).ergebnis).toBe('abgelehnt');
    expect((await g.code('000000')).ergebnis).toBe('abgelehnt');
    expect(await g.sitzung()).toBeNull();
  });

  test('Code allein ohne Passwort reicht nicht', async () => {
    const { totpAdresse } = await eingerichtet();
    const g = geraet('10.0.0.2');
    expect((await g.code(totpCode(totpAdresse))).ergebnis).toBe('abgelehnt');
    expect(await g.sitzung()).toBeNull();
  });

  test('Passwort und Code melden an', async () => {
    const { totpAdresse } = await eingerichtet();
    const g = geraet('10.0.0.2');
    await g.anmelden();
    expect((await g.code(totpCode(totpAdresse))).ergebnis).toBe('angemeldet');
    expect(await g.sitzung()).toMatchObject({ email: EMAIL, eingerichtet: true });
  });

  test('ein Backup-Code funktioniert genau einmal', async () => {
    const { backupCodes } = await eingerichtet();
    const [code = ''] = backupCodes;
    const a = geraet('10.0.0.2');
    await a.anmelden();
    expect((await a.backup(code)).ergebnis).toBe('angemeldet');
    const b = geraet('10.0.0.3');
    await b.anmelden();
    expect((await b.backup(code)).ergebnis).toBe('abgelehnt');
    expect(await b.sitzung()).toBeNull();
  });

  test('neue Backup-Codes brauchen das Passwort und ersetzen die alten', async () => {
    const { handy, backupCodes } = await eingerichtet();
    expect((await login.neueBackupCodes(handy.wer(), 'falsches Passwort')).ergebnis).toBe('abgelehnt');
    const neu = await login.neueBackupCodes(handy.wer(), PASSWORT);
    expect(neu.backupCodes).toHaveLength(10);
    const g = geraet('10.0.0.2');
    await g.anmelden();
    expect((await g.backup(backupCodes[0] ?? '')).ergebnis).toBe('abgelehnt');
    expect((await g.backup(neu.backupCodes[0] ?? '')).ergebnis).toBe('angemeldet');
  });

  test('eingerichtete 2FA lässt sich nicht einfach neu einrichten', async () => {
    const { handy, totpAdresse } = await eingerichtet();
    expect((await handy.einrichten()).ergebnis).toBe('abgelehnt');
    const g = geraet('10.0.0.2');
    await g.anmelden();
    expect((await g.code(totpCode(totpAdresse))).ergebnis).toBe('angemeldet');
  });
});

describe('Aktive Geräte', () => {
  test('zeigt Sitzungen ohne Token und meldet einzelne ab', async () => {
    const { handy, totpAdresse } = await eingerichtet();
    const laptop = geraet('10.0.0.2', 'Laptop');
    await laptop.anmelden();
    await laptop.code(totpCode(totpAdresse));

    const liste = await login.geraete(handy.wer());
    expect(liste.map((g) => [g.browser, g.ip, g.aktuell]).sort()).toEqual([
      ['Handy', '10.0.0.1', true],
      ['Laptop', '10.0.0.2', false],
    ]);
    expect(JSON.stringify(liste)).not.toContain('token');

    const ziel = liste.find((g) => !g.aktuell)?.id ?? '';
    expect(await login.geraetAbmelden(handy.wer(), ziel)).toBe(true);
    expect(await laptop.sitzung()).toBeNull();
    expect(await handy.sitzung()).not.toBeNull();
  });

  test('fremde Geräte lassen sich weder sehen noch abmelden', async () => {
    const { handy } = await eingerichtet();
    await login.verwaltung.kontoAnlegen({ name: 'Test', email: 'bert@example.org', passwort: PASSWORT });
    const bert = geraet('10.0.0.3');
    await bert.anmelden(PASSWORT, 'bert@example.org');
    const [meins] = await login.geraete(handy.wer());
    expect((await login.geraete(bert.wer())).map((g) => g.id)).not.toContain(meins?.id);
    expect(await login.geraetAbmelden(bert.wer(), meins?.id ?? '')).toBe(false);
    expect(await handy.sitzung()).not.toBeNull();
  });

  test('abmelden beendet die eigene Sitzung auf dem Server', async () => {
    const { handy } = await eingerichtet();
    const vorher = handy.wer();
    await login.abmelden(vorher);
    expect(await login.sitzung(vorher)).toBeNull();
  });
});

describe('Zurücksetzen auf dem Server', () => {
  test('neues Passwort beendet alle Sitzungen, 2FA bleibt Pflicht', async () => {
    const { handy, totpAdresse } = await eingerichtet();
    await expect(login.verwaltung.passwortSetzen(EMAIL, 'kurz')).rejects.toThrow('12');
    await login.verwaltung.passwortSetzen(EMAIL, 'ganz neues Passwort');
    expect(await handy.sitzung()).toBeNull();
    const g = geraet('10.0.0.2');
    expect((await g.anmelden()).ergebnis).toBe('abgelehnt');
    expect((await g.anmelden('ganz neues Passwort')).ergebnis).toBe('zweiter_faktor');
    expect((await g.code(totpCode(totpAdresse))).ergebnis).toBe('angemeldet');
  });

  test('2FA zurücksetzen beendet alle Sitzungen und verlangt neues Einrichten', async () => {
    const { handy } = await eingerichtet();
    await login.verwaltung.zweitenFaktorZuruecksetzen(EMAIL);
    expect(await handy.sitzung()).toBeNull();
    const g = geraet('10.0.0.2');
    expect((await g.anmelden()).ergebnis).toBe('angemeldet');
    expect((await g.sitzung())?.eingerichtet).toBe(false);
    const { totpAdresse } = await g.einrichten();
    expect((await g.code(totpCode(totpAdresse))).ergebnis).toBe('angemeldet');
  });

  test('unbekanntes Konto wird gemeldet', async () => {
    await expect(login.verwaltung.passwortSetzen('x@example.org', PASSWORT)).rejects.toThrow('Kein Konto');
    await expect(login.verwaltung.zweitenFaktorZuruecksetzen('x@example.org')).rejects.toThrow('Kein Konto');
  });
});

test('SSO ist in Version 1 nicht verfügbar', () => {
  expect(login.sso).toBeNull();
});
