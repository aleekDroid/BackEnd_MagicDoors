const { test } = require('node:test');
const assert = require('node:assert/strict');

const dbPath = require.resolve('../servicio-aulas/src/config/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {} };
const backupPath = require.resolve('../servicio-aulas/src/services/logBackupService');
require.cache[backupPath] = {
    id: backupPath,
    filename: backupPath,
    loaded: true,
    exports: {
        listarArchivosRespaldo: () => [],
        ejecutarRespaldoYPurga: () => assert.fail('La purga no debe ejecutarse'),
    },
};

const { ejecutarRespaldoManual } = require('../servicio-aulas/src/controllers/dashboardController');

test('la purga manual rechaza la solicitud sin borrar registros', async () => {
    let status;
    let body;
    const res = {
        status(value) { status = value; return this; },
        json(value) { body = value; return this; },
    };

    await ejecutarRespaldoManual({ body: { diasRetencion: 1 } }, res);
    assert.equal(status, 503);
    assert.match(body.error, /deshabilitada/);
});
