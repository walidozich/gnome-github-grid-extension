import js from '@eslint/js';
import globals from 'globals';

// Globals provided by GJS and GNOME Shell (not covered by the `globals` package).
const gjsGlobals = {
    ARGV: 'readonly',
    TextDecoder: 'readonly',
    TextEncoder: 'readonly',
    console: 'readonly',
    global: 'readonly',
    imports: 'readonly',
    log: 'readonly',
    logError: 'readonly',
    print: 'readonly',
    printerr: 'readonly',
};

export default [
    {ignores: ['dist/', 'node_modules/']},
    js.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2024,
            sourceType: 'module',
            globals: {...globals.es2024, ...gjsGlobals},
        },
    },
    {
        // Error boundaries log the Error object so the stack trace is kept.
        files: ['github-grid@walidozich/**/*.js'],
        rules: {
            'no-restricted-syntax': ['error', {
                selector: "CallExpression[callee.object.name='console'][callee.property.name=/^(error|warn)$/] MemberExpression[property.name='message']",
                message: 'Log the error itself (console.error(\'[github-grid] ...:\', error)) so the stack trace is kept.',
            }],
        },
    },
    {
        files: ['eslint.config.js'],
        languageOptions: {globals: globals.node},
    },
];
