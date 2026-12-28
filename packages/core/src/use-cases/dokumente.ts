import { erkenneDateityp, pruefeDokument, type Dokument } from '../domain/dokument.ts';
import { ungueltig } from '../domain/pruefen.ts';
import type { Umgebung } from '../ports/umgebung.ts';
import { gefunden } from './gemeinsam.ts';

export interface DokumentMitInhalt {
  readonly dokument: Dokument;
  readonly inhalt: Uint8Array;
}

export function dokumente({ speicher, dateien, uhr, ids }: Umgebung) {
  return {
    /** Der Dateityp kommt aus dem Inhalt, nicht aus dem Namen. */
    async hochladen(
      userId: string,
      gegenstandId: string,
      dateiname: string,
      inhalt: Uint8Array,
    ): Promise<Dokument> {
      const id = ids.neu();
      try {
        return await speicher.transaktion(async (r) => {
          await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
          const dateityp =
            erkenneDateityp(inhalt) ?? ungueltig('Dateityp nicht erlaubt, nur PDF, JPG, PNG und WebP');
          const geprueft = pruefeDokument({ dateiname, dateityp, groesse: inhalt.length });
          const dokument = { id, userId, gegenstandId, ...geprueft, hochgeladenAm: uhr.jetzt() };
          await r.dokumente.speichere(userId, dokument);
          await dateien.speichere(userId, id, inhalt);
          return dokument;
        });
      } catch (fehler) {
        await dateien.loesche(userId, id);
        throw fehler;
      }
    },

    async lesen(userId: string, id: string): Promise<DokumentMitInhalt> {
      const dokument = await speicher.transaktion((r) =>
        gefunden(r.dokumente.finde(userId, id), 'Dokument'),
      );
      return { dokument, inhalt: await gefunden(dateien.lese(userId, id), 'Datei') };
    },

    async loeschen(userId: string, id: string): Promise<void> {
      await speicher.transaktion(async (r) => {
        await gefunden(r.dokumente.finde(userId, id), 'Dokument');
        await r.dokumente.loesche(userId, id);
      });
      // Erst nach der Datenbank: Eine verwaiste Datei ist harmloser als ein Eintrag ohne Datei.
      await dateien.loesche(userId, id);
    },
  };
}
