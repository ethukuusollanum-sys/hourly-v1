// Minimal lint gate: catches undefined identifiers (the class of bug that
// crashed Team View) and obvious React mistakes without a plugin stack.
export default [
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        window: 'readonly', document: 'readonly', navigator: 'readonly',
        localStorage: 'readonly', sessionStorage: 'readonly',
        console: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly',
        setInterval: 'readonly', clearInterval: 'readonly',
        fetch: 'readonly', URL: 'readonly', Blob: 'readonly',
        FileReader: 'readonly', Image: 'readonly', FormData: 'readonly',
        Notification: 'readonly', requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly', getComputedStyle: 'readonly',
        alert: 'readonly', Event: 'readonly', CustomEvent: 'readonly', confirm: 'readonly', prompt: 'readonly',
        process: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^React$' }],
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-constant-condition': 'warn',
    },
  },
]
