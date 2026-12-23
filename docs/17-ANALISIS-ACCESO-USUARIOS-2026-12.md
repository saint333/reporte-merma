# 17 · Análisis de acceso de usuarios y acciones · diciembre 2026

## 1. Caso reportado

El cliente indica que **otro usuario desea ingresar a la aplicación, pero no puede realizar ninguna acción**.

Este documento recoge lo que existía en el código y la documentación, las causas probables y los pasos recomendados. La sección 9 registra las decisiones confirmadas por el cliente y el alcance de la implementación.

## 2. Resumen de hallazgos

| Tema | Estado actual |
|---|---|
| Inicio de sesión | Existe. `POST /api/v1/auth/login` valida usuario y contraseña. |
| Cantidad de usuarios | **Uno solo.** El usuario y su contraseña salen de las variables de entorno `ADMIN_USER` y `ADMIN_PASSWORD_HASH`. |
| Tabla de usuarios | **No existe.** Ninguna migración crea una tabla de usuarios ni de roles. |
| Roles y permisos | **No existen.** El usuario que inicia sesión puede leer y escribir todo. |
| Rutas protegidas | Con sesión configurada, **todas las rutas `/api/v1`** exigen token Bearer, excepto `/api/v1/salud` y `/api/v1/auth/login`. |
| Escrituras | Registros (alta, edición, borrado), cargas, acciones correctivas y administración de catálogos exigen token válido. |
| Lecturas | KPIs, series, cortes, Pareto, proyección, alertas, registros, reportes e historial también exigen token si la API tiene sesión configurada. |
| Sesión en la web | Se guarda en `sessionStorage` (`merma.sesion`) y dura **8 horas**. |
| Menú de la web | Es el mismo para todos los usuarios. No se oculta ninguna pantalla por rol. |
| Producción | La API no arranca sin `ADMIN_USER`, `ADMIN_PASSWORD_HASH` y `SESSION_SECRET`. |

**Conclusión principal:** la aplicación es de **un solo usuario administrador**. Un “otro usuario” no puede ingresar con credenciales propias porque no existe en el sistema. Si recibe las credenciales del administrador, entra con acceso total; si no las recibe, la API responde `401`. Tampoco existe un perfil de solo lectura: cualquier usuario autenticado puede hacer todas las acciones.

## 3. Evidencia en el código

### 3.1. Un único usuario por variables de entorno

- `apps/api/src/config.ts` (`sesionDesde`): arma la sesión con `ADMIN_USER`, `ADMIN_PASSWORD_HASH` y `SESSION_SECRET`. Si falta una de las tres, falla la configuración. Si no hay ninguna, la sesión queda desactivada (solo desarrollo y pruebas).
- `apps/api/src/server.ts`: en `APP_ENV=production` lanza un error y no arranca si `config.sesion` es nulo.
- `render.yaml`: declara las tres variables como secretos sin valor (`sync: false`).
- `apps/api/scripts/hash-password.ts`: genera el hash scrypt para `ADMIN_PASSWORD_HASH`. No crea usuarios.

### 3.2. Login y token

- `apps/api/src/routes/sesion.ts`:
  - Compara el usuario recibido contra un único `opciones.usuario`.
  - Verifica la contraseña contra un único `opciones.passwordHash`.
  - Si no coincide, responde `401 CREDENCIALES_INVALIDAS` con el mensaje “Usuario o contraseña incorrectos”.
  - El hook `onRequest` exige token en todas las rutas `/api/v1/` salvo `/api/v1/salud` y `/api/v1/auth/login`. Sin token responde `401 SESION_REQUERIDA`.
  - El login tiene límite de 10 intentos por minuto por IP.
- `apps/api/src/http/sesion.ts`:
  - El token es un JWT simple firmado con HMAC-SHA256 (`sub`, `iat`, `exp`).
  - Dura 8 horas (`DURACION_SEGUNDOS = 8 * 60 * 60`).
  - No guarda rol ni permisos.
  - No hay revocación: un token sigue siendo válido hasta que expira.

### 3.3. Autorización de escrituras

- `apps/api/src/http/autorizacion.ts`: `exigirAutorizacion` valida el token. Si la API no tiene sesión configurada, deja pasar la escritura (comportamiento de desarrollo y pruebas).
- Llamadas a `exigirAutorizacion`:
  - `apps/api/src/routes/registros.ts` (`POST`, `PATCH`, `DELETE`).
  - `apps/api/src/routes/cargas.ts` (`POST /api/v1/cargas`).
  - `apps/api/src/routes/acciones.ts` (`POST`, `PATCH`, `DELETE`).
  - `apps/api/src/routes/catalogos-admin.ts` (`PUT`, `PATCH`).
- No hay comprobación de rol ni de propietario. Cualquier token válido permite todas las escrituras.

### 3.4. Base de datos

- Migraciones revisadas: `apps/api/db/migrations/0001` a `0009`. **No hay tabla de usuarios ni de roles.**
- Solo existen campos de auditoría de texto:
  - `merma.carga.usuario` (`0008_carga_usuario.sql`).
  - `merma.catalogo_historial.usuario` (`0007_catalogos_admin.sql`).
- El usuario que se guarda en esas tablas sale del token; si no hay sesión, queda `desarrollo`.

### 3.5. Frontend

- `apps/web/src/router.tsx`: `RutaProtegida` redirige a `/login` cuando `leerSesion()` devuelve nulo. No distingue roles.
- `apps/web/src/pages/LoginPage.tsx`: solo tiene usuario y contraseña. No hay registro ni recuperación de contraseña.
- `apps/web/src/lib/sesion.ts`: guarda `{ token, usuario, expira }` en `sessionStorage`. No guarda rol.
- `apps/web/src/components/layout/Sidebar.tsx`: muestra las mismas secciones a todos: Dashboard, Registros, Nuevo registro, Cargas, Materiales, Catálogos, Análisis, Proyecciones, Resumen semanal, Programas, Acciones correctivas y Reporte gerencial.
- `apps/web/src/lib/api.ts`: envía el token en `Authorization: Bearer` y, ante un `401`, borra la sesión y avisa al componente para volver al login.

### 3.6. Documentación que describe el acceso

- `docs/14-IMPLEMENTACION-INTEGRAL/04-ROLES-Y-PERMISOS.md`: decisión explícita de **no tener roles** y de no implementar una matriz de permisos por perfil. También dice que sin sesión configurada la escritura queda abierta (aplica a desarrollo y pruebas).
- `docs/11-AUDITORIA-PROYECTO.md`: confirma que la escritura exige sesión, que `ADMIN_TOKEN` desapareció y que en producción no hay modo abierto.
- `README.md` y `docs/operacion/despliegue.md`: describen el login único y las tres variables de producción.
- `docs/09A-ACTA-DECISIONES.md` (D6): todavía habla de `ADMIN_TOKEN` y de carga abierta. Esa descripción está desactualizada respecto al código.
- `apps/api/.env.example`: todavía documenta `ADMIN_TOKEN` y no incluye `ADMIN_USER`, `ADMIN_PASSWORD_HASH` ni `SESSION_SECRET`. También está desactualizado y puede confundir a quien configure un entorno local o un nuevo despliegue.

## 4. Por qué “otro usuario no puede realizar ninguna acción”

Sin más datos del cliente, estas son las causas posibles, en orden de probabilidad:

1. **El usuario no existe en la aplicación.** No hay alta de usuarios. Si intenta entrar con un nombre distinto de `ADMIN_USER`, el login responde `401 CREDENCIALES_INVALIDAS`. No puede consultar ni escribir nada.
2. **No tiene token o el token expiró.** Si su pestaña no tiene sesión guardada, la web lo manda a `/login`. Si el token venció (8 horas), la siguiente petición responde `401` y la web borra la sesión. En ambos casos no puede hacer ninguna acción.
3. **La API responde `401 SESION_REQUERIDA`.** Con sesión configurada, todas las rutas `/api/v1` (incluidas las lecturas) exigen token. Si una pantalla o herramienta llama a la API sin la cabecera `Authorization`, falla.
4. **No existe un perfil de solo lectura.** Si el cliente espera que otra persona entre a consultar sin poder editar, hoy no es posible: o entra con el usuario administrador y puede todo, o no entra.
5. **Problema de entorno o red.** CORS con un origen no permitido, `VITE_API_URL` mal configurada en Netlify o la API dormida en Render pueden impedir las peticiones. En ese caso el error no es de permisos, sino de conexión o `CORS`.
6. **El “otro usuario” es la misma sesión de administrador en otro dispositivo.** La sesión vive en `sessionStorage` de cada pestaña/dispositivo. No se comparte entre dispositivos. Cada persona debe iniciar sesión con las credenciales disponibles.

## 5. Diagnóstico rápido antes de cambiar código

Para confirmar el caso exacto, pedir al cliente o revisar con la persona afectada:

- [ ] ¿Qué usuario intenta ingresar y con qué contraseña? (No pedir ni compartir la contraseña del administrador por escrito si no es necesario.)
- [ ] ¿Ve el formulario de login o ya entra a la aplicación?
- [ ] ¿Qué mensaje o código aparece? Por ejemplo: “Usuario o contraseña incorrectos”, `401 SESION_REQUERIDA`, `401 NO_AUTORIZADO`, error de conexión.
- [ ] ¿Qué acción intenta realizar? ¿Consultar el dashboard, registrar una merma, editar, cargar un Excel, crear una acción correctiva?
- [ ] ¿En qué navegador, dispositivo y URL?
- [ ] ¿Debe solo consultar o también editar y cargar datos?
- [ ] ¿Cuántas personas y cuántos perfiles necesita el cliente?

Comprobaciones técnicas útiles:

```bash
# Estado público de la API: indica si exige token para cargas
curl -fsS "https://merma-api.onrender.com/api/v1/salud"

# Una ruta de lectura sin token debe responder 401 si la sesión está configurada
curl -i "https://merma-api.onrender.com/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11"

# Inicio de sesión (usar credenciales válidas, no pegarlas en documentos)
curl -i -X POST "https://merma-api.onrender.com/api/v1/auth/login" \
  -H "content-type: application/json" \
  -d '{"usuario":"<usuario>","password":"<clave>"}'
```

En el navegador, con DevTools → Network:

- Si el login devuelve `401`, la causa es credenciales inexistentes o incorrectas.
- Si la app carga pero las acciones devuelven `401`, la sesión falta o expiró.
- Si las peticiones fallan antes de responder, revisar CORS, `VITE_API_URL` o la API dormida.
- Si una persona necesita permisos limitados, hoy no existe control para eso.

## 6. Pasos a seguir recomendados

### Fase 0 · Confirmar el problema y la necesidad (sin código)

1. Hacer el diagnóstico de la sección 5.
2. Confirmar con el cliente si el “otro usuario” debe:
   - solo consultar;
   - registrar y editar mermas;
   - cargar Excel y administrar catálogos;
   - administrar usuarios.
3. Confirmar si el cliente acepta la solución de **usuarios con roles** o solo necesita una segunda cuenta con el mismo acceso.

**No recomendado:** compartir el usuario y la contraseña del administrador. Hoy esa es la única forma de que otra persona entre, pero impide auditar quién hizo cada cambio y da acceso total, incluida la carga con modo `replace` que borra los eventos actuales.

### Fase 1 · Decisión funcional

Definir una matriz mínima de perfiles. Propuesta:

| Acción | Lectura | Editor | Administrador |
|---|---|---|---|
| Ver dashboard, análisis, registros, reportes | Sí | Sí | Sí |
| Registrar, editar y borrar mermas | No | Sí | Sí |
| Acciones correctivas y catálogos | No | Sí | Sí |
| Cargar Excel, historial de cargas y modo `replace` | No | No | Sí |
| Administrar usuarios y roles | No | No | Sí |

La decisión debe quedar firmada por el cliente. También hay que definir si el administrador actual se migra como primer usuario y quién será el responsable de crear las cuentas.

### Fase 2 · Implementación recomendada (multiusuario con roles)

Es la solución completa y deja de depender de variables de entorno para cada persona.

1. **Base de datos (nueva migración `0010_usuarios.sql`):**
   - Crear `merma.usuario` con: `id`, `nombre_usuario` único, `nombre`, `password_hash`, `rol` (`lectura`, `editor`, `admin`), `activo`, `creado_en`, `actualizado_en` y `ultimo_acceso`.
   - Mantener el hash con el mismo formato `scrypt$<sal>$<hash>` de `apps/api/src/http/sesion.ts`.
   - Insertar el administrador inicial de forma segura (por script o migración guiada, sin guardar contraseñas en el repositorio).
2. **Backend de autenticación:**
   - `apps/api/src/routes/sesion.ts`: el login busca el usuario activo en la tabla, verifica el hash y emite el token con `sub` y `rol`.
   - `apps/api/src/http/sesion.ts`: agregar `rol` a la carga del token y a `verificarToken`.
   - Mantener `SESSION_SECRET` y la duración de 8 horas. Considerar reducirla o agregar renovación.
   - Definir un bootstrap con `ADMIN_USER`/`ADMIN_PASSWORD_HASH` solo para crear o recuperar el primer administrador, o retirarlos cuando exista la tabla.
3. **Backend de autorización:**
   - Reemplazar el uso uniforme de `exigirAutorizacion` por un control con permiso o rol mínimo por ruta.
   - Aplicar en `registros.ts` (escrituras), `acciones.ts`, `catalogos-admin.ts` y `cargas.ts` (carga solo `admin`).
   - El hook global sigue exigiendo sesión en todas las rutas `/api/v1` excepto salud y login.
   - Las lecturas quedan permitidas para cualquier usuario activo con sesión válida.
   - Responder `403 PROHIBIDO` con mensaje claro cuando el rol no alcance.
   - Registrar el nombre real del usuario en la auditoría (`merma.carga.usuario`, acciones y catálogos).
4. **Administración de usuarios:**
   - Endpoints solo para `admin`: listar, crear, cambiar rol, activar/desactivar y restablecer contraseña.
   - Guardar auditoría de altas, cambios de rol y desactivaciones.
   - Desactivar un usuario debe impedir nuevos logins. Si se quiere expulsarlo de inmediato, agregar revocación (por ejemplo, comparar `token_version` o una lista de sesiones), porque hoy un token sigue válido hasta 8 horas.
   - Reutilizar `npm run auth:hash` o exponer la generación de hash en el alta.
5. **Frontend:**
   - Guardar `rol` en `Sesion` (`apps/web/src/lib/sesion.ts`).
   - Crear un guard por rol en `apps/web/src/router.tsx` además de `RutaProtegida`.
   - En `apps/web/src/components/layout/Sidebar.tsx`, ocultar “Cargas”, “Catálogos” y la administración de usuarios según corresponda.
   - Ocultar o deshabilitar botones de crear, editar, borrar y cargar en las pantallas para el rol `lectura`.
   - Mostrar un mensaje claro ante `403`.
   - Agregar una pantalla de administración de usuarios (solo `admin`).
6. **Configuración y documentación:**
   - Actualizar `README.md`, `docs/operacion/despliegue.md`, `docs/14-IMPLEMENTACION-INTEGRAL/04-ROLES-Y-PERMISOS.md`, `docs/09A-ACTA-DECISIONES.md` y `render.yaml`.
   - Corregir `apps/api/.env.example` para que use las variables actuales (`ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`) y no `ADMIN_TOKEN`.
   - Indicar en el login que las cuentas las crea el administrador.
7. **Pruebas y verificación:**
   - Unitarias: token con rol, expiración y firma.
   - Integración: login de usuario inexistente/inactivo, `401` sin token, `403` por rol en cada escritura, `200/201` para los roles permitidos, carga solo para `admin`.
   - Web: typecheck, pruebas de `sesion.ts` y build.
   - Prueba manual con dos usuarios reales: uno de lectura y uno editor.
   - Actualizar `openapi.json` si cambian esquemas.

### Fase 3 · Alternativa mínima (si solo se necesita una segunda cuenta con el mismo acceso)

Si el cliente no quiere roles todavía:

- Agregar igualmente la tabla `merma.usuario` y sacar el login de las variables de entorno, pero con un único rol `admin` para todos.
- Crear un script CLI para agregar usuarios y contraseñas.
- Mantener el resto del comportamiento actual.

Es menos trabajo que los roles, pero no resuelve el riesgo de que cualquier persona pueda borrar datos o cargar un Excel en modo `replace`.

### Fase 4 · Despliegue y cierre

1. Ejecutar la migración en Neon con `npm run db:migrate`.
2. Configurar las variables de entorno necesarias en Render y redesplegar.
3. Crear los usuarios definidos por el cliente y entregar credenciales por un canal seguro.
4. Probar en producción: login del nuevo usuario, acción permitida y acción denegada.
5. Confirmar con el cliente el resultado y dejar registrada la matriz de permisos.

## 7. Riesgos y puntos abiertos

- **Credenciales compartidas:** si el cliente insiste en una solución inmediata, debe saber que compartir el administrador da acceso total y deja trazabilidad ambigua.
- **Sesión de 8 horas sin revocación:** desactivar a un usuario no invalida su token actual.
- **`sessionStorage`:** la sesión no se comparte entre pestañas o dispositivos nuevos; cada persona debe iniciar sesión.
- **Sin recuperación de contraseña:** hoy no hay flujo de “olvidé mi contraseña”.
- **Documentación desactualizada:** `.env.example` y D6 del acta pueden provocar una configuración incorrecta si alguien los sigue al pie de la letra.
- **Modo `replace`:** cualquier usuario con acceso completo puede borrar todos los eventos actuales y cargar solo los del archivo nuevo. Con roles, debe quedar reservado al administrador.

## 8. Datos que faltan para cerrar el diagnóstico

- Identidad del usuario afectado y mensaje exacto que recibe.
- Si el problema ocurre al iniciar sesión o después de entrar.
- Acción concreta que intenta hacer.
- Perfil que necesita y cantidad de usuarios.

Con esos datos se puede confirmar si el caso se resuelve solo con una cuenta nueva o si requiere implementar la matriz de roles.

## 9. Decisiones confirmadas por el cliente · diciembre 2026

El cliente confirmó una **cuenta fija adicional de solo lectura**, además del administrador actual.

### 9.1. Perfil de la cuenta nueva

| Punto | Decisión |
|---|---|
| Cantidad de cuentas nuevas | Una sola |
| Perfil | Solo lectura total |
| Vistas permitidas | Dashboard, Registros, Reportes y Resumen semanal |
| Vistas ocultas y bloqueadas | Nuevo registro, Cargas, Materiales, Catálogos, Análisis, Proyecciones, Programas y Acciones correctivas |
| Botones de escritura | No ve crear, editar, borrar ni cargar |
| Filtros y “Corte” del Dashboard | Sí puede usarlos |
| Costos y montos | Sí puede verlos |
| Descargas desde Registros y Reportes | Sí puede descargar |
| Configuración de la cuenta | Segundo usuario fijo por variables de entorno |
| Usuario y contraseña | Los propone el equipo; se configuran como secretos en Render |

### 9.2. Alcance de la implementación

1. Agregar las variables `LECTURA_USER` y `LECTURA_PASSWORD_HASH` a la configuración de la API, junto con `ADMIN_USER`, `ADMIN_PASSWORD_HASH` y `SESSION_SECRET`.
2. El login acepta dos usuarios fijos: el administrador (acceso total) y el usuario de lectura.
3. El token incluye el rol del usuario.
4. La API rechaza con `403 PROHIBIDO` las escrituras y las rutas de las vistas ocultas para el rol de lectura.
5. La web guarda el rol en la sesión, oculta las vistas y botones no permitidos y bloquea el acceso directo por URL.
6. Se mantiene el acceso del administrador sin cambios.
7. La contraseña del usuario de lectura se guarda solo como hash scrypt. Cambiarla exige actualizar la variable en Render y redesplegar.

### 9.3. Nota de despliegue

Para habilitar la cuenta hay que definir `LECTURA_USER` y `LECTURA_PASSWORD_HASH` en Render antes de desplegar. Si se define una, hay que definir la otra. El hash se genera con:

```bash
cd apps/api
npm run auth:hash -- "<contraseña-segura>"
```

Los valores concretos no se guardan en el repositorio.
