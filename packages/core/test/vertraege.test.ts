import { describe, expect, test } from 'vitest';
import {
  pruefeVertrag,
  vertragStand,
  zahlungen,
  type Preis,
  type Vertrag,
  type VertragDaten,
} from '../src/domain/vertrag.ts';
import { testApp } from './app.ts';
import { tag } from './hilfen.ts';

const JAHR: VertragDaten = {
  von: tag('2026-01-01'),
  dauer: 1,
  einheit: 'jahre',
  zahlDauer: 1,
  zahlEinheit: 'jahre',
  betragCent: 365_00,
  automatisch: true,
  fristDauer: 1,
  fristEinheit: 'monate',
  vorwarnTage: 30,
};
/** Fitnessstudio: 12 Monate Bindung, 30 € im Monat */
const STUDIO: VertragDaten = { ...JAHR, zahlEinheit: 'monate', betragCent: 30_00 };
/** Saisonkarte: läuft einfach aus */
const KARTE: VertragDaten = { ...JAHR, automatisch: false, fristDauer: null, fristEinheit: null };

const vertrag = (teil: Partial<Vertrag> = {}): Vertrag => ({
  id: 'v1',
  userId: 'anna',
  gegenstandId: 'g1',
  bis: null,
  ...JAHR,
  ...teil,
});
const preis = (ab: string, betragCent: number, einmalig = false): Preis => ({
  id: `p-${ab}`,
  userId: 'anna',
  gegenstandId: 'g1',
  ab: tag(ab),
  betragCent,
  einmalig,
});
const INFO = { name: 'Kletterhalle', kategorie: 'Klettern', notiz: '' };

describe('Zahlungen', () => {
  const am = (heute: string, v: Partial<Vertrag>, preise: Preis[] = []) =>
    zahlungen({ vertraege: [vertrag(v)], preise }, tag(heute)).map((z) => [z.von, z.bis, z.betragCent]);

  test('jeder begonnene Zeitraum zählt voll ab seinem ersten Tag', () => {
    expect(am('2026-12-31', {})).toEqual([['2026-01-01', '2026-12-31', 365_00]]);
    expect(am('2027-01-01', {})).toHaveLength(2);
  });

  test('bei Monatszahlung zählen nur die fälligen Monate, nicht die ganze Bindung', () => {
    expect(am('2026-03-15', STUDIO)).toEqual([
      ['2026-01-01', '2026-01-31', 30_00],
      ['2026-02-01', '2026-02-28', 30_00],
      ['2026-03-01', '2026-03-31', 30_00],
    ]);
  });

  test('der Stichtag am Monatsende wandert nicht', () => {
    expect(am('2026-04-30', { ...STUDIO, von: tag('2026-01-31') }).map(([von]) => von)).toEqual([
      '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30',
    ]);
  });

  test('nach dem Ende kommt nichts mehr dazu', () => {
    expect(am('2026-12-01', { ...STUDIO, bis: tag('2026-02-10') })).toEqual([
      ['2026-01-01', '2026-01-31', 30_00],
      ['2026-02-01', '2026-02-10', 30_00],
    ]);
  });

  test('neuer Preis gilt ab der nächsten Zahlung, eine Korrektur nur einmal', () => {
    const preise = [preis('2026-03-10', 40_00), preis('2026-02-01', 5_00, true)];
    expect(am('2026-05-01', STUDIO, preise).map(([, , cent]) => cent)).toEqual([30_00, 5_00, 30_00, 40_00, 40_00]);
  });

  test('Preise aus einem früheren Vertrag gelten im neuen nicht weiter', () => {
    const vertraege = [vertrag({ ...KARTE, bis: tag('2026-12-31') }), vertrag({ ...KARTE, id: 'v2', von: tag('2027-01-01'), bis: tag('2027-12-31'), betragCent: 400_00 })];
    const alle = zahlungen({ vertraege: vertraege.toReversed(), preise: [preis('2026-01-01', 300_00)] }, tag('2027-06-01'));
    expect(alle.map((z) => z.betragCent)).toEqual([300_00, 400_00]);
  });
});

describe('Stand eines Vertrags', () => {
  const am = (heute: string, teil: Partial<Vertrag> = {}) => vertragStand([vertrag(teil)], tag(heute));

  test('verlängert sich: laufendes Ende und letzter Kündigungstag', () => {
    expect(am('2026-06-01')).toEqual({
      laeuftBis: '2026-12-31',
      verlaengertSich: true,
      gekuendigt: false,
      abgelaufen: false,
      kuendigenBis: '2026-11-30',
      kuendbarZum: '2026-12-31',
    });
  });

  test('am letzten Tag geht Kündigen noch, danach gilt der nächste Zeitraum', () => {
    expect(am('2026-11-30')).toMatchObject({ kuendigenBis: '2026-11-30', kuendbarZum: '2026-12-31' });
    expect(am('2026-12-01')).toMatchObject({ laeuftBis: '2026-12-31', kuendigenBis: '2027-11-30', kuendbarZum: '2027-12-31' });
  });

  test('ohne Frist ist Kündigen bis zum letzten Tag möglich', () => {
    expect(am('2026-12-31', { fristDauer: null, fristEinheit: null })).toMatchObject({ kuendigenBis: '2026-12-31' });
  });

  test('die Frist richtet sich nach der Bindung, nicht nach der Zahlung', () => {
    expect(am('2026-03-15', STUDIO)).toMatchObject({ laeuftBis: '2026-12-31', kuendigenBis: '2026-11-30' });
  });

  test('gekündigt läuft bis zum Ende weiter und ist dann abgelaufen', () => {
    const bis = tag('2026-12-31');
    expect(am('2026-12-31', { bis })).toEqual({
      laeuftBis: '2026-12-31', verlaengertSich: false, gekuendigt: true, abgelaufen: false, kuendigenBis: null, kuendbarZum: null,
    });
    expect(am('2027-01-01', { bis })).toMatchObject({ abgelaufen: true });
    expect(am('2026-06-01', { ...KARTE, bis })).toMatchObject({ gekuendigt: false, verlaengertSich: false });
  });
});

describe('Vertrag prüfen', () => {
  const pruefe = (teil: Partial<VertragDaten>) => () => pruefeVertrag({ ...JAHR, ...teil });
  test.each<[string, Partial<VertragDaten>, string]>([
    ['Laufzeit 0', { dauer: 0 }, 'Laufzeit'],
    ['Zahlung 0', { zahlDauer: 0 }, 'Zahlung'],
    ['Zahlung länger als Laufzeit', { dauer: 6, einheit: 'monate' }, 'länger als die Laufzeit'],
    ['negativer Betrag', { betragCent: -1 }, 'Preis'],
    ['Frist ohne Einheit', { fristEinheit: null }, 'Kündigungsfrist'],
    ['Einheit ohne Frist', { fristDauer: null }, 'Kündigungsfrist'],
    ['Frist ohne Verlängerung', { automatisch: false }, 'Kündigungsfrist'],
    ['halbe Tage Vorwarnung', { vorwarnTage: 1.5 }, 'Vorwarnung'],
  ])('lehnt ab: %s', (_name, teil, meldung) => {
    expect(pruefe(teil)).toThrow(meldung);
  });
  test('12 Monate mit Jahreszahlung passt', () => {
    expect(pruefe({ dauer: 12, einheit: 'monate' })).not.toThrow();
  });
});

describe('Wiederkehrendes in der App', () => {
  async function mit(daten: VertragDaten, start = '2026-06-01T10:00:00Z') {
    const app = testApp(start);
    const g = await app.vertraege.anlegen('anna', INFO, daten);
    const details = () => app.gegenstaende.details('anna', g.id);
    const v = (await details()).vertraege[0] as Vertrag;
    return { app, g, v, details };
  }

  test('Jahreskarte 365 €, zwei Besuche: 182,50 € pro Nutzung, 1 € pro Tag', async () => {
    const { app, g, details } = await mit(JAHR);
    await app.nutzungen.heuteBenutzt('anna', g.id);
    await app.nutzungen.eintragen('anna', g.id, tag('2026-05-01'));
    const { kennzahlen, gegenstand } = await details();
    expect(kennzahlen.einfach).toEqual({
      gesamtCent: 365_00,
      proBesitztag: { cent: 365_00, tage: 365 },
      proNutzungstag: { cent: 365_00, tage: 2 },
    });
    expect(gegenstand).toMatchObject({ name: 'Kletterhalle', status: 'aktiv', kaufdatum: '2026-01-01', kaufpreisCent: 365_00 });
  });

  test('Folgekosten zählen nur bei den echten Kosten', async () => {
    const { app, g, details } = await mit(STUDIO);
    await app.verlauf.anlegen('anna', g.id, { datum: tag('2026-02-01'), art: 'sonstiges', text: 'Chip', betragCent: 10_00 });
    const { einfach, echt } = (await details()).kennzahlen;
    expect([einfach.gesamtCent, echt.gesamtCent]).toEqual([180_00, 190_00]);
  });

  test('Details nennen Zahlungen, neueste zuerst, und die nächste', async () => {
    const { details } = await mit(STUDIO);
    const d = await details();
    expect(d.zahlungen).toHaveLength(6);
    expect(d.zahlungen[0]).toEqual({ von: '2026-06-01', bis: '2026-06-30', betragCent: 30_00 });
    expect(d.naechsteZahlung).toMatchObject({ von: '2026-07-01', betragCent: 30_00 });
    expect(d.vertrag).toMatchObject({ laeuftBis: '2026-12-31', verlaengertSich: true });
  });

  test('ohne Verlängerung: läuft aus, danach zählt keine Nutzung mehr', async () => {
    const { app, g, details } = await mit(KARTE);
    app.stelleUhr('2027-01-01T10:00:00Z');
    expect((await details()).vertrag).toMatchObject({ abgelaufen: true, laeuftBis: '2026-12-31' });
    await expect(app.nutzungen.heuteBenutzt('anna', g.id)).rejects.toThrow('kein Vertrag');
    expect((await details()).kennzahlen.einfach.gesamtCent).toBe(365_00);
  });

  test('Auslöser zählen nur, solange der Vertrag läuft', async () => {
    const { app, g } = await mit(KARTE);
    const a = await app.ausloeser.anlegen('anna', 'Klettern');
    await app.ausloeser.zuordnen('anna', a.id, [g.id]);
    const melde = (externeId: string, beginn: string) =>
      app.ausloeser.aufnehmen('anna', { quelle: 'app', externeId, signal: a.id, beginn: beginn as never, ende: null, rohdaten: null });
    expect((await melde('1', '2026-06-01T11:00:00.000Z')).nutzungen).toHaveLength(1);
    app.stelleUhr('2027-01-05T10:00:00Z');
    expect((await melde('2', '2027-01-05T09:00:00.000Z')).nutzungen).toHaveLength(0);
  });

  test('verlängern geht nahtlos oder mit Lücke, Tage in der Lücke zählen nicht', async () => {
    const { app, g, details } = await mit(KARTE);
    app.stelleUhr('2027-02-10T10:00:00Z');
    await app.vertraege.verlaengern('anna', g.id, { ...KARTE, von: tag('2027-02-01'), betragCent: 400_00 });
    const d = await details();
    expect(d.vertrag).toMatchObject({ abgelaufen: false, laeuftBis: '2028-01-31' });
    expect(d.kennzahlen.einfach).toMatchObject({ gesamtCent: 765_00, proBesitztag: { cent: 765_00, tage: 730 } });
    await expect(app.nutzungen.eintragen('anna', g.id, tag('2027-01-15'))).rejects.toThrow('kein Vertrag');
    await app.nutzungen.eintragen('anna', g.id, tag('2027-02-01'));
  });

  test('im Voraus verlängern geht nur nahtlos', async () => {
    const { app, g, details } = await mit(KARTE);
    const neu = (von: string) => app.vertraege.verlaengern('anna', g.id, { ...KARTE, von: tag(von) });
    await expect(neu('2026-12-31')).rejects.toThrow('überschneidet');
    await expect(neu('2027-02-01')).rejects.toThrow('Zukunft');
    await neu('2027-01-01');
    const d = await details();
    expect([d.vertrag?.laeuftBis, d.kennzahlen.einfach.gesamtCent]).toEqual(['2027-12-31', 365_00]);
  });

  test('was weiterläuft, lässt sich nicht verlängern', async () => {
    const { app, g } = await mit(JAHR);
    await expect(app.vertraege.verlaengern('anna', g.id, { ...JAHR, von: tag('2026-06-01') })).rejects.toThrow('läuft noch');
  });

  test('kündigen, zurücknehmen und nach dem Ende wieder aufnehmen', async () => {
    const { app, g, v, details } = await mit(JAHR);
    await app.vertraege.kuendigen('anna', v.id, tag('2026-12-31'));
    expect((await details()).vertrag).toMatchObject({ gekuendigt: true, laeuftBis: '2026-12-31' });
    await app.vertraege.kuendigungZuruecknehmen('anna', v.id);
    expect((await details()).vertrag).toMatchObject({ gekuendigt: false, verlaengertSich: true });
    await app.vertraege.kuendigen('anna', v.id, tag('2026-12-31'));
    app.stelleUhr('2027-03-01T10:00:00Z');
    expect((await details()).kennzahlen.einfach.gesamtCent).toBe(365_00);
    await app.vertraege.verlaengern('anna', g.id, { ...JAHR, von: tag('2027-03-01') });
    await expect(app.vertraege.kuendigungZuruecknehmen('anna', v.id)).rejects.toThrow('letzte');
  });

  test('kündigen nur, was sich verlängert, und nicht vor dem Beginn', async () => {
    const { app, v } = await mit(JAHR);
    await expect(app.vertraege.kuendigen('anna', v.id, tag('2025-12-31'))).rejects.toThrow('Beginn');
    const karte = await mit(KARTE);
    await expect(karte.app.vertraege.kuendigen('anna', karte.v.id, tag('2026-12-31'))).rejects.toThrow('von selbst');
  });

  test('ändern passt Beginn, Preis und Ende an, eine Kündigung bleibt', async () => {
    const { app, v, details } = await mit(KARTE);
    await app.vertraege.aendern('anna', v.id, { ...KARTE, von: tag('2026-02-01'), betragCent: 300_00 });
    expect(await details()).toMatchObject({
      gegenstand: { kaufdatum: '2026-02-01', kaufpreisCent: 300_00 },
      vertrag: { laeuftBis: '2027-01-31' },
    });
    await app.vertraege.aendern('anna', v.id, JAHR);
    expect((await details()).vertrag).toMatchObject({ verlaengertSich: true });
    await app.vertraege.kuendigen('anna', v.id, tag('2026-12-31'));
    await app.vertraege.aendern('anna', v.id, { ...JAHR, betragCent: 1_00 });
    expect((await details()).vertrag).toMatchObject({ gekuendigt: true, laeuftBis: '2026-12-31' });
  });

  test('ändern darf nicht in den nächsten Vertrag ragen', async () => {
    const { app, g, v } = await mit(KARTE);
    await app.vertraege.verlaengern('anna', g.id, { ...KARTE, von: tag('2027-01-01') });
    await expect(app.vertraege.aendern('anna', v.id, { ...KARTE, dauer: 2 })).rejects.toThrow('überschneidet');
    await expect(app.vertraege.aendern('anna', v.id, JAHR)).rejects.toThrow('überschneidet');
  });

  test('nur die letzte Verlängerung lässt sich löschen, der erste Vertrag nie', async () => {
    const { app, g, v, details } = await mit(KARTE);
    await expect(app.vertraege.loeschen('anna', v.id)).rejects.toThrow('erste');
    const { id } = await app.vertraege.verlaengern('anna', g.id, { ...KARTE, von: tag('2027-01-01') });
    await expect(app.vertraege.loeschen('anna', v.id)).rejects.toThrow('letzte');
    await app.vertraege.loeschen('anna', id);
    expect((await details()).vertraege).toHaveLength(1);
  });

  test('neuer Preis und Korrektur, beide wieder löschbar', async () => {
    const { app, g, details } = await mit(STUDIO);
    const summe = async () => (await details()).kennzahlen.einfach.gesamtCent;
    const neu = await app.vertraege.preisSetzen('anna', g.id, { ab: tag('2026-05-01'), betragCent: 40_00, einmalig: false });
    expect(await summe()).toBe(200_00);
    const einmal = { ab: tag('2026-02-01'), betragCent: 0, einmalig: true };
    await app.vertraege.preisSetzen('anna', g.id, einmal);
    await app.vertraege.preisSetzen('anna', g.id, { ...einmal, betragCent: 10_00 });
    expect(await summe()).toBe(180_00);
    expect((await details()).preise).toHaveLength(2);
    await app.vertraege.preisLoeschen('anna', neu.id);
    expect(await summe()).toBe(160_00);
    await expect(app.vertraege.preisSetzen('anna', g.id, { ...einmal, ab: tag('2026-02-02') })).rejects.toThrow('Zahlung');
    await expect(app.vertraege.preisSetzen('anna', g.id, { ab: tag('2025-01-01'), betragCent: 1, einmalig: false })).rejects.toThrow('Vertrag');
  });

  test('Einmaliges bleibt einmalig, Wiederkehrendes lässt sich weder verkaufen noch verleihen', async () => {
    const { app, g } = await mit(JAHR);
    const schuhe = await app.neuerGegenstand();
    await expect(app.vertraege.verlaengern('anna', schuhe.id, JAHR)).rejects.toThrow('Einmaliges');
    await expect(app.vertraege.preisSetzen('anna', schuhe.id, { ab: tag('2026-02-01'), betragCent: 1, einmalig: false })).rejects.toThrow('Vertrag');
    await expect(app.ausleihen.verleihen('anna', g.id, 'Max', tag('2026-05-01'))).rejects.toThrow('verleihen');
    await expect(
      app.gegenstaende.aendern('anna', g.id, { ...g, status: 'verkauft', enddatum: tag('2026-05-01'), verkaufspreisCent: 1 }),
    ).rejects.toThrow('kündigen');
    // Beginn und Preis gehören zum Vertrag und lassen sich hier nicht verstellen.
    const neu = await app.gegenstaende.aendern('anna', g.id, { ...g, name: 'Halle', kaufdatum: tag('2020-01-01'), kaufpreisCent: 1, restwertCent: 5 });
    expect(neu).toMatchObject({ name: 'Halle', kaufdatum: '2026-01-01', kaufpreisCent: 365_00, restwertCent: null });
    expect((await app.gegenstaende.details('anna', schuhe.id)).vertrag).toBeNull();
  });

  test('erinnert vor dem Kündigungstag und vor dem Ablauf', async () => {
    const { app, v } = await mit(JAHR, '2026-10-30T10:00:00Z');
    expect(await app.hinweise.liste('anna')).toEqual([]);
    app.stelleUhr('2026-10-31T10:00:00Z');
    expect(await app.hinweise.liste('anna')).toMatchObject([
      { gegenstandName: 'Kletterhalle', art: 'kuendigen', zustand: 'bald', faelligAm: '2026-11-30' },
    ]);
    app.stelleUhr('2026-12-01T10:00:00Z');
    expect(await app.hinweise.liste('anna')).toEqual([]);
    app.stelleUhr('2026-11-15T10:00:00Z');
    await app.vertraege.kuendigen('anna', v.id, tag('2026-12-31'));
    expect(await app.hinweise.liste('anna')).toEqual([]);

    const karte = await mit(KARTE, '2026-12-01T10:00:00Z');
    expect(await karte.app.hinweise.liste('anna')).toMatchObject([{ art: 'ablauf', faelligAm: '2026-12-31' }]);
    await karte.app.vertraege.verlaengern('anna', karte.g.id, { ...KARTE, von: tag('2027-01-01') });
    expect(await karte.app.hinweise.liste('anna')).toEqual([]);
  });

  test('ohne Vorwarnung keine Erinnerung', async () => {
    const { app } = await mit({ ...JAHR, vorwarnTage: null }, '2026-11-15T10:00:00Z');
    expect(await app.hinweise.liste('anna')).toEqual([]);
  });

  test('jeder Kündigungstag meldet sich in der Glocke genau einmal', async () => {
    const { app } = await mit(JAHR, '2026-11-15T10:00:00Z');
    await app.benachrichtigungen.liste('anna');
    app.stelleUhr('2026-11-16T10:00:00Z');
    expect(await app.benachrichtigungen.liste('anna')).toHaveLength(1);
    app.stelleUhr('2027-11-15T10:00:00Z');
    expect(await app.benachrichtigungen.liste('anna')).toMatchObject([{ faelligAm: '2027-11-30' }, { faelligAm: '2026-11-30' }]);
  });

  test('Nutzer B erreicht Verträge und Preise von A nicht', async () => {
    const { app, g, v, details } = await mit(KARTE);
    const p = await app.vertraege.preisSetzen('anna', g.id, { ab: tag('2026-01-01'), betragCent: 1, einmalig: true });
    const vorher = await details();
    for (const versuch of [
      () => app.vertraege.verlaengern('bert', g.id, { ...KARTE, von: tag('2027-01-01') }),
      () => app.vertraege.aendern('bert', v.id, KARTE),
      () => app.vertraege.kuendigen('bert', v.id, tag('2026-12-31')),
      () => app.vertraege.kuendigungZuruecknehmen('bert', v.id),
      () => app.vertraege.loeschen('bert', v.id),
      () => app.vertraege.preisSetzen('bert', g.id, { ab: tag('2026-01-01'), betragCent: 2, einmalig: true }),
      () => app.vertraege.preisLoeschen('bert', p.id),
    ]) {
      await expect(versuch()).rejects.toMatchObject({ art: 'nicht_gefunden' });
    }
    expect(await details()).toEqual(vorher);
  });

  test('Beginn in der Zukunft wird abgelehnt, es bleibt nichts zurück', async () => {
    const app = testApp();
    await expect(app.vertraege.anlegen('anna', INFO, { ...JAHR, von: tag('2026-04-11') })).rejects.toThrow('Zukunft');
    expect(await app.gegenstaende.uebersicht('anna')).toEqual([]);
  });
});
