import type { Login } from '@follow/auth';
import type { FastifyInstance } from 'fastify';
import { einladungAnnahme, einladungCode, idPfad, kontoDaten, pruefe } from '../schemas.ts';

/** Ohne Sitzung erreichbar, aber nur mit gültigem Code. Der steht im Body, nie in der Adresse. */
export function einladungRouten(api: FastifyInstance, { verwaltung }: Login): void {
  api.post('/einladung', (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: einladungCode });
    verwaltung.pruefeEinladung(body.code);
    return antwort.code(204).send();
  });

  api.post('/einladung/annehmen', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: einladungAnnahme });
    const { code, ...neu } = body;
    await verwaltung.einladungAnnehmen(code, neu);
    return antwort.code(204).send();
  });
}

/** Nur für Admins. Zeigt Konten, nie die Gegenstände anderer. */
export function personenRouten(api: FastifyInstance, { verwaltung }: Login): void {
  api.get('/personen', (anfrage) => {
    pruefe(anfrage, {});
    return { konten: verwaltung.konten(), einladungen: verwaltung.einladungen() };
  });

  api.post('/personen', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: kontoDaten });
    await verwaltung.kontoAnlegen(body);
    return antwort.code(204).send();
  });

  api.post('/personen/einladungen', (anfrage, antwort) => {
    pruefe(anfrage, {});
    return antwort.code(201).send(verwaltung.einladen());
  });

  api.delete('/personen/einladungen/:id', (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    verwaltung.einladungZurueckziehen(params.id);
    return antwort.code(204).send();
  });
}
