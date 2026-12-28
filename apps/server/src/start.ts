import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { oeffneLogin } from '@follow/auth';
import { erstelleFollow, zeitpunkt } from '@follow/core';
import { dateienAufFestplatte } from '@follow/files';
import { oeffneSqlite } from '@follow/sqlite';
import { starteBackups } from './backup.ts';
import type { Konfiguration } from './konfiguration.ts';
import { baueServer, type Protokoll } from './server.ts';

/** Liegt neben dem Server, sobald „pnpm build“ gelaufen ist. */
const WEB_APP = path.resolve(import.meta.dirname, '../../web/dist');

export interface LaufenderServer {
  readonly adresse: string;
  stoppe(): Promise<void>;
}

/** Verbindet Kern, Adapter und API. */
export async function starte(
  konfiguration: Konfiguration,
  protokoll: Protokoll = false,
): Promise<LaufenderServer> {
  const { datenordner, host, port, vertrauteProxys, backup } = konfiguration;
  await mkdir(datenordner, { recursive: true });
  const datenbank = await oeffneSqlite(path.join(datenordner, 'follow.db'));
  const login = await oeffneLogin(konfiguration.login);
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
    login,
    adresse: konfiguration.login.adresse,
    vertrauteProxys,
    ...(existsSync(path.join(WEB_APP, 'index.html')) ? { webOrdner: WEB_APP } : {}),
    protokoll,
  });
  let stoppeBackups = () => Promise.resolve();
  const stoppe = async () => {
    await stoppeBackups();
    await server.close();
    await login.schliesse();
    await datenbank.schliesse();
  };
  try {
    const adresse = await server.listen({ host, port });
    if (backup) stoppeBackups = starteBackups(datenordner, backup, server.log);
    else server.log.warn('Kein Backup eingerichtet, FOLLOW_BACKUP_SCHLUESSEL fehlt');
    return { adresse, stoppe };
  } catch (fehler) {
    await stoppe();
    throw fehler;
  }
}
