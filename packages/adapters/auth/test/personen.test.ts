import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { oeffneLogin, type Login, type LoginEinstellungen } from '../src/index.ts';

const ADMIN = 'anna@example.org';
const BEN = 'ben@example.org';
const PASSWORT = 'ein langes Passwort';
const BENS = { name: 'Ben', email: BEN, passwort: PASSWORT };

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
  await login.verwaltung.kontoAnlegen({ name: 'Anna', email: ADMIN, passwort: PASSWORT });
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
    await login.verwaltung.kontoAnlegen(BENS);
    expect(login.verwaltung.konten()).toEqual([
      { id: expect.any(String) as string, name: 'Anna', email: ADMIN, admin: true, eingerichtet: false, angelegtAm: expect.stringMatching(/^\d{4}-.*Z$/) as string },
      { id: expect.any(String) as string, name: 'Ben', email: BEN, admin: false, eingerichtet: false, angelegtAm: expect.stringMatching(/^\d{4}-.*Z$/) as string },
    ]);
  });

  test('die Sitzung kennt die Rolle, Entziehen wirkt sofort', async () => {
    await login.verwaltung.kontoAnlegen(BENS);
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
    await login.verwaltung.kontoAnlegen(BENS);
    login.verwaltung.adminSetzen(BEN, true);
    login.verwaltung.adminSetzen(ADMIN, false);
    await login.schliesse();
    login = await oeffneLogin(einstellungen);
    expect(admins()).toEqual([BEN]);
  });

  test('eine Datenbank von vorher behält ihre Konten, das älteste wird Admin', async () => {
    await login.verwaltung.kontoAnlegen(BENS);
    await login.schliesse();
    const alt = new Database(einstellungen.datei);
    alt.exec('ALTER TABLE user DROP COLUMN admin; DROP TABLE einladung;');
    alt.close();
    login = await oeffneLogin(einstellungen);
    expect(admins()).toEqual([ADMIN]);
    expect((await anmelden(BEN)).ergebnis).toBe('angemeldet');
  });
});

describe('Name', () => {
  test('ohne Name oder mit sehr langem Namen entsteht kein Konto', async () => {
    for (const name of ['  ', 'x'.repeat(81)]) {
      await expect(login.verwaltung.kontoAnlegen({ ...BENS, name })).rejects.toThrow(art('ungueltig'));
    }
    expect(login.verwaltung.konten()).toHaveLength(1);
  });

  test('lässt sich ändern, die Sitzung kennt ihn sofort', async () => {
    await login.verwaltung.kontoAnlegen(BENS);
    const { cookies } = await anmelden(BEN);
    const wer = { cookie: cookies.map((c) => c.split(';')[0]).join('; '), ip: '10.0.0.1', browser: 'Test' };
    const sitzung = await login.sitzung(wer);
    expect(sitzung?.name).toBe('Ben');
    await login.verwaltung.umbenennen(sitzung?.userId ?? '', ' Benjamin ');
    expect((await login.sitzung(wer))?.name).toBe('Benjamin');
    expect(login.verwaltung.konten().map((k) => k.name)).toEqual(['Anna', 'Benjamin']);
    await expect(login.verwaltung.umbenennen(sitzung?.userId ?? '', ' ')).rejects.toThrow(art('ungueltig'));
  });
});

describe('Einladung', () => {
  const nimmAn = (code: string, teil: Partial<typeof BENS> = {}) =>
    login.verwaltung.einladungAnnehmen(code, { ...BENS, ...teil });
  const pruefe = (code: string) => () => {
    login.verwaltung.pruefeEinladung(code);
  };

  test('die Person wählt Name, E-Mail und Passwort selbst und ist kein Admin, der Link gilt einmal', async () => {
    const { code } = login.verwaltung.einladen();
    expect(code).toMatch(/^[\w-]{43}$/);
    expect(pruefe(code)).not.toThrow();
    await nimmAn(code, { name: ' Ben ', email: ' Ben@Example.org ' });
    expect((await anmelden(BEN)).ergebnis).toBe('angemeldet');
    expect(login.verwaltung.konten()[1]).toMatchObject({ name: 'Ben', email: BEN, admin: false });
    expect(login.verwaltung.einladungen()).toEqual([]);
    await expect(nimmAn(code, { email: 'cem@example.org' })).rejects.toThrow(art('nicht_gefunden'));
  });

  test('gleichzeitig mit verschiedenen E-Mails angenommen entsteht nur ein Konto', async () => {
    const { code } = login.verwaltung.einladen();
    const versuche = await Promise.allSettled([BEN, 'cem@example.org'].map((email) => nimmAn(code, { email })));
    expect(versuche.map((v) => v.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(versuche.find((v) => v.status === 'rejected')?.reason).toEqual(art('nicht_gefunden'));
    expect(login.verwaltung.konten()).toHaveLength(2);
  });

  test.each([
    ['kurzes Passwort', { passwort: 'kurz' }, 'ungueltig'],
    ['fehlender Name', { name: ' ' }, 'ungueltig'],
    ['ungültige E-Mail', { email: 'ben' }, 'ungueltig'],
    ['vergebene E-Mail', { email: 'Anna@example.org' }, 'konflikt'],
  ])('%s verbraucht die Einladung nicht', async (_was, teil, grund) => {
    const { code } = login.verwaltung.einladen();
    await expect(nimmAn(code, teil)).rejects.toThrow(art(grund));
    expect(login.verwaltung.konten()).toHaveLength(1);
    await nimmAn(code);
  });

  test('gilt 7 Tage', async () => {
    const { code } = login.verwaltung.einladen();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 86_400_000 - 5_000 });
    expect(pruefe(code)).not.toThrow();
    vi.setSystemTime(Date.now() + 10_000);
    expect(pruefe(code)).toThrow(art('nicht_gefunden'));
    await expect(nimmAn(code)).rejects.toThrow(art('nicht_gefunden'));
    expect(login.verwaltung.einladungen()).toEqual([]);
  });

  test('mehrere Links gelten nebeneinander, Zurückziehen trifft nur einen', () => {
    const eins = login.verwaltung.einladen();
    const zwei = login.verwaltung.einladen();
    const offen = login.verwaltung.einladungen();
    expect(offen).toHaveLength(2);
    expect(offen[0]).toEqual({ id: expect.any(String) as string, gueltigBis: eins.gueltigBis });
    const id = offen[0]?.id ?? '';
    login.verwaltung.einladungZurueckziehen(id);
    expect([eins, zwei].filter(({ code }) => {
      try {
        login.verwaltung.pruefeEinladung(code);
        return true;
      } catch {
        return false;
      }
    })).toHaveLength(1);
    expect(() => {
      login.verwaltung.einladungZurueckziehen(id);
    }).toThrow(art('nicht_gefunden'));
  });

  test('der Code steht nicht im Klartext in der Datenbank', async () => {
    const { code } = login.verwaltung.einladen();
    await login.schliesse();
    expect((await readFile(einstellungen.datei)).includes(code)).toBe(false);
    login = await oeffneLogin(einstellungen);
    expect(pruefe(code)).not.toThrow();
  });

  test('schon verschickte Links aus der Zeit mit fester E-Mail gelten weiter', async () => {
    await login.schliesse();
    const alt = new Database(einstellungen.datei);
    alt.exec(`DROP TABLE einladung; CREATE TABLE einladung (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, codeHash TEXT NOT NULL UNIQUE, gueltigBis TEXT NOT NULL) STRICT`);
    const gueltigBis = new Date(Date.now() + 86_400_000).toISOString();
    alt.prepare('INSERT INTO einladung VALUES (?, ?, ?, ?)')
      .run('e1', BEN, createHash('sha256').update('alter-code').digest('hex'), gueltigBis);
    alt.close();
    login = await oeffneLogin(einstellungen);
    expect(login.verwaltung.einladungen()).toEqual([{ id: 'e1', gueltigBis }]);
    await nimmAn('alter-code');
    login.verwaltung.einladen();
    expect(login.verwaltung.einladungen()).toHaveLength(1);
    expect(login.verwaltung.konten()).toHaveLength(2);
  });
});
