import { randomUUID } from 'node:crypto';
import { erstelleFollow, zeitpunkt } from '@follow/core';
import { dateienImArbeitsspeicher, speicherImArbeitsspeicher } from '@follow/core/testing';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import { baueServer } from '../src/server.ts';

export const SCHUHE = {
  name: 'Wanderschuhe',
  kategorie: 'Wandern',
  kaufpreisCent: 200_00,
  kaufdatum: '2026-01-01',
  restwertCent: null,
  status: 'aktiv',
  enddatum: null,
  verkaufspreisCent: null,
  notiz: '',
};

export const PDF = Buffer.from('%PDF-1.7 Rechnung');

/** Server mit Arbeitsspeicher. Angemeldet ist, wer im Kopf „x-nutzer“ steht. */
export function testServer(start = '2026-04-10T10:00:00Z') {
  let jetzt = zeitpunkt(start);
  const uhr = { jetzt: () => jetzt };
  const dateien = dateienImArbeitsspeicher();
  const follow = erstelleFollow({
    dateien,
    speicher: speicherImArbeitsspeicher(),
    uhr,
    ids: { neu: () => randomUUID() },
  });
  const server = baueServer({
    follow,
    uhr,
    nutzerErmitteln: (anfrage) => {
      const nutzer = anfrage.headers['x-nutzer'];
      return Promise.resolve(typeof nutzer === 'string' ? nutzer : null);
    },
  });

  type Methode = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

  /** Anfrage als Nutzer. Ein „body“ geht als JSON raus. */
  const als =
    (nutzer: string) =>
    (
      method: Methode,
      url: string,
      body?: object,
      extra: InjectOptions = {},
    ): Promise<LightMyRequestResponse> =>
      server.inject({
        method,
        url,
        headers: { 'x-nutzer': nutzer },
        ...(body === undefined ? {} : { payload: body }),
        ...extra,
      });

  const anna = als('anna');

  const hochladen = (
    gegenstandId: string,
    inhalt: Buffer = PDF,
    dateiname = 'rechnung.pdf',
    nutzer = 'anna',
  ): Promise<LightMyRequestResponse> =>
    server.inject({
      method: 'POST',
      url: `/api/gegenstaende/${gegenstandId}/dokumente?dateiname=${encodeURIComponent(dateiname)}`,
      headers: { 'x-nutzer': nutzer, 'content-type': 'application/octet-stream' },
      payload: inhalt,
    });

  return {
    server,
    follow,
    dateien,
    als,
    anna,
    bea: als('bea'),
    hochladen,
    stelleUhr: (text: string) => {
      jetzt = zeitpunkt(text);
    },
    neuerGegenstand: async (teil: object = {}) =>
      (await anna('POST', '/api/gegenstaende', { ...SCHUHE, ...teil })).json<{ id: string }>().id,
    neuerAusloeser: async (name = 'Wandern') =>
      (await anna('POST', '/api/ausloeser', { name })).json<{ id: string }>().id,
  };
}
