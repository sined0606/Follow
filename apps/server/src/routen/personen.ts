import type { Login } from '@follow/auth';
import type { FastifyInstance } from 'fastify';
import { einladungAnnahme, einladungCode, emailDaten, idPfad, kontoDaten, pruefe } from '../schemas.ts';

/** Ohne Sitzung erreichbar, aber nur mit gültigem Code. Der steht im Body, nie in der Adresse. */
export function einladungRouten(api: FastifyInstance, { verwaltung }: Login): void {
  api.post('/einladung', (anfrage) => {
    const { body } = pruefe(anfrage, { body: einladungCode });
    return verwaltung.einladung(body.code);
  });

  api.post('/einladung/annehmen', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: einladungAnnahme });
    await verwaltung.einladungAnnehmen(body.code, body.passwort);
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
    await verwaltung.kontoAnlegen(body.email, body.passwort);
    return antwort.code(204).send();
  });

  api.post('/personen/einladungen', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: emailDaten });
    return antwort.code(201).send(await verwaltung.einladen(body.email));
  });

  api.delete('/personen/einladungen/:id', (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    verwaltung.einladungZurueckziehen(params.id);
    return antwort.code(204).send();
  });
}
