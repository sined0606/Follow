import type { Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { verlaufAntwort } from '../antworten.ts';
import { idPfad, pruefe, verlaufDaten } from '../schemas.ts';

export function verlaufRouten(api: FastifyInstance, { verlauf }: Follow): void {
  api.post('/gegenstaende/:id/verlauf', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: verlaufDaten });
    const neu = await verlauf.anlegen(anfrage.userId, params.id, body);
    return antwort.code(201).send(verlaufAntwort(neu));
  });

  api.put('/verlauf/:id', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: verlaufDaten });
    return verlaufAntwort(await verlauf.aendern(anfrage.userId, params.id, body));
  });

  api.delete('/verlauf/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await verlauf.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
