const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('producción no arranca con un JWT_SECRET inseguro', () => {
    const result = spawnSync(process.execPath, [path.join(__dirname, '../server-prod.js')], {
        env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'secreto' },
        encoding: 'utf8',
        timeout: 5000,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_SECRET debe tener al menos 32 caracteres/);
});

test('producción no arranca sin configuración de Brevo', () => {
    const result = spawnSync(process.execPath, [path.join(__dirname, '../server-prod.js')], {
        env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32), BREVO_API_KEY: '', BREVO_SENDER_EMAIL: '' },
        encoding: 'utf8',
        timeout: 5000,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /BREVO_API_KEY y BREVO_SENDER_EMAIL/);
});
