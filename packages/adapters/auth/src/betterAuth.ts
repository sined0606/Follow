import { betterAuth, type AuthContext, type BetterAuthOptions } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { twoFactor } from 'better-auth/plugins/two-factor';
import Database from 'better-sqlite3';
import { personen, type Personen } from './personen.ts';

export interface LoginEinstellungen {
  /** Eigene Datenbankdatei, getrennt von den Fachdaten. */
  readonly datei: string;
  /** Öffentliche Adresse, z. B. https://follow.example */
  readonly adresse: string;
  readonly geheimnis: string;
  readonly sitzungTage: number;
}

export const MIN_PASSWORT = 12;
/** Trägt die vom Server ermittelte IP. Kommt nie ungeprüft von außen. */
export const IP_KOPF = 'x-follow-ip';

const TAG = 86_400;
const BREMSE = { window: 60, max: 5 };

function optionen(e: LoginEinstellungen, datenbank: Database.Database) {
  const sitzung = e.sitzungTage * TAG;
  return {
    appName: 'Follow',
    baseURL: e.adresse,
    basePath: '/api/auth',
    secret: e.geheimnis,
    database: datenbank,
    trustedOrigins: [e.adresse],
    telemetry: { enabled: false },
    logger: { disabled: true },
    // Neue Konten entstehen nur über die Verwaltung auf dem Server.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORT },
    // Kommt nie aus einer Anfrage, nur aus der Verwaltung.
    user: { additionalFields: { admin: { type: 'boolean', required: false, input: false } } },
    // Verlängert sich bei Nutzung höchstens einmal am Tag. cookieCache bleibt aus,
    // damit abgemeldete Geräte sofort draußen sind.
    session: { expiresIn: sitzung, updateAge: Math.min(TAG, sitzung / 2) },
    rateLimit: {
      enabled: true,
      storage: 'database',
      customRules: { '/sign-in/email': BREMSE, '/two-factor/*': BREMSE },
    },
    advanced: { useSecureCookies: true, ipAddress: { ipAddressHeaders: [IP_KOPF] } },
    plugins: [twoFactor({ issuer: 'Follow' })],
  } satisfies BetterAuthOptions;
}

/** Der kleine Teil von Better Auth, den dieser Adapter nutzt. */
export interface BetterAuth {
  /** HTTP-Eingang mit eingebauter Bremse. */
  handler(anfrage: Request): Promise<Response>;
  readonly personen: Personen;
  readonly konten: AuthContext['internalAdapter'];
  readonly hashe: (passwort: string) => Promise<string>;
  /** Löscht alle Zeilen, deren Feld den Wert hat. */
  readonly loesche: (
    tabelle: 'verification' | 'twoFactor',
    feld: string,
    wert: string,
  ) => Promise<void>;
  liesSitzung(koepfe: Headers): Promise<{
    readonly sitzungId: string;
    readonly userId: string;
    readonly name: string;
    readonly email: string;
    readonly zweiterFaktor: boolean;
    readonly admin: boolean;
    readonly cookies: readonly string[];
  } | null>;
  /** Geht an der gesperrten Registrierung vorbei. Liefert die userId. */
  readonly registriere: (neu: { name: string; email: string; passwort: string }) => Promise<string>;
  schliesse(): void;
}

export async function oeffneBetterAuth(einstellungen: LoginEinstellungen): Promise<BetterAuth> {
  const datenbank = new Database(einstellungen.datei);
  try {
    datenbank.pragma('journal_mode = WAL');
    datenbank.pragma('busy_timeout = 5000');
    datenbank.pragma('foreign_keys = ON');
    const basis = optionen(einstellungen, datenbank);
    await (await getMigrations(basis)).runMigrations();

    const auth = betterAuth(basis);
    // Zweite Instanz auf derselben Datenbank. Ihr HTTP-Eingang wird nie herausgegeben.
    const mitRegistrierung = betterAuth({
      ...basis,
      emailAndPassword: { ...basis.emailAndPassword, disableSignUp: false },
    });

    const kontext = await auth.$context;
    return {
      handler: (anfrage) => auth.handler(anfrage),
      personen: personen(datenbank),
      konten: kontext.internalAdapter,
      hashe: kontext.password.hash,
      async loesche(tabelle, feld, wert) {
        await kontext.adapter.deleteMany({ model: tabelle, where: [{ field: feld, value: wert }] });
      },
      async liesSitzung(koepfe) {
        const { response, headers } = await auth.api.getSession({ headers: koepfe, returnHeaders: true });
        if (!response) return null;
        const { session, user } = response;
        return {
          sitzungId: session.id,
          userId: user.id,
          name: user.name,
          email: user.email,
          zweiterFaktor: user.twoFactorEnabled === true,
          admin: user.admin === true,
          cookies: headers.getSetCookie(),
        };
      },
      async registriere({ name, email, passwort }) {
        const { user } = await mitRegistrierung.api.signUpEmail({
          body: { email, password: passwort, name },
        });
        return user.id;
      },
      schliesse: () => {
        datenbank.close();
      },
    };
  } catch (fehler) {
    datenbank.close();
    throw fehler;
  }
}
