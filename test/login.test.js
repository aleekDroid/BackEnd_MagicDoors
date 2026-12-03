const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const express = require('express');

process.env.JWT_SECRET = 'test-secret-for-login';
process.env.BREVO_API_KEY = 'test-api-key';
process.env.BREVO_SENDER_EMAIL = 'sender@example.test';

let user;
let code;
let sendStatus = 201;
let sentEmail;
const pool = {
    async query(sql, params) {
        if (sql.includes('SELECT u.*')) return { rows: user ? [user] : [] };
        if (sql.includes('NOW() + INTERVAL')) {
            code = params[0];
            return { rows: [], rowCount: 1 };
        }
        if (sql.includes('RETURNING *')) {
            if (user && params[0] === user.email && params[1] === code && code !== null) {
                code = null;
                return { rows: [user] };
            }
            return { rows: [] };
        }
        if (sql.includes('AND codigo_2fa = $2')) {
            if (code === params[1]) code = null;
            return { rows: [], rowCount: 1 };
        }
        throw new Error('Consulta inesperada');
    },
};
const dbPath = require.resolve('../servicio-usuarios/src/config/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const originalFetch = global.fetch;
global.fetch = async (url, options) => {
    if (url !== 'https://api.brevo.com/v3/smtp/email') return originalFetch(url, options);
    sentEmail = JSON.parse(options.body);
    return { ok: sendStatus < 400, status: sendStatus };
};

const controller = require('../servicio-usuarios/src/controllers/usuariosController');
const app = express();
app.use(express.json());
app.post('/login', controller.login);
app.post('/verificar-2fa', controller.verificar2FA);
const server = app.listen(0, '127.0.0.1');
after(() => new Promise(resolve => server.close(resolve)));

test('bcrypt conserva compatibilidad con contraseñas creadas con la versión anterior', async () => {
    const hash = '$2b$04$bUc03078tLAsov7n4Rp9eOTnvMpZuSXX7Oah1/eQqK/FU2x1UHIY6';
    assert.equal(await bcrypt.compare('bcrypt-compatibility-fixture', hash), true);
    assert.equal(await bcrypt.compare('otra-contraseña', hash), false);
});

test('el segundo factor solo se entrega por Brevo y se consume una vez', async () => {
    await new Promise(resolve => server.listening ? resolve() : server.once('listening', resolve));
    const root = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body) => originalFetch(root + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
    user = { id: 1, email: 'user@example.test', nombre: 'Usuario Test', rol_id: 1, password: await bcrypt.hash('test-password', 4) };

    sendStatus = 400;
    assert.equal((await post('/login', { email: user.email, password: 'test-password' })).status, 503);
    assert.equal(code, null);

    sendStatus = 201;
    assert.equal((await post('/login', { email: user.email, password: 'test-password' })).status, 200);
    assert.match(code, /^\d{6}$/);
    assert.equal(sentEmail.sender.email, 'sender@example.test');
    assert.ok(sentEmail.htmlContent.includes(code));
    const issuedCode = code;
    const attempts = await Promise.all([
        post('/verificar-2fa', { email: user.email, codigo: issuedCode }),
        post('/verificar-2fa', { email: user.email, codigo: issuedCode }),
    ]);
    assert.deepEqual(attempts.map(response => response.status).sort(), [200, 401]);
});
