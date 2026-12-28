import { IP_KOPF, oeffneBetterAuth, type LoginEinstellungen } from './betterAuth.ts';
import type { Konto, OffeneEinladung } from './personen.ts';
import { verwaltung, type Verwaltung } from './verwaltung.ts';

export type { Konto, LoginEinstellungen, OffeneEinladung, Verwaltung };

/** Was der Server über den Absender einer Anfrage weiß. */
export interface Absender {
  readonly cookie: string;
  readonly ip: string;
  readonly browser: string;
}

export type Ergebnis = 'angemeldet' | 'zweiter_faktor' | 'abgelehnt' | 'gebremst';

export interface LoginAntwort {
  readonly ergebnis: Ergebnis;
  /** Fertige Set-Cookie-Zeilen für den Browser. */
  readonly cookies: readonly string[];
}

export interface BackupCodes extends LoginAntwort {
  /** Leer, wenn abgelehnt. */
  readonly backupCodes: readonly string[];
}

export interface Einrichtung extends BackupCodes {
  /** otpauth-Adresse für die Authenticator-App. Leer, wenn abgelehnt. */
  readonly totpAdresse: string;
}

export interface Sitzung {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  /** false: Es fehlt noch der zweite Faktor, nur die Einrichtung ist erlaubt. */
  readonly eingerichtet: boolean;
  readonly admin: boolean;
  readonly cookies: readonly string[];
}

export interface Geraet {
  readonly id: string;
  readonly browser: string;
  readonly ip: string;
  readonly angemeldetAm: string;
  readonly zuletztAktiv: string;
  readonly aktuell: boolean;
}

/**
 * SSO ist nur vorbereitet. Regeln für den Einbau: nie automatisch über die E-Mail
 * verknüpfen, nie neue Konten anlegen, verknüpfen nur mit bestehender Sitzung.
 */
export interface SsoAnbieter {
  readonly name: string;
  starteAnmeldung(absender: Absender): Promise<{ weiterleitung: string; cookies: readonly string[] }>;
  verknuepfe(absender: Absender): Promise<{ weiterleitung: string; cookies: readonly string[] }>;
}

export interface Login {
  /** null, solange kein Anbieter eingestellt ist. */
  readonly sso: SsoAnbieter | null;
  readonly verwaltung: Verwaltung;
  sitzung(absender: Absender): Promise<Sitzung | null>;
  anmelden(absender: Absender, email: string, passwort: string): Promise<LoginAntwort>;
  /** Zweiter Schritt der Anmeldung und Abschluss der Einrichtung. */
  bestaetigen(absender: Absender, art: 'totp' | 'backup', code: string): Promise<LoginAntwort>;
  einrichten(absender: Absender, passwort: string): Promise<Einrichtung>;
  neueBackupCodes(absender: Absender, passwort: string): Promise<BackupCodes>;
  abmelden(absender: Absender): Promise<readonly string[]>;
  geraete(absender: Absender): Promise<Geraet[]>;
  /** false, wenn es das Gerät für diese Person nicht gibt. */
  geraetAbmelden(absender: Absender, id: string): Promise<boolean>;
  schliesse(): Promise<void>;
}

const koepfe = ({ cookie, ip, browser }: Absender) =>
  new Headers({ cookie, [IP_KOPF]: ip, 'user-agent': browser });

/** Cookie-Kopf, wie ihn der Browser nach dieser Antwort senden würde. */
function mitNeuenCookies(absender: Absender, cookies: readonly string[]): Absender {
  const paare = new Map(
    [...absender.cookie.split('; '), ...cookies.map((c) => c.split(';', 1)[0] ?? '')]
      .filter((paar) => paar.includes('='))
      .map((paar) => [paar.slice(0, paar.indexOf('=')), paar] as const),
  );
  return { ...absender, cookie: [...paare.values()].join('; ') };
}

const alsText = (wert: unknown): string => (typeof wert === 'string' ? wert : '');
const alsTexte = (wert: unknown): string[] => (Array.isArray(wert) ? wert.map(alsText) : []);

export async function oeffneLogin(einstellungen: LoginEinstellungen): Promise<Login> {
  const betterAuth = await oeffneBetterAuth(einstellungen);
  const { konten } = betterAuth;

  /** Geht über den HTTP-Eingang von Better Auth, weil nur dort die Bremse greift. */
  async function rufe(absender: Absender, pfad: string, body: Record<string, string>) {
    const kopf = koepfe(absender);
    kopf.set('content-type', 'application/json');
    kopf.set('origin', new URL(einstellungen.adresse).origin);
    const antwort = await betterAuth.handler(
      new Request(new URL(`/api/auth${pfad}`, einstellungen.adresse), {
        method: 'POST',
        headers: kopf,
        body: JSON.stringify(body),
      }),
    );
    if (antwort.status >= 500) throw new Error(`Better Auth meldet ${String(antwort.status)} bei ${pfad}`);
    const daten: unknown = await antwort.json().catch(() => null);
    const ergebnis: Ergebnis = antwort.ok
      ? 'angemeldet'
      : antwort.status === 429
        ? 'gebremst'
        : 'abgelehnt';
    return {
      ergebnis,
      cookies: antwort.headers.getSetCookie(),
      // Enthält auch Sitzungs-Tokens und darf deshalb nie ungefiltert nach außen.
      daten: (typeof daten === 'object' && daten !== null ? daten : {}) as Record<string, unknown>,
    };
  }

  async function sitzung(absender: Absender): Promise<Sitzung | null> {
    const s = await betterAuth.liesSitzung(koepfe(absender));
    if (!s) return null;
    const { sitzungId: id, userId, name, email, zweiterFaktor: eingerichtet, admin, cookies } = s;
    return { id, userId, name, email, eingerichtet, admin, cookies };
  }

  const offeneSitzungen = (userId: string) =>
    konten.listSessions(userId, { onlyActiveSessions: true });

  return {
    sso: null,
    verwaltung: verwaltung(betterAuth),
    sitzung,

    async anmelden(absender, email, passwort) {
      const { ergebnis, cookies, daten } = await rufe(absender, '/sign-in/email', {
        email,
        password: passwort,
      });
      if (ergebnis !== 'angemeldet') return { ergebnis, cookies: [] };
      return { ergebnis: daten.twoFactorRedirect === true ? 'zweiter_faktor' : ergebnis, cookies };
    },

    async bestaetigen(absender, art, code) {
      const vorher = await sitzung(absender);
      const pfad = art === 'totp' ? '/two-factor/verify-totp' : '/two-factor/verify-backup-code';
      const { ergebnis, cookies } = await rufe(absender, pfad, { code });

      if (ergebnis === 'angemeldet' && vorher && !vorher.eingerichtet) {
        // Ältere Sitzungen kannten nur das Passwort und würden sonst mit freigeschaltet.
        const jetzt = await sitzung(mitNeuenCookies(absender, cookies));
        for (const andere of await offeneSitzungen(vorher.userId)) {
          if (andere.id !== jetzt?.id) await konten.deleteSession(andere.token);
        }
      }
      return { ergebnis, cookies };
    },

    async einrichten(absender, passwort) {
      const { ergebnis, cookies, daten } = await rufe(absender, '/two-factor/enable', {
        password: passwort,
        method: 'totp',
      });
      return {
        ergebnis,
        cookies,
        totpAdresse: alsText(daten.totpURI),
        backupCodes: alsTexte(daten.backupCodes),
      };
    },

    async neueBackupCodes(absender, passwort) {
      const { ergebnis, cookies, daten } = await rufe(
        absender,
        '/two-factor/generate-backup-codes',
        { password: passwort },
      );
      return { ergebnis, cookies, backupCodes: alsTexte(daten.backupCodes) };
    },

    async abmelden(absender) {
      return (await rufe(absender, '/sign-out', {})).cookies;
    },

    async geraete(absender) {
      const eigene = await sitzung(absender);
      if (!eigene) return [];
      return (await offeneSitzungen(eigene.userId)).map((s) => ({
        id: s.id,
        browser: s.userAgent ?? '',
        ip: s.ipAddress ?? '',
        angemeldetAm: s.createdAt.toISOString(),
        zuletztAktiv: s.updatedAt.toISOString(),
        aktuell: s.id === eigene.id,
      }));
    },

    async geraetAbmelden(absender, id) {
      const eigene = await sitzung(absender);
      if (!eigene) return false;
      const ziel = (await offeneSitzungen(eigene.userId)).find((s) => s.id === id);
      if (!ziel) return false;
      await konten.deleteSession(ziel.token);
      return true;
    },

    schliesse() {
      betterAuth.schliesse();
      return Promise.resolve();
    },
  };
}
