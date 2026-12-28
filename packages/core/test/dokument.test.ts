import { describe, expect, test } from 'vitest';
import { MAX_DOKUMENT_BYTE, pruefeDokument } from '../src/domain/dokument.ts';

const gut = { dateiname: 'Rechnung.pdf', dateityp: 'application/pdf', groesse: 1000 };

describe('Dokument prüfen', () => {
  test.each(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])('erlaubt %s', (dateityp) => {
    expect(pruefeDokument({ ...gut, dateityp })).toEqual({ ...gut, dateityp });
  });

  test('erlaubt genau 20 MB', () => {
    expect(MAX_DOKUMENT_BYTE).toBe(20 * 1024 * 1024);
    expect(pruefeDokument({ ...gut, groesse: MAX_DOKUMENT_BYTE }).groesse).toBe(MAX_DOKUMENT_BYTE);
  });

  test.each([
    ['fremder Dateityp', { dateityp: 'text/html' }, 'Dateityp'],
    ['SVG kann Skripte enthalten', { dateityp: 'image/svg+xml' }, 'Dateityp'],
    ['zu groß', { groesse: MAX_DOKUMENT_BYTE + 1 }, '20 MB'],
    ['leer', { groesse: 0 }, 'leer'],
    ['ohne Namen', { dateiname: ' ' }, 'Dateiname fehlt'],
    ['Pfad im Namen', { dateiname: '../geheim.pdf' }, 'Dateiname'],
    ['Windows-Pfad im Namen', { dateiname: 'C:\\x.pdf' }, 'Dateiname'],
    ['Zeilenumbruch im Namen', { dateiname: 'a\r\nb.pdf' }, 'Dateiname'],
  ])('lehnt ab: %s', (_name, teil, meldung) => {
    expect(() => pruefeDokument({ ...gut, ...teil })).toThrow(meldung);
  });
});
