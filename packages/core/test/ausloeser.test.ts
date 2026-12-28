import { describe, expect, test } from 'vitest';
import type { Meldung } from '../src/domain/ausloeser.ts';
import { zeitpunkt } from '../src/time/kalender.ts';
import { DATEN, testApp } from './app.ts';
import { tag } from './hilfen.ts';

function meldung(externeId: string, beginn: string, teil: Partial<Meldung> = {}): Meldung {
  return {
    quelle: 'test',
    externeId,
    signal: 'hiking',
    beginn: zeitpunkt(beginn),
    ende: null,
    rohdaten: { aus: 'test' },
    ...teil,
  };
}

/** „Wandern“ zählt Schuhe, Hose und Rucksack. Eingerichtet am 1. Februar. */
async function wandern() {
  const app = testApp('2026-02-01T08:00:00Z');
  const schuhe = await app.neuerGegenstand({ name: 'Schuhe' });
  const hose = await app.neuerGegenstand({ name: 'Hose' });
  const rucksack = await app.neuerGegenstand({ name: 'Rucksack' });
  const ausloeser = await app.ausloeser.anlegen('anna', 'Wandern');
  await app.ausloeser.verknuepfen('anna', ausloeser.id, 'test', 'hiking');
  await app.ausloeser.zuordnen('anna', ausloeser.id, [schuhe.id, hose.id, rucksack.id]);
  app.stelleUhr('2026-04-10T10:00:00Z');
  const tage = () => Promise.all([schuhe, hose, rucksack].map((g) => app.nutzungstage(g.id)));
  return { app, ausloeser, schuhe, hose, rucksack, tage };
}

describe('Auslöser-Auswertung', () => {
  test('„Wandern“ zählt Schuhe, Hose und Rucksack je einmal hoch', async () => {
    const { app, tage } = await wandern();
    const { nutzungen, neu } = await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    expect(neu).toBe(true);
    expect(nutzungen).toHaveLength(3);
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('dieselbe Meldung zählt nie doppelt', async () => {
    const { app, tage } = await wandern();
    const m = meldung('1', '2026-03-01T09:00:00Z');
    const erste = await app.ausloeser.aufnehmen('anna', m);
    const zweite = await app.ausloeser.aufnehmen('anna', { ...m, beginn: zeitpunkt('2026-03-02T09:00:00Z') });
    expect(zweite.neu).toBe(false);
    expect(zweite.ausloesung).toEqual(erste.ausloesung);
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('zwei Auslösungen am selben Tag sind ein Nutzungstag', async () => {
    const { app, tage } = await wandern();
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T08:00:00Z'));
    await app.ausloeser.aufnehmen('anna', meldung('2', '2026-03-01T15:00:00Z'));
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('über Mitternacht zählt nur der Starttag', async () => {
    const { app, schuhe } = await wandern();
    await app.ausloeser.aufnehmen(
      'anna',
      meldung('1', '2026-03-01T21:30:00Z', { ende: zeitpunkt('2026-03-01T23:30:00Z') }),
    );
    const { nutzungen } = await app.gegenstaende.details('anna', schuhe.id);
    expect(nutzungen.map((n) => n.datum)).toEqual(['2026-03-01']);
  });

  test('der Knopf in der App löst ohne eigene Verknüpfung aus', async () => {
    const { app, ausloeser, tage } = await wandern();
    await app.ausloeser.aufnehmen(
      'anna',
      meldung('klick-1', '2026-04-10T10:00:00Z', { quelle: 'app', signal: ausloeser.id }),
    );
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('unbekanntes Signal wird gespeichert, zählt aber nichts', async () => {
    const { app, tage } = await wandern();
    const { ausloesung, nutzungen } = await app.ausloeser.aufnehmen(
      'anna',
      meldung('1', '2026-03-01T09:00:00Z', { signal: 'schwimmen' }),
    );
    expect(ausloesung.rohdaten).toEqual({ aus: 'test' });
    expect(nutzungen).toEqual([]);
    expect(await tage()).toEqual([0, 0, 0]);
  });

  test('verkaufte und verliehene Gegenstände zählen nicht', async () => {
    const { app, schuhe, hose, tage } = await wandern();
    await app.gegenstaende.aendern('anna', schuhe.id, {
      ...DATEN,
      status: 'verkauft',
      enddatum: tag('2026-02-20'),
      verkaufspreisCent: 1,
    });
    await app.ausleihen.verleihen('anna', hose.id, 'Max', tag('2026-02-20'));
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    expect(await tage()).toEqual([0, 0, 1]);
  });

  test.each([
    ['Quelle fehlt', { quelle: ' ' }, 'Quelle fehlt'],
    ['externe ID fehlt', { externeId: '' }, 'Externe ID fehlt'],
    ['Signal fehlt', { signal: '' }, 'Signal fehlt'],
    ['Ende vor Beginn', { ende: zeitpunkt('2026-03-01T08:00:00Z') }, 'Ende liegt vor dem Beginn'],
    ['Zukunft', { beginn: zeitpunkt('2026-04-11T09:00:00Z') }, 'Zukunft'],
  ] as const)('lehnt ab: %s', async (_name, teil, text) => {
    const { app } = await wandern();
    await expect(
      app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z', teil)),
    ).rejects.toThrow(text);
  });
});

describe('Zuordnungen ändern', () => {
  test('neue Schuhe übernehmen keine alten Nutzungen, auch nicht beim Neuberechnen', async () => {
    const { app, ausloeser, schuhe, hose, rucksack } = await wandern();
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    await app.ausloeser.aufnehmen('anna', meldung('2', '2026-04-10T08:00:00Z'));
    const neu = await app.neuerGegenstand({ name: 'Neue Schuhe' });
    await app.ausloeser.zuordnen('anna', ausloeser.id, [neu.id, hose.id, rucksack.id]);
    app.stelleUhr('2026-04-10T16:00:00Z');
    await app.ausloeser.aufnehmen('anna', meldung('3', '2026-04-10T15:00:00Z'));
    await app.ausloeser.neuBerechnen('anna');
    expect(await app.nutzungstage(schuhe.id)).toBe(2);
    expect(await app.nutzungstage(neu.id)).toBe(1);
    expect(await app.nutzungstage(hose.id)).toBe(2);
  });

  test('die Liste zeigt nur aktuelle Zuordnungen, doppelte IDs zählen einmal', async () => {
    const { app, ausloeser, schuhe } = await wandern();
    await app.ausloeser.zuordnen('anna', ausloeser.id, [schuhe.id, schuhe.id]);
    expect(await app.ausloeser.liste('anna')).toEqual([
      { ausloeser, gegenstandIds: [schuhe.id] },
    ]);
  });

  test('gelöschter Auslöser verschwindet, alte Nutzungen bleiben', async () => {
    const { app, ausloeser, tage } = await wandern();
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    await app.ausloeser.loeschen('anna', ausloeser.id);
    app.stelleUhr('2026-04-11T10:00:00Z');
    await app.ausloeser.aufnehmen('anna', meldung('2', '2026-04-11T09:00:00Z'));
    await app.ausloeser.neuBerechnen('anna');
    expect(await app.ausloeser.liste('anna')).toEqual([]);
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('umbenennen, leerer Name wird abgelehnt', async () => {
    const { app, ausloeser } = await wandern();
    await app.ausloeser.umbenennen('anna', ausloeser.id, ' Bergtour ');
    expect((await app.ausloeser.liste('anna'))[0]?.ausloeser.name).toBe('Bergtour');
    await expect(app.ausloeser.umbenennen('anna', ausloeser.id, ' ')).rejects.toThrow('Name fehlt');
  });

  test('ein Signal gehört zu höchstens einem Auslöser', async () => {
    const { app, ausloeser } = await wandern();
    const klettern = await app.ausloeser.anlegen('anna', 'Klettern');
    await app.ausloeser.verknuepfen('anna', ausloeser.id, 'test', 'hiking');
    await expect(
      app.ausloeser.verknuepfen('anna', klettern.id, 'test', 'hiking'),
    ).rejects.toMatchObject({ art: 'konflikt' });
  });
});

describe('Neu berechnen', () => {
  test('Umbuchung und Löschung von Hand bleiben erhalten', async () => {
    const { app, schuhe, hose, rucksack } = await wandern();
    const zweites = await app.neuerGegenstand({ name: 'Zweites Paar' });
    const { nutzungen } = await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    const von = (id: string) => nutzungen.find((n) => n.gegenstandId === id)?.id ?? '';
    await app.nutzungen.umbuchen('anna', von(schuhe.id), zweites.id);
    await app.nutzungen.entfernen('anna', von(hose.id));
    await app.ausloeser.neuBerechnen('anna');
    const ids = [schuhe.id, zweites.id, hose.id, rucksack.id];
    expect(await Promise.all(ids.map((id) => app.nutzungstage(id)))).toEqual([0, 1, 0, 1]);
  });

  test('Nutzungen von Hand und unveränderte Nutzungen bleiben unangetastet', async () => {
    const { app, schuhe } = await wandern();
    await app.nutzungen.eintragen('anna', schuhe.id, tag('2026-03-05'));
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    const vorher = (await app.gegenstaende.details('anna', schuhe.id)).nutzungen;
    await app.ausloeser.neuBerechnen('anna');
    expect((await app.gegenstaende.details('anna', schuhe.id)).nutzungen).toEqual(vorher);
    expect(vorher).toHaveLength(2);
  });

  test('nachträglich verknüpftes Signal zählt frühere Auslösungen ab der Zuordnung', async () => {
    const { app, ausloeser, tage } = await wandern();
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-01-15T09:00:00Z', { signal: 'bergtour' }));
    await app.ausloeser.aufnehmen('anna', meldung('2', '2026-03-01T09:00:00Z', { signal: 'bergtour' }));
    await app.ausloeser.verknuepfen('anna', ausloeser.id, 'test', 'bergtour');
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('nachgetragene Ausleihe nimmt Nutzungen weg, Löschen bringt sie zurück', async () => {
    const { app, schuhe, tage } = await wandern();
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    const l = await app.ausleihen.verleihen('anna', schuhe.id, 'Max', tag('2026-02-20'));
    expect(await tage()).toEqual([0, 1, 1]);
    await app.ausleihen.zurueckbekommen('anna', l.id, tag('2026-02-25'));
    expect(await tage()).toEqual([1, 1, 1]);
    await app.ausleihen.loeschen('anna', l.id);
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('früheres Kaufdatum holt fehlende Nutzungen nach', async () => {
    const { app, ausloeser } = await wandern();
    const jacke = await app.neuerGegenstand({ name: 'Jacke', kaufdatum: tag('2026-04-10') });
    await app.ausloeser.zuordnen('anna', ausloeser.id, [jacke.id]);
    app.stelleUhr('2026-04-13T10:00:00Z');
    await app.gegenstaende.aendern('anna', jacke.id, { ...DATEN, kaufdatum: tag('2026-04-12') });
    await app.ausloeser.aufnehmen('anna', meldung('1', '2026-04-11T09:00:00Z'));
    expect(await app.nutzungstage(jacke.id)).toBe(0);
    await app.gegenstaende.aendern('anna', jacke.id, DATEN);
    expect(await app.nutzungstage(jacke.id)).toBe(1);
  });
});

describe('Auslösung rückgängig', () => {
  test('nimmt alle Nutzungen zurück und hält auch nach dem Neuberechnen', async () => {
    const { app, hose, tage } = await wandern();
    const l = await app.ausleihen.verleihen('anna', hose.id, 'Max', tag('2026-02-20'));
    const { ausloesung } = await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    await app.ausloeser.rueckgaengig('anna', ausloesung.id);
    // Die Hose war verliehen. Auch sie darf später nicht mehr gezählt werden.
    await app.ausleihen.loeschen('anna', l.id);
    await app.ausloeser.neuBerechnen('anna');
    expect(await tage()).toEqual([0, 0, 0]);
  });
});

describe('Trennung der Nutzer', () => {
  test('gleiche externe ID bei zwei Nutzern ist kein Doppel, Daten bleiben getrennt', async () => {
    const { app, tage } = await wandern();
    const m = meldung('1', '2026-03-01T09:00:00Z');
    await app.ausloeser.aufnehmen('anna', m);
    const { neu, nutzungen } = await app.ausloeser.aufnehmen('bert', m);
    expect([neu, nutzungen]).toEqual([true, []]);
    await app.ausloeser.neuBerechnen('bert');
    expect(await tage()).toEqual([1, 1, 1]);
  });

  test('fremde Auslöser, Auslösungen und Gegenstände sind nicht erreichbar', async () => {
    const { app, ausloeser, schuhe } = await wandern();
    const eigener = await app.ausloeser.anlegen('bert', 'Wandern');
    const { ausloesung } = await app.ausloeser.aufnehmen('anna', meldung('1', '2026-03-01T09:00:00Z'));
    const versuche: (() => Promise<unknown>)[] = [
      () => app.ausloeser.zuordnen('bert', eigener.id, [schuhe.id]),
      () => app.ausloeser.zuordnen('bert', ausloeser.id, []),
      () => app.ausloeser.umbenennen('bert', ausloeser.id, 'x'),
      () => app.ausloeser.loeschen('bert', ausloeser.id),
      () => app.ausloeser.verknuepfen('bert', ausloeser.id, 'test', 'x'),
      () => app.ausloeser.rueckgaengig('bert', ausloesung.id),
    ];
    for (const versuch of versuche) {
      await expect(versuch()).rejects.toMatchObject({ art: 'nicht_gefunden' });
    }
    expect((await app.ausloeser.liste('bert')).map((a) => a.ausloeser.id)).toEqual([eigener.id]);
  });
});
