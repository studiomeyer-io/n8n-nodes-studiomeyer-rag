const parser = require('@typescript-eslint/parser');
const plugin = require('eslint-plugin-n8n-nodes-base');

const languageOptions = {
  parser,
  parserOptions: {
    project: './tsconfig.json',
    sourceType: 'module',
    extraFileExtensions: ['.json'],
    tsconfigRootDir: __dirname,
  },
};

module.exports = [
  { ignores: ['dist/**', 'node_modules/**'] },
  {
    files: ['package.json'],
    languageOptions: { ...languageOptions, parserOptions: { ...languageOptions.parserOptions, project: false } },
    plugins: { 'n8n-nodes-base': plugin },
    rules: { ...plugin.configs.community.rules },
  },
  {
    files: ['credentials/**/*.ts'],
    languageOptions,
    plugins: { 'n8n-nodes-base': plugin },
    rules: { ...plugin.configs.credentials.rules },
  },
  {
    files: ['nodes/**/*.ts'],
    languageOptions,
    plugins: { 'n8n-nodes-base': plugin },
    rules: { ...plugin.configs.nodes.rules },
  },
];
