import { EINHEITEN, FRISTARTEN, kalendertag, STATUS, VERLAUFSARTEN } from '@follow/core';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';

// Nur Aufbau und Typen. Fachliche Regeln prüft der Kern.

const datum = z.string().transform(kalendertag);
const cent = z.number();

const LEER = z.strictObject({});
/** Was eine Route nicht nennt, muss leer sein. */
const BASIS = { params: LEER, query: LEER, body: LEER.optional() };

export function pruefe<T extends z.ZodRawShape>(anfrage: FastifyRequest, teile: T) {
  const { params, query, body } = anfrage;
  return z.object(BASIS).extend(teile).parse({ params, query, body });
}

export const idPfad = z.strictObject({ id: z.string().min(1) });

export const gegenstandDaten = z.strictObject({
  name: z.string(),
  kategorie: z.string(),
  kaufpreisCent: cent,
  kaufdatum: datum,
  restwertCent: cent.nullable(),
  status: z.enum(STATUS),
  enddatum: datum.nullable(),
  verkaufspreisCent: cent.nullable(),
  notiz: z.string(),
});

export const verlaufDaten = z.strictObject({
  datum,
  art: z.enum(VERLAUFSARTEN),
  text: z.string(),
  betragCent: cent.nullable(),
});

export const fristDaten = z.strictObject({
  titel: z.string(),
  art: z.enum(FRISTARTEN),
  dauer: z.number().nullable(),
  einheit: z.enum(EINHEITEN).nullable(),
  nutzungen: z.number().nullable(),
  zaehltAb: datum,
  zuletztErledigt: datum.nullable(),
  vorwarnTage: z.number(),
});
export const erledigtDaten = z.strictObject({ datum, betragCent: cent.nullable() });

export const gelesenDaten = z.strictObject({ ids: z.array(z.string()) });

export const nutzungDaten = z.strictObject({ datum });
export const umbuchung = z.strictObject({ gegenstandId: z.string() });
export const ausleiheDaten = z.strictObject({ anWen: z.string(), von: datum });
export const rueckgabe = z.strictObject({ zurueckAm: datum });
export const dateiAbfrage = z.strictObject({ dateiname: z.string() });
export const dateiInhalt = z.instanceof(Buffer);
export const ausloeserName = z.strictObject({ name: z.string() });
export const zuordnung = z.strictObject({ gegenstandIds: z.array(z.string()) });
export const klick = z.strictObject({ klickId: z.uuid() });

const passwort = z.string().min(1).max(128);
export const anmeldeDaten = z.strictObject({ email: z.email().max(254), passwort });
export const codeDaten = z.strictObject({
  art: z.enum(['totp', 'backup']),
  code: z.string().min(1).max(32),
});
export const passwortDaten = z.strictObject({ passwort });

const code = z.string().min(1).max(100);
const neuesKonto = { name: z.string().max(200), email: z.email().max(254), passwort };
export const kontoDaten = z.strictObject(neuesKonto);
export const kontoName = z.strictObject({ name: neuesKonto.name });
export const einladungCode = z.strictObject({ code });
export const einladungAnnahme = z.strictObject({ code, ...neuesKonto });
