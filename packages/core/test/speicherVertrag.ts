import { describe, expect, test } from 'vitest';
import type { Speicher } from '../src/ports/speicher.ts';
import { zeitpunkt } from '../src/time/kalender.ts';
import { eintrag, gegenstand, nutzung, tag } from './hilfen.ts';

/** Gilt für jeden Speicher: In-Memory hier, SQLite ab Phase 2. */
export function speicherVertrag(name: string, neuerSpeicher: () => Speicher): void {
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
      const s = neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.gegenstaende.speichere('anna', gegenstand({ name: 'Neu' }));
        expect(await r.gegenstaende.liste('anna')).toEqual([gegenstand({ name: 'Neu' })]);
        await r.gegenstaende.loesche('anna', 'g1');
        expect(await r.gegenstaende.finde('anna', 'g1')).toBeNull();
      });
    });

    test('Nutzer B kann Daten von Nutzer A weder lesen noch ändern noch löschen', async () => {
      const s = neuerSpeicher();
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
      const s = neuerSpeicher();
      await expect(
        s.transaktion(async (r) => {
          await r.gegenstaende.speichere('anna', gegenstand());
          throw new Error('Abbruch');
        }),
      ).rejects.toThrow('Abbruch');
      expect(await s.transaktion((r) => r.gegenstaende.liste('anna'))).toEqual([]);
    });

    test('Quelle und externe ID einer Auslösung sind je Nutzer eindeutig', async () => {
      const s = neuerSpeicher();
      await s.transaktion((r) => r.ausloesungen.anlegen('anna', ausloesung));
      await expect(
        s.transaktion((r) => r.ausloesungen.anlegen('anna', { ...ausloesung, id: 'a2' })),
      ).rejects.toThrow();
      await s.transaktion((r) =>
        r.ausloesungen.anlegen('bert', { ...ausloesung, id: 'a3', userId: 'bert' }),
      );
    });

    test('eine Auslösung lässt sich nicht überschreiben', async () => {
      const s = neuerSpeicher();
      await s.transaktion((r) => r.ausloesungen.anlegen('anna', ausloesung));
      await expect(
        s.transaktion((r) => r.ausloesungen.anlegen('anna', { ...ausloesung, externeId: 'e2' })),
      ).rejects.toThrow();
    });

    test('höchstens eine Hand-Nutzung je Gegenstand und Tag', async () => {
      const s = neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.nutzungen.speichere('anna', nutzung('2026-03-01'));
      });
      await expect(
        s.transaktion((r) => r.nutzungen.speichere('anna', nutzung('2026-03-01', { id: 'n2' }))),
      ).rejects.toThrow();
    });

    test('höchstens eine Nutzung je Auslösung und Zuordnung', async () => {
      const s = neuerSpeicher();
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
      const s = neuerSpeicher();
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
      const s = neuerSpeicher();
      await s.transaktion(async (r) => {
        await r.gegenstaende.speichere('anna', gegenstand());
        await r.verlauf.speichere('anna', eintrag());
        await r.ausleihen.speichere('anna', ausleihe);
        await r.nutzungen.speichere('anna', nutzung('2026-03-01'));
        await r.gegenstaende.loesche('anna', 'g1');
        expect(await r.verlauf.fuerGegenstand('anna', 'g1')).toEqual([]);
        expect(await r.ausleihen.fuerGegenstand('anna', 'g1')).toEqual([]);
        expect(await r.nutzungen.fuerGegenstand('anna', 'g1')).toEqual([]);
      });
    });
  });
}
