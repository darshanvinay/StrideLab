import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  {
    rules: {
      // Recipe URLs arrive at runtime and use an explicit onError fallback.
      '@next/next/no-img-element': 'off',
    },
  },
  {
    files: ['components/PantryPathDatabase.tsx'],
    rules: {
      // Hydration restoration and request settlement intentionally synchronize browser state.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  globalIgnores([
    '.next/**',
    'build/**',
    'coverage/**',
    'data/**',
    'docs/ux-audit/screenshots/**',
    'node_modules/**',
    'out/**',
    'next-env.d.ts',
  ]),
]);
