import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    // The default 5 s is shorter than a screen test needs when ~90 files run in parallel on a
    // busy machine: the same test passes alone and times out in the full run.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Force mock mode so rendering a screen never reaches for StreetBiz-BE:
    // tests must not depend on a running API, and jsdom cannot satisfy CORS.
    // npm run test:coverage -> coverage/ (HTML + summary). Entry files and type-only files hold no logic.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/vite-env.d.ts', 'src/**/*.d.ts', 'src/types/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
    },
    env: {
      VITE_USE_MOCK_API: 'true',
      VITE_API_BASE_URL: 'http://localhost:5000/api',
    },
  },
});
