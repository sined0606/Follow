import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { liesKonfiguration } from './konfiguration.ts';
import { fuehreKontobefehlAus } from './konto.ts';

/** Fragt zweimal und zeigt die Eingabe nicht an. */
async function fragePasswort(): Promise<string> {
  const stumm = new Writable({
    write(_stueck, _kodierung, fertig) {
      fertig();
    },
  });
  const eingabe = createInterface({
    input: process.stdin,
    output: stumm,
    terminal: process.stdin.isTTY,
  });
  const zeilen = eingabe[Symbol.asyncIterator]();
  const frage = async (text: string): Promise<string> => {
    process.stderr.write(text);
    const zeile = await zeilen.next();
    process.stderr.write('\n');
    if (zeile.done) throw new Error('Abgebrochen');
    return zeile.value;
  };
  try {
    const passwort = await frage('Passwort (mindestens 12 Zeichen): ');
    if ((await frage('Passwort wiederholen: ')) !== passwort) {
      throw new Error('Die Passwörter sind verschieden');
    }
    return passwort;
  } finally {
    eingabe.close();
  }
}

try {
  await fuehreKontobefehlAus(process.argv.slice(2), liesKonfiguration(process.env).login, {
    fragePasswort,
    melde: (text) => {
      console.log(text);
    },
  });
} catch (fehler) {
  console.error(fehler instanceof Error ? fehler.message : fehler);
  process.exitCode = 1;
}
