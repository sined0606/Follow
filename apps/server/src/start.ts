import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { erstelleFollow, zeitpunkt } from '@follow/core';
import { dateienAufFestplatte } from '@follow/files';
import { oeffneSqlite } from '@follow/sqlite';
import type { Konfiguration } from './konfiguration.ts';
import { baueServer } from './server.ts';

export interface LaufenderServer {
  readonly adresse: string;
  stoppe(): Promise<void>;
}

/** Verbindet Kern, Adapter und API. */
export async function starte(
  { datenordner, port, testnutzer }: Konfiguration,
  protokoll = false,
): Promise<LaufenderServer> {
  await mkdir(datenordner, { recursive: true });
  const datenbank = await oeffneSqlite(path.join(datenordner, 'follow.db'));
  const uhr = { jetzt: () => zeitpunkt(new Date().toISOString()) };
  const follow = erstelleFollow({
    speicher: datenbank.speicher,
    dateien: dateienAufFestplatte(path.join(datenordner, 'dokumente')),
    uhr,
    ids: { neu: randomUUID },
  });
  const server = baueServer({
    follow,
    uhr,
    nutzerErmitteln: () => Promise.resolve(testnutzer),
    protokoll,
  });
  const stoppe = async () => {
    await server.close();
    await datenbank.schliesse();
  };
  try {
    // Bis zum Login in Phase 2b absichtlich nur vom eigenen Rechner erreichbar.
    return { adresse: await server.listen({ host: '127.0.0.1', port }), stoppe };
  } catch (fehler) {
    await stoppe();
    throw fehler;
  }
}
