import { execSync } from 'node:child_process';
import { playwright } from '@vitest/browser-playwright';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/* The site runs the firmware itself, so core/build/aro.wasm is built before anything can import it. */
function firmware(): Plugin {
  return {
    name: 'aro-firmware',
    buildStart() {
      execSync('make -C core wasm', { stdio: 'inherit' });
    },
  };
}

export default defineConfig({
  plugins: [firmware()],
  build: { target: 'es2022' },
  test: {
    include: ['src/**/*.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      /* software GL on every machine: the tests read real pixels and must not depend on the host GPU */
      provider: playwright({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }),
      instances: [{ browser: 'chromium' }],
    },
    coverage: { provider: 'v8', include: ['src/**/*.ts'], exclude: ['src/**/*.test.ts'] },
  },
});
