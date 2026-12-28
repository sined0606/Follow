import path from 'node:path';
import { neuesSchluesselpaar, sichere, sichereWennFaellig, stelleWiederHer, type Auftrag } from '@follow/backup';
import type { FastifyBaseLogger } from 'fastify';
import { AUFRUF } from './eingabe.ts';
import type { BackupEinstellungen, Konfiguration } from './konfiguration.ts';

const STUNDE_MS = 3_600_000;

/** Prüft beim Start und dann stündlich. So wird ein Fehlschlag bald nachgeholt. */
export function starteBackups(
  datenordner: string,
  einstellungen: BackupEinstellungen,
  log: FastifyBaseLogger,
): () => Promise<void> {
  const laeufe = { letzter: Promise.resolve() };
  const pruefe = async () => {
    try {
      const datei = await sichereWennFaellig({ datenordner, ...einstellungen }, new Date());
      if (datei !== null) log.info({ datei: path.basename(datei) }, 'Backup geschrieben');
    } catch (fehler) {
      log.error({ err: fehler }, 'Backup fehlgeschlagen');
    }
  };
  const reiheEin = () => {
    laeufe.letzter = laeufe.letzter.then(pruefe);
  };
  reiheEin();
  const uhr = setInterval(reiheEin, STUNDE_MS);
  return async () => {
    clearInterval(uhr);
    await laeufe.letzter;
  };
}

const HILFE = `Befehle:
  ${AUFRUF} backup key                neues Schlüsselpaar anzeigen
  ${AUFRUF} backup now                sofort sichern
  ${AUFRUF} backup restore <datei>    in einen leeren Datenordner zurückholen, Server vorher stoppen`;

export async function fuehreBackupbefehlAus(
  [befehl, datei]: readonly string[],
  liesEinstellungen: () => Konfiguration,
  { frage, melde }: { frage: (text: string) => Promise<string>; melde: (text: string) => void },
): Promise<void> {
  if (befehl === 'key') {
    const { geheim, oeffentlich } = await neuesSchluesselpaar();
    melde(`Geheimer Schlüssel, nur zum Wiederherstellen. Nicht auf dem Server aufbewahren:\n${geheim}\n`);
    melde(`Öffentlicher Schlüssel für FOLLOW_BACKUP_SCHLUESSEL:\n${oeffentlich}`);
  } else if (befehl === 'now') {
    const { datenordner, backup } = liesEinstellungen();
    if (!backup) throw new Error(`FOLLOW_BACKUP_SCHLUESSEL fehlt. Ein Schlüsselpaar erzeugt: ${AUFRUF} backup key`);
    const auftrag: Auftrag = { datenordner, ...backup };
    melde(`Gesichert: ${await sichere(auftrag, new Date())}`);
  } else if (befehl === 'restore' && datei) {
    const { datenordner } = liesEinstellungen();
    const schluessel = (await frage('Geheimer Schlüssel (AGE-SECRET-KEY-1…): ')).trim();
    await stelleWiederHer({ datei, datenordner, schluessel });
    melde('Daten wiederhergestellt. Du kannst den Server jetzt starten.');
  } else {
    throw new Error(HILFE);
  }
}
