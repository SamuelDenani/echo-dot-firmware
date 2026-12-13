import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'core/build/**', 'firmware/**', '.loopwright/**', '.taste-skill/**', '.claude/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  { files: ['src/**/*.ts', 'app/**/*.ts'], languageOptions: { globals: globals.browser } },
  { files: ['hub/**/*.ts'], languageOptions: { globals: globals.node } },
  { files: ['public/app/sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['*.config.{js,ts}'], languageOptions: { globals: globals.node } },
);
