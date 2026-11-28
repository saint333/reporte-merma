# 01 · Estado actual

## Stack (se conserva)

- **API:** Fastify, pg (Postgres), Zod, exceljs, Swagger UI en `/docs`.
- **Web:** React, Vite, PrimeReact, TanStack Query, react-router, Recharts.
- **Base:** Postgres con migraciones en `apps/api/db/migrations/`.
- **Despliegue:** Render (API) y Netlify (web), según `docs/05` y `docs/06`.

## Ya existía antes de este trabajo

- Dashboard gerencial con KPI, series mensuales y semanales, cortes por dimensión, Pareto, ABC y alertas (`/`, `/analisis`).
- Proyecciones por escenarios (`GET /api/v1/proyeccion`, tres escenarios tendencial, base y meta) con prueba de paridad A/B/C contra el Excel (requiere `PARITY_DATABASE_URL`).
- Historial de registros: filtros, búsqueda, paginación, edición, registro manual, historial por registro y exportación CSV (`/api/v1/registros.csv`, máximo 50,000 filas, BOM UTF-8).
- Carga de Excel con ETL (`POST /api/v1/cargas`, modos `append` y `replace`, deduplicación por hash, reporte de errores y observaciones). Límite de subida: 20 MB.
- Catálogo público de motivos y materiales (`/api/v1/catalogos`).

## Entregado en este trabajo

| Fase | Commit | Contenido |
|---|---|---|
| 1 | `506093b` | Acciones correctivas: migración `0006`, servicio, rutas y pantalla. |
| 2 | `f2abc7e` | Administración de motivos y materiales en `/catalogos`, con edición, activar/desactivar y auditoría (`merma.catalogo_historial`, migración `0007`). Rutas admin en `/api/v1/admin/catalogos/...`. |
| 3 | `3c801fe` | Importación por etapas: análisis con `modo=dry-run` (no escribe, no invalida caché), tarjeta de análisis en `/cargas`, usuario que carga registrado en `merma.carga.usuario` (migración `0008`). |
| 4 | `dd20af5` | Exportación a Excel con los mismos filtros que el CSV: `GET /api/v1/registros.xlsx` y botón "Descargar Excel" en Registros. |

## Verificación registrada

- API: `tsc --noEmit` sin errores. Pruebas contra `merma_test`: 62 pasan, 11 omitidas (la suite de paridad necesita `PARITY_DATABASE_URL`).
- Web: typecheck y build sin errores.
- Excel real: `dry-run` lee 1,795 filas, 1,788 válidas, 7 observadas, 0 errores, costo $20,383.75. `append` en base de prueba inserta 1,795 hechos y guarda usuario.
- Excel y CSV con los mismos filtros coinciden en 1,796 líneas.

## Lo que no se ha verificado

- Ninguna de las pantallas nuevas se abrió en navegador (`/cargas`, `/catalogos`, `/acciones-correctivas`, botón Excel).
- No hay script de lint en la web.

## Riesgos conocidos

- Autorización: si no hay sesión configurada (`sesion` vacía, solo desarrollo y pruebas), la escritura queda abierta. Producción debe configurar el secreto de sesión.
- Los registros que se guardan sin token quedan con usuario `desarrollo`, y las acciones correctivas también.

- El manejador global de errores no mapea `ZodError`: un cuerpo inválido devuelve 500 en lugar de 422 (pre-existente, en `apps/api/src/http/errores.ts`).
- `db:migrate` usa `DATABASE_URL`, no `TEST_DATABASE_URL`. Hay que pasar la URL de prueba explícitamente.
- Un servidor de desarrollo en el puerto 8000 puede apuntar a la base principal. Verificar el proceso antes de probar escrituras.
