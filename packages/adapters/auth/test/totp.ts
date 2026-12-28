import { createHmac } from 'node:crypto';

/** Was eine Authenticator-App aus der otpauth-Adresse berechnet (RFC 6238). */
export function totpCode(adresse: string, zeit = Date.now()): string {
  const base32 = new URL(adresse).searchParams.get('secret') ?? '';
  const bits = Array.from(base32.replace(/=+$/, ''))
    .map((z) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(z).toString(2).padStart(5, '0'))
    .join('');
  const schluessel = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const zaehler = Buffer.alloc(8);
  zaehler.writeBigUInt64BE(BigInt(Math.floor(zeit / 30_000)));
  const hmac = createHmac('sha1', schluessel).update(zaehler).digest();
  const stelle = (hmac.at(-1) ?? 0) & 15;
  return String((hmac.readUInt32BE(stelle) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Cookie-Speicher wie im Browser. */
export function cookieGlas() {
  const glas = new Map<string, string>();
  return {
    nimm(cookies: readonly string[]) {
      for (const zeile of cookies) {
        const [, name = '', wert = ''] = /^([^=]+)=([^;]*)/.exec(zeile) ?? [];
        if (wert === '' || /max-age=0/i.test(zeile)) glas.delete(name);
        else glas.set(name, wert);
      }
    },
    kopf: () => [...glas].map(([name, wert]) => `${name}=${wert}`).join('; '),
  };
}
