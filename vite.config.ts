import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig(async ({ mode }) => ({
  plugins: [react(), ...(mode === 'practice' ? [(await import('./tests/practice/plugin.ts')).practice()] : [])],
  // The practice copy as a client may run beside the one as the coach, so it keeps its own prepared packages.
  ...(process.env.PRACTICE_AS && { cacheDir: `node_modules/.vite-${process.env.PRACTICE_AS}` }),
  // A phone that sleeps loses the live connection and would reload, with half-written work gone.
  server: { hmr: mode !== 'practice' },
  // The security headers block a font inside the styles, also a small one. Everything else follows Vite's own limit.
  build: { target: 'es2022', assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
}));
