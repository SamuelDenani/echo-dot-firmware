import { execSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { playwright } from '@vitest/browser-playwright';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { fill, staticParts } from './src/static.ts';

/* The site runs the firmware itself, so core/build/aro.wasm is built before anything can import it. */
function firmware(): Plugin {
  return {
    name: 'aro-firmware',
    buildStart() {
      execSync('make -C core wasm', { stdio: 'inherit' });
    },
    /* every fact on the page about the firmware is read from the firmware's own sources */
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        fill(
          html,
          staticParts({
            aro: readFileSync('core/aro.h', 'utf8'),
            commands: readFileSync('firmware/main/commands.h', 'utf8'),
            board: readFileSync('firmware/main/board.h', 'utf8'),
            sound: readFileSync('core/aro_sound.c', 'utf8'),
            wasmBytes: statSync('core/build/aro.wasm').size,
          }),
        ),
    },
  };
}

export default defineConfig({
  plugins: [firmware()],
  build: { target: 'es2022' },
  optimizeDeps: { include: ['esp-web-tools'] }, // lazy-loaded: tell the dev server up front so it never re-optimises mid-test
  test: {
    include: ['src/**/*.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      /* the tests play the real chimes; a headless browser has no gesture to unlock audio with */
      provider: playwright({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } }),
      instances: [{ browser: 'chromium' }],
    },
    coverage: { provider: 'v8', include: ['src/**/*.ts'], exclude: ['src/**/*.test.ts'] },
  },
});
