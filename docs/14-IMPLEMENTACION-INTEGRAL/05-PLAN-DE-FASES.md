# 05 · Plan de fases pendientes

Las fases 1 a 4 de este trabajo ya están hechas (ver `01-ESTADO-ACTUAL.md`). Este plan cubre lo pendiente. Cada fase termina con un commit y las verificaciones indicadas, y sin coautor en el commit.

## Fase A · Correcciones previas (pequeñas y verificables)

- Mapear `ZodError` a 422 en `apps/api/src/http/errores.ts`, con prueba.
- Descargar reporte de errores de importación (CSV con fila, hoja, motivo del error).
- Verificar en navegador `/cargas`, `/catalogos`, `/acciones-correctivas` y el botón Excel.

**Salida:** pruebas de API pasan, prueba nueva de 422, typecheck y build web.

## Fase B · Importación completa

- Vista de hojas reconocidas, fuente o calculada.
- Confirmación con resumen de rechazadas.

**Salida:** pruebas de carga con sesión válida y sin sesión en producción (401).

## Fase C · Conciliación del Excel

- Auditar `PROYECCION_Y_PARETO` y `DASHBOARD_GERENCIAL`, celda por celda.
- Crear `07-CONCILIACION-EXCEL.md` con diferencias documentadas.
- Ajustar la pantalla de proyecciones para mostrar supuestos y no una sola cifra.

**Salida:** tabla de conciliación completa. No se declara "correcto" sin ella.

## Fase D · Dashboard y análisis

- Filtros globales completos (familia, gestionabilidad, periodo) aplicados a todos los componentes.
- Gráficos pendientes: composición por familia, dona por familia, impacto por programa, área responsable.
- Clic en barra que lleva al detalle filtrado.

**Salida:** prueba de que los filtros cambian KPI, gráfico y tabla con el mismo resultado del backend.

## Fase E · Administración

- Pantalla de materiales con acumulados y detalle histórico (`/materiales`). **Hecho**.
- Pantalla de programas (`/programas`). **Hecho**.
- Recomendación del motivo convertida en acción correctiva. **Hecho** (botón "Crear acción" en `/catalogos`, precarga en `/acciones-correctivas`).
- Registro de mermas: vista previa de costo y pallets, confirmación. **Hecho** (`POST /api/v1/registros/preview`).

**Salida:** pruebas de cálculo y de conversión de recomendación.

## Fase F · Roles y permisos

**Retirada.** El proyecto no tendrá roles (decisión del usuario). Ver `04`.

## Fase G · Reportes

- Reportes por periodo, material, motivo, programa, familia, gestionabilidad, materiales críticos, acciones y proyecciones. **Hecho**: `GET /api/v1/reportes.xlsx` y pantalla `/reportes`; el libro compone los servicios existentes en diez hojas (Resumen, Periodo, Materiales, Criticos, Motivos, Familias, Programas, Gestionabilidad, Acciones, Proyeccion).
- Exportación Excel con los mismos filtros; PDF si se aprueba una librería (ver nota). **Excel hecho**; PDF no se incluye.

**Nota PDF:** el proyecto no tiene una librería PDF. Antes de agregarla hay que consultarla con el proceso de selección de servicios o aprobarla explícitamente, porque el brief pide no añadir librerías si ya existe una solución.

**Salida:** prueba de exportación con filtros aplicados. **Hecho** en `api.test.ts` (fixture con filtro de familia y rechazo 422) y `api.parity.test.ts` (ETIQUETAS: 732 eventos, 5635.0527 y 41 materiales iguales al KPI).

## Orden recomendado

A → B → C → D → E → F (si aplica) → G.

C va antes de D porque los gráficos de proyección dependen de los supuestos conciliados.
