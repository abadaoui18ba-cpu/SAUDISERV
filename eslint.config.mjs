import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // Business rules stay pure: no database, no framework, no UI.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/server/*', '@/app/*', '@/components/*', '@/generated/*', 'next', 'next/*', 'react'], message: 'src/domain holds pure business rules only.' },
          ],
        },
      ],
    },
  },
  {
    // Tenant data is reached through the scoped layer in src/server, never through the raw client.
    files: ['src/app/**/*.{ts,tsx}', 'src/components/**/*.{ts,tsx}', 'src/worker/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/server/db', '@/generated/prisma/*'], message: 'Use withTenant() from @/server/tenant or a service in src/server.' },
          ],
        },
      ],
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'prototype/**',
    'prototype-modules/**',
    'marketing/**',
    'src/generated/**',
    'playwright-report/**',
    'test-results/**',
    'coverage/**',
  ]),
]);
