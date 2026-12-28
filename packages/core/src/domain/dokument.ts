import type { Zeitpunkt } from '../time/kalender.ts';
import { pflichttext, ungueltig } from './pruefen.ts';

export const DATEITYPEN = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_DOKUMENT_BYTE = 20 * 1024 * 1024;

export interface DokumentDaten {
  readonly dateiname: string;
  readonly dateityp: string;
  /** Größe in Byte. */
  readonly groesse: number;
}

/** Angaben zu einer Datei. Der Inhalt liegt außerhalb der Datenbank. */
export interface Dokument extends DokumentDaten {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
  readonly hochgeladenAm: Zeitpunkt;
}

export function pruefeDokument({ dateityp, groesse, ...daten }: DokumentDaten): DokumentDaten {
  const dateiname = pflichttext(daten.dateiname, 'Dateiname');
  if (/[/\\\p{Cc}]/u.test(dateiname)) ungueltig('Dateiname enthält unerlaubte Zeichen');
  if (!DATEITYPEN.some((erlaubt) => erlaubt === dateityp)) {
    ungueltig('Dateityp nicht erlaubt, nur PDF, JPG, PNG und WebP');
  }
  if (groesse <= 0) ungueltig('Datei ist leer');
  if (groesse > MAX_DOKUMENT_BYTE) ungueltig('Datei ist größer als 20 MB');
  return { dateiname, dateityp, groesse };
}

const SIGNATUREN: readonly (readonly [(typeof DATEITYPEN)[number], RegExp])[] = [
  ['application/pdf', /^%PDF-/],
  ['image/jpeg', /^\xff\xd8\xff/],
  ['image/png', /^\x89PNG\r\n/],
  ['image/webp', /^RIFF[^]{4}WEBP/],
];

/** Erkennt erlaubte Dateitypen an den ersten Bytes, sonst null. */
export function erkenneDateityp(inhalt: Uint8Array): (typeof DATEITYPEN)[number] | null {
  const anfang = String.fromCharCode(...inhalt.subarray(0, 16));
  return SIGNATUREN.find(([, muster]) => muster.test(anfang))?.[0] ?? null;
}
