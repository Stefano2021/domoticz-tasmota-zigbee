/*
 * Controllo del codice: segnala nomi inesistenti, variabili non usate ed errori comuni.
 * La pagina si controlla intera, perché i suoi file condividono gli stessi nomi: si uniscono prima in un testo solo.
 */
export default [
  {
    files: ['.controllo/pagina.js'],
    languageOptions: {
      sourceType: 'script',
      ecmaVersion: 2024,
      globals: Object.fromEntries(
        'window document location localStorage indexedDB navigator console setTimeout clearTimeout setInterval fetch Response Blob URL DecompressionStream addEventListener removeEventListener atob mqtt module FileReader confirm clearInterval innerWidth NodeFilter requestAnimationFrame scrollTo getComputedStyle FormData'
          .split(' ')
          .map((n) => [n, 'readonly']),
      ),
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { caughtErrors: 'none', args: 'none' }],
      'no-redeclare': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-const-assign': 'error',
    },
  },
];
