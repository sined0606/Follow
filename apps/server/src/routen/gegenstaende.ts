import type { Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { detailsAntwort, gegenstandAntwort, uebersichtAntwort } from '../antworten.ts';
import { gegenstandDaten, idPfad, pruefe } from '../schemas.ts';

export function gegenstaendeRouten(api: FastifyInstance, { gegenstaende }: Follow): void {
  api.get('/gegenstaende', async (anfrage) => {
    pruefe(anfrage, {});
    return (await gegenstaende.uebersicht(anfrage.userId)).map(uebersichtAntwort);
  });

  api.post('/gegenstaende', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: gegenstandDaten });
    const neu = await gegenstaende.anlegen(anfrage.userId, body);
    return antwort.code(201).send(gegenstandAntwort(neu));
  });

  api.get('/gegenstaende/:id', async (anfrage) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    return detailsAntwort(await gegenstaende.details(anfrage.userId, params.id));
  });

  api.put('/gegenstaende/:id', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: gegenstandDaten });
    return gegenstandAntwort(await gegenstaende.aendern(anfrage.userId, params.id, body));
  });

  api.delete('/gegenstaende/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await gegenstaende.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
