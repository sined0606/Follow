import { MIN_PASSWORT, type BetterAuth } from './betterAuth.ts';

/** Nur für Befehle auf dem Server, nie über HTTP. */
export interface Verwaltung {
  kontoAnlegen(email: string, passwort: string): Promise<void>;
  passwortSetzen(email: string, passwort: string): Promise<void>;
  zweitenFaktorZuruecksetzen(email: string): Promise<void>;
}

function pruefePasswort(passwort: string): void {
  if (passwort.length < MIN_PASSWORT) {
    throw new Error(`Passwort braucht mindestens ${String(MIN_PASSWORT)} Zeichen`);
  }
  if (passwort.length > 128) throw new Error('Passwort darf höchstens 128 Zeichen haben');
}

export function verwaltung({ konten, hashe, registriere, loesche }: BetterAuth): Verwaltung {
  const finde = async (email: string) =>
    (await konten.findUserByEmail(email.trim().toLowerCase()))?.user ?? null;

  async function verlange(email: string): Promise<string> {
    const nutzer = await finde(email);
    if (!nutzer) throw new Error(`Kein Konto mit der E-Mail ${email}`);
    return nutzer.id;
  }

  /** Beendet Sitzungen und angefangene Anmeldungen. */
  async function ueberallAbmelden(userId: string): Promise<void> {
    await konten.deleteUserSessions(userId);
    await loesche('verification', 'value', userId);
  }

  return {
    async kontoAnlegen(email, passwort) {
      const sauber = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sauber)) throw new Error('Keine gültige E-Mail');
      pruefePasswort(passwort);
      if (await finde(sauber)) throw new Error('Ein Konto mit dieser E-Mail gibt es schon');
      await ueberallAbmelden(await registriere(sauber, passwort));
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
  };
}
