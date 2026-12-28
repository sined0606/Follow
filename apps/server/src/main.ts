import { liesKonfiguration } from './konfiguration.ts';
import { starte } from './start.ts';

const server = await starte(liesKonfiguration(process.env), true);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void server.stoppe();
  });
}
