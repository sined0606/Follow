import type { Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { gegenstandAntwort, preisAntwort, vertragAntwort } from '../antworten.ts';
import { idPfad, kuendigung, preisDaten, pruefe, vertragDaten, wiederkehrendDaten } from '../schemas.ts';

export function vertraegeRouten(api: FastifyInstance, { vertraege }: Follow): void {
  /** Legt den wiederkehrenden Gegenstand mit seinem ersten Vertrag an. */
  api.post('/vertraege', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: wiederkehrendDaten });
    const { vertrag, ...info } = body;
    const neu = await vertraege.anlegen(anfrage.userId, info, vertrag);
    return antwort.code(201).send(gegenstandAntwort(neu));
  });

  api.post('/gegenstaende/:id/vertraege', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: vertragDaten });
    const neu = await vertraege.verlaengern(anfrage.userId, params.id, body);
    return antwort.code(201).send(vertragAntwort(neu));
  });

  api.put('/vertraege/:id', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: vertragDaten });
    return vertragAntwort(await vertraege.aendern(anfrage.userId, params.id, body));
  });

  api.delete('/vertraege/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await vertraege.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });

  api.post('/vertraege/:id/kuendigung', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: kuendigung });
    return vertragAntwort(await vertraege.kuendigen(anfrage.userId, params.id, body.zum));
  });

  api.delete('/vertraege/:id/kuendigung', async (anfrage) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    return vertragAntwort(await vertraege.kuendigungZuruecknehmen(anfrage.userId, params.id));
  });

  api.post('/gegenstaende/:id/preise', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: preisDaten });
    const preis = await vertraege.preisSetzen(anfrage.userId, params.id, body);
    return antwort.code(201).send(preisAntwort(preis));
  });

  api.delete('/preise/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await vertraege.preisLoeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
