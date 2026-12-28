import { FachFehler } from '../domain/fehler.ts';
import { verfuegbarkeit } from '../domain/verfuegbarkeit.ts';
import type { Repositories } from '../ports/speicher.ts';
import type { Uhr } from '../ports/umgebung.ts';
import { tagInBerlin, type Kalendertag } from '../time/kalender.ts';

export const heuteInBerlin = (uhr: Uhr): Kalendertag => tagInBerlin(uhr.jetzt());

export async function gefunden<T>(suche: Promise<T | null>, was: string): Promise<T> {
  const treffer = await suche;
  if (treffer === null) throw new FachFehler('nicht_gefunden', `${was} nicht gefunden`);
  return treffer;
}

/** Wirft, wenn der Gegenstand fehlt oder an dem Tag nicht benutzt werden konnte. */
export async function verlangeNutzbar(
  r: Repositories,
  userId: string,
  gegenstandId: string,
  tag: Kalendertag,
): Promise<void> {
  const gegenstand = await gefunden(r.gegenstaende.finde(userId, gegenstandId), 'Gegenstand');
  const ausleihen = await r.ausleihen.fuerGegenstand(userId, gegenstandId);
  switch (verfuegbarkeit(gegenstand, ausleihen, tag)) {
    case 'nicht_in_besitz':
      throw new FachFehler('ungueltig', 'Gegenstand war an diesem Tag nicht in Besitz');
    case 'verliehen':
      throw new FachFehler('konflikt', 'Gegenstand war an diesem Tag verliehen');
    case 'nutzbar':
  }
}
