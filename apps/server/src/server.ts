import type { Follow, Uhr } from '@follow/core';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { behandleFehler } from './fehler.ts';
import { ausleihenRouten } from './routen/ausleihen.ts';
import { ausloeserRouten } from './routen/ausloeser.ts';
import { dokumenteRouten } from './routen/dokumente.ts';
import { gegenstaendeRouten } from './routen/gegenstaende.ts';
import { nutzungenRouten } from './routen/nutzungen.ts';
import { verlaufRouten } from './routen/verlauf.ts';

/** Liefert die userId der angemeldeten Person, sonst null. */
export type NutzerErmitteln = (anfrage: FastifyRequest) => Promise<string | null>;

declare module 'fastify' {
  interface FastifyRequest {
    /** Nur unter /api gesetzt, nie aus Body, Query oder Pfad. */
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
  nutzerErmitteln: NutzerErmitteln;
  protokoll?: boolean;
}): FastifyInstance {
  const { follow, uhr, nutzerErmitteln } = o;
  const server = Fastify({
    logger: o.protokoll
      ? { redact: ['req.headers.authorization', 'req.headers.cookie'] }
      : false,
    // Kaputte URLs laufen an allen Hooks vorbei.
    frameworkErrors: (_fehler, _anfrage, antwort) => {
      void setzeKoepfe(antwort).code(400).send({ fehler: 'Ungültige Anfrage' });
    },
  });

  server.addHook('onRequest', (_, antwort, weiter) => {
    void setzeKoepfe(antwort);
    weiter();
  });
  server.setErrorHandler(behandleFehler);
  server.setNotFoundHandler(unbekannt);
  // Nur JSON. Den Upload regelt seine Route selbst.
  server.removeContentTypeParser('text/plain');

  // Auch als Plugin, damit ein onRoute-Hook von außen jede Route sieht.
  server.register((offen, _, fertig) => {
    offen.get('/gesund', () => ({ ok: true }));
    fertig();
  });

  server.register(
    (api, _, fertig) => {
      api.decorateRequest('userId', '');
      api.addHook('onRequest', async (anfrage, antwort) => {
        const userId = await nutzerErmitteln(anfrage);
        if (!userId) return antwort.code(401).send({ fehler: 'Nicht angemeldet' });
        anfrage.userId = userId;
      });
      // Eigener Handler, damit der Hook auch für unbekannte Pfade gilt.
      api.setNotFoundHandler(unbekannt);

      gegenstaendeRouten(api, follow);
      nutzungenRouten(api, follow);
      verlaufRouten(api, follow);
      ausleihenRouten(api, follow);
      dokumenteRouten(api, follow);
      ausloeserRouten(api, follow, uhr);
      fertig();
    },
    { prefix: '/api' },
  );

  return server;
}
