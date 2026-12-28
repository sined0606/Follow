import { describe, expect, test } from 'vitest';
import { DATEN, testApp } from './app.ts';
import { tag } from './hilfen.ts';

describe('Gegenstände', () => {
  test('anlegen, ändern, auflisten, löschen', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    await app.gegenstaende.aendern('anna', g.id, { ...DATEN, notiz: 'Größe 42' });
    const liste = await app.gegenstaende.uebersicht('anna');
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({
      gegenstand: { id: g.id, notiz: 'Größe 42' },
      kennzahlen: { besitztage: 100, nutzungstage: 0 },
      verliehenAn: null,
    });
    await app.gegenstaende.loeschen('anna', g.id);
    expect(await app.gegenstaende.uebersicht('anna')).toEqual([]);
  });

  test('Verlaufseintrag mit Betrag erhöht die echten Kosten, ohne Betrag nicht', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const basis = { datum: tag('2026-02-01'), art: 'reparatur', text: 'Neubesohlung' } as const;
    const e = await app.verlauf.anlegen('anna', g.id, { ...basis, betragCent: 45_00 });
    await app.verlauf.anlegen('anna', g.id, { ...basis, betragCent: null });
    const echt = async () => (await app.gegenstaende.details('anna', g.id)).kennzahlen.echt.gesamtCent;
    expect(await echt()).toBe(245_00);
    await app.verlauf.aendern('anna', e.id, { ...basis, betragCent: 50_00 });
    expect(await echt()).toBe(250_00);
    await app.verlauf.loeschen('anna', e.id);
    expect(await echt()).toBe(200_00);
  });
});

describe('Nutzung von Hand', () => {
  test('„Heute benutzt“ nimmt den Berliner Kalendertag', async () => {
    const app = testApp('2026-07-15T22:30:00Z');
    const g = await app.neuerGegenstand();
    const { nutzung } = await app.nutzungen.heuteBenutzt('anna', g.id);
    expect(nutzung).toMatchObject({ datum: '2026-07-16', herkunft: 'hand' });
  });

  test('zweimal tippen ergibt eine Nutzung, Rückgängig entfernt sie', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const erste = await app.nutzungen.heuteBenutzt('anna', g.id);
    const zweite = await app.nutzungen.heuteBenutzt('anna', g.id);
    expect([erste.neu, zweite.neu]).toEqual([true, false]);
    expect(zweite.nutzung.id).toBe(erste.nutzung.id);
    expect(await app.nutzungstage(g.id)).toBe(1);
    await app.nutzungen.entfernen('anna', erste.nutzung.id);
    expect(await app.nutzungstage(g.id)).toBe(0);
  });

  test('nachtragen geht nur für Tage im Besitz und nicht in der Zukunft', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    await app.nutzungen.eintragen('anna', g.id, tag('2026-03-01'));
    await expect(app.nutzungen.eintragen('anna', g.id, tag('2025-12-31'))).rejects.toThrow('nicht in Besitz');
    await expect(app.nutzungen.eintragen('anna', g.id, tag('2026-04-11'))).rejects.toThrow('Zukunft');
    expect(await app.nutzungstage(g.id)).toBe(1);
  });

  test('umbuchen verschiebt die Nutzung', async () => {
    const app = testApp();
    const a = await app.neuerGegenstand();
    const b = await app.neuerGegenstand({ name: 'Zweites Paar' });
    const { nutzung } = await app.nutzungen.heuteBenutzt('anna', a.id);
    await app.nutzungen.umbuchen('anna', nutzung.id, b.id);
    expect([await app.nutzungstage(a.id), await app.nutzungstage(b.id)]).toEqual([0, 1]);
  });

  test('umbuchen auf einen Gegenstand mit Nutzung am selben Tag führt beide zusammen', async () => {
    const app = testApp();
    const a = await app.neuerGegenstand();
    const b = await app.neuerGegenstand();
    const { nutzung } = await app.nutzungen.heuteBenutzt('anna', a.id);
    await app.nutzungen.heuteBenutzt('anna', b.id);
    await app.nutzungen.umbuchen('anna', nutzung.id, b.id);
    expect([await app.nutzungstage(a.id), await app.nutzungstage(b.id)]).toEqual([0, 1]);
  });

  test('umbuchen auf einen Gegenstand, der damals nicht in Besitz war, wird abgelehnt', async () => {
    const app = testApp();
    const a = await app.neuerGegenstand();
    const b = await app.neuerGegenstand({ kaufdatum: tag('2026-04-10') });
    const { nutzung } = await app.nutzungen.eintragen('anna', a.id, tag('2026-03-01'));
    await expect(app.nutzungen.umbuchen('anna', nutzung.id, b.id)).rejects.toThrow('nicht in Besitz');
  });
});

describe('Ausleihen', () => {
  test('sperrt die Nutzung zwischen Verleih- und Rückgabetag, Besitztage laufen weiter', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const l = await app.ausleihen.verleihen('anna', g.id, 'Max', tag('2026-04-01'));
    expect((await app.gegenstaende.uebersicht('anna'))[0]).toMatchObject({
      verliehenAn: 'Max',
      kennzahlen: { besitztage: 100 },
    });
    await expect(app.nutzungen.heuteBenutzt('anna', g.id)).rejects.toThrow('verliehen');

    await app.ausleihen.zurueckbekommen('anna', l.id, tag('2026-04-05'));
    expect((await app.gegenstaende.uebersicht('anna'))[0]?.verliehenAn).toBeNull();
    for (const t of ['2026-04-01', '2026-04-05', '2026-04-10']) {
      await app.nutzungen.eintragen('anna', g.id, tag(t));
    }
    await expect(app.nutzungen.eintragen('anna', g.id, tag('2026-04-03'))).rejects.toThrow('verliehen');
  });

  test('lehnt unmögliche Ausleihen ab', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const weg = await app.neuerGegenstand({ status: 'verloren', enddatum: tag('2026-02-01') });
    const verleihen = (id: string, anWen: string, von: string) =>
      app.ausleihen.verleihen('anna', id, anWen, tag(von));
    await expect(verleihen(g.id, ' ', '2026-04-01')).rejects.toThrow('fehlt');
    await expect(verleihen(g.id, 'Max', '2026-04-11')).rejects.toThrow('Zukunft');
    await expect(verleihen(g.id, 'Max', '2025-12-31')).rejects.toThrow('nicht in Besitz');
    await expect(verleihen(weg.id, 'Max', '2026-01-05')).rejects.toThrow('aktiv');
    const l = await verleihen(g.id, 'Max', '2026-04-01');
    await expect(verleihen(g.id, 'Eva', '2026-04-05')).rejects.toThrow('schon verliehen');
    await expect(app.ausleihen.zurueckbekommen('anna', l.id, tag('2026-03-31'))).rejects.toThrow('vor');
    await app.ausleihen.zurueckbekommen('anna', l.id, tag('2026-04-05'));
    await expect(app.ausleihen.zurueckbekommen('anna', l.id, tag('2026-04-06'))).rejects.toThrow('schon zurück');
    await expect(verleihen(g.id, 'Eva', '2026-04-03')).rejects.toThrow('überschneidet');
    await verleihen(g.id, 'Eva', '2026-04-05');
  });

  test('versehentliche Ausleihe lässt sich löschen', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const l = await app.ausleihen.verleihen('anna', g.id, 'Max', tag('2026-04-01'));
    await app.ausleihen.loeschen('anna', l.id);
    await app.nutzungen.heuteBenutzt('anna', g.id);
    expect(await app.nutzungstage(g.id)).toBe(1);
  });
});

describe('Nutzer B kommt nicht an Daten von Nutzer A', () => {
  test('alle Anwendungsfälle melden „nicht gefunden“', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const fremd = await app.neuerGegenstand({}, 'bert');
    const eintragsdaten = { datum: tag('2026-02-01'), art: 'pflege', text: 'x', betragCent: null } as const;
    const e = await app.verlauf.anlegen('anna', g.id, eintragsdaten);
    const { nutzung } = await app.nutzungen.heuteBenutzt('anna', g.id);
    const l = await app.ausleihen.verleihen('anna', g.id, 'Max', tag('2026-04-10'));

    const versuche: (() => Promise<unknown>)[] = [
      () => app.gegenstaende.details('bert', g.id),
      () => app.gegenstaende.aendern('bert', g.id, DATEN),
      () => app.gegenstaende.loeschen('bert', g.id),
      () => app.verlauf.anlegen('bert', g.id, eintragsdaten),
      () => app.verlauf.aendern('bert', e.id, eintragsdaten),
      () => app.verlauf.loeschen('bert', e.id),
      () => app.nutzungen.heuteBenutzt('bert', g.id),
      () => app.nutzungen.entfernen('bert', nutzung.id),
      () => app.nutzungen.umbuchen('bert', nutzung.id, fremd.id),
      () => app.nutzungen.umbuchen('anna', nutzung.id, fremd.id),
      () => app.ausleihen.verleihen('bert', g.id, 'Eva', tag('2026-04-10')),
      () => app.ausleihen.zurueckbekommen('bert', l.id, tag('2026-04-10')),
      () => app.ausleihen.loeschen('bert', l.id),
    ];
    for (const versuch of versuche) {
      await expect(versuch()).rejects.toMatchObject({ art: 'nicht_gefunden' });
    }
    expect((await app.gegenstaende.uebersicht('bert')).map((u) => u.gegenstand.id)).toEqual([fremd.id]);
    expect(await app.nutzungstage(g.id)).toBe(1);
  });
});
