// Aufbau der API-Antworten. Die Web-App kennt den Kern nicht, nur die API.

export const STATUS = ['aktiv', 'verkauft', 'ausgemustert', 'kaputt', 'verloren', 'verschenkt'] as const;
export type Status = (typeof STATUS)[number];

export interface GegenstandDaten {
  name: string;
  kategorie: string;
  kaufpreisCent: number;
  kaufdatum: string;
  restwertCent: number | null;
  status: Status;
  enddatum: string | null;
  verkaufspreisCent: number | null;
  notiz: string;
}
export interface Gegenstand extends GegenstandDaten {
  id: string;
}
export interface Anteil {
  cent: number;
  tage: number;
}
export interface Kosten {
  gesamtCent: number;
  proBesitztag: Anteil | null;
  proNutzungstag: Anteil | null;
}
export type Laufzeiteinheit = 'monate' | 'jahre';
export interface VertragDaten {
  von: string;
  dauer: number;
  einheit: Laufzeiteinheit;
  zahlDauer: number;
  zahlEinheit: Laufzeiteinheit;
  /** Je Zahlung */
  betragCent: number;
  automatisch: boolean;
  fristDauer: number | null;
  fristEinheit: Einheit | null;
  /** null erinnert nicht */
  vorwarnTage: number | null;
}
export interface Vertrag extends VertragDaten {
  id: string;
  /** null, solange er sich automatisch verlängert */
  bis: string | null;
}
export interface VertragStand {
  laeuftBis: string;
  verlaengertSich: boolean;
  gekuendigt: boolean;
  abgelaufen: boolean;
  kuendigenBis: string | null;
  kuendbarZum: string | null;
}
export interface PreisDaten {
  ab: string;
  betragCent: number;
  /** Nur für die Zahlung, die an „ab“ beginnt */
  einmalig: boolean;
}
export interface Preis extends PreisDaten {
  id: string;
}
export interface Zahlung {
  von: string;
  bis: string;
  betragCent: number;
}
export interface Uebersicht {
  gegenstand: Gegenstand;
  kennzahlen: { besitztage: number; nutzungstage: number; einfach: Kosten; echt: Kosten };
  verliehenAn: string | null;
  /** null bei Einmaligem */
  vertrag: VertragStand | null;
}
/** Weder verkauft, kaputt usw. noch abgelaufen */
export const istDa = ({ gegenstand, vertrag }: Uebersicht): boolean =>
  gegenstand.status === 'aktiv' && !vertrag?.abgelaufen;
export interface Nutzung {
  id: string;
  gegenstandId: string;
  datum: string;
  herkunft: 'ausloesung' | 'hand';
}
export const VERLAUFSARTEN = { reparatur: 'Reparatur', pflege: 'Pflege', zubehoer: 'Zubehör', sonstiges: 'Sonstiges' };
export interface VerlaufDaten {
  datum: string;
  art: keyof typeof VERLAUFSARTEN;
  text: string;
  betragCent: number | null;
}
export interface Verlaufseintrag extends VerlaufDaten {
  id: string;
}
/** Einzahl, Mehrzahl und Wiederholung */
export const EINHEITEN = {
  tage: ['Tag', 'Tage', 'jeden Tag'],
  monate: ['Monat', 'Monate', 'jeden Monat'],
  jahre: ['Jahr', 'Jahre', 'jedes Jahr'],
} as const;
export type Einheit = keyof typeof EINHEITEN;
export interface FristDaten {
  titel: string;
  art: 'alter' | 'wartung';
  dauer: number | null;
  einheit: Einheit | null;
  nutzungen: number | null;
  zaehltAb: string;
  zuletztErledigt: string | null;
  vorwarnTage: number;
}
export interface Frist extends FristDaten {
  id: string;
}
export interface FristMitStand {
  frist: Frist;
  /** null bei Gegenständen, die nicht mehr da sind */
  stand: { zustand: 'ok' | 'bald' | 'faellig'; faelligAm: string | null; nutzungen: number } | null;
}
export interface Hinweis {
  kennung: string;
  gegenstandId: string;
  gegenstandName: string;
  titel: string;
  art: Frist['art'] | 'kuendigen' | 'ablauf';
  zustand: 'bald' | 'faellig';
  faelligAm: string | null;
  nochNutzungen: number | null;
}
export interface Benachrichtigung extends Omit<Hinweis, 'kennung' | 'gegenstandId'> {
  id: string;
  /** null, wenn es den Gegenstand nicht mehr gibt */
  gegenstandId: string | null;
  entstandenAm: string;
  gelesen: boolean;
}
export interface Ausleihe {
  id: string;
  anWen: string;
  von: string;
  zurueckAm: string | null;
}
export interface Dokument {
  id: string;
  dateiname: string;
  groesse: number;
  hochgeladenAm: string;
}
export interface Details extends Uebersicht {
  /** Alles Neueste zuerst */
  vertraege: Vertrag[];
  preise: Preis[];
  zahlungen: Zahlung[];
  naechsteZahlung: Zahlung | null;
  nutzungen: Nutzung[];
  verlauf: Verlaufseintrag[];
  fristen: FristMitStand[];
  ausleihen: Ausleihe[];
  dokumente: Dokument[];
}
export interface AusloeserEintrag {
  ausloeser: { id: string; name: string };
  gegenstandIds: string[];
}
export interface Anmeldestand {
  angemeldet: boolean;
  eingerichtet: boolean;
  admin: boolean;
  name: string | null;
  email: string | null;
  sso: { name: string } | null;
}
export interface Geraet {
  id: string;
  browser: string;
  ip: string;
  zuletztAktiv: string;
  aktuell: boolean;
}
export interface PersonenListe {
  konten: { id: string; name: string; email: string; admin: boolean; eingerichtet: boolean; angelegtAm: string }[];
  einladungen: { id: string; gueltigBis: string }[];
}
export interface NeuesKonto {
  name: string;
  email: string;
  passwort: string;
}
export interface Einrichtung {
  totpAdresse: string;
  backupCodes: string[];
}

export class ApiFehler extends Error {
  readonly status: number;

  constructor(status: number, nachricht: string) {
    super(nachricht);
    this.status = status;
  }
}

let abgemeldet = (): void => undefined;
/** Wird gerufen, wenn der Server die Sitzung nicht mehr kennt. */
export function beiAbmeldung(tuWas: () => void): void {
  abgemeldet = tuWas;
}

type Methode = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function rufe(methode: Methode, pfad: string, inhalt?: object): Promise<unknown> {
  const datei = inhalt instanceof Blob;
  let antwort: Response;
  try {
    antwort = await fetch(`/api${pfad}`, {
      method: methode,
      cache: 'no-store',
      ...(inhalt === undefined
        ? {}
        : {
            headers: { 'content-type': datei ? 'application/octet-stream' : 'application/json' },
            body: datei ? inhalt : JSON.stringify(inhalt),
          }),
    });
  } catch {
    throw new ApiFehler(0, 'Keine Verbindung zum Server');
  }
  if (antwort.status === 204) return undefined;
  const daten = (await antwort.json().catch(() => null)) as { fehler?: string } | null;
  if (antwort.ok) return daten;
  if (antwort.status === 401 && !pfad.startsWith('/anmeldung')) abgemeldet();
  throw new ApiFehler(antwort.status, daten?.fehler ?? 'Server antwortet nicht richtig');
}

const id = encodeURIComponent;
const g = (gegenstandId: string) => `/gegenstaende/${id(gegenstandId)}`;

export const api = {
  stand: () => rufe('GET', '/anmeldung') as Promise<Anmeldestand>,
  anmelden: (email: string, passwort: string) =>
    rufe('POST', '/anmeldung', { email, passwort }) as Promise<{ naechsterSchritt: 'code' | 'einrichten' }>,
  code: (art: 'totp' | 'backup', code: string) => rufe('POST', '/anmeldung/code', { art, code }),
  einrichten: (passwort: string) => rufe('POST', '/zweiter-faktor', { passwort }) as Promise<Einrichtung>,
  abmelden: () => rufe('POST', '/abmeldung'),
  backupCodes: (passwort: string) =>
    rufe('POST', '/backup-codes', { passwort }) as Promise<{ backupCodes: string[] }>,
  umbenennen: (name: string) => rufe('PUT', '/konto/name', { name }),
  geraete: () => rufe('GET', '/geraete') as Promise<Geraet[]>,
  geraetAbmelden: (geraetId: string) => rufe('DELETE', `/geraete/${id(geraetId)}`),

  einladung: (code: string) => rufe('POST', '/einladung', { code }),
  einladungAnnehmen: (code: string, neu: NeuesKonto) => rufe('POST', '/einladung/annehmen', { code, ...neu }),

  personen: () => rufe('GET', '/personen') as Promise<PersonenListe>,
  kontoAnlegen: (neu: NeuesKonto) => rufe('POST', '/personen', neu),
  einladen: () => rufe('POST', '/personen/einladungen') as Promise<{ code: string }>,
  einladungZurueckziehen: (eId: string) => rufe('DELETE', `/personen/einladungen/${id(eId)}`),

  uebersicht: () => rufe('GET', '/gegenstaende') as Promise<Uebersicht[]>,
  details: (gId: string) => rufe('GET', g(gId)) as Promise<Details>,
  anlegen: (daten: GegenstandDaten) => rufe('POST', '/gegenstaende', daten) as Promise<Gegenstand>,
  aendern: (gId: string, daten: GegenstandDaten) => rufe('PUT', g(gId), daten) as Promise<Gegenstand>,
  loeschen: (gId: string) => rufe('DELETE', g(gId)),

  wiederkehrendAnlegen: (daten: Pick<GegenstandDaten, 'name' | 'kategorie' | 'notiz'> & { vertrag: VertragDaten }) =>
    rufe('POST', '/vertraege', daten) as Promise<Gegenstand>,
  verlaengern: (gId: string, daten: VertragDaten) => rufe('POST', `${g(gId)}/vertraege`, daten),
  vertragAendern: (vId: string, daten: VertragDaten) => rufe('PUT', `/vertraege/${id(vId)}`, daten),
  vertragLoeschen: (vId: string) => rufe('DELETE', `/vertraege/${id(vId)}`),
  kuendigen: (vId: string, zum: string) => rufe('POST', `/vertraege/${id(vId)}/kuendigung`, { zum }),
  kuendigungZuruecknehmen: (vId: string) => rufe('DELETE', `/vertraege/${id(vId)}/kuendigung`),
  preisSetzen: (gId: string, daten: PreisDaten) => rufe('POST', `${g(gId)}/preise`, daten),
  preisLoeschen: (pId: string) => rufe('DELETE', `/preise/${id(pId)}`),

  heuteBenutzt: (gId: string) => rufe('POST', `${g(gId)}/heute-benutzt`),
  nachtragen: (gId: string, datum: string) => rufe('POST', `${g(gId)}/nutzungen`, { datum }),
  umbuchen: (nId: string, gegenstandId: string) => rufe('PATCH', `/nutzungen/${id(nId)}`, { gegenstandId }),
  nutzungEntfernen: (nId: string) => rufe('DELETE', `/nutzungen/${id(nId)}`),

  verlaufAnlegen: (gId: string, daten: VerlaufDaten) => rufe('POST', `${g(gId)}/verlauf`, daten),
  verlaufAendern: (vId: string, daten: VerlaufDaten) => rufe('PUT', `/verlauf/${id(vId)}`, daten),
  verlaufLoeschen: (vId: string) => rufe('DELETE', `/verlauf/${id(vId)}`),

  hinweise: () => rufe('GET', '/hinweise') as Promise<Hinweis[]>,
  fristAnlegen: (gId: string, daten: FristDaten) => rufe('POST', `${g(gId)}/fristen`, daten),
  fristAendern: (fId: string, daten: FristDaten) => rufe('PUT', `/fristen/${id(fId)}`, daten),
  fristErledigen: (fId: string, datum: string, betragCent: number | null) =>
    rufe('POST', `/fristen/${id(fId)}/erledigt`, { datum, betragCent }),
  fristLoeschen: (fId: string) => rufe('DELETE', `/fristen/${id(fId)}`),

  benachrichtigungen: () => rufe('GET', '/benachrichtigungen') as Promise<Benachrichtigung[]>,
  alsGelesen: (ids: string[]) => rufe('POST', '/benachrichtigungen/gelesen', { ids }),

  verleihen: (gId: string, anWen: string, von: string) => rufe('POST', `${g(gId)}/ausleihen`, { anWen, von }),
  zurueck: (lId: string, zurueckAm: string) => rufe('POST', `/ausleihen/${id(lId)}/zurueck`, { zurueckAm }),
  ausleiheLoeschen: (lId: string) => rufe('DELETE', `/ausleihen/${id(lId)}`),

  hochladen: (gId: string, datei: File) => rufe('POST', `${g(gId)}/dokumente?dateiname=${id(datei.name)}`, datei),
  dokumentLoeschen: (dId: string) => rufe('DELETE', `/dokumente/${id(dId)}`),
  dokumentAdresse: (dId: string) => `/api/dokumente/${id(dId)}`,

  ausloeser: () => rufe('GET', '/ausloeser') as Promise<AusloeserEintrag[]>,
  ausloeserAnlegen: (name: string) => rufe('POST', '/ausloeser', { name }) as Promise<{ id: string }>,
  ausloeserUmbenennen: (aId: string, name: string) => rufe('PATCH', `/ausloeser/${id(aId)}`, { name }),
  ausloeserLoeschen: (aId: string) => rufe('DELETE', `/ausloeser/${id(aId)}`),
  zuordnen: (aId: string, gegenstandIds: string[]) =>
    rufe('PUT', `/ausloeser/${id(aId)}/gegenstaende`, { gegenstandIds }),
  ausloesen: (aId: string, klickId: string) =>
    rufe('POST', `/ausloeser/${id(aId)}/ausloesen`, { klickId }) as Promise<{
      ausloesungId: string;
      nutzungen: Nutzung[];
    }>,
  ausloesungZurueck: (aId: string) => rufe('DELETE', `/ausloesungen/${id(aId)}`),
};
