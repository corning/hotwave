import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'apps/**', 'workspace/**', '.venv/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'src/**/*.mjs', 'test/**/*.ts', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
    rules: {
      // 现有代码大量使用 any / 空 catch / console：先建立可执行的 lint 基线，
      // 这些规则后续单独清理，不在本次安全重构中大面积改写。
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-empty': 'off',
      'no-console': 'off',
      'no-useless-escape': 'off',
      'no-constant-condition': 'off',
      'no-case-declarations': 'off',
      'no-control-regex': 'off',
      'no-async-promise-executor': 'off',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
    },
  },
  prettier,
);
