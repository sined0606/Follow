import type { Ausloesung, Zuordnung } from '../domain/ausloeser.ts';
import { verfuegbarkeit } from '../domain/verfuegbarkeit.ts';
import type { Repositories } from '../ports/speicher.ts';
import type { IdErzeuger } from '../ports/umgebung.ts';
import { tagInBerlin } from '../time/kalender.ts';

/** Zuordnungen, die zum Zeitpunkt der Auslösung galten. Leer bei unbekanntem Signal. */
export async function geltendeZuordnungen(
  r: Repositories,
  userId: string,
  ausloesung: Ausloesung,
): Promise<Zuordnung[]> {
  const verknuepfung = await r.verknuepfungen.finde(userId, ausloesung.quelle, ausloesung.signal);
  if (!verknuepfung) return [];
  const alle = await r.zuordnungen.fuerAusloeser(userId, verknuepfung.ausloeserId);
  return alle.filter(
    (z) =>
      z.gueltigAb <= ausloesung.beginn &&
      (z.gueltigBis === null || ausloesung.beginn < z.gueltigBis),
  );
}

/**
 * Gleicht die Nutzungen einer Auslösung mit dem ab, was nach den Regeln gelten soll.
 * Von Hand korrigierte Nutzungen bleiben unberührt.
 */
export async function werteAus(
  r: Repositories,
  ids: IdErzeuger,
  userId: string,
  ausloesung: Ausloesung,
): Promise<void> {
  const datum = tagInBerlin(ausloesung.beginn);
  const vorhanden = await r.nutzungen.fuerAusloesung(userId, ausloesung.id);
  const soll = new Set<string>();

  for (const zuordnung of await geltendeZuordnungen(r, userId, ausloesung)) {
    const { gegenstandId } = zuordnung;
    const gegenstand = await r.gegenstaende.finde(userId, gegenstandId);
    if (!gegenstand) continue;
    const ausleihen = await r.ausleihen.fuerGegenstand(userId, gegenstandId);
    const vertraege = await r.vertraege.fuerGegenstand(userId, gegenstandId);
    if (verfuegbarkeit(gegenstand, vertraege, ausleihen, datum) !== 'nutzbar') continue;

    soll.add(zuordnung.id);
    if (vorhanden.some((n) => n.zuordnungId === zuordnung.id)) continue;
    await r.nutzungen.speichere(userId, {
      id: ids.neu(),
      userId,
      gegenstandId,
      datum,
      herkunft: 'ausloesung',
      ausloesungId: ausloesung.id,
      zuordnungId: zuordnung.id,
      korrigiert: false,
      entfernt: false,
    });
  }

  for (const nutzung of vorhanden) {
    if (!nutzung.korrigiert && !(nutzung.zuordnungId !== null && soll.has(nutzung.zuordnungId))) {
      await r.nutzungen.loesche(userId, nutzung.id);
    }
  }
}

/** Nach Änderungen an Besitzzeit, Ausleihen oder Verknüpfungen nötig. */
export async function werteAlleAus(r: Repositories, ids: IdErzeuger, userId: string): Promise<void> {
  for (const ausloesung of await r.ausloesungen.liste(userId)) {
    await werteAus(r, ids, userId, ausloesung);
  }
}
