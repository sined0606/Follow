import { randomUUID } from 'node:crypto';
import { erstelleFollow, zeitpunkt } from '@follow/core';
import { dateienImArbeitsspeicher, speicherImArbeitsspeicher } from '@follow/core/testing';
import type { Login } from '@follow/auth';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import { baueServer } from '../src/server.ts';

export const ADRESSE = 'https://follow.example';

const nichtImTest = () => Promise.reject(new Error('im Test nicht vorgesehen'));

/** Angemeldet ist, wer im Cookie steht. „neu“ hat noch keinen zweiten Faktor. */
export const TESTLOGIN: Login = {
  sso: null,
  verwaltung: {
    kontoAnlegen: nichtImTest,
    passwortSetzen: nichtImTest,
    zweitenFaktorZuruecksetzen: nichtImTest,
    konten: () => [],
    adminSetzen: () => undefined,
    einladen: () => ({ code: '', gueltigBis: '' }),
    einladungen: () => [],
    einladungZurueckziehen: () => undefined,
    pruefeEinladung: () => undefined,
    einladungAnnehmen: nichtImTest,
    umbenennen: nichtImTest,
  },
  sitzung: ({ cookie }) =>
    Promise.resolve(
      cookie === ''
        ? null
        : { id: 's', userId: cookie, name: cookie, email: `${cookie}@x.org`, eingerichtet: cookie !== 'neu', admin: cookie === 'admin', cookies: [] },
    ),
  anmelden: nichtImTest,
  bestaetigen: nichtImTest,
  einrichten: nichtImTest,
  neueBackupCodes: nichtImTest,
  abmelden: nichtImTest,
  geraete: () => Promise.resolve([]),
  geraetAbmelden: () => Promise.resolve(false),
  schliesse: () => Promise.resolve(),
};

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

/** Server mit Arbeitsspeicher und Testlogin. */
export function testServer(start = '2026-04-10T10:00:00Z', webOrdner?: string) {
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
    adresse: ADRESSE,
    login: TESTLOGIN,
    ...(webOrdner === undefined ? {} : { webOrdner }),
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
        headers: { cookie: nutzer, origin: ADRESSE },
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
      headers: { cookie: nutzer, origin: ADRESSE, 'content-type': 'application/octet-stream' },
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
