import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { FachFehler } from '@follow/core';
import { Decrypter, Encrypter, generateX25519Identity, identityToRecipient } from 'age-encryption';
import Database from 'better-sqlite3';
import { create, extract } from 'tar';

const DATENBANKEN = ['follow.db', 'login.db'];
const DOKUMENTE = 'dokumente';
const DATEINAME = /^follow-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.tar\.gz\.age$/;
const TAG_MS = 86_400_000;

export interface Auftrag {
  readonly datenordner: string;
  /** Muss schon da sein. Sonst landet das Backup unbemerkt neben dem gemounteten Ordner. */
  readonly zielordner: string;
  /** Öffentlicher Schlüssel (age1…). Damit lässt sich nur verschlüsseln. */
  readonly schluessel: string;
}

/** Der geheime Schlüssel gehört nicht auf den Server. */
export async function neuesSchluesselpaar(): Promise<{ geheim: string; oeffentlich: string }> {
  // X25519 versteht jede Version des Programms age.
  const geheim = await generateX25519Identity();
  return { geheim, oeffentlich: await identityToRecipient(geheim) };
}

export function istOeffentlicherSchluessel(text: string): boolean {
  try {
    new Encrypter().addRecipient(text);
    return true;
  } catch {
    return false;
  }
}

/** Schreibt ein verschlüsseltes Archiv und liefert seinen Pfad. */
export async function sichere(auftrag: Auftrag, jetzt: Date): Promise<string> {
  const { datenordner, zielordner, schluessel } = auftrag;
  if (!existsSync(zielordner)) throw new Error(`Backup-Ordner fehlt: ${zielordner}`);
  const age = new Encrypter();
  age.addRecipient(schluessel);

  const zeit = jetzt.toISOString().replace(/\.\d+/, '').replaceAll(/[-:]/g, '');
  const ziel = path.join(zielordner, `follow-${zeit}.tar.gz.age`);
  const unfertig = `${ziel}.teil`;
  await raeumeResteWeg(datenordner, (name) => name.startsWith('.backup-'));
  await raeumeResteWeg(zielordner, (name) => name.endsWith('.age.teil'));
  const kopien = await mkdtemp(path.join(datenordner, '.backup-'));
  try {
    // Erst die Datenbanken: Ein Dokument, das danach dazukommt, stört nicht.
    for (const name of DATENBANKEN) await kopiereDatenbank(path.join(datenordner, name), path.join(kopien, name));
    await mkdir(path.join(datenordner, DOKUMENTE), { recursive: true });
    const vorsilbe = `${path.basename(kopien)}/`;
    const archiv = create(
      {
        cwd: datenordner,
        gzip: true,
        portable: true,
        onWriteEntry: (eintrag) => {
          eintrag.path = eintrag.path.replace(vorsilbe, '');
        },
      },
      [...DATENBANKEN.map((name) => vorsilbe + name), DOKUMENTE],
    );
    const verschluesselt = await age.encrypt(Readable.toWeb(Readable.from(archiv)) as globalThis.ReadableStream<Uint8Array>);
    await pipeline(Readable.fromWeb(verschluesselt as ReadableStream), createWriteStream(unfertig, { mode: 0o600, flush: true }));
    await rename(unfertig, ziel);
    return ziel;
  } finally {
    await rm(kopien, { recursive: true, force: true });
    await rm(unfertig, { force: true });
  }
}

/** Bleibt nur liegen, wenn ein Lauf hart abgebrochen wurde. */
async function raeumeResteWeg(ordner: string, istRest: (name: string) => boolean): Promise<void> {
  for (const name of (await readdir(ordner)).filter(istRest)) {
    const pfad = path.join(ordner, name);
    if (Date.now() - (await stat(pfad)).mtimeMs > TAG_MS) await rm(pfad, { recursive: true, force: true });
  }
}

/** Sauberer Stand, auch während der Server schreibt. */
async function kopiereDatenbank(von: string, nach: string): Promise<void> {
  const db = new Database(von, { fileMustExist: true });
  try {
    await db.backup(nach);
  } finally {
    db.close();
  }
}

/** Sichert, wenn das letzte Backup mindestens einen Tag alt ist, und löscht überzählige. */
export async function sichereWennFaellig(
  auftrag: Auftrag & { readonly anzahl: number },
  jetzt: Date,
): Promise<string | null> {
  const letztes = (await vorhandene(auftrag.zielordner)).at(-1);
  if (letztes !== undefined && jetzt.getTime() - zeitVon(letztes) < TAG_MS) return null;
  const datei = await sichere(auftrag, jetzt);
  for (const name of (await vorhandene(auftrag.zielordner)).slice(0, -auftrag.anzahl)) {
    await rm(path.join(auftrag.zielordner, name));
  }
  return datei;
}

/** Nur eigene Backups, ältestes zuerst. */
async function vorhandene(zielordner: string): Promise<string[]> {
  if (!existsSync(zielordner)) return [];
  return (await readdir(zielordner)).filter((name) => DATEINAME.test(name)).sort();
}

const zeitVon = (name: string): number => Date.parse(name.replace(DATEINAME, '$1-$2-$3T$4:$5:$6Z'));

/** Schreibt nur in einen Datenordner ohne Daten. Bei einem Fehler bleibt er leer. */
export async function stelleWiederHer(o: {
  readonly datei: string;
  readonly datenordner: string;
  /** Geheimer Schlüssel (AGE-SECRET-KEY-1…). */
  readonly schluessel: string;
}): Promise<void> {
  const { datei, datenordner } = o;
  const age = new Decrypter();
  try {
    age.addIdentity(o.schluessel);
  } catch {
    throw new FachFehler('ungueltig', 'Der geheime Schlüssel beginnt mit AGE-SECRET-KEY-1');
  }
  if (!(await stat(datei).catch(() => null))?.isFile()) {
    throw new FachFehler('nicht_gefunden', `Backup nicht gefunden: ${datei}`);
  }
  await mkdir(datenordner, { recursive: true });
  if ([...DATENBANKEN, DOKUMENTE].some((name) => existsSync(path.join(datenordner, name)))) {
    throw new FachFehler('konflikt', `In ${datenordner} liegen schon Daten. Bitte erst wegräumen`);
  }

  const quelle = createReadStream(datei);
  const neu = await mkdtemp(path.join(datenordner, '.wiederherstellung-'));
  try {
    const klartext = await age
      .decrypt(Readable.toWeb(quelle) as globalThis.ReadableStream<Uint8Array>)
      .catch(() => {
        throw new FachFehler('ungueltig', 'Schlüssel passt nicht zu diesem Backup');
      });
    try {
      await extract({
        input: klartext,
        cwd: neu,
        strict: true,
        filter: (_, eintrag) => eintrag.type === 'File' || eintrag.type === 'Directory',
        // Eigenes Backup: Leere Seiten einer Datenbank dürfen beliebig klein gepackt sein.
        maxDecompressionRatio: Infinity,
      });
      for (const name of DATENBANKEN) pruefeDatenbank(path.join(neu, name));
    } catch (fehler) {
      const grund = fehler instanceof Error ? fehler.message : String(fehler);
      throw new FachFehler('ungueltig', `Backup ist beschädigt oder nicht lesbar: ${grund}`);
    }
    for (const name of [DOKUMENTE, ...DATENBANKEN]) await rename(path.join(neu, name), path.join(datenordner, name));
  } finally {
    quelle.destroy();
    await rm(neu, { recursive: true, force: true });
  }
}

function pruefeDatenbank(datei: string): void {
  const db = new Database(datei, { fileMustExist: true });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('Datenbank beschädigt');
  } finally {
    db.close();
  }
}
