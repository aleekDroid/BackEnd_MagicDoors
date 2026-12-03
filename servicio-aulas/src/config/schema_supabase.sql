-- Proyecto Supabase nuevo y vacío, con datos ficticios para demostración.
-- Sustituye el correo y el hash bcrypt del administrador antes de ejecutar.
BEGIN;
SET LOCAL search_path = public;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = ANY (ARRAY['roles', 'usuarios', 'edificios', 'aulas',
              'materias', 'grupos', 'sesiones_aula', 'qr_dinamicos',
              'registro_accesos', 'historico_accesos_diario', 'v_anomalias'])
    ) THEN
        RAISE EXCEPTION 'El esquema requiere un proyecto sin tablas de Magic Doors';
    END IF;
END $$;

-- ── Roles ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
    id     SERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE
);

INSERT INTO roles (id, nombre) VALUES (1, 'admin'), (2, 'usuario'), (3, 'limpieza');
SELECT setval(pg_get_serial_sequence('roles', 'id'), 3);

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

ALTER TABLE aulas ADD COLUMN IF NOT EXISTS tiene_hardware_fisico BOOLEAN DEFAULT false;

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE edificios ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE materias ENABLE ROW LEVEL SECURITY;
ALTER TABLE grupos ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesiones_aula ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_dinamicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE registro_accesos ENABLE ROW LEVEL SECURITY;
ALTER TABLE historico_accesos_diario ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE roles, usuarios, edificios, aulas, materias, grupos,
    sesiones_aula, qr_dinamicos, registro_accesos, historico_accesos_diario,
    v_anomalias FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE roles_id_seq, usuarios_id_seq, edificios_id_seq,
    aulas_id_seq, materias_id_seq, grupos_id_seq, sesiones_aula_id_seq,
    qr_dinamicos_id_seq, registro_accesos_id_seq, historico_accesos_diario_id_seq
    FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    admin_email text := 'CAMBIAR_CORREO_ADMIN';
    admin_hash text := 'CAMBIAR_HASH_BCRYPT';
BEGIN
    IF position('@' IN admin_email) = 0 THEN
        RAISE EXCEPTION 'Configura el correo del administrador antes de ejecutar';
    END IF;
    IF admin_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' THEN
        RAISE EXCEPTION 'Configura el hash bcrypt completo del administrador antes de ejecutar';
    END IF;

    INSERT INTO usuarios (nombre, email, password, rol_id, departamento)
    VALUES ('Administrador', admin_email, admin_hash, 1, 'Administración');
END $$;

-- Las cuentas ficticias no tienen una contraseña válida hasta que un admin la cambie.
INSERT INTO usuarios (nombre, email, password, rol_id, telefono, departamento) VALUES
    ('Ana Torres', 'ana.torres@example.test', 'CUENTA_SIN_CONTRASENA', 2, '5550100001', 'Matemáticas'),
    ('Luis Vega', 'luis.vega@example.test', 'CUENTA_SIN_CONTRASENA', 2, '5550100002', 'Informática'),
    ('Sofia Cruz', 'sofia.cruz@example.test', 'CUENTA_SIN_CONTRASENA', 2, '5550100003', 'Ciencias'),
    ('Daniel Rios', 'daniel.rios@example.test', 'CUENTA_SIN_CONTRASENA', 2, '5550100004', 'Idiomas'),
    ('Elena Salas', 'elena.salas@example.test', 'CUENTA_SIN_CONTRASENA', 3, '5550100005', 'Limpieza'),
    ('Marco Luna', 'marco.luna@example.test', 'CUENTA_SIN_CONTRASENA', 3, '5550100006', 'Limpieza'),
    ('Patricia Flores', 'patricia.flores@example.test', 'CUENTA_SIN_CONTRASENA', 1, '5550100007', 'Administración');

INSERT INTO edificios (nombre, codigo, direccion, pisos) VALUES
    ('Edificio A', 'A', 'Campus Principal', 2),
    ('Edificio B', 'B', 'Campus Norte', 2),
    ('Edificio C', 'C', 'Campus Sur', 2);

INSERT INTO aulas (nombre, edificio_id, piso, capacidad, estado)
SELECT 'A-' || piso || LPAD(numero::text, 2, '0'), e.id, piso, 30,
       CASE WHEN e.codigo = 'C' AND piso = 2 AND numero = 4 THEN 'mantenimiento' ELSE 'disponible' END
FROM edificios e
CROSS JOIN generate_series(1, 2) AS piso
CROSS JOIN generate_series(1, 4) AS numero;

INSERT INTO materias (nombre, codigo, area, creditos, horas_semana) VALUES
    ('Matemáticas Discretas', 'MAT-201', 'Matemáticas', 6, 4),
    ('Programación Web', 'PRG-301', 'Informática', 8, 6),
    ('Bases de Datos', 'BDA-401', 'Informática', 6, 4),
    ('Física Aplicada', 'FIS-101', 'Ciencias', 6, 4),
    ('Inglés Técnico', 'ING-201', 'Idiomas', 4, 3);

INSERT INTO grupos (nombre, grado, turno, num_alumnos) VALUES
    ('1-A', '1er semestre', 'matutino', 30),
    ('3-A', '3er semestre', 'matutino', 32),
    ('5-B', '5to semestre', 'vespertino', 28);

INSERT INTO sesiones_aula (aula_id, profesor_id, profesor_nombre, materia_id,
    materia_nombre, materia_codigo, grupo_id, grupo_nombre, hora_inicio,
    hora_fin, dias_semana, activa)
SELECT a.id, u.id, u.nombre, m.id, m.nombre, m.codigo, g.id, g.nombre,
       datos.hora_inicio::time, datos.hora_fin::time, '1,2,3,4,5', false
FROM (VALUES
    ('A', 'A-101', 'ana.torres@example.test', 'MAT-201', '1-A', '08:00', '10:00'),
    ('A', 'A-102', 'luis.vega@example.test', 'PRG-301', '3-A', '10:00', '12:00'),
    ('B', 'A-101', 'sofia.cruz@example.test', 'FIS-101', '1-A', '12:00', '14:00'),
    ('B', 'A-102', 'daniel.rios@example.test', 'ING-201', '5-B', '14:00', '16:00'),
    ('C', 'A-101', 'luis.vega@example.test', 'BDA-401', '5-B', '16:00', '18:00')
) AS datos(edificio, aula, profesor, materia, grupo, hora_inicio, hora_fin)
JOIN edificios e ON e.codigo = datos.edificio
JOIN aulas a ON a.edificio_id = e.id AND a.nombre = datos.aula
JOIN usuarios u ON u.email = datos.profesor
JOIN materias m ON m.codigo = datos.materia
JOIN grupos g ON g.nombre = datos.grupo;

-- Actividad ficticia de los últimos 30 días para las gráficas.
INSERT INTO registro_accesos (aula_id, usuario_id, accion, motivo, estado_aula_snapshot, timestamp)
SELECT a.id, u.id,
       CASE WHEN n % 7 = 0 THEN 'denegado' ELSE 'entrada' END,
       CASE WHEN n % 7 = 0 THEN 'simulacion_fuera_de_horario' ELSE 'simulacion_acceso' END,
       'disponible',
       CURRENT_DATE - (n % 30) * INTERVAL '1 day' + (8 + n % 11) * INTERVAL '1 hour'
FROM generate_series(1, 180) AS n
JOIN aulas a ON a.id = 1 + (n % 24)
JOIN usuarios u ON u.id = 2 + (n % 4);

COMMIT;
