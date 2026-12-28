import { FachFehler, type FehlerArt } from '@follow/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

const STATUS_JE_ART: Record<FehlerArt, number> = {
  ungueltig: 400,
  nicht_gefunden: 404,
  konflikt: 409,
};

/** Nennt das erste fehlerhafte Feld. */
function zodMeldung({ issues }: z.ZodError): string {
  const problem = issues[0];
  if (problem?.code === 'unrecognized_keys') return `Unbekanntes Feld: ${problem.keys.join(', ')}`;
  const pfad = problem?.path.map(String) ?? [];
  // Der erste Teil ist params, query oder body.
  return `Ungültige Eingabe: ${pfad.slice(1).join('.') || (pfad[0] ?? 'Anfrage')}`;
}

function statusVon(fehler: unknown): number {
  if (typeof fehler !== 'object' || fehler === null || !('statusCode' in fehler)) return 500;
  const { statusCode } = fehler;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500 ? statusCode : 500;
}

function meldungZu(status: number, anfrage: FastifyRequest): string {
  if (status === 413) {
    const istUpload = anfrage.routeOptions.url?.endsWith('/dokumente');
    return istUpload ? 'Datei ist größer als 20 MB' : 'Anfrage ist zu groß';
  }
  return status === 415 ? 'Inhaltstyp wird nicht unterstützt' : 'Ungültige Anfrage';
}

export function behandleFehler(fehler: unknown, anfrage: FastifyRequest, antwort: FastifyReply) {
  if (fehler instanceof z.ZodError) return antwort.code(400).send({ fehler: zodMeldung(fehler) });
  if (fehler instanceof FachFehler) {
    return antwort.code(STATUS_JE_ART[fehler.art]).send({ fehler: fehler.message });
  }
  const status = statusVon(fehler);
  if (status !== 500) return antwort.code(status).send({ fehler: meldungZu(status, anfrage) });
  anfrage.log.error({ err: fehler }, 'Unerwarteter Fehler');
  return antwort.code(500).send({ fehler: 'Interner Fehler' });
}
