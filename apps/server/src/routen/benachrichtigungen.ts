import type { Follow } from '@follow/core';
import type { FastifyInstance } from 'fastify';
import { benachrichtigungAntwort } from '../antworten.ts';
import { gelesenDaten, pruefe } from '../schemas.ts';

export function benachrichtigungenRouten(api: FastifyInstance, { benachrichtigungen }: Follow): void {
  api.get('/benachrichtigungen', async (anfrage) => {
    pruefe(anfrage, {});
    return (await benachrichtigungen.liste(anfrage.userId)).map(benachrichtigungAntwort);
  });

  api.post('/benachrichtigungen/gelesen', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: gelesenDaten });
    await benachrichtigungen.alsGelesen(anfrage.userId, body.ids);
    return antwort.code(204).send();
  });
}
