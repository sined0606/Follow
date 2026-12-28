import { FachFehler } from '@follow/core';
import { MIN_PASSWORT, type BetterAuth } from './betterAuth.ts';
import type { Konto, OffeneEinladung } from './personen.ts';

export interface Verwaltung {
  // Auch für Admins in der App
  kontoAnlegen(email: string, passwort: string): Promise<void>;
  /** Älteste zuerst. */
  konten(): Konto[];
  /** Der Code ist nur hier zu sehen, gespeichert wird sein Hash. */
  einladen(email: string): Promise<{ code: string; gueltigBis: string }>;
  einladungen(): OffeneEinladung[];
  einladungZurueckziehen(id: string): void;

  // Ohne Anmeldung, nur mit gültigem Code
  einladung(code: string): { email: string };
  einladungAnnehmen(code: string, passwort: string): Promise<void>;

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

  async function verlangeFrei(email: string): Promise<void> {
    if (await finde(email)) throw new FachFehler('konflikt', 'Ein Konto mit dieser E-Mail gibt es schon');
  }

  /** Beendet Sitzungen und angefangene Anmeldungen. */
  async function ueberallAbmelden(userId: string): Promise<void> {
    await konten.deleteUserSessions(userId);
    await loesche('verification', 'value', userId);
  }

  async function legeAn(email: string, passwort: string): Promise<void> {
    await ueberallAbmelden(await registriere(email, passwort));
    personen.sichereAdmin();
    personen.loesche('email', email);
  }

  function verlangeEinladung(code: string): string {
    const email = personen.finde(code);
    if (email === null) throw ungueltigeEinladung();
    return email;
  }

  return {
    async kontoAnlegen(email, passwort) {
      const sauber = pruefeEmail(email);
      pruefePasswort(passwort);
      await verlangeFrei(sauber);
      await legeAn(sauber, passwort);
    },

    konten: () => personen.konten(),

    async einladen(email) {
      const sauber = pruefeEmail(email);
      await verlangeFrei(sauber);
      return personen.ladeEin(sauber);
    },

    einladungen: () => personen.offene(),

    einladungZurueckziehen(id) {
      if (!personen.loesche('id', id)) throw new FachFehler('nicht_gefunden', 'Einladung nicht gefunden');
    },

    einladung: (code) => ({ email: verlangeEinladung(code) }),

    async einladungAnnehmen(code, passwort) {
      const email = verlangeEinladung(code);
      pruefePasswort(passwort);
      await verlangeFrei(email);
      // Erst einlösen, dann anlegen: So entsteht auch bei Doppelklick nur ein Konto.
      if (!personen.verbrauche(code)) throw ungueltigeEinladung();
      await legeAn(email, passwort);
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
