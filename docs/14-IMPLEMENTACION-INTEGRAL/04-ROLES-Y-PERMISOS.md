# 04 · Permisos y control de operaciones

## Decisión

El proyecto usa **dos usuarios fijos por variables de entorno**, sin tabla de usuarios ni administración de cuentas:

- **Administrador** (`ADMIN_USER` / `ADMIN_PASSWORD_HASH`): acceso total, incluidas cargas, edición, borrado, catálogos y acciones correctivas.
- **Lectura** (`LECTURA_USER` / `LECTURA_PASSWORD_HASH`): solo consulta y descarga. No puede escribir ni abrir vistas ocultas.

El login emite un token de 8 horas con el rol (`admin` o `lectura`). El token se firma con `SESSION_SECRET`.

## Permisos del rol lectura

| Recurso | Acceso |
|---|---|
| Dashboard, Registros, Reportes, Resumen semanal | Sí |
| Historial de producto y detalle de registro | Sí (solo lectura) |
| Descargas CSV/Excel/PDF desde Registros y Reportes | Sí |
| Filtros y selector “Corte” | Sí |
| Costos y montos | Sí |
| Nuevo registro, Cargas, Materiales, Catálogos, Análisis, Proyecciones, Programas, Acciones correctivas | No |
| Crear, editar, borrar y cargar | No |

La API responde `403 PROHIBIDO` a cualquier escritura o ruta oculta para el rol lectura. La web oculta las vistas y botones no permitidos y redirige al Dashboard si se escribe una URL oculta.

## Qué se mantiene

- Autenticación por token (`verificarToken` en `apps/api/src/http/sesion.ts`; `extraerBearer` en `apps/api/src/routes/sesion.ts`).
- **Sin sesión configurada, la escritura queda abierta** (`apps/api/src/http/autorizacion.ts`). Solo es aceptable en desarrollo y pruebas. Producción debe configurar las variables de sesión; si no, la API no arranca.
- El usuario de auditoría sale del token cuando hay sesión válida; sin token queda `desarrollo` (en `merma.carga.usuario`, acciones correctivas y catálogos).

## Importación sin autorización adicional

- Importar el Excel no pide autorización extra. El inicio de sesión del administrador ya autoriza la carga.
- No hay opción `autorizar_recarga` ni restricción de carga única por perfil.
- Sin sesión configurada (desarrollo y pruebas), la carga queda abierta como el resto de escrituras.
- Cada carga queda registrada en `merma.carga` con su usuario y su hash de archivo.

## Criterio de salida

- Con sesión válida de administrador, `POST /api/v1/cargas` procesa el archivo sin parámetros adicionales.
- Sin sesión en producción, la carga responde 401 `SESION_REQUERIDA` (escritura sin token) o `NO_AUTORIZADO` según el punto de entrada.
- Con sesión de lectura, la carga y las rutas de vistas ocultas responden `403 PROHIBIDO`.
- Pruebas de ambos casos en la API.
