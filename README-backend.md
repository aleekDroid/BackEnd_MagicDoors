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

El servidor utiliza las siguientes variables por defecto (o desde el archivo `.env`):

- PORT: 3000
- DB_USER: postgres
- DB_PASSWORD: (según configuración local)
- DB_HOST: localhost
- DB_PORT: 5432
- DB_NAME: magic_doors
- JWT_SECRET: secreto

## Endpoints Principales

### Autenticación e Identidad (/api/usuarios)

- POST /api/usuarios/login: Inicia sesión e involucra verificación 2FA.
- POST /api/usuarios/verificar-2fa: Valida el código de 6 dígitos enviado/generado.
- GET /api/usuarios: Lista usuarios (Requiere rol admin).
- POST /api/usuarios/registro: Registra nuevos usuarios.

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
