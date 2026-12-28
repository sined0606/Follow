import path from 'node:path';
import statisch from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Liefert die gebaute Web-App. Nur diese Hülle darf der Browser speichern. */
export function webApp(server: FastifyInstance, ordner: string): void {
  server.register(statisch, {
    root: path.resolve(ordner),
    // Nur vorhandene Dateien bekommen eine Route. So bleibt /api hinter dem Login.
    wildcard: false,
    cacheControl: false,
    setHeaders: (antwort, datei) => {
      const mitPruefsumme = path.basename(path.dirname(datei)) === 'assets';
      antwort.header(
        'cache-control',
        mitPruefsumme ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
      antwort.header('content-security-policy', CSP);
      antwort.header('referrer-policy', 'no-referrer');
    },
  });
}

/** Seitenadressen wie /konto kennt nur die App, sie bekommen deshalb die index.html. */
export function istSeite({ method, url }: FastifyRequest): boolean {
  const pfad = url.split('?', 1)[0] ?? '';
  return method === 'GET' && !pfad.startsWith('/api') && !pfad.includes('.') && !pfad.includes('%');
}

export const sendeApp = (antwort: FastifyReply) => antwort.sendFile('index.html');
