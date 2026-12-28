import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { oeffneLogin, type Login, type LoginEinstellungen } from '../src/index.ts';

const ADMIN = 'anna@example.org';
const BEN = 'ben@example.org';
const PASSWORT = 'ein langes Passwort';

let ordner = '';
let einstellungen: LoginEinstellungen;
let login: Login;

beforeEach(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-personen-'));
  einstellungen = {
    datei: path.join(ordner, 'login.db'),
    adresse: 'https://follow.example',
    geheimnis: 'x'.repeat(40),
    sitzungTage: 30,
  };
  login = await oeffneLogin(einstellungen);
  await login.verwaltung.kontoAnlegen(ADMIN, PASSWORT);
});
afterEach(async () => {
  vi.useRealTimers();
  await login.schliesse();
  await rm(ordner, { recursive: true });
});

const admins = () => login.verwaltung.konten().filter((k) => k.admin).map((k) => k.email);
const anmelden = (email: string, passwort = PASSWORT) =>
  login.anmelden({ cookie: '', ip: '10.0.0.1', browser: 'Test' }, email, passwort);
const art = (a: string) => expect.objectContaining({ art: a }) as Error;

describe('Admin', () => {
  test('das erste Konto ist Admin, jedes weitere nicht', async () => {
    await login.verwaltung.kontoAnlegen(BEN, PASSWORT);
    expect(login.verwaltung.konten()).toEqual([
      { id: expect.any(String) as string, email: ADMIN, admin: true, eingerichtet: false, angelegtAm: expect.stringMatching(/^\d{4}-.*Z$/) as string },
      { id: expect.any(String) as string, email: BEN, admin: false, eingerichtet: false, angelegtAm: expect.stringMatching(/^\d{4}-.*Z$/) as string },
    ]);
  });

  test('die Sitzung kennt die Rolle, Entziehen wirkt sofort', async () => {
    await login.verwaltung.kontoAnlegen(BEN, PASSWORT);
    login.verwaltung.adminSetzen(BEN, true);
    const { cookies } = await anmelden(BEN);
    const wer = { cookie: cookies.map((c) => c.split(';')[0]).join('; '), ip: '10.0.0.1', browser: 'Test' };
    expect((await login.sitzung(wer))?.admin).toBe(true);
    login.verwaltung.adminSetzen(BEN, false);
    expect((await login.sitzung(wer))?.admin).toBe(false);
  });

  test('der letzte Admin bleibt Admin', () => {
    expect(() => {
      login.verwaltung.adminSetzen(ADMIN, false);
    }).toThrow(art('konflikt'));
    expect(admins()).toEqual([ADMIN]);
    expect(() => {
      login.verwaltung.adminSetzen('x@example.org', true);
    }).toThrow(art('nicht_gefunden'));
  });

  test('entzogene Rechte kommen nach einem Neustart nicht zurück', async () => {
    await login.verwaltung.kontoAnlegen(BEN, PASSWORT);
    login.verwaltung.adminSetzen(BEN, true);
    login.verwaltung.adminSetzen(ADMIN, false);
    await login.schliesse();
    login = await oeffneLogin(einstellungen);
    expect(admins()).toEqual([BEN]);
  });

  test('eine Datenbank von vorher behält ihre Konten, das älteste wird Admin', async () => {
    await login.verwaltung.kontoAnlegen(BEN, PASSWORT);
    await login.schliesse();
    const alt = new Database(einstellungen.datei);
    alt.exec('ALTER TABLE user DROP COLUMN admin; DROP TABLE einladung;');
    alt.close();
    login = await oeffneLogin(einstellungen);
    expect(admins()).toEqual([ADMIN]);
    expect((await anmelden(BEN)).ergebnis).toBe('angemeldet');
  });
});

describe('Einladung', () => {
  test('die Person wählt ihr Passwort selbst und ist kein Admin, der Link gilt einmal', async () => {
    const { code } = await login.verwaltung.einladen(' Ben@Example.org ');
    expect(code).toMatch(/^[\w-]{43}$/);
    expect(login.verwaltung.einladung(code)).toEqual({ email: BEN });
    await login.verwaltung.einladungAnnehmen(code, PASSWORT);
    expect((await anmelden(BEN)).ergebnis).toBe('angemeldet');
    expect(admins()).toEqual([ADMIN]);
    expect(login.verwaltung.einladungen()).toEqual([]);
    await expect(login.verwaltung.einladungAnnehmen(code, PASSWORT)).rejects.toThrow(art('nicht_gefunden'));
  });

  test('gleichzeitig angenommen entsteht nur ein Konto', async () => {
    const { code } = await login.verwaltung.einladen(BEN);
    const versuche = await Promise.allSettled([1, 2].map(() => login.verwaltung.einladungAnnehmen(code, PASSWORT)));
    expect(versuche.map((v) => v.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(versuche.find((v) => v.status === 'rejected')?.reason).toEqual(art('nicht_gefunden'));
    expect(login.verwaltung.konten()).toHaveLength(2);
  });

  test('zu kurzes Passwort verbraucht die Einladung nicht', async () => {
    const { code } = await login.verwaltung.einladen(BEN);
    await expect(login.verwaltung.einladungAnnehmen(code, 'kurz')).rejects.toThrow(art('ungueltig'));
    await login.verwaltung.einladungAnnehmen(code, PASSWORT);
  });

  test('gilt 7 Tage', async () => {
    const { code } = await login.verwaltung.einladen(BEN);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 86_400_000 - 5_000 });
    expect(login.verwaltung.einladung(code)).toEqual({ email: BEN });
    vi.setSystemTime(Date.now() + 10_000);
    expect(() => login.verwaltung.einladung(code)).toThrow(art('nicht_gefunden'));
    await expect(login.verwaltung.einladungAnnehmen(code, PASSWORT)).rejects.toThrow(art('nicht_gefunden'));
    expect(login.verwaltung.einladungen()).toEqual([]);
  });

  test('neue Einladung ersetzt die alte, Zurückziehen macht sie ungültig', async () => {
    const alt = await login.verwaltung.einladen(BEN);
    const neu = await login.verwaltung.einladen(BEN);
    expect(() => login.verwaltung.einladung(alt.code)).toThrow(art('nicht_gefunden'));
    const [offen] = login.verwaltung.einladungen();
    expect(offen).toEqual({ id: expect.any(String) as string, email: BEN, gueltigBis: neu.gueltigBis });
    login.verwaltung.einladungZurueckziehen(offen?.id ?? '');
    expect(() => login.verwaltung.einladung(neu.code)).toThrow(art('nicht_gefunden'));
    expect(() => {
      login.verwaltung.einladungZurueckziehen(offen?.id ?? '');
    }).toThrow(art('nicht_gefunden'));
  });

  test('wer schon ein Konto hat, wird nicht eingeladen. Ein angelegtes Konto beendet die Einladung', async () => {
    await expect(login.verwaltung.einladen(ADMIN)).rejects.toThrow(art('konflikt'));
    await expect(login.verwaltung.einladen('ben')).rejects.toThrow(art('ungueltig'));
    const { code } = await login.verwaltung.einladen(BEN);
    await login.verwaltung.kontoAnlegen(BEN, PASSWORT);
    expect(() => login.verwaltung.einladung(code)).toThrow(art('nicht_gefunden'));
  });

  test('der Code steht nicht im Klartext in der Datenbank', async () => {
    const { code } = await login.verwaltung.einladen(BEN);
    await login.schliesse();
    expect((await readFile(einstellungen.datei)).includes(code)).toBe(false);
    login = await oeffneLogin(einstellungen);
    expect(login.verwaltung.einladung(code)).toEqual({ email: BEN });
  });
});
