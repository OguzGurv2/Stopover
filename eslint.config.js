import js from '@eslint/js';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import { defineConfig, globalIgnores } from 'eslint/config';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    '**/dist/**',
    '**/.next/**',
    '**/out/**',
    '**/coverage/**',
    '**/next-env.d.ts',
    'apps/api/src/database/generated/**',
    'fixtures/data/**',
  ]),

  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      // Cross-package imports go through each package's public entry points only. The fixtures
      // package declares two extra entry points so browsers can lazy-load reviews separately.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@stopover/*/*',
                '!@stopover/fixtures/search-catalog',
                '!@stopover/fixtures/reviews',
              ],
              message: 'Import from the package entry point.',
            },
          ],
        },
      ],
    },
  },

  // Next.js, React and hooks rules plus the full jsx-a11y recommended set for UI code.
  {
    files: ['apps/web/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    extends: [nextCoreWebVitals],
    settings: { next: { rootDir: 'apps/web/' } },
    languageOptions: { globals: { ...globals.browser } },
    rules: { ...jsxA11y.flatConfigs.recommended.rules },
  },

  // NestJS injects through constructor parameter types, so those imports must stay values.
  {
    files: ['apps/api/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },

  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
]);
