export default [
  { ignores: ['node_modules/**', '**/dist/**', 'build/**', 'coverage/**', '.venv/**'] },
  { files: ['**/*.{js,mjs,cjs}'], rules: { 'no-debugger': 'error', 'no-unreachable': 'error' } },
];
