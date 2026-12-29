import { zeitpunkt, type Speicher } from '@follow/core';
import { describe, expect, test } from 'vitest';
import { eintrag, gegenstand, nutzung, tag } from './hilfen.ts';

/** Gilt für jeden Speicher: In-Memory hier, SQLite ab Phase 2. */
export function speicherVertrag(name: string, neuerSpeicher: () => Speicher | Promise<Speicher>): void {
  const ausloesung = {
    id: 'a1',
    userId: 'anna',
    quelle: 'test',
    externeId: 'e1',
    signal: 'wandern',
    beginn: zeitpunkt('2026-03-01T10:00:00Z'),
    ende: null,
    rohdaten: { beliebig: [1, 2] },
  };
  const ausleihe = {
    id: 'l1',
    userId: 'anna',
    gegenstandId: 'g1',
    anWen: 'Max',
    von: tag('2026-03-01'),
    zurueckAm: null,
  };

  describe(`Speicher-Vertrag: ${name}`, () => {
    test('speichert, ändert und löscht einen Gegenstand', async () => {
      const s = await neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.gegenstaende.speichere('anna', gegenstand({ name: 'Neu' }));
        expect(await r.gegenstaende.liste('anna')).toEqual([gegenstand({ name: 'Neu' })]);
        await r.gegenstaende.loesche('anna', 'g1');
        expect(await r.gegenstaende.finde('anna', 'g1')).toBeNull();
      });
    });

    test('jede Ablage gibt Datensätze unverändert zurück und trennt die Nutzer', async () => {
      const s = await neuerSpeicher();
      const wer = { userId: 'anna' };
      const dokument = {
        id: 'd1', ...wer, gegenstandId: 'g1', dateiname: 'Größe & Maß.pdf',
        dateityp: 'application/pdf', groesse: 5, hochgeladenAm: zeitpunkt('2026-03-01T10:00:00Z'),
      };
      const ausloeser = { id: 'w1', ...wer, name: 'Wandern', archiviert: true };
      const zuordnung = {
        id: 'z1', ...wer, ausloeserId: 'w1', gegenstandId: 'g1',
        gueltigAb: zeitpunkt('2026-03-01T10:00:00Z'), gueltigBis: null,
      };
      const verknuepfung = { id: 'k1', ...wer, quelle: 'test', signal: 'hiking', ausloeserId: 'w1' };
      const n = nutzung('2026-03-01', {
        herkunft: 'ausloesung', ausloesungId: 'a1', zuordnungId: 'z1', korrigiert: true, entfernt: true,
      });
      const frist = {
        id: 'f1', ...wer, gegenstandId: 'g1', titel: 'Imprägnieren', art: 'wartung' as const,
        dauer: 6, einheit: 'monate' as const, nutzungen: 50, zaehltAb: tag('2026-01-01'),
        zuletztErledigt: tag('2026-03-01'), vorwarnTage: 0,
      };
      const vertrag = {
        id: 'vt1', ...wer, gegenstandId: 'g1', von: tag('2026-01-01'), bis: null, dauer: 1, einheit: 'jahre' as const,
        zahlDauer: 1, zahlEinheit: 'monate' as const, betragCent: 30_00, automatisch: true, fristDauer: 14,
        fristEinheit: 'tage' as const, vorwarnTage: null,
      };
      const preis = { id: 'p1', ...wer, gegenstandId: 'g1', ab: tag('2026-02-01'), betragCent: 0, einmalig: true };
      const nachricht = {
        id: 'b1', ...wer, kennung: 'k', gegenstandId: 'längst gelöscht', gegenstandName: 'Seil', titel: 'Alter',
        art: 'alter' as const, zustand: 'faellig' as const, faelligAm: null, nochNutzungen: 0,
        entstandenAm: zeitpunkt('2026-03-01T10:00:00Z'), gelesenAm: null,
      };
      const voll = gegenstand({
        restwertCent: 0, status: 'verkauft', enddatum: tag('2026-03-05'), verkaufspreisCent: 7, notiz: 'a\nb',
      });
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', voll);
        await r.verlauf.speichere('anna', eintrag({ betragCent: 0 }));
        await r.dokumente.speichere('anna', dokument);
        await r.fristen.speichere('anna', frist);
        await r.vertraege.speichere('anna', vertrag);
        await r.preise.speichere('anna', preis);
        await r.benachrichtigungen.speichere('anna', nachricht);
        await r.ausleihen.speichere('anna', ausleihe);
        await r.ausloeser.speichere('anna', ausloeser);
        await r.zuordnungen.speichere('anna', zuordnung);
        await r.verknuepfungen.speichere('anna', verknuepfung);
        await r.ausloesungen.anlegen('anna', ausloesung);
        await r.nutzungen.speichere('anna', n);
      });
      const lies = (u: string) =>
        s.transaktion(async (r) => [
          await r.gegenstaende.finde(u, 'g1'),
          await r.verlauf.finde(u, 'v1'),
          await r.dokumente.finde(u, 'd1'),
          await r.fristen.finde(u, 'f1'),
          await r.vertraege.finde(u, 'vt1'),
          await r.preise.finde(u, 'p1'),
          await r.benachrichtigungen.finde(u, 'b1'),
          await r.ausleihen.finde(u, 'l1'),
          await r.ausloeser.finde(u, 'w1'),
          await r.zuordnungen.finde(u, 'z1'),
          await r.verknuepfungen.finde(u, 'test', 'hiking'),
          await r.ausloesungen.finde(u, 'a1'),
          await r.nutzungen.finde(u, 'n-2026-03-01'),
        ]);
      expect(await lies('anna')).toEqual([
        voll, eintrag({ betragCent: 0 }), dokument, frist, vertrag, preis, nachricht, ausleihe, ausloeser, zuordnung, verknuepfung, ausloesung, n,
      ]);
      expect(await lies('bert')).toEqual(Array(13).fill(null));

      const listen = (u: string) =>
        s.transaktion(async (r) => [
          await r.gegenstaende.liste(u),
          await r.verlauf.fuerGegenstand(u, 'g1'),
          await r.dokumente.fuerGegenstand(u, 'g1'),
          await r.fristen.fuerGegenstand(u, 'g1'),
          await r.vertraege.fuerGegenstand(u, 'g1'),
          await r.preise.fuerGegenstand(u, 'g1'),
          await r.benachrichtigungen.liste(u),
          await r.ausleihen.fuerGegenstand(u, 'g1'),
          await r.ausloeser.liste(u),
          await r.zuordnungen.fuerAusloeser(u, 'w1'),
          await r.ausloesungen.liste(u),
          await r.nutzungen.fuerAusloesung(u, 'a1'),
        ]);
      expect((await listen('anna')).map((l) => l.length)).toEqual(Array(12).fill(1));
      expect((await listen('bert')).map((l) => l.length)).toEqual(Array(12).fill(0));
    });

    test('Nutzer B kann Daten von Nutzer A weder lesen noch ändern noch löschen', async () => {
      const s = await neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.ausloesungen.anlegen('anna', ausloesung);
        await r.nutzungen.speichere('anna', nutzung('2026-03-01', { ausloesungId: 'a1', zuordnungId: 'z1', herkunft: 'ausloesung' }));

        expect(await r.gegenstaende.finde('bert', 'g1')).toBeNull();
        expect(await r.gegenstaende.liste('bert')).toEqual([]);
        expect(await r.nutzungen.fuerGegenstand('bert', 'g1')).toEqual([]);
        expect(await r.nutzungen.fuerAusloesung('bert', 'a1')).toEqual([]);
        expect(await r.ausloesungen.findeExtern('bert', 'test', 'e1')).toBeNull();
        await r.gegenstaende.loesche('bert', 'g1');
        expect(await r.gegenstaende.finde('anna', 'g1')).toEqual(gegenstand());
      });
      await expect(
        s.transaktion((r) => r.gegenstaende.speichere('bert', gegenstand({ userId: 'bert' }))),
      ).rejects.toThrow();
      await expect(
        s.transaktion((r) => r.gegenstaende.speichere('bert', gegenstand({ id: 'g2' }))),
      ).rejects.toThrow();
    });

    test('macht bei einem Fehler alles rückgängig', async () => {
      const s = await neuerSpeicher();
      await expect(
        s.transaktion(async (r) => {
          await r.gegenstaende.speichere('anna', gegenstand());
          throw new Error('Abbruch');
        }),
      ).rejects.toThrow('Abbruch');
      expect(await s.transaktion((r) => r.gegenstaende.liste('anna'))).toEqual([]);
    });

    test('Quelle und externe ID einer Auslösung sind je Nutzer eindeutig', async () => {
      const s = await neuerSpeicher();
      await s.transaktion((r) => r.ausloesungen.anlegen('anna', ausloesung));
      await expect(
        s.transaktion((r) => r.ausloesungen.anlegen('anna', { ...ausloesung, id: 'a2' })),
      ).rejects.toThrow();
      await s.transaktion((r) =>
        r.ausloesungen.anlegen('bert', { ...ausloesung, id: 'a3', userId: 'bert' }),
      );
    });

    test('eine Auslösung lässt sich nicht überschreiben', async () => {
      const s = await neuerSpeicher();
      await s.transaktion((r) => r.ausloesungen.anlegen('anna', ausloesung));
      await expect(
        s.transaktion((r) => r.ausloesungen.anlegen('anna', { ...ausloesung, externeId: 'e2' })),
      ).rejects.toThrow();
    });

    test('je Kennung und Zustand gibt es eine Benachrichtigung', async () => {
      const s = await neuerSpeicher();
      const b = {
        id: 'b1', userId: 'anna', kennung: 'k', gegenstandId: 'g1', gegenstandName: 'Seil', titel: 'Alter',
        art: 'kuendigen' as const, zustand: 'bald' as const, faelligAm: tag('2026-04-01'), nochNutzungen: null,
        entstandenAm: zeitpunkt('2026-03-01T10:00:00Z'), gelesenAm: null,
      };
      await s.transaktion((r) => r.benachrichtigungen.speichere('anna', b));
      await s.transaktion((r) => r.benachrichtigungen.speichere('anna', { ...b, id: 'b2', zustand: 'faellig' }));
      await s.transaktion((r) => r.benachrichtigungen.speichere('bert', { ...b, id: 'b3', userId: 'bert' }));
      await expect(
        s.transaktion((r) => r.benachrichtigungen.speichere('anna', { ...b, id: 'b4' })),
      ).rejects.toThrow();
    });

    test('höchstens eine Hand-Nutzung je Gegenstand und Tag', async () => {
      const s = await neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.nutzungen.speichere('anna', nutzung('2026-03-01'));
      });
      await expect(
        s.transaktion((r) => r.nutzungen.speichere('anna', nutzung('2026-03-01', { id: 'n2' }))),
      ).rejects.toThrow();
    });

    test('höchstens eine Nutzung je Auslösung und Zuordnung', async () => {
      const s = await neuerSpeicher();
      const n = nutzung('2026-03-01', { herkunft: 'ausloesung', ausloesungId: 'a1', zuordnungId: 'z1' });
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.ausloesungen.anlegen('anna', ausloesung);
        await r.nutzungen.speichere('anna', n);
      });
      await expect(
        s.transaktion((r) => r.nutzungen.speichere('anna', { ...n, id: 'n2' })),
      ).rejects.toThrow();
    });

    test('höchstens eine offene Ausleihe je Gegenstand', async () => {
      const s = await neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.ausleihen.speichere('anna', { ...ausleihe, id: 'l0', zurueckAm: tag('2026-03-02') });
        await r.ausleihen.speichere('anna', ausleihe);
      });
      await expect(
        s.transaktion((r) => r.ausleihen.speichere('anna', { ...ausleihe, id: 'l2' })),
      ).rejects.toThrow();
    });

    test('mit dem Gegenstand verschwinden Verlauf, Ausleihen und Nutzungen', async () => {
      const s = await neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.verlauf.speichere('anna', eintrag());
        await r.ausleihen.speichere('anna', ausleihe);
        await r.nutzungen.speichere('anna', nutzung('2026-03-01'));
        await r.fristen.speichere('anna', {
          id: 'f1', userId: 'anna', gegenstandId: 'g1', titel: 'Lebensdauer', art: 'alter', dauer: null, einheit: null,
          nutzungen: 5, zaehltAb: tag('2026-01-01'), zuletztErledigt: null, vorwarnTage: 30,
        });
        await r.preise.speichere('anna', {
          id: 'p1', userId: 'anna', gegenstandId: 'g1', ab: tag('2026-02-01'), betragCent: 1, einmalig: false,
        });
        await r.gegenstaende.loesche('anna', 'g1');
        expect(await r.preise.fuerGegenstand('anna', 'g1')).toEqual([]);
        expect(await r.fristen.fuerGegenstand('anna', 'g1')).toEqual([]);
        expect(await r.verlauf.fuerGegenstand('anna', 'g1')).toEqual([]);
        expect(await r.ausleihen.fuerGegenstand('anna', 'g1')).toEqual([]);
        expect(await r.nutzungen.fuerGegenstand('anna', 'g1')).toEqual([]);
      });
    });
  });
}
