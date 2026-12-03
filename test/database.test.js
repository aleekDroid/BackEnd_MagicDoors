const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const databaseConfig = require('../config/database');

test('DATABASE_URL exige TLS con verificación y conserva la CA configurada', () => {
    const config = databaseConfig({
        DATABASE_URL: 'postgresql://test:password@example.test/database?sslmode=require',
        DB_SSL_CA: 'linea1\\nlinea2',
    });
    const client = new Client(config);
    assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
    assert.equal(client.connectionParameters.ssl.ca, 'linea1\nlinea2');
    assert.equal(new URL(config.connectionString).searchParams.has('sslmode'), false);
});

test('DATABASE_URL rechaza parámetros que desactivan o sustituyen TLS', () => {
    for (const option of ['sslmode=disable', 'sslmode=no-verify', 'ssl=0', 'uselibpqcompat=true', 'sslrootcert=foo']) {
        assert.throws(() => databaseConfig({ DATABASE_URL: `postgresql://test@example.test/database?${option}` }));
    }
});

test('la configuración local sin DATABASE_URL conserva los parámetros DB', () => {
    assert.deepEqual(databaseConfig({ DB_HOST: 'localhost', DB_PORT: '5433', DB_NAME: 'prueba', DB_USER: 'usuario', DB_PASSWORD: 'local' }), {
        host: 'localhost', port: 5433, database: 'prueba', user: 'usuario', password: 'local',
    });
});
