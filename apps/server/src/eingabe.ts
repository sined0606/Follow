import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/** Im Image heißt der Aufruf „follow“, sonst „pnpm“. */
export const AUFRUF = process.env.FOLLOW_AUFRUF ?? 'pnpm';

/** Stellt Fragen im Terminal und zeigt die Eingabe nicht an. */
export async function mitVerdeckterEingabe<T>(
  tuWas: (frage: (text: string) => Promise<string>) => Promise<T>,
): Promise<T> {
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
  try {
    return await tuWas(async (text) => {
      process.stderr.write(text);
      const zeile = await zeilen.next();
      process.stderr.write('\n');
      if (zeile.done) throw new Error('Abgebrochen');
      return zeile.value;
    });
  } finally {
    eingabe.close();
  }
}

/** Zeigt bei einem Fehler nur die Meldung, nicht den ganzen Aufrufweg. */
export async function alsBefehl(tuWas: () => Promise<void>): Promise<void> {
  try {
    await tuWas();
  } catch (fehler) {
    console.error(fehler instanceof Error ? fehler.message : fehler);
    process.exitCode = 1;
  }
}

export const melde = (text: string): void => {
  console.log(text);
};
