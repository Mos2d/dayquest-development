import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', '*.ts', '*.tsx', 'vite.config.ts', 'server.ts'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
