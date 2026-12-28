import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig(async ({ mode }) => ({
  plugins: [react(), ...(mode === 'practice' ? [(await import('./tests/practice/plugin.ts')).practice()] : [])],
  // A phone that sleeps loses the live connection and would reload, with half-written work gone.
  server: { hmr: mode !== 'practice' },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
}));
