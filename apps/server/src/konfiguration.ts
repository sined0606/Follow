import { z } from 'zod';

export interface Konfiguration {
  readonly datenordner: string;
  readonly port: number;
  /** Übergangslösung bis zum Login in Phase 2b. */
  readonly testnutzer: string;
}

const umgebung = z.object({
  NODE_ENV: z.string().optional(),
  FOLLOW_DATEN: z.string().min(1).default('data'),
  FOLLOW_PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  FOLLOW_TESTNUTZER: z.string().regex(/^[\w-]+$/).default('test'),
});

export function liesKonfiguration(env: Readonly<Record<string, string | undefined>>): Konfiguration {
  const e = umgebung.parse(env);
  if (e.NODE_ENV === 'production') {
    throw new Error('Follow hat noch keinen Login und startet deshalb nicht produktiv');
  }
  return { datenordner: e.FOLLOW_DATEN, port: e.FOLLOW_PORT, testnutzer: e.FOLLOW_TESTNUTZER };
}
