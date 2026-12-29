import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PDF, SCHUHE, testServer } from './app.ts';

describe('Gegenstände', () => {
  it('anlegen, lesen, ersetzen, löschen', async () => {
    const { anna } = testServer();
    const angelegt = await anna('POST', '/api/gegenstaende', SCHUHE);
    expect(angelegt.statusCode).toBe(201);
    const { id } = angelegt.json<{ id: string }>();
    expect(angelegt.json()).toEqual({ id, ...SCHUHE });

    const liste = await anna('GET', '/api/gegenstaende');
    expect(liste.statusCode).toBe(200);
    expect(liste.json()).toMatchObject([
      { gegenstand: { id }, verliehenAn: null, kennzahlen: { besitztage: 100, nutzungstage: 0 } },
    ]);

    const geaendert = await anna('PUT', `/api/gegenstaende/${id}`, { ...SCHUHE, name: 'Stiefel' });
    expect(geaendert.statusCode).toBe(200);
    expect(geaendert.json()).toMatchObject({ id, name: 'Stiefel' });

    const details = await anna('GET', `/api/gegenstaende/${id}`);
    expect(details.json()).toMatchObject({
      gegenstand: { name: 'Stiefel' },
      nutzungen: [],
      verlauf: [],
      ausleihen: [],
      dokumente: [],
    });

    expect((await anna('DELETE', `/api/gegenstaende/${id}`)).statusCode).toBe(204);
    expect((await anna('GET', `/api/gegenstaende/${id}`)).statusCode).toBe(404);
  });
});

describe('Nutzungen', () => {
  it('heute benutzt, nachtragen, umbuchen, entfernen', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();
    const anderer = await neuerGegenstand({ name: 'Rucksack' });

    const erste = await anna('POST', `/api/gegenstaende/${id}/heute-benutzt`);
    expect(erste.statusCode).toBe(201);
    expect(erste.json()).toMatchObject({ neu: true, nutzung: { datum: '2026-04-10' } });
    const nochmal = await anna('POST', `/api/gegenstaende/${id}/heute-benutzt`);
    expect(nochmal.statusCode).toBe(200);
    expect(nochmal.json()).toMatchObject({ neu: false });

    const frueher = await anna('POST', `/api/gegenstaende/${id}/nutzungen`, { datum: '2026-04-01' });
    expect(frueher.statusCode).toBe(201);
    const nutzungId = frueher.json<{ nutzung: { id: string } }>().nutzung.id;

    const umgebucht = await anna('PATCH', `/api/nutzungen/${nutzungId}`, { gegenstandId: anderer });
    expect(umgebucht.statusCode).toBe(200);
    expect(umgebucht.json()).toMatchObject({ gegenstandId: anderer, korrigiert: true });

    expect((await anna('DELETE', `/api/nutzungen/${nutzungId}`)).statusCode).toBe(204);
    const details = await anna('GET', `/api/gegenstaende/${anderer}`);
    expect(details.json()).toMatchObject({ nutzungen: [] });
  });
});

describe('Verlauf und Ausleihen', () => {
  it('Verlaufseintrag anlegen, ändern, löschen', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();
    const daten = { datum: '2026-02-01', art: 'pflege', text: 'gewachst', betragCent: 500 };
    const neu = await anna('POST', `/api/gegenstaende/${id}/verlauf`, daten);
    expect(neu.statusCode).toBe(201);
    const eintrag = neu.json<{ id: string }>().id;
    expect(neu.json()).toEqual({ id: eintrag, gegenstandId: id, ...daten });

    const geaendert = await anna('PUT', `/api/verlauf/${eintrag}`, { ...daten, betragCent: null });
    expect(geaendert.statusCode).toBe(200);
    expect(geaendert.json()).toMatchObject({ betragCent: null });
    expect((await anna('DELETE', `/api/verlauf/${eintrag}`)).statusCode).toBe(204);
  });

  it('verleihen, zurückbekommen, löschen', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();
    const neu = await anna('POST', `/api/gegenstaende/${id}/ausleihen`, {
      anWen: 'Ben',
      von: '2026-04-01',
    });
    expect(neu.statusCode).toBe(201);
    const ausleihe = neu.json<{ id: string }>().id;
    expect((await anna('POST', `/api/gegenstaende/${id}/heute-benutzt`)).statusCode).toBe(409);

    const zurueck = await anna('POST', `/api/ausleihen/${ausleihe}/zurueck`, {
      zurueckAm: '2026-04-09',
    });
    expect(zurueck.statusCode).toBe(200);
    expect(zurueck.json()).toMatchObject({ zurueckAm: '2026-04-09' });
    expect((await anna('DELETE', `/api/ausleihen/${ausleihe}`)).statusCode).toBe(204);
  });
});

describe('Warnungen', () => {
  const daten = {
    titel: 'Imprägnieren', art: 'wartung', dauer: 3, einheit: 'monate', nutzungen: 50,
    zaehltAb: '2026-01-01', zuletztErledigt: null, vorwarnTage: 30,
  };

  it('anlegen, als Hinweis sehen, erledigen, ändern, löschen', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();
    const neu = await anna('POST', `/api/gegenstaende/${id}/fristen`, daten);
    expect(neu.statusCode).toBe(201);
    const frist = neu.json<{ id: string }>().id;
    expect(neu.json()).toEqual({ id: frist, gegenstandId: id, ...daten });

    const hinweise = await anna('GET', '/api/hinweise');
    expect(hinweise.statusCode).toBe(200);
    expect(hinweise.json()).toEqual([
      {
        kennung: expect.any(String) as string, gegenstandId: id, gegenstandName: 'Wanderschuhe',
        titel: 'Imprägnieren', art: 'wartung', zustand: 'faellig', faelligAm: '2026-04-01', nochNutzungen: 50,
      },
    ]);

    const erledigt = await anna('POST', `/api/fristen/${frist}/erledigt`, { datum: '2026-04-10', betragCent: 900 });
    expect(erledigt.statusCode).toBe(200);
    expect(erledigt.json()).toMatchObject({ zuletztErledigt: '2026-04-10' });
    expect((await anna('GET', '/api/hinweise')).json()).toEqual([]);
    expect((await anna('GET', `/api/gegenstaende/${id}`)).json()).toMatchObject({
      verlauf: [{ art: 'pflege', text: 'Imprägnieren', betragCent: 900 }],
      fristen: [{ frist: { id: frist }, stand: { zustand: 'ok', faelligAm: '2026-07-10', nutzungen: 0 } }],
    });

    const geaendert = await anna('PUT', `/api/fristen/${frist}`, { ...daten, titel: 'Wachsen' });
    expect(geaendert.statusCode).toBe(200);
    expect(geaendert.json()).toMatchObject({ titel: 'Wachsen', zuletztErledigt: null });
    expect((await anna('DELETE', `/api/fristen/${frist}`)).statusCode).toBe(204);
  });

  it('Benachrichtigungen lesen und als gelesen markieren, löschen gibt es nicht', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();
    await anna('POST', `/api/gegenstaende/${id}/fristen`, daten);
    const liste = async () => (await anna('GET', '/api/benachrichtigungen')).json<{ id: string }[]>();
    const vorher = await liste();
    expect(vorher).toEqual([
      {
        id: expect.any(String) as string, gegenstandId: id, gegenstandName: 'Wanderschuhe', titel: 'Imprägnieren',
        art: 'wartung', zustand: 'faellig', faelligAm: '2026-04-01', nochNutzungen: 50,
        entstandenAm: '2026-04-10T10:00:00.000Z', gelesen: false,
      },
    ]);
    const ids = vorher.map((b) => b.id);
    expect((await anna('DELETE', `/api/benachrichtigungen/${ids[0] ?? ''}`)).statusCode).toBe(404);
    expect((await anna('POST', '/api/benachrichtigungen/gelesen', { ids })).statusCode).toBe(204);
    expect(await liste()).toEqual([{ ...vorher[0], gelesen: true }]);
  });

  it('lehnt Unsinn mit 400 ab', async () => {
    const { anna, neuerGegenstand } = testServer();
    const url = `/api/gegenstaende/${await neuerGegenstand()}/fristen`;
    for (const teil of [{ einheit: 'wochen' }, { art: 'x' }, { dauer: 0 }, { zaehltAb: '2026-02-30' }, { userId: 'bea' }]) {
      expect((await anna('POST', url, { ...daten, ...teil })).statusCode).toBe(400);
    }
  });
});

describe('Wiederkehrendes', () => {
  const vertrag = {
    von: '2026-01-01', dauer: 1, einheit: 'jahre', zahlDauer: 1, zahlEinheit: 'monate', betragCent: 30_00,
    automatisch: true, fristDauer: 1, fristEinheit: 'monate', vorwarnTage: 30,
  };
  const neu = { name: 'Studio', kategorie: 'Sport', notiz: '', vertrag };

  it('anlegen, Preis ändern, kündigen, zurücknehmen, ändern', async () => {
    const { anna } = testServer();
    const angelegt = await anna('POST', '/api/vertraege', neu);
    expect(angelegt.statusCode).toBe(201);
    const { id } = angelegt.json<{ id: string }>();
    const g = `/api/gegenstaende/${id}`;
    const details = async () =>
      (await anna('GET', g)).json<{ vertraege: { id: string }[]; preise: { id: string }[] }>();
    const d = await details();
    expect(d).toMatchObject({
      gegenstand: { name: 'Studio', kaufdatum: '2026-01-01', kaufpreisCent: 30_00 },
      vertrag: { laeuftBis: '2026-12-31', verlaengertSich: true, gekuendigt: false, abgelaufen: false, kuendigenBis: '2026-11-30', kuendbarZum: '2026-12-31' },
      naechsteZahlung: { von: '2026-05-01', bis: '2026-05-31', betragCent: 30_00 },
      kennzahlen: { einfach: { gesamtCent: 120_00 } },
    });
    const vId = d.vertraege[0]?.id ?? '';
    expect(d.vertraege).toEqual([{ id: vId, bis: null, ...vertrag }]);
    expect((await anna('GET', '/api/gegenstaende')).json()).toMatchObject([{ vertrag: { abgelaufen: false } }]);

    const preis = { ab: '2026-04-01', betragCent: 35_00, einmalig: false };
    const gesetzt = await anna('POST', `${g}/preise`, preis);
    expect(gesetzt.statusCode).toBe(201);
    const pId = gesetzt.json<{ id: string }>().id;
    expect((await details()).preise).toEqual([{ id: pId, ...preis }]);
    expect((await anna('DELETE', `/api/preise/${pId}`)).statusCode).toBe(204);

    const gekuendigt = await anna('POST', `/api/vertraege/${vId}/kuendigung`, { zum: '2026-12-31' });
    expect(gekuendigt.statusCode).toBe(200);
    expect(gekuendigt.json()).toMatchObject({ bis: '2026-12-31' });
    expect((await anna('DELETE', `/api/vertraege/${vId}/kuendigung`)).json()).toMatchObject({ bis: null });

    const karte = { ...vertrag, automatisch: false, fristDauer: null, fristEinheit: null };
    expect((await anna('PUT', `/api/vertraege/${vId}`, karte)).json()).toMatchObject({ bis: '2026-12-31' });
    const verlaengert = await anna('POST', `${g}/vertraege`, { ...karte, von: '2027-01-01' });
    expect(verlaengert.statusCode).toBe(201);
    expect((await anna('DELETE', `/api/vertraege/${verlaengert.json<{ id: string }>().id}`)).statusCode).toBe(204);
  });

  it('Einmaliges hat keinen Vertrag, Unsinn gibt 400', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();
    expect((await anna('GET', `/api/gegenstaende/${id}`)).json()).toMatchObject({
      vertrag: null, vertraege: [], preise: [], zahlungen: [], naechsteZahlung: null,
    });
    for (const teil of [{ einheit: 'tage' }, { dauer: 0 }, { bis: '2026-02-01' }, { von: '2026-04-11' }]) {
      expect((await anna('POST', '/api/vertraege', { ...neu, vertrag: { ...vertrag, ...teil } })).statusCode).toBe(400);
    }
  });
});

describe('Dokumente', () => {
  it('hochladen, laden, löschen', async () => {
    const { anna, neuerGegenstand, hochladen, dateien } = testServer();
    const id = await neuerGegenstand();
    const neu = await hochladen(id);
    expect(neu.statusCode).toBe(201);
    const dokument = neu.json<{ id: string }>().id;
    expect(neu.json()).toMatchObject({ dateityp: 'application/pdf', groesse: PDF.length });

    const geladen = await anna('GET', `/api/dokumente/${dokument}`);
    expect(geladen.statusCode).toBe(200);
    expect(geladen.rawPayload.equals(PDF)).toBe(true);
    expect(geladen.headers['content-type']).toBe('application/pdf');
    expect(geladen.headers['content-disposition']).toBe("inline; filename*=UTF-8''rechnung.pdf");
    expect(geladen.headers['content-security-policy']).toBe("default-src 'none'; sandbox");

    expect((await anna('DELETE', `/api/dokumente/${dokument}`)).statusCode).toBe(204);
    expect(dateien.anzahl()).toBe(0);
  });

  it('kodiert Anführungszeichen und Umlaute im Dateinamen', async () => {
    const { anna, neuerGegenstand, hochladen } = testServer();
    const id = await neuerGegenstand();
    const name = `Prüfung "alt" (1)'s*; x=y.pdf`;
    const dokument = (await hochladen(id, PDF, name)).json<{ id: string }>().id;

    const kopf = String(
      (await anna('GET', `/api/dokumente/${dokument}`)).headers['content-disposition'],
    );
    expect(kopf).toMatch(/^inline; filename\*=UTF-8''[A-Za-z0-9%._~!-]+$/);
    expect(decodeURIComponent(kopf.split("''")[1] ?? '')).toBe(name);
  });

  it('weist getarntes HTML, Zeilenumbrüche und zu große Dateien ab', async () => {
    const { neuerGegenstand, hochladen, dateien } = testServer();
    const id = await neuerGegenstand();

    const html = await hochladen(id, Buffer.from('<html><script></script>'), 'bild.png');
    expect(html.statusCode).toBe(400);
    expect((await hochladen(id, PDF, 'a\r\nX: y.pdf')).statusCode).toBe(400);
    expect((await hochladen(id, Buffer.alloc(0))).statusCode).toBe(400);

    const gross = Buffer.alloc(20 * 1024 * 1024 + 1);
    gross.write('%PDF-');
    const zuGross = await hochladen(id, gross);
    expect(zuGross.statusCode).toBe(413);
    expect(zuGross.json()).toEqual({ fehler: 'Datei ist größer als 20 MB' });
    expect(dateien.anzahl()).toBe(0);
  });

  it('nimmt mehr als 1 MB an, aber nur als octet-stream', async () => {
    const { anna, neuerGegenstand, hochladen } = testServer();
    const id = await neuerGegenstand();
    const gross = Buffer.alloc(2 * 1024 * 1024);
    gross.write('%PDF-');
    expect((await hochladen(id, gross)).statusCode).toBe(201);

    const url = `/api/gegenstaende/${id}/dokumente?dateiname=a.pdf`;
    expect((await anna('POST', url, { inhalt: '%PDF-' })).statusCode).toBe(415);
  });
});

describe('Auslöser', () => {
  it('anlegen, umbenennen, zuordnen, auslösen, zurücknehmen, löschen', async () => {
    const { anna, neuerGegenstand } = testServer();
    const id = await neuerGegenstand();

    const neu = await anna('POST', '/api/ausloeser', { name: 'Wandern' });
    expect(neu.statusCode).toBe(201);
    const ausloeser = neu.json<{ id: string }>().id;
    expect(neu.json()).toEqual({ id: ausloeser, name: 'Wandern', archiviert: false });

    const umbenannt = await anna('PATCH', `/api/ausloeser/${ausloeser}`, { name: 'Bergtour' });
    expect(umbenannt.statusCode).toBe(200);
    expect(umbenannt.json()).toMatchObject({ name: 'Bergtour' });

    const zugeordnet = await anna('PUT', `/api/ausloeser/${ausloeser}/gegenstaende`, {
      gegenstandIds: [id],
    });
    expect(zugeordnet.statusCode).toBe(204);
    expect((await anna('GET', '/api/ausloeser')).json()).toMatchObject([
      { ausloeser: { id: ausloeser }, gegenstandIds: [id] },
    ]);

    const klickId = randomUUID();
    const url = `/api/ausloeser/${ausloeser}/ausloesen`;
    const erste = await anna('POST', url, { klickId });
    expect(erste.statusCode).toBe(201);
    expect(erste.json()).toMatchObject({ neu: true, nutzungen: [{ gegenstandId: id }] });
    const { ausloesungId } = erste.json<{ ausloesungId: string }>();

    const doppelt = await anna('POST', url, { klickId });
    expect(doppelt.statusCode).toBe(200);
    expect(doppelt.json()).toMatchObject({ neu: false, ausloesungId });
    expect((await anna('GET', `/api/gegenstaende/${id}`)).json()).toMatchObject({
      kennzahlen: { nutzungstage: 1 },
      nutzungen: [{ ausloesungId }],
    });

    expect((await anna('DELETE', `/api/ausloesungen/${ausloesungId}`)).statusCode).toBe(204);
    expect((await anna('GET', `/api/gegenstaende/${id}`)).json()).toMatchObject({ nutzungen: [] });

    expect((await anna('DELETE', `/api/ausloeser/${ausloeser}`)).statusCode).toBe(204);
    expect((await anna('GET', '/api/ausloeser')).json()).toEqual([]);
  });

  it('speichert nichts bei unbekanntem oder archiviertem Auslöser', async () => {
    const { anna, neuerAusloeser, follow } = testServer();
    const archiviert = await neuerAusloeser();
    await anna('DELETE', `/api/ausloeser/${archiviert}`);
    const aufrufe: unknown[] = [];
    const original = follow.ausloeser.aufnehmen.bind(follow.ausloeser);
    follow.ausloeser.aufnehmen = (...args) => {
      aufrufe.push(args);
      return original(...args);
    };

    for (const id of [archiviert, randomUUID()]) {
      const antwort = await anna('POST', `/api/ausloeser/${id}/ausloesen`, { klickId: randomUUID() });
      expect(antwort.statusCode).toBe(404);
    }
    expect(aufrufe).toEqual([]);
  });
});
