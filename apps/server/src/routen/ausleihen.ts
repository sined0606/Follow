import type { Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { ausleiheAntwort } from '../antworten.ts';
import { ausleiheDaten, idPfad, pruefe, rueckgabe } from '../schemas.ts';

export function ausleihenRouten(api: FastifyInstance, { ausleihen }: Follow): void {
  api.post('/gegenstaende/:id/ausleihen', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: ausleiheDaten });
    const neu = await ausleihen.verleihen(anfrage.userId, params.id, body.anWen, body.von);
    return antwort.code(201).send(ausleiheAntwort(neu));
  });

  api.post('/ausleihen/:id/zurueck', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: rueckgabe });
    const beendet = await ausleihen.zurueckbekommen(anfrage.userId, params.id, body.zurueckAm);
    return ausleiheAntwort(beendet);
  });

  api.delete('/ausleihen/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await ausleihen.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
