# 04 · Permisos y control de operaciones

## Decisión

El proyecto **no tendrá roles** (Administrador, Gerencia, Producción, Almacén, Calidad, Auditor). Se descarta el apartado de roles del brief y no se implementa una matriz de permisos por perfil. Coincide con `docs/13-PLAN-TABLERO-ALMACEN.md`, que deja los roles fuera de alcance.

Las secciones 9 y 11 del brief sobre permisos por perfil quedan **fuera de alcance** por esta decisión.

## Qué se mantiene

- Autenticación por token (`verificarToken` en `apps/api/src/http/sesion.ts`; `extraerBearer` en `apps/api/src/routes/sesion.ts`).
- **Sin sesión configurada, la escritura queda abierta** (`apps/api/src/http/autorizacion.ts`). Solo es aceptable en desarrollo y pruebas. Producción debe configurar el secreto de sesión antes de exponer la API.
- El usuario de auditoría sale del token cuando hay sesión válida; sin token queda `desarrollo` (en `merma.carga.usuario`, acciones correctivas y catálogos).

## Importación sin autorización adicional

- Importar el Excel no pide autorización extra. El inicio de sesión ya autoriza la carga.
- No hay opción `autorizar_recarga` ni restricción de carga única por perfil.
- Sin sesión configurada (desarrollo y pruebas), la carga queda abierta como el resto de escrituras.
- Cada carga queda registrada en `merma.carga` con su usuario y su hash de archivo.

## Criterio de salida

- Con sesión válida, `POST /api/v1/cargas` procesa el archivo sin parámetros adicionales.
- Sin sesión en producción, la carga responde 401 `NO_AUTORIZADO`.
- Prueba de ambos casos en la API.


El brief pide que la carga inicial sea única, salvo autorización explícita. Sin roles, el control se hace así:

- Registrar en base que la carga inicial ya se realizó (la tabla `merma.carga` ya guarda cada importación).
- Si ya existe una carga `append` o `replace` completada, la API rechaza una nueva carga con 409 y un mensaje claro.
- Una carga posterior requiere una opción explícita en la petición (por ejemplo `autorizar_recarga: true`) y deja constancia en la auditoría.

**Pendiente de decidir:** si la opción explícita basta como control o si debe protegerse con el secreto de sesión. Propuesta: exigir sesión válida para la opción; sin sesión configurada, se permite (comportamiento actual de desarrollo).

## Criterio de salida

- La segunda carga sin autorización devuelve 409 y no escribe nada.
- La carga con autorización explícita se ejecuta y queda registrada.
- Pruebas de ambos casos en la API.
