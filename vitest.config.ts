import { defineConfig } from 'vitest/config';

const quelle = (pfad: string) => new URL(pfad, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

export default defineConfig({
  resolve: {
    // Tests laufen direkt gegen den Quelltext, ohne vorher zu bauen.
    alias: [
      { find: /^@follow\/core$/, replacement: quelle('packages/core/src/index.ts') },
      { find: /^@follow\/core\/testing$/, replacement: quelle('packages/core/src/testing/index.ts') },
      { find: /^@follow\/core\/vertrag$/, replacement: quelle('packages/core/test/speicherVertrag.ts') },
      { find: /^@follow\/(sqlite|files|manual|auth|backup|home-assistant|health-connect)$/, replacement: quelle('packages/adapters/') + '$1/src/index.ts' },
    ],
  },
  // Gemietete Rechner sind langsam, Passwort-Hashes brauchen dort ihre Zeit.
  test: { testTimeout: 30_000, hookTimeout: 30_000, include: ['packages/**/test/**/*.test.ts', 'apps/**/test/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'] },
});
