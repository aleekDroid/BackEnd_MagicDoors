# Magic Doors - Backend

Servidor unificado de producción en Node.js + Express + PostgreSQL.

## Arquitectura

El backend opera como un servidor fusionado (server-prod.js) escuchando en el puerto 3000 y conectando con la base de datos unificada magic_doors.

```
BackEnd_MagicDoors/
├── server-prod.js         - Punto de entrada principal (puerto 3000)
├── seed.js               - Script de carga de usuarios de prueba con contraseñas encriptadas
├── servicio-aulas/       - Controladores y rutas para aulas, edificios, materias y grupos
└── servicio-usuarios/    - Controladores y rutas para autenticación (2FA) y gestión de usuarios
```

## Requisitos

- Node.js 18+
- PostgreSQL 14+
- Usuario `postgres` configurado en el archivo `.env` o variables de entorno por defecto.

## Configuración e Instalación de Base de Datos

### Proyecto Supabase nuevo y vacío

Ejecuta `servicio-aulas/src/config/schema_supabase.sql` en el SQL Editor del
proyecto nuevo después de sustituir el correo y el hash bcrypt del primer
administrador en el editor. El script incluye datos ficticios para visualizar
la aplicación; las cuentas ficticias no tienen una contraseña válida.
Activa RLS y revoca el acceso directo de `anon` y `authenticated` a las
tablas, la vista y las secuencias. El backend debe conectarse mediante una
credencial de base de datos con los permisos necesarios, nunca desde el
navegador. No lo ejecutes sobre una base existente de Magic Doors.

No subas el SQL editado con correo o hash al repositorio. No uses `seed.js`:
crea cuentas con contraseñas de prueba conocidas.

Si el esquema se creó antes de agregar el rol de limpieza, ejecuta una vez
`servicio-aulas/src/config/add_rol_limpieza.sql`. Esto también asigna ese rol
a las dos cuentas ficticias de limpieza, si existen.

### Base local de desarrollo

1. Crear la base de datos unificada:

```bash
psql -U postgres -c "CREATE DATABASE magic_doors;"
```

2. Aplicar los esquemas y parches de migración:

```bash
psql -U postgres -d magic_doors -f servicio-aulas/src/config/migration_v2_cloud.sql
psql -U postgres -d magic_doors -f servicio-aulas/src/config/alter_add_hardware.sql
```

3. Poblar usuarios de prueba:

```bash
node seed.js
```

## Iniciar el Servidor

```bash
npm install
node server-prod.js
```

O utilizando npm:

```bash
npm run start
```

## Variables de Entorno

Consulta `.env.example` para los nombres de las variables. Copia el ejemplo a
`.env` para desarrollo y configura los secretos directamente en Render para
producción; nunca los subas al repositorio.

El servidor acepta `DATABASE_URL` o las variables individuales `DB_*`; si
`DATABASE_URL` está definida, tiene prioridad. El envío de correos usa
`BREVO_API_KEY` y `BREVO_SENDER_EMAIL`, que debe ser un remitente verificado
en Brevo. Si falla el envío, el inicio de sesión informa el error.
`BREVO_USER` y `BREVO_PASSWORD` no se utilizan para el envío por API.

Con `DATABASE_URL`, el servidor exige TLS y verifica el certificado y el
nombre del servidor. Si se requiere una CA específica, configura el PEM
completo en `DB_SSL_CA`; acepta saltos de línea reales o `\n`. No incluyas
certificados ni opciones `ssl` en la URL; `sslmode=require` y
`sslmode=verify-full` son aceptados y se sustituyen por la verificación
estricta del servidor.

El servidor utiliza las siguientes variables por defecto (o desde el archivo `.env`):

- PORT: 3000
- DB_USER: postgres
- DB_PASSWORD: (según configuración local)
- DB_HOST: localhost
- DB_PORT: 5432
- DB_NAME: magic_doors
- JWT_SECRET: secreto

En producción, `DATABASE_URL` y las dos variables de Brevo son obligatorias,
y `JWT_SECRET` debe tener al menos 32 caracteres; el servidor no arranca si
faltan.
Genera un secreto aleatorio y no lo compartas. Aún faltan controles de
seguridad y la prueba real de conexión TLS antes de producción.

## Endpoints Principales

### Autenticación e Identidad (/api/usuarios)

- POST /api/usuarios/login: Inicia sesión e involucra verificación 2FA.
- POST /api/usuarios/verificar-2fa: Valida el código de 6 dígitos enviado/generado.
- GET /api/usuarios: Lista usuarios (Requiere rol admin).
- POST /api/usuarios/registro: Registra nuevos usuarios (requiere rol admin).

### Edificios (/api/edificios)

- GET /api/edificios: Lista los edificios activos (acepta ?incluirInactivos=true para panel admin).
- GET /api/edificios/:id: Obtiene un edificio específico.
- POST /api/edificios: Crea un nuevo edificio (Requiere rol admin).
- PUT /api/edificios/:id: Actualiza un edificio (Requiere rol admin).

### Aulas (/api/aulas)

- GET /api/aulas: Lista aulas (acepta filtro ?edificio_id=X).
- GET /api/aulas/anomalias: Consulta la vista de anomalías registradas.
- PATCH /api/aulas/:id/status: Fuerza la apertura/cierre de puerta.

### Materias y Grupos

- Catálogos CRUD disponibles bajo /api/materias y /api/grupos.

## Autenticación y Autorización

Los endpoints protegidos requieren el encabezado:

```
Authorization: Bearer <token>
```

## Retención de registros

La purga automática y el endpoint manual `POST /api/dashboard/backups/run`
están deshabilitados para conservar los registros en PostgreSQL. Los archivos
locales de respaldo no son almacenamiento persistente en Render. Supervisa el
espacio de la base de datos y configura respaldos y recuperación antes de
definir una política de purga.
