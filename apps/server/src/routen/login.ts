import type { Ergebnis, Login } from '@follow/auth';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { FachFehler } from '@follow/core';
import { anmeldeDaten, codeDaten, idPfad, kontoName, passwortDaten, pruefe } from '../schemas.ts';
import { absender, setzeCookies } from '../zugang.ts';

/** Sendet die Ablehnung und protokolliert sie, nie mit Passwort oder Code. */
function lehneAb(
  anfrage: FastifyRequest,
  antwort: FastifyReply,
  ergebnis: Ergebnis,
  fehler: string,
  email?: string,
) {
  const gebremst = ergebnis === 'gebremst';
  anfrage.log.warn({ email, ip: anfrage.ip, gebremst }, 'Anmeldung abgelehnt');
  return antwort
    .code(gebremst ? 429 : 401)
    .send({ fehler: gebremst ? 'Zu viele Versuche, bitte eine Minute warten' : fehler });
}

/** Ohne Sitzung erreichbar. */
export function anmeldeRouten(api: FastifyInstance, login: Login): void {
  api.get('/anmeldung', async (anfrage, antwort) => {
    pruefe(anfrage, {});
    const sitzung = await login.sitzung(absender(anfrage));
    setzeCookies(antwort, sitzung?.cookies ?? []);
    return {
      angemeldet: sitzung !== null,
      eingerichtet: sitzung?.eingerichtet ?? false,
      admin: sitzung?.admin ?? false,
      name: sitzung?.name ?? null,
      email: sitzung?.email ?? null,
      sso: login.sso && { name: login.sso.name },
    };
  });

  api.post('/anmeldung', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: anmeldeDaten });
    const { ergebnis, cookies } = await login.anmelden(absender(anfrage), body.email, body.passwort);
    setzeCookies(antwort, cookies);
    if (ergebnis === 'zweiter_faktor') return { naechsterSchritt: 'code' };
    // Eine volle Sitzung ohne Code gibt es nur, solange 2FA noch nicht eingerichtet ist.
    if (ergebnis === 'angemeldet') return { naechsterSchritt: 'einrichten' };
    return lehneAb(anfrage, antwort, ergebnis, 'E-Mail oder Passwort falsch', body.email);
  });

  api.post('/anmeldung/code', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: codeDaten });
    const { ergebnis, cookies } = await login.bestaetigen(absender(anfrage), body.art, body.code);
    setzeCookies(antwort, cookies);
    if (ergebnis === 'angemeldet') return antwort.code(204).send();
    return lehneAb(anfrage, antwort, ergebnis, 'Code ist falsch oder abgelaufen');
  });
}

/** Mit Sitzung erreichbar, auch wenn der zweite Faktor noch fehlt. */
export function einrichtungsRouten(api: FastifyInstance, login: Login): void {
  api.post('/zweiter-faktor', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: passwortDaten });
    const { ergebnis, cookies, totpAdresse, backupCodes } = await login.einrichten(
      absender(anfrage),
      body.passwort,
    );
    setzeCookies(antwort, cookies);
    if (ergebnis === 'angemeldet') return { totpAdresse, backupCodes };
    return lehneAb(anfrage, antwort, ergebnis, 'Passwort falsch oder schon eingerichtet');
  });

  api.post('/abmeldung', async (anfrage, antwort) => {
    pruefe(anfrage, {});
    setzeCookies(antwort, await login.abmelden(absender(anfrage)));
    return antwort.code(204).send();
  });
}

/** Nur mit vollständiger Anmeldung erreichbar. */
export function kontoRouten(api: FastifyInstance, login: Login): void {
  api.post('/backup-codes', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: passwortDaten });
    const { ergebnis, cookies, backupCodes } = await login.neueBackupCodes(
      absender(anfrage),
      body.passwort,
    );
    setzeCookies(antwort, cookies);
    if (ergebnis === 'angemeldet') return { backupCodes };
    return lehneAb(anfrage, antwort, ergebnis, 'Passwort falsch');
  });

  api.put('/konto/name', async (anfrage, antwort) => {
    const { body } = pruefe(anfrage, { body: kontoName });
    await login.verwaltung.umbenennen(anfrage.userId, body.name);
    return antwort.code(204).send();
  });

  api.get('/geraete', async (anfrage) => {
    pruefe(anfrage, {});
    return login.geraete(absender(anfrage));
  });

  api.delete('/geraete/:id', async (anfrage, antwort) => {
    const { params } = pruefe(anfrage, { params: idPfad });
    if (!(await login.geraetAbmelden(absender(anfrage), params.id))) {
      throw new FachFehler('nicht_gefunden', 'Gerät nicht gefunden');
    }
    return antwort.code(204).send();
  });
}
