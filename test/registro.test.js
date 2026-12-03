const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-for-registration';
const controllerPath = require.resolve('../servicio-usuarios/src/controllers/usuariosController');
require.cache[controllerPath] = {
    id: controllerPath,
    filename: controllerPath,
    loaded: true,
    exports: new Proxy({}, {
        get: () => (req, res) => res.status(201).json({ registrado: true }),
    }),
};

const app = express();
app.use('/api/usuarios', require('../servicio-usuarios/src/routes/usuariosRoutes'));
const server = app.listen(0, '127.0.0.1');
after(() => new Promise(resolve => server.close(resolve)));

test('solo un administrador autenticado puede crear usuarios', async () => {
    await new Promise(resolve => server.listening ? resolve() : server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/usuarios/registro`;
    const request = token => fetch(url, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    assert.equal((await request()).status, 401);
    assert.equal((await request(jwt.sign({ id: 2, rol_id: 2 }, process.env.JWT_SECRET))).status, 403);
    assert.equal((await request(jwt.sign({ id: 1, rol_id: 1 }, process.env.JWT_SECRET))).status, 201);
});
