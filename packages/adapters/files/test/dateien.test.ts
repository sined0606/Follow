import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { dateienAufFestplatte } from '../src/index.ts';

let ordner = '';
beforeEach(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), 'follow-'));
});
afterEach(() => rm(ordner, { recursive: true }));

const inhalt = new Uint8Array([1, 2, 3]);

test('speichert, liest und löscht, auch nach einem Neustart', async () => {
  await dateienAufFestplatte(path.join(ordner, 'neu')).speichere('anna', 'd1', inhalt);
  const dateien = dateienAufFestplatte(path.join(ordner, 'neu'));
  expect(await dateien.lese('anna', 'd1')).toEqual(inhalt);
  expect(await dateien.lese('bert', 'd1')).toBeNull();
  await dateien.loesche('bert', 'd1');
  await dateien.loesche('anna', 'd1');
  await dateien.loesche('anna', 'd1');
  expect(await dateien.lese('anna', 'd1')).toBeNull();
});

test('verlässt nie den eigenen Ordner', async () => {
  const dateien = dateienAufFestplatte(ordner);
  for (const boese of ['../x', 'a/b', 'a\\b', '..', '', 'C:x']) {
    await expect(dateien.speichere('anna', boese, inhalt)).rejects.toThrow('Ungültige ID');
    await expect(dateien.speichere(boese, 'd1', inhalt)).rejects.toThrow('Ungültige ID');
    await expect(dateien.lese('anna', boese)).rejects.toThrow('Ungültige ID');
    await expect(dateien.loesche('anna', boese)).rejects.toThrow('Ungültige ID');
  }
  expect(await readdir(ordner)).toEqual([]);
});
