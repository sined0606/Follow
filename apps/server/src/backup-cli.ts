import { fuehreBackupbefehlAus } from './backup.ts';
import { alsBefehl, melde, mitVerdeckterEingabe } from './eingabe.ts';
import { liesKonfiguration } from './konfiguration.ts';

await alsBefehl(() =>
  fuehreBackupbefehlAus(process.argv.slice(2), () => liesKonfiguration(process.env), {
    frage: (text) => mitVerdeckterEingabe((frage) => frage(text)),
    melde,
  }),
);
