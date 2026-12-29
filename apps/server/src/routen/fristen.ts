import type { Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { fristAntwort, hinweisAntwort } from '../antworten.ts';
import { erledigtDaten, fristDaten, idPfad, pruefe } from '../schemas.ts';

export function fristenRouten(api: FastifyInstance, { fristen, hinweise }: Follow): void {
  api.get('/hinweise', async (anfrage) => {
    pruefe(anfrage, {});
    return (await hinweise.liste(anfrage.userId)).map(hinweisAntwort);
  });

  api.post('/gegenstaende/:id/fristen', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: fristDaten });
    const neu = await fristen.anlegen(anfrage.userId, params.id, body);
    return antwort.code(201).send(fristAntwort(neu));
  });

  api.put('/fristen/:id', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: fristDaten });
    return fristAntwort(await fristen.aendern(anfrage.userId, params.id, body));
  });

  api.post('/fristen/:id/erledigt', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: erledigtDaten });
    return fristAntwort(await fristen.erledigen(anfrage.userId, params.id, body));
  });

  api.delete('/fristen/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await fristen.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
