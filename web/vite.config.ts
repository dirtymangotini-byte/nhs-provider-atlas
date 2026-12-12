/// <reference types="vitest" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

function shortCommit(): string {
  const fromEnvironment = process.env.GITHUB_SHA || process.env.VITE_COMMIT;
  if (fromEnvironment) return fromEnvironment.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'unknown';
  }
}

const buildDate = process.env.BUILD_DATE || new Date().toISOString().slice(0, 10);

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(shortCommit()),
    __APP_BUILD_DATE__: JSON.stringify(buildDate),
  },
  // Relative base by default; the Pages workflow sets VITE_BASE to the repo
  // subpath, e.g. /nhs-provider-atlas/.
  base: process.env.VITE_BASE || './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
