import { MAX_DOKUMENT_BYTE, type Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { dokumentAntwort } from '../antworten.ts';
import { dateiAbfrage, dateiInhalt, idPfad, pruefe } from '../schemas.ts';

/** RFC 5987: alles außer unkritischen Zeichen wird prozentkodiert. */
const kodiere = (name: string) =>
  encodeURIComponent(name.replace(/\p{Cs}/gu, '\uFFFD')).replace(
    /['()*]/g,
    (z) => `%${z.charCodeAt(0).toString(16).toUpperCase()}`,
  );

export function dokumenteRouten(api: FastifyInstance, { dokumente }: Follow): void {
  // Eigener Bereich, damit rohe Bytes nur beim Upload ankommen.
  api.register((upload, _, bereit) => {
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser(
      'application/octet-stream',
      { parseAs: 'buffer' },
      (_, inhalt, fertig) => {
        fertig(null, inhalt);
      },
    );

    upload.post(
      '/gegenstaende/:id/dokumente',
      { bodyLimit: MAX_DOKUMENT_BYTE },
      async (anfrage, antwort) => {
        const { params, query, body } = pruefe(anfrage, {
          params: idPfad,
          query: dateiAbfrage,
          body: dateiInhalt,
        });
        const neu = await dokumente.hochladen(anfrage.userId, params.id, query.dateiname, body);
        return antwort.code(201).send(dokumentAntwort(neu));
      },
    );
    bereit();
  });

  api.get('/dokumente/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    const { dokument, inhalt } = await dokumente.lesen(anfrage.userId, params.id);
    return antwort
      .headers({
        'content-type': dokument.dateityp,
        'content-disposition': `inline; filename*=UTF-8''${kodiere(dokument.dateiname)}`,
        'content-security-policy': "default-src 'none'; sandbox",
      })
      .send(Buffer.from(inhalt));
  });

  api.delete('/dokumente/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await dokumente.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
