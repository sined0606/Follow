import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const extern = { module: { origin: 'external' } };
const node = { module: { origin: 'core' } };
const paket = (type) => ({ element: { type } });

export default tseslint.config(
  { ignores: ['**/dist/**', '**/dist-test/**', '**/node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['apps/web/**/*.tsx'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // onClick={() => tuWas()} ist in React üblich.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
    },
  },
  {
    // Der In-Memory-Speicher erfüllt asynchrone Ports, ohne selbst zu warten.
    files: ['packages/core/src/testing/**/*.ts'],
    rules: { '@typescript-eslint/require-await': 'off' },
  },
  {
    // Ports and Adapters: Abhängigkeiten zeigen immer nach innen zum Kern.
    files: ['packages/**/src/**/*.{ts,tsx}', 'apps/**/src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: {
          noWarnOnMultipleProjects: true,
          project: ['packages/*/tsconfig.json', 'packages/adapters/*/tsconfig.json', 'apps/*/tsconfig.json'],
        },
      },
      'boundaries/elements': [
        { type: 'kern', pattern: 'packages/core', partialMatch: false },
        { type: 'adapter', pattern: 'packages/adapters/*', partialMatch: false },
        { type: 'server', pattern: 'apps/server', partialMatch: false },
        { type: 'web', pattern: 'apps/web', partialMatch: false },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          checkAllOrigins: true,
          checkUnknownLocals: true,
          policies: [
            {
              from: paket('kern'),
              allow: { to: { module: { origin: 'external', source: 'temporal-polyfill' } } },
            },
            { from: paket('adapter'), allow: { to: [extern, node, paket('kern')] } },
            {
              from: paket('server'),
              allow: { to: [extern, node, paket('kern'), paket('adapter')] },
            },
            // Die Web-App spricht nur über HTTP mit der API.
            { from: paket('web'), allow: { to: extern } },
          ],
        },
      ],
    },
  },
);
