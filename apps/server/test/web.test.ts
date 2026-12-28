import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { testServer } from './app.ts';

let ordner = '';
beforeAll(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-web-'));
  await mkdir(path.join(ordner, 'assets'));
  await writeFile(path.join(ordner, 'index.html'), '<title>Follow</title>');
  await writeFile(path.join(ordner, 'sw.js'), '// sw');
  await writeFile(path.join(ordner, 'assets', 'app-abc.js'), '// app');
});
afterAll(() => rm(ordner, { recursive: true }));

const hole = (url: string, methode: 'GET' | 'POST' = 'GET') =>
  testServer(undefined, ordner).server.inject({ method: methode, url });

test('liefert die App auf allen Seitenadressen, mit strenger CSP', async () => {
  for (const url of ['/', '/gegenstand/123', '/konto']) {
    const antwort = await hole(url);
    expect([url, antwort.statusCode, antwort.body]).toEqual([url, 200, '<title>Follow</title>']);
    expect(antwort.headers['cache-control']).toBe('no-cache');
    const csp = String(antwort.headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe|https?:|\*/);
    expect(antwort.headers['referrer-policy']).toBe('no-referrer');
  }
});

test('nur Dateien mit Prüfsumme im Namen werden lange gespeichert', async () => {
  expect((await hole('/assets/app-abc.js')).headers['cache-control']).toBe('public, max-age=31536000, immutable');
  expect((await hole('/sw.js')).headers['cache-control']).toBe('no-cache');
});

test('fehlende Dateien, API-Pfade und Schreibzugriffe bekommen nie die App', async () => {
  expect((await hole('/assets/fehlt.js')).statusCode).toBe(404);
  expect((await hole('/api/unbekannt')).statusCode).toBe(401);
  expect((await hole('/', 'POST')).statusCode).toBe(404);
  expect((await hole('/..%2f..%2fpackage.json')).body).not.toContain('"name"');
});
