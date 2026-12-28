import type { Absender, Login } from '@follow/auth';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/** Die IP kommt von Fastify, das nur eingestellten Proxys glaubt. */
export const absender = (anfrage: FastifyRequest): Absender => ({
  cookie: anfrage.headers.cookie ?? '',
  ip: anfrage.ip,
  browser: (anfrage.headers['user-agent'] ?? '').slice(0, 300),
});

export function setzeCookies(antwort: FastifyReply, cookies: readonly string[]): void {
  if (cookies.length > 0) void antwort.header('set-cookie', [...cookies]);
}

/** Schutz vor CSRF: Schreiben darf nur die eigene Web-App. */
export function verlangeEigeneHerkunft(bereich: FastifyInstance, adresse: string): void {
  bereich.addHook('onRequest', async (anfrage, antwort) => {
    if (anfrage.method === 'GET' || anfrage.method === 'HEAD') return;
    if (anfrage.headers.origin !== adresse) {
      return antwort.code(403).send({ fehler: 'Anfrage kommt von einer fremden Seite' });
    }
  });
}

/** Gilt für alle Routen des Bereichs, auch für unbekannte Pfade. */
export function verlangeSitzung(
  bereich: FastifyInstance,
  login: Login,
  { mitZweitemFaktor, nurAdmin = false }: { mitZweitemFaktor: boolean; nurAdmin?: boolean },
): void {
  bereich.addHook('onRequest', async (anfrage, antwort) => {
    const sitzung = await login.sitzung(absender(anfrage));
    if (!sitzung) return antwort.code(401).send({ fehler: 'Nicht angemeldet' });
    setzeCookies(antwort, sitzung.cookies);
    if (mitZweitemFaktor && !sitzung.eingerichtet) {
      return antwort.code(403).send({ fehler: 'Zweiter Faktor fehlt' });
    }
    if (nurAdmin && !sitzung.admin) return antwort.code(403).send({ fehler: 'Nur für Admins' });
    anfrage.userId = sitzung.userId;
  });
}
