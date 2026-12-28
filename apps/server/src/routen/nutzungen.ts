import type { EingetrageneNutzung, Follow } from '@follow/core';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { eingetrageneNutzungAntwort, nutzungAntwort } from '../antworten.ts';
import { idPfad, nutzungDaten, pruefe, umbuchung } from '../schemas.ts';

const sendeEingetragen = (antwort: FastifyReply, ergebnis: EingetrageneNutzung) =>
  antwort.code(ergebnis.neu ? 201 : 200).send(eingetrageneNutzungAntwort(ergebnis));

export function nutzungenRouten(api: FastifyInstance, { nutzungen }: Follow): void {
  api.post('/gegenstaende/:id/heute-benutzt', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    return sendeEingetragen(antwort, await nutzungen.heuteBenutzt(anfrage.userId, params.id));
  });

  api.post('/gegenstaende/:id/nutzungen', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: nutzungDaten });
    const ergebnis = await nutzungen.eintragen(anfrage.userId, params.id, body.datum);
    return sendeEingetragen(antwort, ergebnis);
  });

  api.patch('/nutzungen/:id', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: umbuchung });
    return nutzungAntwort(await nutzungen.umbuchen(anfrage.userId, params.id, body.gegenstandId));
  });

  api.delete('/nutzungen/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await nutzungen.entfernen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
