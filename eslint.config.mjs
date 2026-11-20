import eslint from '@eslint/js'
import vue from 'eslint-plugin-vue'
import typescript from 'typescript-eslint'

export default [
  { ignores: ['**/dist/**', 'apps/web/src/api-schema.ts'] },
  {
    files: ['apps/web/**/*.ts'],
    languageOptions: { parser: typescript.parser },
    rules: {
      ...eslint.configs.recommended.rules,
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_' }],
    },
    plugins: { '@typescript-eslint': typescript.plugin },
  },
  ...vue.configs['flat/essential'].map(config => ({
    ...config,
    files: ['apps/web/**/*.vue'],
  })),
  {
    files: ['apps/web/**/*.vue'],
    languageOptions: { parserOptions: { parser: typescript.parser } },
  },
]
