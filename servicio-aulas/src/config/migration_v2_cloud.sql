-- ============================================================
-- Magic Doors — Unified Cloud-Ready Schema (v2)
-- Database: magic_doors
--
-- Pre-requisite:
--   CREATE DATABASE magic_doors;
--
-- Run:
--   psql -U postgres -d magic_doors -f migration_v2_cloud.sql
--
-- After running this, execute:
--   node seed.js
-- to create test users with properly hashed passwords.
-- ============================================================

-- ── Roles ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
    id     SERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE
);

INSERT INTO roles (nombre) VALUES ('admin'), ('usuario')
ON CONFLICT (nombre) DO NOTHING;

-- ── Usuarios ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS usuarios (
    id              SERIAL PRIMARY KEY,
    nombre          VARCHAR(100) NOT NULL,
    email           VARCHAR(150) NOT NULL UNIQUE,
    password        VARCHAR(200) NOT NULL,
    rol_id          INTEGER DEFAULT 2 REFERENCES roles(id),
    activo          BOOLEAN DEFAULT true,
    telefono        VARCHAR(20),
    departamento    VARCHAR(100),
    codigo_2fa      VARCHAR(10),
    expiracion_2fa  TIMESTAMP,
    creado_en       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Edificios (NUEVO) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS edificios (
    id          SERIAL PRIMARY KEY,
    nombre      VARCHAR(100) NOT NULL UNIQUE,
    codigo      VARCHAR(10)  NOT NULL UNIQUE,
    direccion   VARCHAR(200),
    pisos       INTEGER DEFAULT 1,
    activo      BOOLEAN DEFAULT true,
    creado_en   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Aulas ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS aulas (
    id          SERIAL PRIMARY KEY,
    nombre      VARCHAR(50) NOT NULL,
    edificio_id INTEGER NOT NULL REFERENCES edificios(id),
    piso        INTEGER DEFAULT 1,
    capacidad   INTEGER DEFAULT 30,
    estado      VARCHAR(20) DEFAULT 'disponible'
                CHECK (estado IN ('disponible', 'ocupada', 'mantenimiento')),
    creado_en   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(nombre, edificio_id)
);

-- ── Materias ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS materias (
    id           SERIAL PRIMARY KEY,
    nombre       VARCHAR(100) NOT NULL,
    codigo       VARCHAR(20)  NOT NULL UNIQUE,
    area         VARCHAR(80),
    creditos     INTEGER DEFAULT 6,
    horas_semana INTEGER DEFAULT 4,
    estado       VARCHAR(20) DEFAULT 'activa',
    creado_en    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Grupos ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS grupos (
    id           SERIAL PRIMARY KEY,
    nombre       VARCHAR(20) NOT NULL,
    grado        VARCHAR(50),
    turno        VARCHAR(20) DEFAULT 'matutino'
                 CHECK (turno IN ('matutino','vespertino','nocturno')),
    num_alumnos  INTEGER DEFAULT 30,
    tutor_nombre VARCHAR(100),
    estado       VARCHAR(20) DEFAULT 'activo',
    creado_en    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Sesiones de aula ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sesiones_aula (
    id              SERIAL PRIMARY KEY,
    aula_id         INTEGER NOT NULL REFERENCES aulas(id),
    profesor_id     INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    profesor_nombre VARCHAR(100),
    materia_id      INTEGER REFERENCES materias(id),
    materia_nombre  VARCHAR(100),
    materia_codigo  VARCHAR(20),
    grupo_id        INTEGER REFERENCES grupos(id),
    grupo_nombre    VARCHAR(20),
    hora_inicio     TIME,
    hora_fin        TIME,
    dias_semana     VARCHAR(100),
    activa          BOOLEAN DEFAULT false,
    creado_en       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actualizado_en  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Ensure only one active session per aula
CREATE UNIQUE INDEX IF NOT EXISTS idx_sesion_aula_activa
    ON sesiones_aula (aula_id) WHERE activa = true;

-- ── QR Dinámicos ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS qr_dinamicos (
    id         SERIAL PRIMARY KEY,
    aula_id    INTEGER NOT NULL REFERENCES aulas(id),
    codigo     TEXT NOT NULL,
    activo     BOOLEAN DEFAULT true,
    expiracion TIMESTAMP NOT NULL,
    creado_en  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Registro de Accesos ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS registro_accesos (
    id                   SERIAL PRIMARY KEY,
    aula_id              INTEGER REFERENCES aulas(id),
    usuario_id           INTEGER,
    sesion_id            INTEGER REFERENCES sesiones_aula(id) ON DELETE SET NULL,
    accion               VARCHAR(50) NOT NULL,
    motivo               VARCHAR(100),
    estado_aula_snapshot VARCHAR(20),
    timestamp            TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Vista de anomalías ────────────────────────────────────────
CREATE OR REPLACE VIEW v_anomalias AS
SELECT
    ra.id,
    ra.aula_id,
    a.nombre  AS aula_nombre,
    ra.usuario_id,
    ra.accion,
    ra.motivo,
    ra.estado_aula_snapshot,
    ra.timestamp
FROM registro_accesos ra
JOIN aulas a ON a.id = ra.aula_id
WHERE ra.accion = 'denegado';

-- ── Histórico Resumido de Accesos ────────────────────────────
CREATE TABLE IF NOT EXISTS historico_accesos_diario (
    id              SERIAL PRIMARY KEY,
    fecha           DATE NOT NULL,
    aula_id         INTEGER REFERENCES aulas(id) ON DELETE CASCADE,
    edificio_id     INTEGER REFERENCES edificios(id) ON DELETE CASCADE,
    total_exitosos  INTEGER DEFAULT 0,
    total_denegados INTEGER DEFAULT 0,
    hora_pico       INTEGER,
    creado_en       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(fecha, aula_id)
);



-- ============================================================
-- SEED DATA
-- ============================================================

-- ── Edificios ─────────────────────────────────────────────────
INSERT INTO edificios (nombre, codigo, direccion, pisos) VALUES
    ('Edificio K', 'K', 'Campus UTEQ — Zona Norte',       2),
    ('Edificio A', 'A', 'Campus UTEQ — Entrada Principal', 3),
    ('Edificio C', 'C', 'Campus UTEQ — Zona Sur',         2)
ON CONFLICT (codigo) DO NOTHING;

-- ── Aulas del Edificio K (8 aulas: 2 filas × 4) ──────────────
INSERT INTO aulas (nombre, edificio_id, piso, capacidad, estado) VALUES
    ('A-101', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 35, 'disponible'),
    ('A-102', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 30, 'disponible'),
    ('A-103', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 35, 'disponible'),
    ('A-104', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 30, 'disponible'),
    ('B-101', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 40, 'disponible'),
    ('B-102', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 35, 'disponible'),
    ('B-103', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 30, 'disponible'),
    ('B-104', (SELECT id FROM edificios WHERE codigo = 'K'), 1, 35, 'disponible')
ON CONFLICT (nombre, edificio_id) DO NOTHING;

-- ── Aulas del Edificio A (6 aulas: 2 filas × 3) ──────────────
INSERT INTO aulas (nombre, edificio_id, piso, capacidad, estado) VALUES
    ('A-201', (SELECT id FROM edificios WHERE codigo = 'A'), 2, 40, 'disponible'),
    ('A-202', (SELECT id FROM edificios WHERE codigo = 'A'), 2, 40, 'disponible'),
    ('A-203', (SELECT id FROM edificios WHERE codigo = 'A'), 2, 35, 'disponible'),
    ('B-201', (SELECT id FROM edificios WHERE codigo = 'A'), 2, 40, 'disponible'),
    ('B-202', (SELECT id FROM edificios WHERE codigo = 'A'), 2, 35, 'disponible'),
    ('B-203', (SELECT id FROM edificios WHERE codigo = 'A'), 2, 35, 'disponible')
ON CONFLICT (nombre, edificio_id) DO NOTHING;

-- ── Aulas del Edificio C (4 aulas: 2 filas × 2) ──────────────
INSERT INTO aulas (nombre, edificio_id, piso, capacidad, estado) VALUES
    ('A-301', (SELECT id FROM edificios WHERE codigo = 'C'), 1, 30, 'disponible'),
    ('A-302', (SELECT id FROM edificios WHERE codigo = 'C'), 1, 30, 'disponible'),
    ('B-301', (SELECT id FROM edificios WHERE codigo = 'C'), 1, 25, 'disponible'),
    ('B-302', (SELECT id FROM edificios WHERE codigo = 'C'), 1, 25, 'disponible')
ON CONFLICT (nombre, edificio_id) DO NOTHING;

-- ── Materias ──────────────────────────────────────────────────
INSERT INTO materias (nombre, codigo, area, creditos, horas_semana) VALUES
    ('Matemáticas Discretas',   'MAT-201', 'Ciencias Básicas', 6, 4),
    ('Programación Web',        'PRG-301', 'Ingeniería',       8, 6),
    ('Base de Datos Avanzadas', 'BDA-401', 'Ingeniería',       6, 4),
    ('Física Aplicada',         'FIS-101', 'Ciencias Básicas', 6, 4),
    ('Inglés Técnico',          'ING-201', 'Humanidades',      4, 3)
ON CONFLICT (codigo) DO NOTHING;

-- ── Grupos ────────────────────────────────────────────────────
INSERT INTO grupos (nombre, grado, turno, num_alumnos) VALUES
    ('3-A', '3er Semestre', 'matutino',    32),
    ('5-B', '5to Semestre', 'matutino',    28),
    ('1-A', '1er Semestre', 'vespertino',  35);

-- ============================================================
-- Users are created via  node seed.js  (uses bcrypt for hashing)
-- ============================================================
