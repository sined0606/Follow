import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, test } from 'vitest';

const wurzel = path.resolve(import.meta.dirname, '..');
const eslint = new ESLint({ cwd: wurzel });

/** Prüft Quelltext so, als stünde er in der genannten Datei. */
async function verstoesse(datei: string, code: string): Promise<string[]> {
  const [ergebnis] = await eslint.lintText(code, { filePath: path.join(wurzel, datei) });
  return (ergebnis?.messages ?? []).map((m) => m.ruleId ?? `Parserfehler: ${m.message}`);
}

const KERN = 'packages/core/src/index.ts';

describe('Abhängigkeiten zeigen nach innen zum Kern', () => {
  test.each([
    'fastify',
    'better-sqlite3',
    'kysely',
    'react',
    'node:fs',
    '@follow/sqlite',
    '@follow/server',
    '../../adapters/sqlite/src/index.ts',
    '../../../apps/server/src/index.ts',
  ])('Kern darf %s nicht importieren', async (modul) => {
    expect(await verstoesse(KERN, `import '${modul}';\n`)).toContain('boundaries/dependencies');
  });

  test.each(['temporal-polyfill', './index.ts'])('Kern darf %s importieren', async (modul) => {
    expect(await verstoesse(KERN, `import '${modul}';\n`)).toEqual([]);
  });
}, 30_000);
