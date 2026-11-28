# 02 · Brechas frente al brief

Estado según el brief: Hecho, Parcial, Pendiente o Decidir (ver `00-INDICE.md`).

## Pantallas (sección 4)

| Sección | Ruta sugerida | Ruta actual | Estado | Brecha |
|---|---|---|---|---|
| 4.1 Dashboard gerencial | `/dashboard` | `/` | Parcial | La ruta es distinta. Falta filtro global de familia y gestionabilidad aplicado a todos los componentes; falta bloque de acciones pendientes y matriz de gestionabilidad. |
| 4.2 Registro de mermas | `/mermas/nuevo` | `/registros/nuevo` | Parcial | Existe registro manual con vista previa de costo, pallets, semana, motivo resuelto y aviso de duplicado antes de confirmar (`POST /api/v1/registros/preview`). Falta autocompletado desde maestro a verificar. |
| 4.3 Historial | `/mermas` | `/registros` | Parcial | Hay filtros, orden, paginación y exportación. Faltan selección de columnas y edición con historial visible en tabla. |
| 4.4 Detalle de merma | `/mermas/:id` | `/registros/:id` | Hecho | Página propia con cantidad, valor unitario, costo, pallets equivalentes, fecha/semana/mes, gestión, área, origen y marca de duplicado. Incluye la trazabilidad del evento (`GET /api/v1/registros/:id/historial`) y enlaces a edición e historial del producto. |
| 4.5 Análisis | `/analisis` | `/analisis` | Parcial | Existe análisis por dimensión. Falta comparación entre periodos y análisis por área responsable. |
| 4.6 Materiales | `/materiales` | `/materiales` | Hecho | Acumulados por SKU con enlace al historial del producto; la administración del maestro sigue en `/catalogos`. |
| 4.7 Motivos | `/catalogos/motivos` | `/catalogos` (pestaña) | Parcial | Existe administración. Ruta distinta. Falta convertir recomendación en acción correctiva. |
| 4.8 Programas | `/programas` | `/programas` | Hecho | Acumulados por programa con enlace a sus registros. |
| 4.9 Proyecciones | `/proyecciones` | `/proyecciones` | Hecho | Página propia con los tres escenarios (tendencial, base, meta), supuestos editables (`meta_reduccion`, `semanas_restantes`, `umbral_atipico`), base del cálculo y semanas atípicas excluidas. Sigue disponible la tarjeta de `/analisis`. Paridad A/B/C contra el Excel con `PARITY_DATABASE_URL`. |
| 4.10 Acciones correctivas | `/acciones-correctivas` | `/acciones-correctivas` | Parcial | Implementado (fase 1). Falta conversión desde motivo y verificación visual. Evidencias como texto, no como archivo adjunto. |
| 4.11 Importación | `/importaciones` | `/cargas` | Parcial | Ver sección 4.11 abajo. |

## Importación (sección 4.11)

| Etapa | Estado | Brecha |
|---|---|---|
| 1. Seleccionar archivo | Hecho | Valida extensión y tamaño (20 MB). Falta mostrar fecha de carga en la etapa, no solo en historial. |
| 2. Analizar estructura | Parcial | `dry-run` analiza y solo lee las hojas fuente. Falta vista que liste hojas reconocidas, fuente y calculada. |
| 3. Previsualización | Parcial | Hay conteos y observaciones. Faltan materiales encontrados y motivos encontrados como conteo separado. |
| 4. Validación | Parcial | El ETL valida fechas, códigos, cantidades, motivos y catálogos. Revisar valores unitarios y campos obligatorios contra la lista del brief. |
| 5. Importación | Parcial | Transaccional. Falta resumen previo de confirmación con cantidad rechazada explícita. |
| 6. Resultado y reporte de errores | Hecho | La carga devuelve conteos, `detalle_errores` y `detalle_observaciones`. `/cargas` muestra ambos y descarga el reporte de errores en CSV. |

Restricción de importación única: **Pendiente.** Hoy cualquier usuario puede importar en cualquier momento. El brief pide que la carga inicial sea única y que una segunda carga requiera autorización explícita. Sin roles, el control se hace con el historial de `merma.carga` y una opción explícita en la petición. Ver `04-ROLES-Y-PERMISOS.md`.

## Gráficos (sección 5)

| Gráfico | Estado |
|---|---|
| 1. Evolución semanal | Parcial (existe serie semanal) |
| 2. Evolución mensual | Parcial (existe serie mensual) |
| 3. Composición por familia (apilado) | Pendiente (hay dona por familia, no apilado) |
| 4. Pareto combinado (barras + % acumulado) | Parcial (existe `ParetoCurva` y `GET /api/v1/pareto`; verificar que sea barras + línea) |
| 5. Dona por familia | Hecho (Dashboard, con clic al detalle filtrado) |
| 6. Ranking de motivos | Parcial |
| 7. Top 15 materiales | Parcial |
| 8. Impacto por programa | Hecho (Dashboard, con clic al detalle filtrado) |
| 9. Gestionabilidad | Parcial |
| 10. Comparación por área responsable | Hecho (Dashboard) |
| 11. Escenarios de proyección | Parcial |
| 12. Variación WoW y MoM | Parcial (WoW en consolidado; MoM a verificar) |

Clic en gráfico para ir al detalle filtrado: **Parcial.** Funciona en concentración por familia e impacto por programa del Dashboard; el resto de gráficos aún no navega.

## Reportes (sección 10)

| Reporte | Estado |
|---|---|
| Registros exportados (Excel y CSV) | Hecho |
| Por periodo, semanal, mensual | Hecho (hoja `Periodo` del reporte) |
| Por material, motivo, programa, familia, gestionabilidad | Hecho (hojas `Materiales`, `Motivos`, `Familias`, `Programas`, `Gestionabilidad`) |
| Materiales críticos, acciones correctivas, proyecciones | Hecho (hojas `Criticos`, `Acciones`, `Proyeccion`) |
| Exportación PDF | Pendiente (sin librería aprobada) |

## Backend (secciones 7 y 9)

| Requisito | Estado |
|---|---|
| Costo y pallets calculados en backend | Hecho en ETL y registros manuales. Pallets conciliados con el Excel en `api.parity.test.ts` (ver H13 de `01`). |
| Valor unitario histórico conservado | Verificar. |
| Endpoints de consolidado semanal | Parcial (existe serie semanal; falta composición por familia y WoW completo). |
| Auditoría de catálogos y acciones | Hecho (`catalogo_historial`, acciones correctivas). Falta auditoría uniforme de registros. |
| Permisos por rol en backend | No aplica. El proyecto no tendrá roles (ver `04-ROLES-Y-PERMISOS.md`). |
| Paginación en backend | Hecho en registros. |
