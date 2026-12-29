import type {
  AusloeserMitGegenstaenden,
  Ausleihe,
  Ausloeser,
  Benachrichtigung,
  Dokument,
  EingetrageneNutzung,
  Frist,
  Gegenstand,
  GegenstandDetails,
  GegenstandUebersicht,
  Hinweis,
  Nutzung,
  Verlaufseintrag,
} from '@follow/core';

// Jedes Feld steht einzeln da: userId und rohdaten verlassen den Server nie.

export const gegenstandAntwort = (g: Gegenstand) => ({
  id: g.id,
  name: g.name,
  kategorie: g.kategorie,
  kaufpreisCent: g.kaufpreisCent,
  kaufdatum: g.kaufdatum,
  restwertCent: g.restwertCent,
  status: g.status,
  enddatum: g.enddatum,
  verkaufspreisCent: g.verkaufspreisCent,
  notiz: g.notiz,
});

export const nutzungAntwort = (n: Nutzung) => ({
  id: n.id,
  gegenstandId: n.gegenstandId,
  datum: n.datum,
  herkunft: n.herkunft,
  ausloesungId: n.ausloesungId,
  zuordnungId: n.zuordnungId,
  korrigiert: n.korrigiert,
  entfernt: n.entfernt,
});

export const eingetrageneNutzungAntwort = ({ nutzung, neu }: EingetrageneNutzung) => ({
  nutzung: nutzungAntwort(nutzung),
  neu,
});

export const verlaufAntwort = (e: Verlaufseintrag) => ({
  id: e.id,
  gegenstandId: e.gegenstandId,
  datum: e.datum,
  art: e.art,
  text: e.text,
  betragCent: e.betragCent,
});

export const fristAntwort = (f: Frist) => ({
  id: f.id,
  gegenstandId: f.gegenstandId,
  titel: f.titel,
  art: f.art,
  dauer: f.dauer,
  einheit: f.einheit,
  nutzungen: f.nutzungen,
  zaehltAb: f.zaehltAb,
  zuletztErledigt: f.zuletztErledigt,
  vorwarnTage: f.vorwarnTage,
});

export const hinweisAntwort = (h: Hinweis) => ({
  kennung: h.kennung,
  gegenstandId: h.gegenstandId,
  gegenstandName: h.gegenstandName,
  titel: h.titel,
  art: h.art,
  zustand: h.zustand,
  faelligAm: h.faelligAm,
  nochNutzungen: h.nochNutzungen,
});

export const benachrichtigungAntwort = (b: Benachrichtigung) => ({
  id: b.id,
  gegenstandId: b.gegenstandId,
  gegenstandName: b.gegenstandName,
  titel: b.titel,
  art: b.art,
  zustand: b.zustand,
  faelligAm: b.faelligAm,
  nochNutzungen: b.nochNutzungen,
  entstandenAm: b.entstandenAm,
  gelesen: b.gelesenAm !== null,
});

export const ausleiheAntwort = (a: Ausleihe) => ({
  id: a.id,
  gegenstandId: a.gegenstandId,
  anWen: a.anWen,
  von: a.von,
  zurueckAm: a.zurueckAm,
});

export const dokumentAntwort = (d: Dokument) => ({
  id: d.id,
  gegenstandId: d.gegenstandId,
  dateiname: d.dateiname,
  dateityp: d.dateityp,
  groesse: d.groesse,
  hochgeladenAm: d.hochgeladenAm,
});

export const uebersichtAntwort = (u: GegenstandUebersicht) => ({
  gegenstand: gegenstandAntwort(u.gegenstand),
  kennzahlen: u.kennzahlen,
  verliehenAn: u.verliehenAn,
});

export const detailsAntwort = (d: GegenstandDetails) => ({
  ...uebersichtAntwort(d),
  nutzungen: d.nutzungen.map(nutzungAntwort),
  verlauf: d.verlauf.map(verlaufAntwort),
  fristen: d.fristen.map(({ frist, stand }) => ({ frist: fristAntwort(frist), stand })),
  ausleihen: d.ausleihen.map(ausleiheAntwort),
  dokumente: d.dokumente.map(dokumentAntwort),
});

export const ausloeserAntwort = (a: Ausloeser) => ({
  id: a.id,
  name: a.name,
  archiviert: a.archiviert,
});

export const ausloeserListeAntwort = (a: AusloeserMitGegenstaenden) => ({
  ausloeser: ausloeserAntwort(a.ausloeser),
  gegenstandIds: a.gegenstandIds,
});
