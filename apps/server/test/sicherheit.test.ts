import { randomUUID } from 'node:crypto';
import type { HTTPMethods } from 'fastify';
import { describe, expect, it } from 'vitest';
import { ADRESSE, PDF, SCHUHE, testServer } from './app.ts';

/** Ein Bestand von Anna mit je einer Sache von jeder Art. */
async function bestand() {
  const app = testServer();
  const { anna, neuerGegenstand, neuerAusloeser, hochladen } = app;
  const gegenstand = await neuerGegenstand();
  const ausloeser = await neuerAusloeser();
  await anna('PUT', `/api/ausloeser/${ausloeser}/gegenstaende`, { gegenstandIds: [gegenstand] });
  const ausloesung = (
    await anna('POST', `/api/ausloeser/${ausloeser}/ausloesen`, { klickId: randomUUID() })
  ).json<{ ausloesungId: string }>().ausloesungId;
  const nutzung = (
    await anna('POST', `/api/gegenstaende/${gegenstand}/nutzungen`, { datum: '2026-03-01' })
  ).json<{ nutzung: { id: string } }>().nutzung.id;
  const eintrag = { datum: '2026-02-01', art: 'pflege', text: 'gewachst', betragCent: null };
  const verlauf = (await anna('POST', `/api/gegenstaende/${gegenstand}/verlauf`, eintrag)).json<{
    id: string;
  }>().id;
  const frist = {
    titel: 'Wachsen', art: 'wartung', dauer: 1, einheit: 'monate', nutzungen: null,
    zaehltAb: '2026-01-01', zuletztErledigt: null, vorwarnTage: 30,
  };
  const fristId = (await anna('POST', `/api/gegenstaende/${gegenstand}/fristen`, frist)).json<{ id: string }>().id;
  const vertrag = {
    von: '2026-01-01', dauer: 1, einheit: 'jahre', zahlDauer: 1, zahlEinheit: 'jahre', betragCent: 1,
    automatisch: true, fristDauer: null, fristEinheit: null, vorwarnTage: null,
  };
  const abo = (await anna('POST', '/api/vertraege', { name: 'Abo', kategorie: '', notiz: '', vertrag })).json<{ id: string }>().id;
  const vertragId = (await anna('GET', `/api/gegenstaende/${abo}`)).json<{ vertraege: { id: string }[] }>().vertraege[0]?.id ?? '';
  const preis = { ab: '2026-01-01', betragCent: 2, einmalig: true };
  const preisId = (await anna('POST', `/api/gegenstaende/${abo}/preise`, preis)).json<{ id: string }>().id;
  const ausleihe = (
    await anna('POST', `/api/gegenstaende/${gegenstand}/ausleihen`, {
      anWen: 'Ben',
      von: '2026-04-10',
    })
  ).json<{ id: string }>().id;
  const dokument = (await hochladen(gegenstand)).json<{ id: string }>().id;
  return { ...app, gegenstand, ausloeser, ausloesung, nutzung, verlauf, eintrag, frist, fristId, vertrag, abo, vertragId, preis, preisId, ausleihe, dokument };
}

const OFFEN = [
  '/gesund',
  '/api/anmeldung',
  '/api/anmeldung/code',
  '/api/einladung',
  '/api/einladung/annehmen',
];

describe('Anmeldung', () => {
  it('verlangt sie bei jeder Route außer /gesund und dem Anmelden selbst', async () => {
    const { server } = testServer();
    const routen: { method: HTTPMethods; url: string }[] = [];
    server.addHook('onRoute', (route) => {
      for (const method of [route.method].flat()) routen.push({ method, url: route.url });
    });
    await server.ready();

    expect(routen.length).toBeGreaterThan(20);
    expect(routen.filter((r) => !r.url.startsWith('/api/')).map((r) => r.url)).toContain('/gesund');
    for (const { method, url } of routen) {
      if (OFFEN.includes(url)) continue;
      expect(url).toMatch(/^\/api\//);
      const antwort = await server.inject({
        method: method as 'GET',
        url: url.replaceAll(':id', 'x'),
      });
      expect(antwort.statusCode, `${method} ${url}`).toBe(401);
      expect(antwort.headers['cache-control']).toBe('no-store');
    }
  });

  it('Personen verwalten dürfen nur Admins, bei jeder Route', async () => {
    const { server, anna, als } = testServer();
    const routen: { method: HTTPMethods; url: string }[] = [];
    server.addHook('onRoute', (route) => {
      if (!route.url.startsWith('/api/personen')) return;
      for (const method of [route.method].flat()) routen.push({ method, url: route.url });
    });
    await server.ready();
    expect(routen.length).toBeGreaterThanOrEqual(4);
    for (const { method, url } of routen) {
      const antwort = await anna(method as 'GET', url.replace(':id', 'x'));
      expect([url, antwort.statusCode]).toEqual([url, 403]);
      if (method !== 'HEAD') expect(antwort.json()).toEqual({ fehler: 'Nur für Admins' });
    }
    expect((await als('admin')('GET', '/api/personen')).statusCode).toBe(200);
  });

  it('gilt auch für unbekannte Pfade unter /api', async () => {
    const { server, anna } = testServer();
    for (const url of ['/api', '/api/nix', '/api/nix/tief']) {
      const antwort = await server.inject({ method: 'POST', url });
      expect(antwort.statusCode, url).toBe(401);
      expect(antwort.json()).toEqual({ fehler: 'Nicht angemeldet' });
    }
    expect((await anna('GET', '/api/nix')).statusCode).toBe(404);
  });

  it('lässt /gesund offen und setzt die Köpfe auch bei Fehlern', async () => {
    const { server, anna } = testServer();
    const antworten = [
      await server.inject('/gesund'),
      await server.inject('/api/gegenstaende'),
      await server.inject('/nix'),
      await server.inject('/%'),
      await anna('GET', '/api/gegenstaende/nix'),
    ];
    expect(antworten.map((a) => a.statusCode)).toEqual([200, 401, 404, 400, 404]);
    for (const antwort of antworten) {
      expect(antwort.headers['cache-control']).toBe('no-store');
      expect(antwort.headers['x-content-type-options']).toBe('nosniff');
    }
    expect(antworten[2]?.json()).toEqual({ fehler: 'Nicht gefunden' });
  });
});

describe('Trennung der Nutzer', () => {
  it('B bekommt 404 auf alles von A, und bei A ändert sich nichts', async () => {
    const a = await bestand();
    const { anna, bea, gegenstand, ausloeser, verlauf, ausleihe, dokument } = a;
    const stand = async () => ({
      details: (await anna('GET', `/api/gegenstaende/${gegenstand}`)).json<unknown>(),
      abo: (await anna('GET', `/api/gegenstaende/${a.abo}`)).json<unknown>(),
      ausloeser: (await anna('GET', '/api/ausloeser')).json<unknown>(),
      benachrichtigungen: (await anna('GET', '/api/benachrichtigungen')).json<unknown>(),
      dateien: a.dateien.anzahl(),
    });
    const vorher = await stand();
    const eigener = (await bea('POST', '/api/gegenstaende', SCHUHE)).json<{ id: string }>().id;
    const eigenerAusloeser = (await bea('POST', '/api/ausloeser', { name: 'x' })).json<{
      id: string;
    }>().id;
    const eigeneNutzung = (await bea('POST', `/api/gegenstaende/${eigener}/heute-benutzt`)).json<{
      nutzung: { id: string };
    }>().nutzung.id;

    const g = `/api/gegenstaende/${gegenstand}`;
    const nachrichten = (await anna('GET', '/api/benachrichtigungen')).json<{ id: string }[]>().map((b) => b.id);
    expect(nachrichten).toHaveLength(1);
    const versuche = [
      await bea('POST', '/api/benachrichtigungen/gelesen', { ids: nachrichten }),
      await bea('GET', g),
      await bea('PUT', g, SCHUHE),
      await bea('DELETE', g),
      await bea('POST', `${g}/heute-benutzt`),
      await bea('POST', `${g}/nutzungen`, { datum: '2026-04-01' }),
      await bea('PATCH', `/api/nutzungen/${a.nutzung}`, { gegenstandId: eigener }),
      await bea('PATCH', `/api/nutzungen/${eigeneNutzung}`, { gegenstandId: gegenstand }),
      await bea('DELETE', `/api/nutzungen/${a.nutzung}`),
      await bea('POST', `${g}/verlauf`, a.eintrag),
      await bea('PUT', `/api/verlauf/${verlauf}`, a.eintrag),
      await bea('DELETE', `/api/verlauf/${verlauf}`),
      await bea('POST', `${g}/fristen`, a.frist),
      await bea('PUT', `/api/fristen/${a.fristId}`, a.frist),
      await bea('POST', `/api/fristen/${a.fristId}/erledigt`, { datum: '2026-04-10', betragCent: null }),
      await bea('DELETE', `/api/fristen/${a.fristId}`),
      await bea('POST', `/api/gegenstaende/${a.abo}/vertraege`, a.vertrag),
      await bea('PUT', `/api/vertraege/${a.vertragId}`, a.vertrag),
      await bea('DELETE', `/api/vertraege/${a.vertragId}`),
      await bea('POST', `/api/vertraege/${a.vertragId}/kuendigung`, { zum: '2026-12-31' }),
      await bea('DELETE', `/api/vertraege/${a.vertragId}/kuendigung`),
      await bea('POST', `/api/gegenstaende/${a.abo}/preise`, a.preis),
      await bea('DELETE', `/api/preise/${a.preisId}`),
      await bea('POST', `${g}/ausleihen`, { anWen: 'Eve', von: '2026-04-10' }),
      await bea('POST', `/api/ausleihen/${ausleihe}/zurueck`, { zurueckAm: '2026-04-10' }),
      await bea('DELETE', `/api/ausleihen/${ausleihe}`),
      await a.hochladen(gegenstand, PDF, 'b.pdf', 'bea'),
      await bea('GET', `/api/dokumente/${dokument}`),
      await bea('DELETE', `/api/dokumente/${dokument}`),
      await bea('PATCH', `/api/ausloeser/${ausloeser}`, { name: 'meins' }),
      await bea('DELETE', `/api/ausloeser/${ausloeser}`),
      await bea('PUT', `/api/ausloeser/${ausloeser}/gegenstaende`, { gegenstandIds: [] }),
      await bea('PUT', `/api/ausloeser/${eigenerAusloeser}/gegenstaende`, {
        gegenstandIds: [gegenstand],
      }),
      await bea('POST', `/api/ausloeser/${ausloeser}/ausloesen`, { klickId: randomUUID() }),
      await bea('DELETE', `/api/ausloesungen/${a.ausloesung}`),
    ];

    expect(versuche.map((v) => v.statusCode)).toEqual(versuche.map(() => 404));
    expect((await bea('GET', '/api/gegenstaende')).json()).toMatchObject([
      { gegenstand: { id: eigener } },
    ]);
    expect((await bea('GET', '/api/ausloeser')).json()).toMatchObject([
      { ausloeser: { id: eigenerAusloeser }, gegenstandIds: [] },
    ]);
    expect((await bea('GET', '/api/hinweise')).json()).toEqual([]);
    expect((await bea('GET', '/api/benachrichtigungen')).json()).toEqual([]);
    expect(await stand()).toEqual(vorher);
  });
});

describe('Antworten', () => {
  it('enthalten weder userId noch rohdaten', async () => {
    const a = await bestand();
    const { anna, gegenstand, ausloeser, nutzung, verlauf, ausleihe } = a;
    const g = `/api/gegenstaende/${gegenstand}`;
    const antworten = [
      await anna('POST', '/api/gegenstaende', SCHUHE),
      await anna('GET', '/api/gegenstaende'),
      await anna('GET', g),
      await anna('PUT', g, SCHUHE),
      await anna('PATCH', `/api/nutzungen/${nutzung}`, { gegenstandId: gegenstand }),
      await anna('PUT', `/api/verlauf/${verlauf}`, a.eintrag),
      await anna('POST', `${g}/verlauf`, a.eintrag),
      await anna('POST', `/api/ausleihen/${ausleihe}/zurueck`, { zurueckAm: '2026-04-10' }),
      await anna('POST', `${g}/heute-benutzt`),
      await anna('POST', `${g}/nutzungen`, { datum: '2026-03-01' }),
      await anna('GET', '/api/hinweise'),
      await anna('GET', `/api/gegenstaende/${a.abo}`),
      await anna('POST', '/api/vertraege', { name: 'x', kategorie: '', notiz: '', vertrag: a.vertrag }),
      await anna('PUT', `/api/vertraege/${a.vertragId}`, a.vertrag),
      await anna('POST', `/api/gegenstaende/${a.abo}/preise`, a.preis),
      await anna('POST', `/api/vertraege/${a.vertragId}/kuendigung`, { zum: '2026-03-31' }),
      await anna('POST', `/api/gegenstaende/${a.abo}/vertraege`, { ...a.vertrag, von: '2026-04-01' }),
      await anna('GET', '/api/benachrichtigungen'),
      await anna('POST', `${g}/fristen`, a.frist),
      await anna('PUT', `/api/fristen/${a.fristId}`, a.frist),
      await anna('POST', `/api/fristen/${a.fristId}/erledigt`, { datum: '2026-04-10', betragCent: null }),
      await anna('POST', `${g}/ausleihen`, { anWen: 'Cem', von: '2026-04-10' }),
      await a.hochladen(gegenstand),
      await anna('GET', '/api/ausloeser'),
      await anna('POST', '/api/ausloeser', { name: 'x' }),
      await anna('PATCH', `/api/ausloeser/${ausloeser}`, { name: 'y' }),
      await anna('POST', `/api/ausloeser/${ausloeser}/ausloesen`, { klickId: randomUUID() }),
    ];
    for (const antwort of antworten) {
      expect(antwort.statusCode).toBeLessThan(300);
      expect(antwort.body).not.toMatch(/userId|rohdaten|anna/);
    }
  });
});

describe('Fehler', () => {
  const faelle: [string, object, RegExp][] = [
    ['unbekanntes Feld', { ...SCHUHE, userId: 'bea' }, /userId/],
    ['Cent als Text', { ...SCHUHE, kaufpreisCent: '200' }, /kaufpreisCent/],
    ['unmögliches Datum', { ...SCHUHE, kaufdatum: '2026-02-30' }, /2026-02-30/],
    ['fehlendes Feld', { name: 'x' }, /kategorie/],
    ['Regel aus dem Kern', { ...SCHUHE, name: ' ' }, /Name fehlt/],
  ];
  it.each(faelle)('400 bei %s', async (_, body, meldung) => {
    const { anna } = testServer();
    const antwort = await anna('POST', '/api/gegenstaende', body);
    expect(antwort.statusCode).toBe(400);
    expect(antwort.json<{ fehler: string }>().fehler).toMatch(meldung);
  });

  it('400 bei unbekannter Abfrage, fehlendem Body und falscher klickId', async () => {
    const { anna, neuerAusloeser } = testServer();
    const id = await neuerAusloeser();
    const antworten = [
      await anna('GET', '/api/gegenstaende?userId=bea'),
      await anna('POST', '/api/gegenstaende'),
      await anna('POST', `/api/ausloeser/${id}/ausloesen`, { klickId: '1' }),
      await anna('DELETE', `/api/ausloeser/${id}`, { a: 1 }),
    ];
    expect(antworten.map((a) => a.statusCode)).toEqual([400, 400, 400, 400]);
  });

  it('400 bei kaputtem JSON, 415 bei anderem Inhaltstyp, 413 über 1 MB', async () => {
    const { server } = testServer();
    const sende = (typ: string, payload: string) =>
      server.inject({
        method: 'POST',
        url: '/api/ausloeser',
        headers: { cookie: 'anna', origin: ADRESSE, 'content-type': typ },
        payload,
      });

    const kaputt = await sende('application/json', '{"name":');
    expect(kaputt.statusCode).toBe(400);
    expect(kaputt.json()).toEqual({ fehler: 'Ungültige Anfrage' });
    expect((await sende('text/plain', '{"name":"x"}')).statusCode).toBe(415);
    expect((await sende('application/x-www-form-urlencoded', 'name=x')).statusCode).toBe(415);
    const gross = await sende('application/json', JSON.stringify({ name: 'x'.repeat(1_100_000) }));
    expect(gross.statusCode).toBe(413);
    expect(gross.json()).toEqual({ fehler: 'Anfrage ist zu groß' });
  });

  it('500 verrät keine Einzelheiten', async () => {
    const { anna, follow } = testServer();
    follow.gegenstaende.uebersicht = () => Promise.reject(new Error('geheim: /pfad/zur.db'));
    const antwort = await anna('GET', '/api/gegenstaende');
    expect(antwort.statusCode).toBe(500);
    expect(antwort.json()).toEqual({ fehler: 'Interner Fehler' });
    expect(antwort.headers['cache-control']).toBe('no-store');
  });
});
