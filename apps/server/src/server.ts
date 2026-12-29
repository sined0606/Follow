import type { Login } from '@follow/auth';
import type { Follow, Uhr } from '@follow/core';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { behandleFehler } from './fehler.ts';
import { ausleihenRouten } from './routen/ausleihen.ts';
import { ausloeserRouten } from './routen/ausloeser.ts';
import { benachrichtigungenRouten } from './routen/benachrichtigungen.ts';
import { dokumenteRouten } from './routen/dokumente.ts';
import { fristenRouten } from './routen/fristen.ts';
import { gegenstaendeRouten } from './routen/gegenstaende.ts';
import { anmeldeRouten, einrichtungsRouten, kontoRouten } from './routen/login.ts';
import { nutzungenRouten } from './routen/nutzungen.ts';
import { einladungRouten, personenRouten } from './routen/personen.ts';
import { verlaufRouten } from './routen/verlauf.ts';
import { vertraegeRouten } from './routen/vertraege.ts';
import { istSeite, sendeApp, webApp } from './webApp.ts';
import { verlangeEigeneHerkunft, verlangeSitzung } from './zugang.ts';

/** true schreibt auf die Standardausgabe. */
export type Protokoll = boolean | { readonly stream: NodeJS.WritableStream };

declare module 'fastify' {
  interface FastifyRequest {
    /** Nur mit Sitzung gesetzt, nie aus Body, Query oder Pfad. */
    userId: string;
  }
}

const setzeKoepfe = (antwort: FastifyReply) =>
  antwort.headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });

const unbekannt = (_: FastifyRequest, antwort: FastifyReply) =>
  antwort.code(404).send({ fehler: 'Nicht gefunden' });

export function baueServer(o: {
  follow: Follow;
  uhr: Uhr;
  login: Login;
  /** Öffentliche Adresse, z. B. https://follow.example */
  adresse: string;
  vertrauteProxys?: string[];
  /** Ordner mit der gebauten Web-App. Ohne ihn gibt es nur die API. */
  webOrdner?: string;
  protokoll?: Protokoll;
}): FastifyInstance {
  const { follow, uhr, login, adresse, webOrdner } = o;
  const server = Fastify({
    trustProxy: o.vertrauteProxys?.length ? o.vertrauteProxys : false,
    logger: o.protokoll
      ? {
          ...(o.protokoll === true ? {} : o.protokoll),
          serializers: {
            // Ohne Köpfe und ohne Abfrageteil: Dort stehen Cookies und Dateinamen.
            req: ({ method, url, ip }: FastifyRequest) => ({ method, pfad: url.split('?', 1)[0], ip }),
          },
        }
      : false,
    // Kaputte URLs laufen an allen Hooks vorbei.
    frameworkErrors: (_fehler, _anfrage, antwort) => {
      void setzeKoepfe(antwort).code(400).send({ fehler: 'Ungültige Anfrage' });
    },
  });

  server.decorateRequest('userId', '');
  server.addHook('onRequest', (_, antwort, weiter) => {
    void setzeKoepfe(antwort);
    weiter();
  });
  server.setErrorHandler(behandleFehler);
  if (webOrdner !== undefined) webApp(server, webOrdner);
  server.setNotFoundHandler((anfrage, antwort) =>
    webOrdner !== undefined && istSeite(anfrage) ? sendeApp(antwort) : unbekannt(anfrage, antwort),
  );
  // Nur JSON. Den Upload regelt seine Route selbst.
  server.removeContentTypeParser('text/plain');

  // Auch als Plugin, damit ein onRoute-Hook von außen jede Route sieht.
  server.register((offen, _, fertig) => {
    offen.get('/gesund', () => ({ ok: true }));
    fertig();
  });

  server.register(
    (api, _, fertig) => {
      verlangeEigeneHerkunft(api, adresse);
      anmeldeRouten(api, login);
      einladungRouten(api, login);
      fertig();
    },
    { prefix: '/api' },
  );

  server.register(
    (api, _, fertig) => {
      verlangeSitzung(api, login, { mitZweitemFaktor: false });
      verlangeEigeneHerkunft(api, adresse);
      einrichtungsRouten(api, login);
      fertig();
    },
    { prefix: '/api' },
  );

  server.register(
    (api, _, fertig) => {
      verlangeSitzung(api, login, { mitZweitemFaktor: true });
      verlangeEigeneHerkunft(api, adresse);
      // Eigener Handler, damit der Hook auch für unbekannte Pfade gilt.
      api.setNotFoundHandler(unbekannt);

      gegenstaendeRouten(api, follow);
      nutzungenRouten(api, follow);
      verlaufRouten(api, follow);
      fristenRouten(api, follow);
      vertraegeRouten(api, follow);
      benachrichtigungenRouten(api, follow);
      ausleihenRouten(api, follow);
      dokumenteRouten(api, follow);
      ausloeserRouten(api, follow, uhr);
      kontoRouten(api, login);
      fertig();
    },
    { prefix: '/api' },
  );

  server.register(
    (api, _, fertig) => {
      verlangeSitzung(api, login, { mitZweitemFaktor: true, nurAdmin: true });
      verlangeEigeneHerkunft(api, adresse);
      personenRouten(api, login);
      fertig();
    },
    { prefix: '/api' },
  );

  return server;
}
