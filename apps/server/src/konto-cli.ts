import { alsBefehl, melde, mitVerdeckterEingabe } from './eingabe.ts';
import { liesKonfiguration } from './konfiguration.ts';
import { fuehreKontobefehlAus } from './konto.ts';

const fragePasswort = () =>
  mitVerdeckterEingabe(async (frage) => {
    const passwort = await frage('Passwort (mindestens 12 Zeichen): ');
    if ((await frage('Passwort wiederholen: ')) !== passwort) {
      throw new Error('Die Passwörter sind verschieden');
    }
    return passwort;
  });

await alsBefehl(() =>
  fuehreKontobefehlAus(process.argv.slice(2), liesKonfiguration(process.env).login, { fragePasswort, melde }),
);
