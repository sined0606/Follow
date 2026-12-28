import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { cookieGlas, totpCode } from '../../../packages/adapters/auth/test/totp.ts';
import { neuesSchluesselpaar } from '@follow/backup';
import { fuehreBackupbefehlAus } from '../src/backup.ts';
import { fuehreKontobefehlAus } from '../src/konto.ts';
import { liesKonfiguration, type Konfiguration } from '../src/konfiguration.ts';
import { starte, type LaufenderServer } from '../src/start.ts';

const EMAIL = 'anna@example.org';
const PASSWORT = 'ein langes Passwort';
const URSPRUNG = 'https://follow.example';

let ordner = '';
let konfiguration: Konfiguration;
let server: LaufenderServer;
let protokoll = '';
const paar = await neuesSchluesselpaar();

const strom = () =>
  new Writable({
    write(stueck: Buffer, _, fertig) {
      protokoll += stueck.toString();
      fertig();
    },
  });

async function konto(befehl: string, email = EMAIL, passwort = PASSWORT, name = ['Anna', 'Muster']): Promise<string> {
  const meldungen: string[] = [];
  await fuehreKontobefehlAus([befehl, email, ...name], konfiguration.login, {
    fragePasswort: () => Promise.resolve(passwort),
    melde: (text) => meldungen.push(text),
  });
  return meldungen.join('\n');
}

beforeEach(async () => {
  protokoll = '';
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-server-'));
  konfiguration = liesKonfiguration({
    FOLLOW_DATEN: path.join(ordner, 'daten'),
    FOLLOW_PORT: '0',
    FOLLOW_URL: URSPRUNG,
    FOLLOW_GEHEIMNIS: 'g'.repeat(40),
  });
  await konto('add');
  server = await starte(konfiguration, { stream: strom() });
});
afterEach(async () => {
  await server.stoppe();
  await rm(ordner, { recursive: true });
});

/** Kleiner Browser: merkt sich Cookies und sendet die Herkunft mit. */
function browser(herkunft: string | null = URSPRUNG) {
  const glas = cookieGlas();
  const antworten: string[] = [];
  const rufe = async (methode: string, pfad: string, body?: unknown, extra: Record<string, string> = {}) => {
    const roh = typeof body === 'string';
    const antwort = await fetch(`${server.adresse}/api${pfad}`, {
      method: methode,
      headers: {
        cookie: glas.kopf(),
        ...(herkunft === null ? {} : { origin: herkunft }),
        ...(body === undefined ? {} : { 'content-type': roh ? 'application/octet-stream' : 'application/json' }),
        ...extra,
      },
      ...(body === undefined ? {} : { body: roh ? body : JSON.stringify(body) }),
    });
    glas.nimm(antwort.headers.getSetCookie());
    const text = await antwort.text();
    antworten.push(text);
    return { status: antwort.status, text, json: (): unknown => JSON.parse(text) };
  };
  return { rufe, antworten, glas };
}

async function angemeldet() {
  const b = browser();
  expect((await b.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT })).json()).toEqual({
    naechsterSchritt: 'einrichten',
  });
  const einrichtung = await b.rufe('POST', '/zweiter-faktor', { passwort: PASSWORT });
  const daten = einrichtung.json() as { totpAdresse: string; backupCodes: string[] };
  const code = { art: 'totp', code: totpCode(daten.totpAdresse) };
  expect((await b.rufe('POST', '/anmeldung/code', code)).status).toBe(204);
  return { ...b, ...daten };
}

describe('Login über HTTP', () => {
  test('ohne zweiten Faktor ist nur die Einrichtung erreichbar', async () => {
    const b = browser();
    await b.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT });
    for (const [methode, pfad] of [
      ['GET', '/gegenstaende'],
      ['GET', '/geraete'],
      ['POST', '/backup-codes'],
      ['GET', '/unbekannt'],
    ] as const) {
      const antwort = await b.rufe(methode, pfad);
      expect([pfad, antwort.status]).toEqual([pfad, 403]);
      expect(antwort.json()).toEqual({ fehler: 'Zweiter Faktor fehlt' });
    }
    expect((await b.rufe('GET', '/anmeldung')).json()).toEqual({
      angemeldet: true, eingerichtet: false, admin: true, name: 'Anna Muster', email: EMAIL, sso: null,
    });
  });

  test('Passwort ohne Code öffnet nichts, Backup-Code geht einmal', async () => {
    const { backupCodes } = await angemeldet();
    const b = browser();
    const antwort = await b.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT });
    expect(antwort.json()).toEqual({ naechsterSchritt: 'code' });
    expect((await b.rufe('GET', '/gegenstaende')).status).toBe(401);
    const code = { art: 'backup', code: backupCodes[0] };
    expect((await b.rufe('POST', '/anmeldung/code', code)).status).toBe(204);
    expect((await b.rufe('GET', '/gegenstaende')).status).toBe(200);
    const c = browser();
    await c.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT });
    expect((await c.rufe('POST', '/anmeldung/code', code)).status).toBe(401);
  });

  test('keine Antwort enthält das Sitzungs-Token oder die userId', async () => {
    const { rufe, antworten, glas } = await angemeldet();
    await rufe('GET', '/anmeldung');
    await rufe('GET', '/geraete');
    const token = /session_token=([^;.]+)/.exec(glas.kopf())?.[1] ?? '';
    expect(token.length).toBeGreaterThan(20);
    expect(antworten.join()).not.toContain(decodeURIComponent(token));
    expect(antworten.join()).not.toMatch(/token|userId/i);
  });

  test('Geräte anzeigen, einzeln abmelden, selbst abmelden', async () => {
    const { rufe, totpAdresse } = await angemeldet();
    const laptop = browser();
    await laptop.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT });
    await laptop.rufe('POST', '/anmeldung/code', { art: 'totp', code: totpCode(totpAdresse) });
    const liste = (await rufe('GET', '/geraete')).json() as { id: string; aktuell: boolean }[];
    expect(liste).toHaveLength(2);
    const anderes = liste.find((g) => !g.aktuell)?.id ?? '';
    expect((await rufe('DELETE', `/geraete/${anderes}`)).status).toBe(204);
    expect((await rufe('DELETE', `/geraete/${anderes}`)).status).toBe(404);
    expect((await laptop.rufe('GET', '/gegenstaende')).status).toBe(401);
    expect((await rufe('POST', '/abmeldung')).status).toBe(204);
    expect((await rufe('GET', '/gegenstaende')).status).toBe(401);
  });

  test('Anfragen fremder Webseiten werden abgelehnt', async () => {
    const { glas, rufe } = await angemeldet();
    for (const herkunft of ['https://boese.example', 'null', null]) {
      const fremd = browser(herkunft);
      const cookie = { cookie: glas.kopf() };
      expect((await fremd.rufe('POST', '/ausloeser', { name: 'x' }, cookie)).status).toBe(403);
      expect((await fremd.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT })).status).toBe(403);
      expect((await fremd.rufe('GET', '/ausloeser', undefined, cookie)).status).toBe(200);
    }
    expect((await rufe('GET', '/ausloeser')).json()).toEqual([]);
  });

  test('Fehlversuche stehen im Protokoll, Passwörter, Codes und Dateinamen nicht', async () => {
    const { rufe } = await angemeldet();
    await rufe('POST', '/gegenstaende/x/dokumente?dateiname=Befund.pdf', '%PDF-1.7');
    const b = browser();
    const falsch = { email: EMAIL, passwort: 'streng geheimes Passwort' };
    expect((await b.rufe('POST', '/anmeldung', falsch)).json()).toEqual({
      fehler: 'E-Mail oder Passwort falsch',
    });
    expect((await b.rufe('POST', '/anmeldung/code', { art: 'totp', code: '987654' })).status).toBe(401);
    expect(protokoll).toContain('Anmeldung abgelehnt');
    expect(protokoll).toContain(EMAIL);
    expect(protokoll).toContain('/dokumente');
    for (const geheim of [PASSWORT, falsch.passwort, '987654', 'Befund', 'session_token']) {
      expect(protokoll).not.toContain(geheim);
    }
  });

  test('nach fünf Versuchen gebremst, gefälschter IP-Kopf hilft nicht', async () => {
    const b = browser();
    const stati: number[] = [];
    for (let i = 0; i < 6; i++) {
      const kopf = { 'x-forwarded-for': `1.2.3.${String(i)}`, 'x-follow-ip': `1.2.3.${String(i)}` };
      stati.push((await b.rufe('POST', '/anmeldung', { email: EMAIL, passwort: 'falsch falsch' }, kopf)).status);
    }
    expect(stati).toEqual([401, 401, 401, 401, 401, 429]);
  });
});

describe('Personen verwalten', () => {
  const BEN = 'ben@example.org';

  test('einladen, annehmen, anmelden. Danach sieht Ben weder Personen noch Annas Daten', async () => {
    const anna = await angemeldet();
    const { code } = (await anna.rufe('POST', '/personen/einladungen')).json() as { code: string };
    const ben = browser();
    expect((await ben.rufe('POST', '/einladung', { code })).status).toBe(204);
    expect((await ben.rufe('POST', '/einladung/annehmen', { code, name: 'Ben', email: BEN, passwort: PASSWORT })).status).toBe(204);
    expect((await ben.rufe('POST', '/einladung', { code })).status).toBe(404);
    await ben.rufe('POST', '/anmeldung', { email: BEN, passwort: PASSWORT });
    const { totpAdresse } = (await ben.rufe('POST', '/zweiter-faktor', { passwort: PASSWORT })).json() as { totpAdresse: string };
    await ben.rufe('POST', '/anmeldung/code', { art: 'totp', code: totpCode(totpAdresse) });
    expect((await ben.rufe('GET', '/gegenstaende')).status).toBe(200);
    expect((await ben.rufe('GET', '/personen')).status).toBe(403);
    expect((await anna.rufe('GET', '/personen')).json()).toMatchObject({
      konten: [{ name: 'Anna Muster', email: EMAIL, admin: true }, { name: 'Ben', email: BEN, admin: false, eingerichtet: true }],
      einladungen: [],
    });
    expect(protokoll).not.toContain(code);
  });

  test('den eigenen Namen ändern', async () => {
    const { rufe } = await angemeldet();
    expect((await rufe('PUT', '/konto/name', { name: 'Anna Neu' })).status).toBe(204);
    expect((await rufe('GET', '/anmeldung')).json()).toMatchObject({ name: 'Anna Neu', email: EMAIL });
    expect((await rufe('PUT', '/konto/name', { name: ' ' })).status).toBe(400);
  });

  test('der Befehl zum Anlegen verlangt einen Namen', async () => {
    await expect(konto('add', BEN, PASSWORT, [])).rejects.toThrow('pnpm user add <email> <name>');
  });

  test('Konto direkt anlegen, Einladung zurückziehen', async () => {
    const { rufe } = await angemeldet();
    expect((await rufe('POST', '/personen', { name: 'Ben', email: BEN, passwort: 'zu kurz' })).status).toBe(400);
    expect((await rufe('POST', '/personen', { name: 'Ben', email: BEN, passwort: PASSWORT })).status).toBe(204);
    expect((await rufe('POST', '/personen', { name: 'Ben', email: BEN, passwort: PASSWORT })).status).toBe(409);
    expect((await browser().rufe('POST', '/anmeldung', { email: BEN, passwort: PASSWORT })).status).toBe(200);
    await rufe('POST', '/personen/einladungen');
    const { einladungen } = (await rufe('GET', '/personen')).json() as { einladungen: { id: string }[] };
    expect((await rufe('DELETE', `/personen/einladungen/${einladungen[0]?.id ?? ''}`)).status).toBe(204);
    expect((await rufe('GET', '/personen')).json()).toMatchObject({ einladungen: [] });
  });
});

test('lauscht auf der eingestellten Adresse', async () => {
  // Reserviert für Beispiele, die Adresse hat kein Rechner.
  await expect(starte({ ...konfiguration, host: '192.0.2.1' })).rejects.toThrow('192.0.2.1');
});

describe('Backup', () => {
  const mitBackup = async () => {
    const zielordner = path.join(ordner, 'backup');
    await mkdir(zielordner);
    return { ...konfiguration, backup: { schluessel: paar.oeffentlich, zielordner, anzahl: 14 } };
  };
  const befehl = async (k: Konfiguration, ...teile: string[]) => {
    const meldungen: string[] = [];
    await fuehreBackupbefehlAus(teile, () => k, {
      frage: () => Promise.resolve(paar.geheim),
      melde: (text) => meldungen.push(text),
    });
    return meldungen.join('\n');
  };

  test('der Server sichert beim Start, danach lässt sich alles zurückholen', async () => {
    await (await angemeldet()).rufe('POST', '/ausloeser', { name: 'Wandern' });
    await server.stoppe();
    const k = await mitBackup();
    server = await starte(k, { stream: strom() });
    await server.stoppe();
    const [datei = ''] = await readdir(k.backup.zielordner);
    expect(datei).toMatch(/^follow-.*\.age$/);
    expect(protokoll).toContain('Backup geschrieben');

    await expect(befehl(k, 'restore', path.join(k.backup.zielordner, datei))).rejects.toThrow('schon Daten');
    await rm(k.datenordner, { recursive: true });
    expect(await befehl(k, 'restore', path.join(k.backup.zielordner, datei))).toContain('wiederhergestellt');
    server = await starte(konfiguration);
    const b = browser();
    expect((await b.rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT })).json()).toEqual({ naechsterSchritt: 'code' });
  });

  test('Befehl „now“ sichert sofort, „key“ braucht keine Einstellungen', async () => {
    const k = await mitBackup();
    expect(await befehl(k, 'now')).toContain('follow-');
    expect(await readdir(k.backup.zielordner)).toHaveLength(1);
    await expect(befehl(konfiguration, 'now')).rejects.toThrow('FOLLOW_BACKUP_SCHLUESSEL');
    await expect(befehl(k, 'restore')).rejects.toThrow('pnpm backup restore <datei>');
    const ohne: string[] = [];
    await fuehreBackupbefehlAus(['key'], () => { throw new Error('nicht gelesen'); }, { frage: () => Promise.reject(new Error()), melde: (t) => ohne.push(t) });
    expect(ohne.join()).toMatch(/AGE-SECRET-KEY-1[\s\S]*age1/);
  });

  test('ein fehlgeschlagenes Backup steht im Protokoll, der Server läuft weiter', async () => {
    await server.stoppe();
    const zielordner = path.join(ordner, 'fehlt');
    server = await starte({ ...konfiguration, backup: { schluessel: paar.oeffentlich, zielordner, anzahl: 14 } }, { stream: strom() });
    await expect.poll(() => protokoll).toContain('Backup fehlgeschlagen');
    expect((await browser().rufe('GET', '/anmeldung')).status).toBe(200);
  });

  test('ohne Schlüssel warnt der Server', () => {
    expect(protokoll).toContain('Kein Backup eingerichtet');
  });
});

test('Daten, Dokumente und Sitzung überleben einen Neustart', async () => {
  const { rufe } = await angemeldet();
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const { id } = (
    await rufe('POST', '/gegenstaende', {
      name: 'Wanderschuhe', kategorie: 'Wandern', kaufpreisCent: 200_00, kaufdatum: heute,
      restwertCent: null, status: 'aktiv', enddatum: null, verkaufspreisCent: null, notiz: '',
    })
  ).json() as { id: string };
  expect((await rufe('POST', `/gegenstaende/${id}/heute-benutzt`)).status).toBe(201);
  const inhalt = '%PDF-1.7 Rechnung';
  const dokument = (await rufe('POST', `/gegenstaende/${id}/dokumente?dateiname=R.pdf`, inhalt)).json() as { id: string };

  await server.stoppe();
  expect((await readdir(konfiguration.datenordner)).sort()).toEqual(['dokumente', 'follow.db', 'login.db']);
  server = await starte(konfiguration);

  expect((await rufe('GET', `/gegenstaende/${id}`)).json()).toMatchObject({
    gegenstand: { name: 'Wanderschuhe' },
    kennzahlen: { besitztage: 1, nutzungstage: 1 },
  });
  expect((await rufe('GET', `/dokumente/${dokument.id}`)).text).toBe(inhalt);
});

describe('Konto-Befehle', () => {
  test('Passwort setzen wirkt bei laufendem Server und meldet überall ab', async () => {
    const { rufe } = await angemeldet();
    expect(await konto('password', EMAIL, 'ganz neues Passwort')).toContain('abgemeldet');
    expect((await rufe('GET', '/gegenstaende')).status).toBe(401);
  });

  test('2FA zurücksetzen verlangt neues Einrichten', async () => {
    await angemeldet();
    await konto('reset-2fa');
    const antwort = await browser().rufe('POST', '/anmeldung', { email: EMAIL, passwort: PASSWORT });
    expect(antwort.json()).toEqual({ naechsterSchritt: 'einrichten' });
  });

  test('unbekannter Befehl zeigt die Hilfe', async () => {
    await expect(konto('quatsch')).rejects.toThrow('pnpm user add');
  });

  test('Admin ernennen und zurücknehmen', async () => {
    await konto('add', 'ben@example.org');
    expect(await konto('make-admin', 'ben@example.org')).toContain('Admin');
    expect(await konto('remove-admin')).toContain('kein Admin');
    await expect(konto('remove-admin', 'ben@example.org')).rejects.toThrow('letzte');
  });
});

describe('Konfiguration', () => {
  const GEHEIMNIS = { FOLLOW_GEHEIMNIS: 'g'.repeat(32) };

  test('Vorgaben: 30 Tage angemeldet, nur lokal', () => {
    expect(liesKonfiguration(GEHEIMNIS)).toEqual({
      datenordner: 'data',
      host: '127.0.0.1',
      port: 3000,
      vertrauteProxys: [],
      backup: null,
      login: {
        datei: path.join('data', 'login.db'),
        adresse: 'http://localhost:3000',
        geheimnis: 'g'.repeat(32),
        sitzungTage: 30,
      },
    });
  });

  test('Tage und Proxy sind einstellbar', () => {
    const k = liesKonfiguration({ ...GEHEIMNIS, FOLLOW_SITZUNG_TAGE: '7', FOLLOW_PROXY: '10.0.0.2, 172.18.0.0/16' });
    expect(k.login.sitzungTage).toBe(7);
    expect(k.vertrauteProxys).toEqual(['10.0.0.2', '172.18.0.0/16']);
  });

  test('Backup und Adresse im Container', () => {
    const k = liesKonfiguration({ ...GEHEIMNIS, FOLLOW_HOST: '0.0.0.0', FOLLOW_BACKUP_SCHLUESSEL: paar.oeffentlich, FOLLOW_BACKUP_ORDNER: '/backup' });
    expect(k.host).toBe('0.0.0.0');
    expect(k.backup).toEqual({ schluessel: paar.oeffentlich, zielordner: '/backup', anzahl: 14 });
  });

  test('der geheime Backup-Schlüssel wird abgelehnt und nicht wiederholt', () => {
    const lies = () => liesKonfiguration({ ...GEHEIMNIS, FOLLOW_BACKUP_SCHLUESSEL: paar.geheim });
    expect(lies).toThrow('age1');
    expect(lies).toThrow(expect.objectContaining({ message: expect.not.stringContaining(paar.geheim) as string }) as Error);
  });

  test.each([
    ['fehlendes Geheimnis', {}, 'FOLLOW_GEHEIMNIS'],
    ['kurzes Geheimnis', { FOLLOW_GEHEIMNIS: 'kurz' }, 'FOLLOW_GEHEIMNIS'],
    ['0 Tage', { ...GEHEIMNIS, FOLLOW_SITZUNG_TAGE: '0' }, 'FOLLOW_SITZUNG_TAGE'],
    ['halbe Tage', { ...GEHEIMNIS, FOLLOW_SITZUNG_TAGE: '1.5' }, 'FOLLOW_SITZUNG_TAGE'],
    ['über 365 Tage', { ...GEHEIMNIS, FOLLOW_SITZUNG_TAGE: '366' }, 'FOLLOW_SITZUNG_TAGE'],
    ['kein einziges Backup behalten', { ...GEHEIMNIS, FOLLOW_BACKUP_ANZAHL: '0' }, 'FOLLOW_BACKUP_ANZAHL'],
    ['Port ist keine Zahl', { ...GEHEIMNIS, FOLLOW_PORT: 'abc' }, 'FOLLOW_PORT'],
    ['http ohne localhost', { ...GEHEIMNIS, FOLLOW_URL: 'http://follow.example' }, 'https'],
    ['Adresse mit Pfad', { ...GEHEIMNIS, FOLLOW_URL: 'https://x.example/follow' }, 'FOLLOW_URL'],
  ])('lehnt ab: %s', (_name, env, meldung) => {
    expect(() => liesKonfiguration(env)).toThrow(meldung);
  });

  test('Fehlermeldungen verraten das Geheimnis nicht', () => {
    expect(() => liesKonfiguration({ FOLLOW_GEHEIMNIS: 'zu-kurz-geheim' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('zu-kurz-geheim') as string }) as Error,
    );
  });
});
