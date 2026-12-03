# Magic Doors — Backend

API HTTP en Node.js y Express para gestionar usuarios, edificios, aulas, sesiones y registros. Utiliza PostgreSQL como fuente de datos y Brevo para enviar el código de segundo factor.

> **Estado:** el despliegue se ha probado con datos ficticios. Los controladores incluyen flujos de QR y simulación, pero no hay una integración de cerraduras físicas verificada. Antes de usar datos reales o conectar un dispositivo se deben resolver los controles de seguridad, la disponibilidad y las pruebas descritos abajo.

## Arquitectura

`server-prod.js` es el punto de entrada usado por `npm start`: monta todas las rutas bajo `/api`, inicia un proceso de cierre lógico de sesiones y escucha en `PORT` (por defecto `3000`). Las carpetas `servicio-usuarios` y `servicio-aulas` contienen rutas y controladores que este proceso importa directamente; cada una crea su propio pool PostgreSQL.

Los servidores separados de esas carpetas y `api-gateway/` son alternativas heredadas: no son necesarios para el despliegue unificado y no exponen exactamente todas las rutas de este. No ejecutes ambas arquitecturas a la vez como si fueran el mismo servicio.

```text
Cliente / frontend
       │ HTTP(S), JSON, JWT en rutas protegidas
       ▼
server-prod.js ──► rutas y controladores ──► PostgreSQL
                            └──────────────► API HTTPS de Brevo (2FA)
```

## Requisitos e instalación

- Node.js 18 o superior, npm y PostgreSQL compatible. Para compartir versión con el frontend Angular 20, utiliza una versión de Node compatible con ambos, por ejemplo Node 22.12 o posterior dentro de la rama 22.
- Una base de datos de desarrollo o un proyecto Supabase independiente.
- Una cuenta Brevo, API key y remitente verificado para probar el inicio de sesión.

```powershell
npm ci
Copy-Item .env.example .env
```

Edita `.env` localmente sin compartirlo. Después:

```powershell
npm start
```

`GET http://localhost:3000/api/health` responde si el proceso HTTP está activo; **no verifica la conexión a la base, el correo ni la disponibilidad de hardware**.

## Variables de entorno

La lista de referencia sin secretos está en `.env.example`.

| Variable | Uso |
| --- | --- |
| `NODE_ENV` | Con `production`, habilita comprobaciones de configuración al iniciar. |
| `PORT` | Puerto HTTP; por defecto `3000`. |
| `DATABASE_URL` | URL PostgreSQL; tiene prioridad sobre los campos `DB_*`. Obligatoria en producción. |
| `DB_SSL_CA` | CA PEM opcional para verificar el certificado PostgreSQL cuando se usa `DATABASE_URL`; admite saltos reales o `\n`. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Conexión individual, principalmente para desarrollo. |
| `JWT_SECRET` | Firma de JWT; obligatorio y de al menos 32 caracteres en producción. |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Envío mediante la API de Brevo; obligatorios en producción. El remitente debe estar verificado. |

Con `DATABASE_URL`, `config/database.js` exige TLS con verificación de certificado y nombre del servidor. Se aceptan `sslmode=require` o `sslmode=verify-full`, pero se sustituyen por la verificación estricta; no se aceptan opciones `ssl`, certificados o claves en la URL. Configura la CA necesaria en `DB_SSL_CA`; no desactives la verificación para evitar errores de conexión. Las variables individuales `DB_*` no habilitan esta configuración TLS automáticamente.

En producción configura los secretos en el proveedor del servicio, no en Git. No copies credenciales, certificados privados, JWT, códigos 2FA ni datos reales a ejemplos, issues o logs.

## Base de datos

### Supabase nuevo y vacío

1. Revisa `servicio-aulas/src/config/schema_supabase.sql`: crea el esquema, activa RLS, revoca acceso directo de `PUBLIC`, `anon` y `authenticated`, e incorpora datos ficticios.
2. En el editor SQL de un proyecto **sin tablas de Magic Doors**, sustituye los marcadores del correo y hash bcrypt del primer administrador por valores propios. Genera el hash localmente y no guardes ni publiques una copia editada del script.
3. Ejecuta el script completo una sola vez. Las cuentas ficticias se crean sin una contraseña válida hasta que un administrador configure una.
4. Configura en el backend una credencial PostgreSQL con los permisos necesarios. El navegador no debe conectarse directamente con esa credencial.

Si el esquema se creó antes del rol de limpieza, revisa y ejecuta una vez `servicio-aulas/src/config/add_rol_limpieza.sql`: además de crear el rol, modifica las cuentas ficticias de limpieza si existen. No lo apliques a ciegas sobre datos existentes.

### PostgreSQL local

En una instancia local aislada y con `psql` instalado, desde la raíz del backend:

```powershell
psql -U postgres -c "CREATE DATABASE magic_doors;"
psql -v ON_ERROR_STOP=1 -U postgres -d magic_doors -f servicio-aulas\src\config\migration_v2_cloud.sql
psql -v ON_ERROR_STOP=1 -U postgres -d magic_doors -c "ALTER TABLE aulas ADD COLUMN IF NOT EXISTS tiene_hardware_fisico BOOLEAN DEFAULT false;"
psql -v ON_ERROR_STOP=1 -U postgres -d magic_doors -f servicio-aulas\src\config\add_rol_limpieza.sql
```

El script histórico crea el esquema inicial **y datos de ejemplo**, pero no configura RLS como el script de Supabase. El comando anterior agrega solo la columna: `alter_add_hardware.sql`, en cambio, marca aulas de ejemplo como hardware físico, sin conectar dispositivos. El script de limpieza también modifica las cuentas ficticias identificadas en él, si existen.

Para crear el primer administrador local, genera un hash bcrypt con la dependencia instalada:

```powershell
node -e "const r = require('node:readline').createInterface({ input: process.stdin, output: process.stdout }); r.question('Contraseña local (visible al escribir): ', p => { console.log(require('bcrypt').hashSync(p, 10)); r.close(); });"
```

Hazlo en una terminal privada: la contraseña será visible mientras escribes y el hash también es sensible. Inserta el administrador en la base local mediante un editor SQL privado o una sesión `psql`, sustituyendo los marcadores por tu propio correo y hash:

```sql
INSERT INTO usuarios (nombre, email, password, rol_id)
VALUES ('Administrador', '<correo-propio>', '<hash-bcrypt-generado>', 1);
```

No escribas la contraseña en texto plano en el SQL, el historial de comandos ni un archivo del repositorio. Revisa y protege también el historial de tu cliente SQL. `seed.js` crea cuentas con contraseñas conocidas: no lo ejecutes en bases compartidas ni de producción. Configura el correo del administrador para que pueda recibir el 2FA.

No apliques los scripts de inicialización a una base existente sin comprobar su contenido y tener una copia recuperable. `Database_MagicDoors` y las migraciones antiguas no son automáticamente equivalentes al esquema Supabase actual.

## Autenticación

1. `POST /api/usuarios/login` recibe `email` y `password`. Si son válidos, guarda un código de seis dígitos con vigencia de 10 minutos y lo envía por Brevo. Ante un fallo de envío responde `503`.
2. `POST /api/usuarios/verificar-2fa` recibe `email` y `codigo`; consume el código y devuelve un JWT de sesión con vigencia de 8 horas.
3. En rutas protegidas utiliza `Authorization: Bearer <token>`. `401` indica ausencia de token o credenciales/código rechazados según el endpoint; `403` indica token rechazado o falta de autorización.

La base almacena hashes bcrypt de contraseñas. Los roles del esquema actual son `1` administrador, `2` usuario/docente y `3` limpieza. El servidor exige rol `1` en las rutas marcadas como administrador.

## API

Todas las rutas siguientes incluyen el prefijo `/api`. Los permisos reflejan el middleware actual, no una recomendación de seguridad.

| Método y ruta | Acceso | Función |
| --- | --- | --- |
| `GET /health` | Público | Estado del proceso HTTP. |
| `POST /usuarios/login`, `POST /usuarios/verificar-2fa` | Público | Autenticación y 2FA. |
| `POST /usuarios/registro`, `GET /usuarios` | Administrador | Crear y listar usuarios. |
| `GET /usuarios/roles`, `GET /usuarios/profesores`, `GET /usuarios/:id`, `GET /usuarios/:id/qr` | Autenticado | Roles, docentes, usuario y QR de docente. |
| `PUT /usuarios/:id`, `DELETE /usuarios/:id`, `PATCH /usuarios/:id/password` | Administrador | Actualizar, desactivar y cambiar contraseña. |
| `GET /edificios`, `GET /edificios/:id` | Autenticado | Consultar edificios; `?incluirInactivos=true` incluye inactivos. |
| `POST /edificios`, `PUT /edificios/:id` | Administrador | Crear o actualizar edificio y cantidad de aulas. Reducir `numAulas` intenta eliminar aulas sobrantes. |
| `GET /aulas`, `GET /aulas/:id` | Autenticado | Consultar aulas; `?edificio_id=...` filtra por edificio. |
| `POST /aulas`, `PUT /aulas/:id` | Administrador | Crear y actualizar aulas. |
| `GET /aulas/historial` | Administrador | Últimos registros de acceso. |
| `GET /aulas/sesiones/todas`, `GET /aulas/anomalias` | Autenticado | Sesiones y anomalías. |
| `PUT /aulas/sesiones/:id`, `DELETE /aulas/sesiones/:id` | Administrador | Modificar o eliminar sesión. |
| `PATCH /aulas/:id/status`, `POST /aulas/:id/sesion` | Autenticado | Cambiar estado lógico o activar sesión. |
| `POST /aulas/:id/qr`, `POST /aulas/:id/generar-qr-aula`, `GET /aulas/:id/qr-activo` | Autenticado | Crear o consultar QR de aula. |
| `POST /aulas/:id/validar-acceso` | Autenticado | Validación lógica por usuario y sesión; puede modificar estado y registrar acceso. |
| `POST /aulas/acceso-iot`, `POST /aulas/verificar-qr-dinamico` | Público | Contratos de validación experimentales; **no autentican el dispositivo**. |
| `GET /materias`, `GET /grupos` | Autenticado | Consultar catálogos. |
| `POST`, `PUT /:id`, `DELETE /:id` en `/materias` y `/grupos` | Administrador | Modificar catálogos. |
| `GET /dashboard/stats`, `GET /dashboard/analytics?dias=7` | Autenticado | Indicadores y analítica; `dias` se limita a 1–90. |
| `GET /dashboard/backups`, `POST /dashboard/backups/run` | Administrador | Lista archivos locales; la ejecución manual está deshabilitada y devuelve `503`. |

Para los campos exactos de cada operación consulta las rutas y controladores. Los permisos actuales son amplios en algunas operaciones: por ejemplo, cambiar estado o solicitar el QR de un docente requiere sesión, pero no necesariamente administrador. Deben revisarse antes de producción.

## QR e integración IoT: estado actual

Hay dos QR distintos y no intercambiables:

- **Docente:** `GET /api/usuarios/:id/qr` devuelve `qr_token`, un JWT de 24 horas. `POST /api/aulas/acceso-iot` recibe `{ "qr_token": "...", "aula_id": 1 }` y responde con `abrir` y `motivo`; consulta una sesión activa y una ventana de 15 minutos antes/después. No registra ese intento ni envía una orden física.
- **Aula:** `POST /api/aulas/:id/qr` genera un JSON serializado guardado en `qr_dinamicos`. `POST /api/aulas/verificar-qr-dinamico` recibe `{ "codigo_qr": "..." }` y comprueba si el código sigue activo y vigente. La respuesta `abrir: true` no identifica ni autentica a un dispositivo o usuario.

Ambos validadores están expuestos sin autenticación de dispositivo. El JWT de docente y el de sesión comparten secreto; el flujo de validación y los permisos necesitan revisión. No interpretes `abrir`, `OPEN_DOOR`, `CLOSE_DOOR`, `delayMs` o `tiene_hardware_fisico` como una orden ya entregada o confirmada por hardware. No existe aquí un transporte de comandos, identidad de dispositivo, confirmación física ni firmware comprobado.

## Tareas periódicas y retención

El proceso unificado llama a `cierreAutomatico` al iniciar y comprueba cada minuto si debe ejecutarlo en el minuto 10 de cada hora. Cambia estados lógicos de sesiones y aulas cuya hora de fin ya pasó; **no envía un comando a la cerradura**. Utiliza `America/Mexico_City` en esa consulta, mientras otros flujos consultan la hora de la base de datos: unifica y prueba zonas horarias antes de usar horarios reales.

El cierre depende de que el proceso esté ejecutándose. Un servicio que duerme o reinicia, incluidas modalidades gratuitas, no garantiza su ejecución puntual.

La purga automática y el endpoint manual están deshabilitados. El código histórico `logBackupService.js` genera `.json.gz` solo de ciertos registros y puede purgarlos si se invoca directamente: **no es un respaldo completo de PostgreSQL** y el disco local de un servicio alojado puede ser efímero. Mantén y prueba respaldos persistentes fuera del servicio antes de definir una política de retención.

## Pruebas y diagnóstico

```powershell
npm test
```

Las pruebas existentes usan `node --test`; cubren partes de configuración, TLS, registro, login y retención, pero no prueban una cerradura ni todos los flujos con una base y Brevo reales.

- Si falla PostgreSQL, verifica host, usuario, contraseña, red y certificado CA; no imprimas la URL con credenciales.
- Si el 2FA no llega, revisa el remitente verificado y los errores de Brevo sin copiar códigos ni claves.
- Si `/health` responde pero otras rutas fallan, comprueba la conexión real a la base y las variables; el health no es una prueba de dependencias.
- Un QR válido no prueba que exista un dispositivo ni que una puerta se haya movido.

Antes de una puesta en producción pública hacen falta límites de intentos para login/2FA, revisión de permisos y validación de entradas, autenticación de dispositivos, control de secretos, respaldos restaurables, observabilidad, pruebas de horarios y una evaluación de seguridad integral. El repositorio incluye datos y credenciales de prueba históricas: nunca las uses fuera de un entorno aislado.
