import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Dateispeicher } from '@follow/core';

/** Legt Dokumente unter <ordner>/<userId>/<id> ab. */
export function dateienAufFestplatte(ordner: string): Dateispeicher {
  const pfad = (userId: string, id: string): string => {
    for (const teil of [userId, id]) {
      if (!/^[\w-]+$/.test(teil)) throw new Error('Ungültige ID für eine Datei');
    }
    return path.join(ordner, userId, id);
  };

  return {
    async speichere(userId, id, inhalt) {
      const ziel = pfad(userId, id);
      await mkdir(path.dirname(ziel), { recursive: true });
      await writeFile(ziel, inhalt, { flag: 'wx' });
    },
    async lese(userId, id) {
      try {
        return new Uint8Array(await readFile(pfad(userId, id)));
      } catch (fehler) {
        if (fehler instanceof Error && 'code' in fehler && fehler.code === 'ENOENT') return null;
        throw fehler;
      }
    },
    async loesche(userId, id) {
      await rm(pfad(userId, id), { force: true });
    },
  };
}
