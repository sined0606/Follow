import { FachFehler, type Follow, type Uhr } from '@follow/core';
import { knopfMeldung } from '@follow/manual';
import type { FastifyInstance } from 'fastify';
import { ausloeserAntwort, ausloeserListeAntwort, nutzungAntwort } from '../antworten.ts';
import { ausloeserName, idPfad, klick, pruefe, zuordnung } from '../schemas.ts';

export function ausloeserRouten(api: FastifyInstance, { ausloeser }: Follow, uhr: Uhr): void {
  api.get('/ausloeser', async (anfrage) => {
    pruefe(anfrage, {});
    return (await ausloeser.liste(anfrage.userId)).map(ausloeserListeAntwort);
  });

  api.post('/ausloeser', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: ausloeserName });
    const neu = await ausloeser.anlegen(anfrage.userId, body.name);
    return antwort.code(201).send(ausloeserAntwort(neu));
  });

  api.patch('/ausloeser/:id', async (anfrage) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: ausloeserName });
    return ausloeserAntwort(await ausloeser.umbenennen(anfrage.userId, params.id, body.name));
  });

  api.delete('/ausloeser/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await ausloeser.loeschen(anfrage.userId, params.id);
    return antwort.code(204).send();
  });

  api.put('/ausloeser/:id/gegenstaende', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: zuordnung });
    await ausloeser.zuordnen(anfrage.userId, params.id, body.gegenstandIds);
    return antwort.code(204).send();
  });

  api.post('/ausloeser/:id/ausloesen', async (anfrage, antwort) => {
    const { params, body } = pruefe(anfrage, { params: idPfad, body: klick });
    // Der Kern speichert jede Meldung, deshalb vorher prüfen, ob es den Auslöser gibt.
    const eigene = await ausloeser.liste(anfrage.userId);
    if (!eigene.some((e) => e.ausloeser.id === params.id)) {
      throw new FachFehler('nicht_gefunden', 'Auslöser nicht gefunden');
    }
    const meldung = knopfMeldung(params.id, body.klickId, uhr.jetzt());
    const { ausloesung, nutzungen, neu } = await ausloeser.aufnehmen(anfrage.userId, meldung);
    return antwort
      .code(neu ? 201 : 200)
      .send({ ausloesungId: ausloesung.id, nutzungen: nutzungen.map(nutzungAntwort), neu });
  });

  api.delete('/ausloesungen/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    await ausloeser.rueckgaengig(anfrage.userId, params.id);
    return antwort.code(204).send();
  });
}
