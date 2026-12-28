import path from 'node:path';
import type { LoginEinstellungen } from '@follow/auth';
import { z } from 'zod';

export interface Konfiguration {
  readonly datenordner: string;
  readonly port: number;
  /** Nur diesen Proxys glaubt der Server die IP des Absenders. */
  readonly vertrauteProxys: string[];
  readonly login: LoginEinstellungen;
}

const LOKAL = ['localhost', '127.0.0.1'];

function istAdresse(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const { protocol, hostname, origin } = new URL(text);
  const sicher = protocol === 'https:' || (protocol === 'http:' && LOKAL.includes(hostname));
  return sicher && text === origin;
}

const umgebung = z.object({
  FOLLOW_DATEN: z.string().min(1).default('data'),
  FOLLOW_PORT: z.coerce.number('muss eine Zahl sein').int().min(0).max(65535).default(3000),
  FOLLOW_URL: z
    .string()
    .refine(istAdresse, 'muss mit https:// beginnen und darf keinen Pfad haben (http nur für localhost)')
    .default('http://localhost:3000'),
  FOLLOW_GEHEIMNIS: z
    .string('fehlt')
    .min(32, 'braucht mindestens 32 Zeichen, z. B. aus: openssl rand -base64 32'),
  FOLLOW_SITZUNG_TAGE: z.coerce
    .number('muss eine Zahl sein')
    .int('muss eine ganze Zahl sein')
    .min(1, 'muss mindestens 1 sein')
    .max(365, 'darf höchstens 365 sein')
    .default(30),
  FOLLOW_PROXY: z
    .string()
    .default('')
    .transform((text) => text.split(',').map((teil) => teil.trim()).filter((teil) => teil !== '')),
});

export function liesKonfiguration(env: Readonly<Record<string, string | undefined>>): Konfiguration {
  const { success, data, error } = umgebung.safeParse(env);
  if (!success) {
    // Nur Name und Grund, nie den Wert: Er könnte ein Geheimnis sein.
    const gruende = error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
    throw new Error(`Einstellungen in .env prüfen:\n${gruende.join('\n')}`);
  }
  return {
    datenordner: data.FOLLOW_DATEN,
    port: data.FOLLOW_PORT,
    vertrauteProxys: data.FOLLOW_PROXY,
    login: {
      datei: path.join(data.FOLLOW_DATEN, 'login.db'),
      adresse: data.FOLLOW_URL,
      geheimnis: data.FOLLOW_GEHEIMNIS,
      sitzungTage: data.FOLLOW_SITZUNG_TAGE,
    },
  };
}
