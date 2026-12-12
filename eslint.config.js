import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'core/build/**', 'firmware/**', '.loopwright/**', '.taste-skill/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { files: ['src/**/*.ts'], languageOptions: { globals: globals.browser } },
  { files: ['*.config.{js,ts}'], languageOptions: { globals: globals.node } },
);
