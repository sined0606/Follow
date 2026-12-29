import { describe, expect, test } from 'vitest';
import { fristStand, pruefeFrist, type Frist } from '../src/domain/frist.ts';
import { plus } from '../src/time/kalender.ts';
import { testApp } from './app.ts';
import { tag } from './hilfen.ts';

const GURT: Frist = {
  id: 'f1',
  userId: 'anna',
  gegenstandId: 'g1',
  titel: 'Lebensdauer',
  art: 'alter',
  dauer: 10,
  einheit: 'jahre',
  nutzungen: null,
  zaehltAb: tag('2016-05-20'),
  zuletztErledigt: null,
  vorwarnTage: 30,
};
const IMPRAEGNIEREN = {
  titel: 'Imprägnieren',
  art: 'wartung',
  dauer: null,
  einheit: null,
  nutzungen: 3,
  zaehltAb: tag('2026-01-01'),
  zuletztErledigt: null,
  vorwarnTage: 30,
} as const;

const tage = (...liste: string[]) => liste.map(tag);
/** „anzahl“ Tage hintereinander ab dem 1. Januar 2026. */
const reihe = (anzahl: number) =>
  Array.from({ length: anzahl }, (_, i) => plus(tag('2026-01-01'), i, 'tage'));

describe('Kalender', () => {
  test.each([
    ['2026-01-31', 1, 'monate', '2026-02-28'],
    ['2024-02-29', 1, 'jahre', '2025-02-28'],
    ['2024-02-29', 4, 'jahre', '2028-02-29'],
    ['2026-12-31', -1, 'monate', '2026-11-30'],
    ['2026-03-28', 2, 'tage', '2026-03-30'],
  ] as const)('%s plus %s %s ist %s', (von, dauer, einheit, erwartet) => {
    expect(plus(tag(von), dauer, einheit)).toBe(erwartet);
  });
});

describe('Frist nach Zeit', () => {
  test.each([
    ['2026-04-19', 'ok'],
    ['2026-04-20', 'bald'],
    ['2026-05-19', 'bald'],
    ['2026-05-20', 'faellig'],
    ['2027-01-01', 'faellig'],
  ])('Klettergurt von 2016 ist am %s „%s“', (heute, zustand) => {
    expect(fristStand(GURT, [], tag(heute))).toEqual({
      zustand,
      faelligAm: '2026-05-20',
      nutzungen: 0,
    });
  });

  test('nach „Erledigt“ läuft die Zeit ab diesem Tag', () => {
    const frist: Frist = { ...GURT, art: 'wartung', dauer: 1, zuletztErledigt: tag('2026-04-01') };
    expect(fristStand(frist, [], tag('2026-04-10'))).toMatchObject({ zustand: 'ok', faelligAm: '2027-04-01' });
  });

  test('ein kurzes Intervall warnt höchstens zur Hälfte vor', () => {
    const frist: Frist = { ...GURT, dauer: 10, einheit: 'tage', zaehltAb: tag('2026-04-01') };
    const am = (heute: string) => fristStand(frist, [], tag(heute)).zustand;
    expect([am('2026-04-05'), am('2026-04-06'), am('2026-04-11')]).toEqual(['ok', 'bald', 'faellig']);
  });
});

describe('Frist nach Nutzungen', () => {
  const frist: Frist = { ...GURT, art: 'wartung', dauer: null, einheit: null, nutzungen: 50, zaehltAb: tag('2026-01-01') };

  test.each([
    [44, 'ok', null],
    [45, 'bald', null],
    [49, 'bald', null],
    [50, 'faellig', '2026-02-19'],
    [60, 'faellig', '2026-02-19'],
  ])('%s von 50 Nutzungen: „%s“', (anzahl, zustand, faelligAm) => {
    expect(fristStand(frist, reihe(anzahl).reverse(), tag('2026-04-10'))).toEqual({
      zustand,
      faelligAm,
      nutzungen: anzahl,
    });
  });

  test('zählt erst ab dem Start und nach „Erledigt“ erst ab dem Tag danach', () => {
    const benutzt = tage('2025-12-31', '2026-01-01', '2026-02-01', '2026-02-02');
    const gezaehlt = (f: Frist) => fristStand(f, benutzt, tag('2026-04-10')).nutzungen;
    expect(gezaehlt(frist)).toBe(3);
    expect(gezaehlt({ ...frist, zuletztErledigt: tag('2026-02-01') })).toBe(1);
  });

  test('bei Zeit und Nutzungen gilt, was zuerst erreicht ist', () => {
    const beides: Frist = { ...frist, dauer: 1, einheit: 'monate', nutzungen: 3 };
    const am = (benutzt: string[], heute: string) => fristStand(beides, tage(...benutzt), tag(heute));
    expect(am(['2026-01-02', '2026-01-03', '2026-01-04'], '2026-01-05')).toMatchObject({
      zustand: 'faellig',
      faelligAm: '2026-01-04',
    });
    expect(am(['2026-01-02'], '2026-02-01')).toMatchObject({ zustand: 'faellig', faelligAm: '2026-02-01' });
    expect(am(['2026-01-02', '2026-01-03', '2026-02-05'], '2026-02-06')).toMatchObject({ faelligAm: '2026-02-01' });
  });
});

describe('Frist prüfen', () => {
  const pruefe = (teil: Partial<Frist>) => () => pruefeFrist({ ...GURT, ...teil }, tag('2026-04-10'));

  test('nimmt gültige Angaben an und entfernt Leerraum', () => {
    expect(pruefe({ titel: ' Lebensdauer ' })()).toMatchObject({ titel: 'Lebensdauer', dauer: 10 });
  });

  test.each<[string, Partial<Frist>, string]>([
    ['ohne Titel', { titel: ' ' }, 'Titel fehlt'],
    ['ohne Intervall', { dauer: null, einheit: null }, 'Intervall fehlt'],
    ['Dauer ohne Einheit', { einheit: null }, 'Einheit fehlt'],
    ['Einheit ohne Dauer', { dauer: null, nutzungen: 5 }, 'Dauer fehlt'],
    ['Dauer 0', { dauer: 0 }, 'Dauer'],
    ['halbe Jahre', { dauer: 1.5 }, 'Dauer'],
    ['zu lange', { dauer: 101 }, 'Dauer'],
    ['0 Nutzungen', { nutzungen: 0 }, 'Nutzungen'],
    ['negative Vorwarnung', { vorwarnTage: -1 }, 'Vorwarnung'],
    ['Start in der Zukunft', { zaehltAb: tag('2026-04-11') }, 'Zukunft'],
    ['Erledigt bei „zu alt“', { zuletztErledigt: tag('2026-04-01') }, 'Erledigt'],
    ['Erledigt in der Zukunft', { art: 'wartung', zuletztErledigt: tag('2026-04-11') }, 'Zukunft'],
    ['Erledigt vor dem Start', { art: 'wartung', zuletztErledigt: tag('2016-05-19') }, 'Erledigt'],
  ])('lehnt ab: %s', (_name, teil, meldung) => {
    expect(pruefe(teil)).toThrow(meldung);
  });
});

describe('Fristen am Gegenstand', () => {
  test('„Erledigt“ beginnt neu und legt genau einen Eintrag im Verlauf an', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const { id } = await app.fristen.anlegen('anna', g.id, IMPRAEGNIEREN);
    for (const t of ['2026-02-01', '2026-02-02', '2026-04-10']) await app.nutzungen.eintragen('anna', g.id, tag(t));
    const stand = async () => (await app.gegenstaende.details('anna', g.id)).fristen[0]?.stand;
    expect(await stand()).toEqual({ zustand: 'faellig', faelligAm: '2026-04-10', nutzungen: 3 });

    const erledigt = { datum: tag('2026-04-09'), betragCent: 12_00 };
    await app.fristen.erledigen('anna', id, erledigt);
    expect(await stand()).toEqual({ zustand: 'ok', faelligAm: null, nutzungen: 1 });
    await expect(app.fristen.erledigen('anna', id, erledigt)).rejects.toThrow('schon erledigt');

    const d = await app.gegenstaende.details('anna', g.id);
    expect(d.verlauf).toMatchObject([
      { datum: '2026-04-09', art: 'pflege', text: 'Imprägnieren', betragCent: 12_00 },
    ]);
    expect(d.kennzahlen.echt.gesamtCent).toBe(212_00);
  });

  test('scheitert „Erledigt“, bleibt alles beim Alten', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const { id } = await app.fristen.anlegen('anna', g.id, IMPRAEGNIEREN);
    await expect(
      app.fristen.erledigen('anna', id, { datum: tag('2026-04-09'), betragCent: -1 }),
    ).rejects.toThrow('Betrag');
    const d = await app.gegenstaende.details('anna', g.id);
    expect([d.verlauf, d.fristen[0]?.frist.zuletztErledigt]).toEqual([[], null]);
  });

  test('„zu alt“ lässt sich nicht erledigen', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const { id } = await app.fristen.anlegen('anna', g.id, GURT);
    await expect(
      app.fristen.erledigen('anna', id, { datum: tag('2026-04-09'), betragCent: null }),
    ).rejects.toThrow('zu alt');
  });

  test('ändern und löschen', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const { id } = await app.fristen.anlegen('anna', g.id, IMPRAEGNIEREN);
    await app.fristen.aendern('anna', id, { ...IMPRAEGNIEREN, nutzungen: 5 });
    expect((await app.gegenstaende.details('anna', g.id)).fristen).toMatchObject([{ frist: { id, nutzungen: 5 } }]);
    await app.fristen.loeschen('anna', id);
    expect((await app.gegenstaende.details('anna', g.id)).fristen).toEqual([]);
  });

  test('entfernte Nutzungen zählen nicht', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    await app.fristen.anlegen('anna', g.id, { ...IMPRAEGNIEREN, nutzungen: 1 });
    const { nutzung } = await app.nutzungen.heuteBenutzt('anna', g.id);
    expect(await app.hinweise.liste('anna')).toHaveLength(1);
    await app.nutzungen.entfernen('anna', nutzung.id);
    expect(await app.hinweise.liste('anna')).toEqual([]);
  });

  test('Nutzer B erreicht Fristen und Hinweise von A nicht', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const { id } = await app.fristen.anlegen('anna', g.id, { ...IMPRAEGNIEREN, dauer: 1, einheit: 'tage' });
    const vorher = await app.hinweise.liste('anna');
    for (const versuch of [
      () => app.fristen.anlegen('bert', g.id, IMPRAEGNIEREN),
      () => app.fristen.aendern('bert', id, IMPRAEGNIEREN),
      () => app.fristen.erledigen('bert', id, { datum: tag('2026-04-09'), betragCent: null }),
      () => app.fristen.loeschen('bert', id),
    ]) {
      await expect(versuch()).rejects.toMatchObject({ art: 'nicht_gefunden' });
    }
    expect(await app.hinweise.liste('bert')).toEqual([]);
    expect(await app.hinweise.liste('anna')).toEqual(vorher);
    expect(vorher).toHaveLength(1);
  });
});

describe('Hinweise', () => {
  test('nur Fälliges und bald Fälliges, Fälliges zuerst', async () => {
    const app = testApp();
    const gurt = await app.neuerGegenstand({ name: 'Klettergurt', kaufdatum: tag('2016-01-01') });
    const jacke = await app.neuerGegenstand({ name: 'Regenjacke' });
    await app.fristen.anlegen('anna', jacke.id, { ...IMPRAEGNIEREN, dauer: 100, einheit: 'tage' });
    await app.fristen.anlegen('anna', jacke.id, { ...IMPRAEGNIEREN, titel: 'Waschen', dauer: 1, einheit: 'jahre' });
    await app.fristen.anlegen('anna', gurt.id, { ...GURT, zaehltAb: tag('2016-01-01') });
    expect(await app.hinweise.liste('anna')).toEqual([
      {
        kennung: expect.any(String) as string,
        gegenstandId: gurt.id,
        gegenstandName: 'Klettergurt',
        titel: 'Lebensdauer',
        art: 'alter',
        zustand: 'faellig',
        faelligAm: '2026-01-01',
        nochNutzungen: null,
      },
      expect.objectContaining({ gegenstandName: 'Regenjacke', zustand: 'bald', faelligAm: '2026-04-11', nochNutzungen: 3 }),
    ]);
  });

  test('verliehene Gegenstände warnen, ehemalige nicht', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    await app.fristen.anlegen('anna', g.id, { ...GURT, dauer: 1, einheit: 'tage' });
    await app.ausleihen.verleihen('anna', g.id, 'Max', tag('2026-04-01'));
    expect(await app.hinweise.liste('anna')).toHaveLength(1);
    await app.gegenstaende.aendern('anna', g.id, { ...g, status: 'ausgemustert', enddatum: tag('2026-04-10') });
    expect(await app.hinweise.liste('anna')).toEqual([]);
    expect((await app.gegenstaende.details('anna', g.id)).fristen).toMatchObject([{ stand: null }]);
  });

  test('die Kennung bleibt, bis das Intervall neu beginnt oder sich ändert', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const daten = { ...IMPRAEGNIEREN, dauer: 90, einheit: 'tage' } as const;
    const { id } = await app.fristen.anlegen('anna', g.id, daten);
    const kennung = async () => (await app.hinweise.liste('anna'))[0]?.kennung;
    app.stelleUhr('2026-03-20T10:00:00Z');
    const bald = await kennung();
    app.stelleUhr('2026-04-10T10:00:00Z');
    await app.nutzungen.heuteBenutzt('anna', g.id);
    expect(await kennung()).toBe(bald);
    await app.fristen.aendern('anna', id, { ...daten, titel: 'Neu imprägnieren', vorwarnTage: 5 });
    expect(await kennung()).toBe(bald);

    await app.fristen.aendern('anna', id, { ...daten, dauer: 91 });
    const laenger = await kennung();
    await app.fristen.aendern('anna', id, daten);
    await app.fristen.erledigen('anna', id, { datum: tag('2026-04-10'), betragCent: null });
    expect(await kennung()).toBeUndefined();
    app.stelleUhr('2026-08-01T10:00:00Z');
    const spaeter = await kennung();
    expect(new Set([bald, laenger, spaeter]).size).toBe(3);
    expect(spaeter).toBeTypeOf('string');
  });

  test('gehen gesammelt an einen Kanal, ohne Hinweise geht nichts raus', async () => {
    const app = testApp();
    const gesendet: unknown[] = [];
    const kanal = {
      sende: (userId: string, hinweise: readonly unknown[]) => {
        gesendet.push([userId, hinweise]);
        return Promise.resolve();
      },
    };
    await app.hinweise.melde('anna', kanal);
    expect(gesendet).toEqual([]);
    const g = await app.neuerGegenstand();
    await app.fristen.anlegen('anna', g.id, { ...GURT, dauer: 1, einheit: 'tage' });
    await app.hinweise.melde('anna', kanal);
    expect(gesendet).toEqual([['anna', await app.hinweise.liste('anna')]]);
  });
});
