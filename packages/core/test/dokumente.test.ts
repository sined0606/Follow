import { describe, expect, test } from 'vitest';
import { erkenneDateityp } from '../src/domain/dokument.ts';
import { testApp } from './app.ts';

const bytes = (text: string) => Uint8Array.from(text, (z) => z.charCodeAt(0));
const PDF = bytes('%PDF-1.7 inhalt');

describe('Dateityp am Inhalt erkennen', () => {
  test.each([
    ['%PDF-1.4', 'application/pdf'],
    ['\xff\xd8\xff\xe0', 'image/jpeg'],
    ['\x89PNG\r\n\x1a\n', 'image/png'],
    ['RIFF\x01\x02\x03\x04WEBPVP8 ', 'image/webp'],
    ['RIFF\x01\x02\x03\x04WAVEfmt ', null],
    ['<html>', null],
    ['', null],
  ])('%j', (inhalt, erwartet) => {
    expect(erkenneDateityp(bytes(inhalt))).toBe(erwartet);
  });
});

describe('Dokumente am Gegenstand', () => {
  test('hochladen, in den Details sehen, lesen, löschen', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const d = await app.dokumente.hochladen('anna', g.id, 'Rechnung.pdf', PDF);
    expect(d).toMatchObject({
      dateiname: 'Rechnung.pdf',
      dateityp: 'application/pdf',
      groesse: PDF.length,
      hochgeladenAm: '2026-04-10T10:00:00.000Z',
    });
    expect((await app.gegenstaende.details('anna', g.id)).dokumente).toEqual([d]);
    expect(await app.dokumente.lesen('anna', d.id)).toEqual({ dokument: d, inhalt: PDF });
    await app.dokumente.loeschen('anna', d.id);
    await expect(app.dokumente.lesen('anna', d.id)).rejects.toMatchObject({ art: 'nicht_gefunden' });
    expect(app.dateien.anzahl()).toBe(0);
  });

  test('getarnte Dateien werden abgelehnt und hinterlassen nichts', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    await expect(
      app.dokumente.hochladen('anna', g.id, 'Rechnung.pdf', bytes('<script>')),
    ).rejects.toThrow('Dateityp');
    expect(app.dateien.anzahl()).toBe(0);
  });

  test('mit dem Gegenstand verschwinden auch die Dateien', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const anderer = await app.neuerGegenstand();
    await app.dokumente.hochladen('anna', g.id, 'a.pdf', PDF);
    await app.dokumente.hochladen('anna', anderer.id, 'b.pdf', PDF);
    await app.gegenstaende.loeschen('anna', g.id);
    expect(app.dateien.anzahl()).toBe(1);
  });

  test('fremde Dokumente und Gegenstände sind nicht erreichbar', async () => {
    const app = testApp();
    const g = await app.neuerGegenstand();
    const d = await app.dokumente.hochladen('anna', g.id, 'a.pdf', PDF);
    for (const versuch of [
      () => app.dokumente.hochladen('bert', g.id, 'b.pdf', PDF),
      () => app.dokumente.lesen('bert', d.id),
      () => app.dokumente.loeschen('bert', d.id),
    ]) {
      await expect(versuch()).rejects.toMatchObject({ art: 'nicht_gefunden' });
    }
    expect(app.dateien.anzahl()).toBe(1);
  });
});
