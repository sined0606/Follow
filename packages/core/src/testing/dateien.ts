import type { Dateispeicher } from '../ports/dateien.ts';

/** Dateispeicher ohne Festplatte, nur für Tests. */
export function dateienImArbeitsspeicher(): Dateispeicher & { anzahl(): number } {
  const dateien = new Map<string, Uint8Array>();
  const name = (userId: string, id: string) => JSON.stringify([userId, id]);
  return {
    anzahl: () => dateien.size,
    speichere: async (userId, id, inhalt) => {
      dateien.set(name(userId, id), inhalt);
    },
    lese: async (userId, id) => dateien.get(name(userId, id)) ?? null,
    loesche: async (userId, id) => {
      dateien.delete(name(userId, id));
    },
  };
}
