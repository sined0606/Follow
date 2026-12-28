import { FachFehler } from '@follow/core';
import { MIN_PASSWORT, type BetterAuth } from './betterAuth.ts';
import type { Konto, OffeneEinladung } from './personen.ts';

export interface NeuesKonto {
  readonly name: string;
  readonly email: string;
  readonly passwort: string;
}

export interface Verwaltung {
  // Auch für Admins in der App
  kontoAnlegen(neu: NeuesKonto): Promise<void>;
  /** Älteste zuerst. */
  konten(): Konto[];
  /** Der Code ist nur hier zu sehen, gespeichert wird sein Hash. */
  einladen(): { code: string; gueltigBis: string };
  einladungen(): OffeneEinladung[];
  einladungZurueckziehen(id: string): void;

  // Ohne Anmeldung, nur mit gültigem Code
  pruefeEinladung(code: string): void;
  einladungAnnehmen(code: string, neu: NeuesKonto): Promise<void>;

  // Für das eigene Konto
  umbenennen(userId: string, name: string): Promise<void>;

  // Nur für Befehle auf dem Server, nie über HTTP
  passwortSetzen(email: string, passwort: string): Promise<void>;
  zweitenFaktorZuruecksetzen(email: string): Promise<void>;
  adminSetzen(email: string, admin: boolean): void;
}

function pruefePasswort(passwort: string): void {
  if (passwort.length < MIN_PASSWORT) {
    throw new FachFehler('ungueltig', `Passwort braucht mindestens ${String(MIN_PASSWORT)} Zeichen`);
  }
  if (passwort.length > 128) {
    throw new FachFehler('ungueltig', 'Passwort darf höchstens 128 Zeichen haben');
  }
}

const bereinige = (email: string) => email.trim().toLowerCase();

function pruefeEmail(email: string): string {
  const sauber = bereinige(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sauber)) throw new FachFehler('ungueltig', 'Keine gültige E-Mail');
  return sauber;
}

const MAX_NAME = 80;

function pruefeName(name: string): string {
  const sauber = name.trim();
  if (sauber === '') throw new FachFehler('ungueltig', 'Name fehlt');
  if (sauber.length > MAX_NAME) {
    throw new FachFehler('ungueltig', `Name darf höchstens ${String(MAX_NAME)} Zeichen haben`);
  }
  return sauber;
}

const ungueltigeEinladung = () =>
  new FachFehler('nicht_gefunden', 'Einladung ist ungültig oder abgelaufen');

export function verwaltung({ konten, hashe, registriere, loesche, personen }: BetterAuth): Verwaltung {
  const finde = async (email: string) => (await konten.findUserByEmail(bereinige(email)))?.user ?? null;

  const keinKonto = (email: string) => new FachFehler('nicht_gefunden', `Kein Konto mit der E-Mail ${email}`);

  async function verlange(email: string): Promise<string> {
    const nutzer = await finde(email);
    if (!nutzer) throw keinKonto(email);
    return nutzer.id;
  }

  async function pruefeNeues({ name, email, passwort }: NeuesKonto): Promise<NeuesKonto> {
    const sauber = { name: pruefeName(name), email: pruefeEmail(email), passwort };
    pruefePasswort(passwort);
    if (await finde(sauber.email)) {
      throw new FachFehler('konflikt', 'Ein Konto mit dieser E-Mail gibt es schon');
    }
    return sauber;
  }

  /** Beendet Sitzungen und angefangene Anmeldungen. */
  async function ueberallAbmelden(userId: string): Promise<void> {
    await konten.deleteUserSessions(userId);
    await loesche('verification', 'value', userId);
  }

  async function legeAn(neu: NeuesKonto): Promise<void> {
    await ueberallAbmelden(await registriere(neu));
    personen.sichereAdmin();
  }

  function pruefeEinladung(code: string): void {
    if (!personen.gilt(code)) throw ungueltigeEinladung();
  }

  return {
    async kontoAnlegen(neu) {
      await legeAn(await pruefeNeues(neu));
    },

    konten: () => personen.konten(),

    einladen: () => personen.ladeEin(),

    einladungen: () => personen.offene(),

    einladungZurueckziehen(id) {
      if (!personen.loesche(id)) throw new FachFehler('nicht_gefunden', 'Einladung nicht gefunden');
    },

    pruefeEinladung,

    async einladungAnnehmen(code, neu) {
      pruefeEinladung(code);
      const sauber = await pruefeNeues(neu);
      // Erst einlösen, dann anlegen: So entsteht auch bei Doppelklick nur ein Konto.
      if (!personen.verbrauche(code)) throw ungueltigeEinladung();
      await legeAn(sauber);
    },

    async umbenennen(userId, name) {
      await konten.updateUser(userId, { name: pruefeName(name) });
    },

    async passwortSetzen(email, passwort) {
      pruefePasswort(passwort);
      const userId = await verlange(email);
      await konten.updatePassword(userId, await hashe(passwort));
      await ueberallAbmelden(userId);
    },

    async zweitenFaktorZuruecksetzen(email) {
      const userId = await verlange(email);
      await loesche('twoFactor', 'userId', userId);
      await konten.updateUser(userId, { twoFactorEnabled: false });
      await ueberallAbmelden(userId);
    },

    adminSetzen(email, admin) {
      const konto = personen.konten().find((k) => k.email === bereinige(email));
      if (!konto) throw keinKonto(email);
      if (!personen.setzeAdmin(konto.id, admin)) {
        throw new FachFehler('konflikt', 'Das ist der letzte Admin');
      }
    },
  };
}
