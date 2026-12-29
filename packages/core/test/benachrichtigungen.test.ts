import { describe, expect, test } from 'vitest';
import { testApp } from './app.ts';
import { tag } from './hilfen.ts';

const WACHSEN = {
  titel: 'Wachsen',
  art: 'wartung',
  dauer: 90,
  einheit: 'tage',
  nutzungen: null,
  zaehltAb: tag('2026-01-01'),
  zuletztErledigt: null,
  vorwarnTage: 30,
} as const;

async function mitFrist() {
  const app = testApp('2026-03-10T10:00:00Z');
  const g = await app.neuerGegenstand();
  const { id: fristId } = await app.fristen.anlegen('anna', g.id, WACHSEN);
  const zustaende = async () => (await app.benachrichtigungen.liste('anna')).map((b) => b.zustand);
  return { app, g, fristId, zustaende };
}

describe('Benachrichtigungen', () => {
  test('entstehen je Fälligkeit und Zustand einmal, neueste zuerst', async () => {
    const { app, g, zustaende } = await mitFrist();
    expect(await app.benachrichtigungen.liste('anna')).toEqual([
      {
        id: expect.any(String) as string,
        userId: 'anna',
        kennung: expect.any(String) as string,
        gegenstandId: g.id,
        gegenstandName: 'Wanderschuhe',
        titel: 'Wachsen',
        art: 'wartung',
        zustand: 'bald',
        faelligAm: '2026-04-01',
        nochNutzungen: null,
        entstandenAm: '2026-03-10T10:00:00.000Z',
        gelesenAm: null,
      },
    ]);
    app.stelleUhr('2026-03-11T10:00:00Z');
    expect(await zustaende()).toEqual(['bald']);
    app.stelleUhr('2026-04-01T10:00:00Z');
    expect(await zustaende()).toEqual(['faellig', 'bald']);
    expect(await zustaende()).toEqual(['faellig', 'bald']);
  });

  test('gelesen bleibt gelesen, die Benachrichtigung bleibt stehen', async () => {
    const { app } = await mitFrist();
    const [b] = await app.benachrichtigungen.liste('anna');
    await app.benachrichtigungen.alsGelesen('anna', [b?.id ?? '']);
    app.stelleUhr('2026-03-12T10:00:00Z');
    await app.benachrichtigungen.alsGelesen('anna', [b?.id ?? '']);
    expect(await app.benachrichtigungen.liste('anna')).toEqual([{ ...b, gelesenAm: '2026-03-10T10:00:00.000Z' }]);
  });

  test('bleiben nach „Erledigt“, gelöschter Warnung und gelöschtem Gegenstand', async () => {
    const { app, g, fristId } = await mitFrist();
    await app.benachrichtigungen.liste('anna');
    await app.fristen.erledigen('anna', fristId, { datum: tag('2026-03-10'), betragCent: null });
    expect(await app.benachrichtigungen.liste('anna')).toMatchObject([{ gegenstandId: g.id }]);
    await app.fristen.loeschen('anna', fristId);
    await app.gegenstaende.loeschen('anna', g.id);
    // Ohne Gegenstand gibt es nichts mehr zum Öffnen.
    expect(await app.benachrichtigungen.liste('anna')).toMatchObject([
      { gegenstandId: null, gegenstandName: 'Wanderschuhe' },
    ]);
  });

  test('nach „Erledigt“ meldet sich das nächste Intervall wieder', async () => {
    const { app, fristId, zustaende } = await mitFrist();
    await zustaende();
    await app.fristen.erledigen('anna', fristId, { datum: tag('2026-03-10'), betragCent: null });
    app.stelleUhr('2026-05-20T10:00:00Z');
    expect(await zustaende()).toEqual(['bald', 'bald']);
  });

  test('Nutzer B sieht nichts von A und kann nichts als gelesen markieren', async () => {
    const { app } = await mitFrist();
    const [b] = await app.benachrichtigungen.liste('anna');
    expect(await app.benachrichtigungen.liste('bert')).toEqual([]);
    await expect(app.benachrichtigungen.alsGelesen('bert', [b?.id ?? ''])).rejects.toMatchObject({ art: 'nicht_gefunden' });
    expect(await app.benachrichtigungen.liste('anna')).toEqual([b]);
  });
});
