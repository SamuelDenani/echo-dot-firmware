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
  base: './', // the hub may serve this under any path: every URL in the build is relative
  build: {
    target: 'es2022',
    rolldownOptions: { input: { site: 'index.html', app: 'app/index.html' } }, // two pages, one core
  },
  optimizeDeps: { include: ['esp-web-tools'] }, // lazy-loaded: tell the dev server up front so it never re-optimises mid-test
  test: {
    coverage: { provider: 'v8', include: ['src/**/*.ts', 'app/**/*.ts', 'hub/**/*.ts'], exclude: ['**/*.test.ts'] },
    projects: [
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['src/**/*.test.ts', 'app/**/*.test.ts'],
          fileParallelism: false, // one Chromium, one audio device: files that record and play at once starve each other
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright({
              launchOptions: {
                args: [
                  '--autoplay-policy=no-user-gesture-required', // the tests play the real chimes, with no gesture to unlock audio
                  '--use-fake-device-for-media-stream', // and record from a microphone that is a test tone,
                  '--use-fake-ui-for-media-stream', // granted without a prompt nobody is there to answer
                ],
              },
            }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
      { extends: true, test: { name: 'hub', include: ['hub/**/*.test.ts'], environment: 'node' } },
    ],
  },
});
