# Auditoría de datos, gráficos y reportes — diciembre 2026

Fecha de corte de la revisión: 2026-12-17.

> **Nota de vigencia (2026-12-21):** esta auditoría corresponde al libro `REPORTE MERMA .PISO PACKING (1).xlsx` y se conserva con sus hallazgos. El libro `REPORTE MERMA .PISO PACKING (2).xlsx` (2,147 registros, rango hasta 2026-12-19 y semana 49) se documenta en [`16-PARIDAD-PACKING-2026-12.md`](./16-PARIDAD-PACKING-2026-12.md).

## 1. Resumen ejecutivo

Se contrastó el libro **`REPORTE MERMA .PISO PACKING (1).xlsx`** contra una copia temporal de la base (`merma_audit`), cargada con el ETL y consultada mediante los endpoints reales de la API (`app.inject`).

**Resultado de la conciliación principal: correcta.** Los totales de eventos, costo, cantidades, pallets equivalentes, SKUs, catálogo de motivos, meses, semanas, cortes, Pareto y resumen semanal coinciden entre el Excel nuevo y la API.

Se detectaron, sin embargo, **tres problemas altos de interpretación/reportes**, un problema de calidad de datos en el maestro nuevo y varios desajustes menores de UI/contratos:

1. La proyección ignora filtros de programa/familia/mes/gestión, pero el dashboard y los reportes filtrados la muestran como si correspondiera al corte filtrado.
2. La alerta `sin-clasificar` cuenta cualquier motivo con gestionabilidad **Por Auditar** y los llama “sin motivo”; en el libro nuevo no existe ningún registro `SIN CLASIFICAR`, por lo que la alerta y su enlace no son coherentes.
3. El PDF afirma que la clase A concentra **100.0%** del costo, cuando en realidad concentra **79.56%**.
4. La comparación semana contra semana usa la última semana incompleta como si fuera completa (caída falsa de 93.1% en el rango completo).
5. Cuatro materiales nuevos NATURIPE tienen eventos con costo 0 porque no tienen valor unitario en `DATOS`; además `skus_con_merma` los excluye y quedan 83 SKUs contados frente a 87 SKUs con eventos.

No se modificó código de producción durante esta auditoría. Este documento deja el seguimiento priorizado.

---

## 2. Alcance y método

- **Libro fuente:** `REPORTE MERMA .PISO PACKING (1).xlsx` (hojas `DATOS`, `CATALAGO DE MOTIVOS`, `RESUMEN A SEMANA`, `REJISTRO DIARIO`).
- **Base temporal:** `merma_audit`, creada y migrada en el contenedor local `merma-db`, sin tocar la base `merma`.
- **Carga:** `npx tsx src/etl/cli.ts --file "../../REPORTE MERMA .PISO PACKING (1).xlsx" --mode append`.
- **API:** consultas reales a `/meta`, `/kpis`, `/series/mensual`, `/series/semanal`, `/cortes/*`, `/pareto`, `/proyeccion`, `/alertas`, `/resumen-semanal`, `/materiales` y `/reportes.*`.
- **Contraste independiente:** lectura del Excel con Python/openpyxl, cálculo de agregados desde las filas fuente y comparación con las respuestas de la API.
- **Frontend:** revisión de código de páginas, KPIs, gráficos y alertas. No se abrió el dashboard en navegador en esta revisión.

---

## 3. Conciliación Excel nuevo vs API

### 3.1 Totales principales

| Indicador | Campaña 08/05–11/11 (Excel) | Campaña 08/05–11/11 (API) | Todo el registro 08/05–14/12 (Excel) | Todo el registro 08/05–14/12 (API) |
|---|---:|---:|---:|---:|
| Eventos | 1,629 | 1,629 | 2,074 | 2,074 |
| Costo total (USD) | 15,659.4153 | 15,659.4153 | 21,497.4495 | 21,497.4495 |
| Cantidad | 2,137,696.50 | — | 2,720,132.50 | — |
| Pallets equivalentes | 15.205430 | 15.205430 | 21.721031 | 21.721031 |
| SKUs distintos con eventos | 77 | 77 | 87 | 87 (KPI informa 83 con costo > 0) |
| Materiales en maestro | 112 | 112 | 112 | 112 |
| Motivos en catálogo | 15 | 15 | 15 | 15 |
| Semanas ISO | 28 (S19–S46) | 28 | 33 (S19–S51) | 33 |

### 3.2 Verificaciones que coinciden exactamente

- **Cortes por motivo, familia, programa, gestión y área:** costo y eventos coinciden con la suma directa de filas del Excel para la campaña. Ejemplos: `ROTURA DE EMBALAJES` 709 eventos / $4,226.3173; `APILADO` 406 / $3,340.9489; `ETIQUETAS` 748 / $5,535.7477; `CLAMSHELL` 463 / $5,160.3251; `GENÉRICO` 681 / $11,735.1851; `Controlable` 1,424 / $11,939.3347.
- **Serie mensual:** los 7 meses de la campaña coinciden al centavo (mayo $162.3657 … septiembre $7,138.9082; noviembre parcial $1,336.4795).
- **Pareto campaña:** 77 SKUs; 17 clase A, 25 clase B y 35 clase C; top 15 acumula $12,001.9464 y 76.64%. Los primeros SKUs coinciden en orden y costo (`31030001` $2,732.9744; `13080001` $1,259.6755; `31030003` $1,105.2784…).
- **Resumen semanal semana 50:** la API devuelve 37 materiales y 44,631 unidades, igual que la hoja `RESUMEN A SEMANA` y que la suma de filas de la semana 50.
- **Pallets equivalentes:** los factores de los 108 materiales del libro viejo coinciden exactamente con `pallets-referencia.ts`; los 4 materiales nuevos tienen factor asignado y no faltan códigos. Los pallets calculados desde filas del Excel coinciden con la API a 6 decimales.
- **Duplicados:** se detectan 4 pares exactos (fecha, código, cantidad y motivo coincidentes): 2026-07-10 (`28100022`, 90; `28100023`, 365) y 2026-07-25 (`28100023`, 925; `28100038`, 666), todos con motivo `ETIQUETADO AL VACÍO`. El ETL los marca y la alerta los reporta; se suman como en el Excel.
- **Reportes:** los endpoints `.xlsx` y `.pdf` responden correctamente (23,441 y 85,461 bytes en la campaña). No hubo errores HTTP ni excepciones en las consultas auditadas.

### 3.3 Anomalía del propio archivo Excel

La fila `TOTAL GENERAL MERMAS REGISTRADAS` de `REJISTRO DIARIO` tiene las fórmulas:

- `=SUBTOTAL(109,J4:J2064)`
- `=SUBTOTAL(109,O4:O2064)`

Pero los datos llegan hasta la fila **2077**. Las 13 filas de la fila 2065 a 2077 (todas del 2026-12-14) quedan fuera del total del Excel:

| Concepto | Total real de filas | Fila `TOTAL GENERAL` | Diferencia |
|---|---:|---:|---:|
| Cantidad | 2,720,132.50 | 2,718,263.50 | 1,869.00 |
| Costo | $21,497.4495 | $21,433.3463 | $64.1032 |

**La aplicación calcula bien** el total real (suma las 2,074 filas). El error está en el libro fuente y conviene corregirlo en el Excel para evitar conciliaciones manuales erróneas. También `RESUMEN A SEMANA` es una tabla estática solo de la semana 50, no un resumen dinámico histórico.

---

## 4. Hallazgos priorizados

### H-01 · Alta · La proyección ignora filtros, pero el dashboard y los reportes la muestran como filtrada

- **Evidencia:** `apps/api/src/services/proyeccion.ts` línea 16 usa solo `whereRango(desde, hasta)` y agrupa por `semana_iso`; no usa `where(filtros)`. La respuesta declara `alcance: "global"` y una nota, pero el dashboard llama `proyeccionQuery(filtros)` (`DashboardPage.tsx:51`) y pasa ese resultado al KPI **Cierre meta** (`KpiStrip.tsx:30,81`). Los reportes también llaman `obtenerProyeccion(pool, filtros)` (`reportes.ts:168`).
- **Comprobación:** con `familia=ETIQUETAS`, la merma total filtrada es $5,535.7477, pero la proyección devuelve exactamente los mismos valores que sin filtro (acumulado $15,659.4153, cierre meta $17,857.6837, base $18,375.3387). La respuesta filtrada y la no filtrada son idénticas.
- **Impacto:** un gerente que filtra por familia, programa o gestión ve un “Cierre meta” y un “Acumulado” que no corresponden a su selección. En el Excel/PDF filtrado, la hoja `Proyeccion` y la narrativa de cierre también muestran cifras globales mezcladas con indicadores filtrados.
- **Corrección sugerida:** opción A: aplicar todos los filtros a la proyección (y a la serie semanal dentro de `where`); opción B: mantenerla global, pero en dashboard/reportes mostrar explícitamente “Proyección global (sin filtros de dimensión)” y no presentarla junto a KPIs filtrados sin aclaración. En cualquier caso, el reporte filtrado debe ser consistente.
- **Estado (2026-12-17): resuelto.** `obtenerProyeccion` ahora usa `where(filtros)` y une `dim_material`/`dim_motivo`; la respuesta declara `alcance: "filtrado"` y los textos de `ProyeccionesPage`/`KpiStrip` se actualizaron. Comprobado contra el libro nuevo: con `familia=ETIQUETAS`, acumulado $5,535.7477 (igual al KPI filtrado), cierre meta $6,476.9929 y reporte filtrado $5,535.7477; sin filtro se mantiene $15,659.4153 / $17,857.6837. Se agregaron pruebas de filtros por programa, familia, gestión y mes en `api.test.ts`, y se actualizó la prueba de paridad.

### H-02 · Alta · Alerta “sin clasificar” cuenta `Por Auditar` y enlaza a `SIN CLASIFICAR`, que no existe en el libro nuevo

- **Evidencia:** `apps/api/src/services/alertas.ts:89` filtra `mo.gestionabilidad = 'Por Auditar'`; el título usa “registros sin motivo” (línea 236) y la acción envía a `/registros?motivo=SIN%20CLASIFICAR` (línea 240). El dashboard busca únicamente la clave `SIN CLASIFICAR` (`DashboardPage.tsx:55-56`) y muestra el bloque “Pendientes de clasificar”; el `AlertList` enlaza con `enlaceAlerta` (`AlertList.tsx:126`).
- **Comprobación:** en la campaña los 10 registros con gestión `Por Auditar` son todos del motivo **`RECEPCION`** ($1,051.9381); `SIN CLASIFICAR` tiene **0** registros. En todo el registro: 27 `Por Auditar` = 16 `RECEPCION` + 11 `MANTENIMIENTO` ($1,298.2124), y `SIN CLASIFICAR` sigue en 0.
- **Impacto:** la alerta dice “10 registros sin motivo” cuando sí tienen motivo catalogado (`RECEPCION`), y al hacer clic en “Ver registros” el listado queda vacío. Además el bloque “Pendientes de clasificar” del dashboard no aparece aunque la alerta exista. El libro nuevo añadió `RECEPCION` y `MANTENIMIENTO` como motivos `Por Auditar`, lo que expuso el problema.
- **Corrección sugerida:** decidir la regla de negocio:
  - Si “por auditar” es el concepto válido: cambiar título a “Registros por auditar”, contar por `gestionabilidad = 'Por Auditar'`, enlazar con `/registros?gestion=Por%20Auditar` y unificar el bloque del dashboard para usar la misma consulta.
  - Si solo `SIN CLASIFICAR` es el concepto: filtrar `mo.codigo = 'SIN CLASIFICAR'`.
- **Estado (2026-12-17): resuelto.** Se aplicó la opción de **Por Auditar** como concepto válido: la alerta (ahora `por-auditar`) cuenta todos los motivos con gestionabilidad `Por Auditar`, titula “registros por auditar” y enlaza a `/registros?gestion=Por%20Auditar`. El bloque del dashboard “Pendientes por auditar” usa el mismo corte `gestion=Por Auditar`, por lo que alerta, enlace y bloque comparten conteo. En el libro nuevo la campaña muestra 10 registros / $1,051.94 (todos `RECEPCION`) y el rango completo 27 / $1,298.21 (16 `RECEPCION` + 11 `MANTENIMIENTO`).
  - Actualizar pruebas y textos.

### H-03 · Alta · El PDF informa que la clase A concentra 100% del costo

- **Evidencia:** `apps/api/src/services/reportes.ts:157` llama a `obtenerPareto(pool, { ...filtros, limite: 1000 })`. Eso hace que `resumen.costo_top` y `resumen.participacion_top` sumen **todos** los SKUs, no solo la clase A. Luego `reporte-pdf.ts:1071` redacta: “La clase A agrupa ${clase_a} materiales críticos que concentran ${participacion_top} del costo total (${costo_top})”.
- **Comprobación campaña:** clase A = 17 SKUs; costo clase A = **$12,459.1116**, que es **79.56%** del total. El PDF muestra 100.0% ($15,659.4153). El límite `1000` anula el resumen por clase.
- **Impacto:** cifra falsa en el reporte gerencial PDF sobre el peso real del grupo crítico. El Excel no usa ese texto, pero la narrativa PDF sí.
- **Corrección sugerida:** no derivar el peso de clase A desde `resumen` con `limite=1000`. Calcular en Pareto un resumen separado por clase (`costo_clase_a`, `participacion_clase_a`) o agregar en el servicio de reporte las filas con `clase_abc.startsWith("A")`. Añadir prueba de regresión con la campaña (17 SKUs, 79.56%, $12,459.11).
- **Estado (2026-12-17): resuelto.** `obtenerPareto` agrega `costo_clase_a` y `participacion_clase_a` al resumen y el PDF usa esos campos en la narrativa Pareto. Comprobado con el libro nuevo, campaña: 17 SKUs, $12,459.1116 y 79.56% del costo total; el PDF se genera correctamente. Se actualizaron tipos del frontend y pruebas de resumen/Pareto.

### H-04 · Alta · Variación semanal, alerta WoW y promedio usan semanas incompletas como si fueran completas

- **Evidencia:** `kpis.ts:57-65` agrupa por `semana_iso` y toma las dos últimas semanas con datos; `series.ts:78-80` genera semanas desde el lunes de `desde` al lunes de `hasta` y `alertas.ts` también agrupa por `semana_iso`. La campaña por defecto termina miércoles 11/11 y el rango completo termina lunes 14/12.
- **Comprobación:**
  - Campaña: semana 46 (9–11/11, 3 días) $478.4988 vs semana 45 completa $857.9807 → variación **-44.23%**.
  - Todo el registro: semana 51 (solo 14/12, 1 día) $75.9724 vs semana 50 $1,105.956 → variación **-93.13%** y alerta “**Caída de 93.1% en la última semana**”.
  - Semana 19 (campaña, solo 8/05, 1 día) $0.2904 y semana 46 son tratadas como semanas completas en los promedios. Excluir ambas semanas distintas de S39 cambia el promedio ajustado de $452.6539 a $469.7146; prorratear por días da $476.3480 (impacto en cierre base de +$102 a +$142, según criterio). El impacto principal es en la variación y la alerta, no tanto en el promedio.
- **Impacto:** el KPI “Variación última semana”, la alerta `variacion-wow` y la narrativa PDF pueden mostrar caídas fuertes que solo reflejan días faltantes de calendario.
- **Corrección sugerida:** distinguir semanas completas/parciales (`dias_con_datos` o días transcurridos del rango); para WoW comparar misma ventana de días o usar solo semanas completas; en la proyección/promedio marcar o prorratear semanas parciales; no disparar alerta de caída por una semana parcial. Actualizar pruebas.
- **Estado (2026-12-17): resuelto.** Se agregó un cálculo común de ventanas semanales: KPI, alerta `variacion-wow` y serie comparan el mismo tramo de días cuando una semana es parcial, y la serie expone `es_parcial` y `dias_en_rango`. Serie y proyección prorratean a 7 días las semanas parciales y la proyección informa `semanas_parciales`. Comprobado con el libro nuevo: campaña compara S46 contra S45 en el mismo tramo (variación -15.48%, sin comparar 3 días contra 7); rango completo no muestra la caída de 93.1% del lunes 14/12; promedio ajustado de campaña $476.2978 (S19 y S46 prorrateadas) y del rango completo $578.6222 (S19 y S51). Se agregaron pruebas unitarias y de integración.

### H-05 · Media · AlertList muestra la variación porcentual como si fuera dinero

- **Evidencia:** `alertas.ts` entrega para `variacion-wow` un valor de razón (ej. `-0.9313`) y `AlertList.tsx:122` hace `{money(alerta.valor)}` para todas las alertas.
- **Comportamiento:** la alerta “Caída de 93.1% en la última semana” muestra abajo **-$0.93**. En el rango completo aparece este caso; en la campaña no se dispara el umbral de 50% (es -44.23%), pero sí queda mal formateado si se dispara.
- **Corrección sugerida:** agregar un tipo/formato a la alerta (`moneda`, `porcentaje`, etc.) o usar `valor` como costo de variación y un campo separado para el porcentaje. No formatear tasas con `money()`.
- **Estado (2026-12-17): resuelto.** La API agrega `formato` (`moneda` o `porcentaje`) a cada alerta. `variacion-wow` usa `porcentaje`; el resto, `moneda`. `AlertList` formatea el valor según ese campo y una prueba de formateo cubre `-0.9313` → `-93.1%` y costos como `$1,051.94`.

### H-06 · Media · Materiales NATURIPE sin precio: eventos con costo 0 y conteo de SKUs inconsistente

- **Datos del libro nuevo:** 4 materiales nuevos en `DATOS` sin valor unitario: `24030042` CAJA CRTN 12X18 OZ NATURIPE, `24030043` CAJA CRTN 12X1 PINTA NATURIPE, `28100057` ETIQ. TAPA PINTA NATURIPE y `28100058` ETIQ. TAPA 18 OZ NATURIPE. Tienen 1 evento cada uno el 2026-12-09 (318 unidades en total), con `VALOR UNITARIO = 0` y `COSTO TOTAL = 0` en el Excel.
- **Efecto en la API:** `kpis.ts:54` cuenta `count(distinct codigo_material) filter (where costo_total > 0)`; `pareto.ts` hace `having sum(r.costo_total) > 0`; `materiales.ts` no filtra por costo. Resultado en “Todo el registro”: **87 SKUs con eventos**, pero KPI/Pareto dicen **83 SKUs con merma**; la hoja `Materiales` del Excel exportado lista 87 filas y el resumen muestra 83. El PDF también usa 83 (“materiales con merma” en Pareto) mientras la merma total no incluye el costo de esos 4 SKUs.
- **Impacto:** subestimación del costo de diciembre (no cuantificable sin precio) y contradicción de conteos en la misma pantalla/reporte.
- **Corrección sugerida:** completar los valores unitarios en `DATOS`; decidir si “SKU con merma” debe contar cualquier SKU con eventos (87) o solo con costo valorizado (83) y aplicar el mismo criterio en KPI, Pareto y Materiales; documentar en el tooltip. Idealmente incluir una alerta de calidad por “materiales con eventos y costo 0”.
- **Estado (2026-12-17): resuelto.** Se unificó el criterio: “SKU con merma” cuenta todo material con eventos, incluso si su costo es $0 por falta de valor unitario. KPI, Pareto, Materiales, PDF y Excel usan el mismo criterio; el libro nuevo muestra 87 SKUs. Los 4 NATURIPE sin precio quedan al final del Pareto con clase C y costo $0; su valor no se inventó. Se agregó la alerta `materiales-sin-precio` (4 materiales, 4 eventos, 318.00 unidades) y una nota visible en KPI, Materiales, Análisis, Dashboard y reportes. Para cerrar el costo, completa el valor unitario de estos materiales en `DATOS` o en el catálogo; los eventos históricos conservan su snapshot en $0.

### H-07 · Media · La vista por defecto (corte 11/11) oculta 27% del costo del libro nuevo

- **Evidencia:** `apps/web/src/lib/filters.ts:6-8` fija `CAMPANIA` del 2026-05-08 al 2026-11-11. `/meta` publica esa vista y “Todo el registro” hasta 2026-12-14. El libro nuevo tiene 445 eventos y **$5,838.0342 (27.16% del costo total)** posteriores al 11/11, con 10 SKUs nuevos respecto de la campaña (incluidos los 4 NATURIPE sin precio).
- **Impacto:** al abrir el dashboard sin cambiar la vista no se ve lo registrado entre el 12/11 y el 14/12. Puede ser correcto si la “campaña de 28 semanas” cerró el 11/11, pero no está claro en la UI ni en la documentación frente a un libro que sigue cargando datos.
- **Corrección sugerida:** confirmar con negocio si el corte de campaña sigue en 11/11 o debe extenderse; si se mantiene, etiquetar claramente “Campaña cerrada al 11/11 (no incluye datos posteriores)” y mostrar la fecha máxima disponible. Si continúa la campaña, actualizar la vista por defecto y las pruebas.
- **Estado (2026-12-17): resuelto el riesgo de ocultamiento; falta confirmación de negocio sobre el corte.** Se mantiene la campaña como vista por defecto, pero `/meta` la publica como “Campaña cerrada al 11/11 (no incluye datos posteriores)”. La barra superior muestra “Datos hasta 14/12/2026” y, cuando hay datos posteriores, aparece un aviso visible con un enlace “Ver todo el registro” que aplica el rango completo. Si negocio confirma que la campaña sigue abierta, el siguiente cambio es mover `CAMPANIA` al máximo disponible.

### H-08 · Media · Pruebas y documentación de paridad siguen ancladas al libro viejo

- **Evidencia:** `apps/api/tests/api.parity.test.ts` usa `REPORTE_MERMA_DIARIA_GERENCIAL_V7_DARK (1) (6).xlsx` y espera 1,795 registros, 108 materiales, 13 motivos, 1,618 eventos de campaña, $17,999.6033, 79 SKUs y 14.898022 pallets. El libro nuevo tiene 2,074 registros, 112 materiales, 15 motivos, 1,629 eventos, $15,659.4153, 77 SKUs con costo > 0 y 15.205430 pallets. La suite de paridad está condicionada a `PARITY_DATABASE_URL` (se omite si no está definida), por lo que el CI puede pasar sin validar el libro actual.
- **Corrección sugerida:** conservar el fixture viejo si se quiere compatibilidad, pero agregar un fixture/prueba de paridad del libro nuevo o parametrizar el libro; actualizar los documentos de conciliación para distinguir “libro histórico” y “libro vigente”. Referencias: `docs/08-PASO-06-CALIDAD-Y-RECONCILIACION.md`, `docs/14-IMPLEMENTACION-INTEGRAL/07-CONCILIACION-EXCEL.md`.
- **Estado (2026-12-17): resuelto.** Se agregó `tests/fixtures/libro-nuevo.json` y `tests/api.parity.libro-nuevo.test.ts` (12 pruebas) para el libro vigente, que incluye conciliación directa de la hoja `REJISTRO DIARIO`, campaña, rango completo, series, cortes, Pareto, proyección, alertas, filtros y reporte Excel. El CI crea `merma_parity`, carga el libro vigente y ejecuta la suite cuando el archivo está presente; como el libro está ignorado en git, en un checkout normal se omite y la suite queda disponible para ejecución local. La suite histórica (`api.parity.test.ts`) se conserva con `PARITY_DATABASE_URL`; `docs/08` y `docs/14/07-CONCILIACION-EXCEL.md` separan libro histórico y vigente.

### H-09 · Baja · Límite de Pareto 108 vs maestro de 112 materiales

- **Evidencia:** `apps/api/src/http/filtros.ts:68` valida `limite` máximo 108; `AnalisisPage` pide 108. El maestro nuevo tiene 112 materiales activos. Hoy no se alcanza el tope porque la campaña tiene 77 SKUs con costo y el rango completo 83 (87 con eventos), pero si se valorizan los 4 NATURIPE o entran más SKUs, se podrían omitir hasta 4 filas del Pareto.
- **Corrección sugerida:** subir el máximo a un valor holgado (p. ej. 500) o hacerlo depender del total de materiales activos; actualizar contrato OpenAPI y la página de análisis.
- **Estado (2026-12-17): resuelto.** El máximo de `limite` pasó de 108 a 500 en `filtros.ts`, `openapi.ts` y `AnalisisPage.tsx`; se regeneró `docs/api/openapi.json` y `api-schema.d.ts`. Se agregó prueba de `limite=500` (aceptado) y `limite=501` (422).

### H-10 · Baja · Etiqueta fija “Próximas 6 semanas” aunque el parámetro sea configurable

- **Evidencia:** `EscenariosProyeccion.tsx:46` muestra literal “Próximas 6 semanas”, mientras `ProyeccionesPage` permite cambiar `semanas_restantes` (1–52) y la API devuelve `parametros.semanas_restantes`. El campo de contrato `proyeccion_6s` mantiene el nombre aunque el valor corresponda a N semanas.
- **Corrección sugerida:** pasar `semanasRestantes` al componente y mostrar `Próximas ${n} semanas`; idealmente renombrar el campo a `proyeccion_periodo` con compatibilidad.
- **Estado (2026-12-17): resuelto.** `EscenariosProyeccion` recibe `semanasRestantes` y muestra `Próximas N semanas` (singular si es 1); `AnalisisPage` y `ProyeccionesPage` pasan `parametros.semanas_restantes`. El campo de contrato se mantiene como `proyeccion_6s` para no romper compatibilidad.

### H-11 · Baja · Texto del Pareto en dashboard muestra el costo sin formato de moneda

- **Evidencia:** `DashboardPage.tsx:323`: `del costo · {pareto.data.resumen.costo_top} en valor`. `costo_top` es un string de la API (`"12001.9464"`), por lo que la UI mostraría `12001.9464` sin `$`, separador de miles ni 2 decimales.
- **Corrección sugerida:** envolver con `money(pareto.data.resumen.costo_top)`.
- **Estado (2026-12-17): resuelto.** El texto del Pareto en el dashboard usa `money(pareto.data.resumen.costo_top)`.

### H-12 · Baja · Alerta de aliases/huérfanos no respeta el rango y mezcla alias con “no catalogado”

- **Evidencia:** `alertas.ts:188-203` lee `detalle->'motivos_alias'` de la última carga completada y luego suma `fact_merma` por `carga_id`/`origen_fila` sin aplicar `filtro` de fechas/dimensiones; el título dice “Motivo no catalogado” aunque el detalle dice que se resolvió por alias. En el libro nuevo no hay aliases ni motivos no catalogados, por lo que la alerta no se activa actualmente; el riesgo aparece con futuras cargas.
- **Corrección sugerida:** usar `motivos_no_catalogados` para la alerta de huérfanos reales; para aliases, informar como aviso de normalización y aplicar `where(filtros)` a la consulta de eventos.
- **Estado (2026-12-17): resuelto.** `alertas.ts` lee `motivos_alias` y `motivos_no_catalogados` de la última carga. Los alias generan `motivo-alias` (aviso de normalización) y los huérfanos generan `motivo-huerfano`; ambos cuentan eventos con `where(filtros)`, por lo que respetan fechas y dimensiones. Se agregó prueba con una carga con alias y huérfanos en dos rangos, y se actualizó la expectativa histórica de alias.

### H-13 · Baja / futuro · Agrupación semanal solo por número ISO, sin año

- **Evidencia:** `kpis.ts`, `series.ts`, `proyeccion.ts` y `alertas.ts` agrupan por `semana_iso` y el frontend muestra `Sxx` sin año. Con datos de dos años, la semana 1 de 2027 se fusionaría con la semana 1 de 2026 y la serie podría tener etiquetas duplicadas.
- **Corrección sugerida:** agrupar por inicio de semana (`date_trunc('week', fecha)`) o por `(iso_year, semana_iso)` e incluir el año en el tooltip/etiqueta cuando el rango cruce años.
- **Estado (2026-12-17): resuelto.** `kpis.ts` y el pico de `alertas.ts` agrupan por `date_trunc('week', fecha)`. `series.ts` y `proyeccion.ts` ya agrupaban por inicio de semana. En rangos que cruzan años, las alertas de pico y WoW incluyen el año de la semana; `WeeklyLine` muestra `Sxx/AAAA` en eje, tooltip, pico y tabla cuando la serie cruza años. Se agregó prueba de regresión con dos años y la misma semana ISO.

### H-14 · Baja · Acciones correctivas no se filtran en los reportes

- **Evidencia:** `reportes.ts:162` llama `listarAcciones(pool, { page: 1, perPage: 10_000 })` sin filtros de fecha; la hoja `Acciones` y los conteos de acciones del Excel/PDF incluyen todas las acciones registradas, aunque el reporte tenga un periodo o dimensión seleccionada. Puede ser intencional (seguimiento vigente), pero no se aclara en el reporte.
- **Corrección sugerida:** aclarar en el reporte que las acciones son “registradas a la fecha, no filtradas por periodo”, o agregar filtro por fecha de creación/objetivo si negocio lo requiere.
- **Estado (2026-12-17): resuelto.** El reporte Excel lo aclara en la hoja `Resumen` y en la nota superior de `Acciones`; el PDF lo agrega en el resumen ejecutivo y en la sección 8; la página de Reportes describe el alcance en la tarjeta de contenido. Se mantiene el comportamiento actual (acciones registradas a la fecha) hasta que negocio defina un filtro por fecha.

---

## 5. Verificaciones que se dieron por buenas

- KPI **Volumen**: `pallets_equiv` coincide con la suma independiente del Excel y con los factores de referencia; ya no aparece el valor erróneo de 2,137,696.50 pallets.
- **Costo total y evento count** coinciden con la suma directa de filas del libro nuevo en todos los rangos probados.
- **Catálogo de motivos** se actualiza a 15 motivos con el libro nuevo; los cortes muestran los 15 cuando corresponde y no hay motivos huérfanos.
- **Meses**: no hay huecos ni desfases; mayo y noviembre son meses parciales por el rango de datos.
- **Pareto**: la clasificación A/B/C coincide con la regla 80%/95%; el top 15 y los totales de clase suman correctamente.
- **Resumen semanal**: la semana 50 coincide exactamente con la hoja estática del Excel.
- **Duplicados**: los 4 pares se marcan y reportan correctamente; deben confirmarse con negocio para decidir si se eliminan en origen.
- **Gráficos**: los componentes de frontend usan los campos correctos de la API (`costo`, `eventos`, `participacion`, `acumulado`, `gestion`) y convierten strings numéricos con `Number()`; no se detectaron ejes invertidos ni series mezcladas en el código. Se recomienda validación visual en navegador después de corregir H-04/H-05/H-11.
- **PDF/Excel**: los endpoints se generan sin error; sus totales internos de hojas son coherentes salvo los hallazgos H-01, H-03, H-06 y H-14.

---

## 6. Plan de seguimiento

### Fase 1 — Correcciones de confianza (prioridad inmediata)

- [x] **H-01** Aplicar filtros de dimensión a la proyección. Criterio cumplido: con `familia=ETIQUETAS`, el acumulado es $5,535.7477 y el reporte filtrado coincide; el KPI y el dashboard usan la proyección filtrada.
- [x] **H-02** Unificar regla `Por Auditar` vs `SIN CLASIFICAR`. Criterio cumplido: la alerta `por-auditar`, el enlace `/registros?gestion=Por%20Auditar` y el bloque del dashboard usan el corte de gestión `Por Auditar`.
- [x] **H-03** Corregir resumen de clase A en PDF. Criterio cumplido: el PDF de campaña indica 17 materiales críticos, $12,459.1116 y 79.56%.
- [x] **H-04** Tratar semanas parciales en WoW, alerta, KPI y proyección. Criterio cumplido: el rango completo ya no muestra la caída de 93.1% por el lunes 14/12; la campaña compara S46 y S45 en el mismo tramo de 3 días; las semanas parciales se marcan y se prorratean en los promedios.
- [x] **H-05** Formatear alerta de variación como porcentaje, no como dinero. Criterio cumplido: `variacion-wow` envía `formato: "porcentaje"` y la UI muestra el signo y porcentaje con un decimal.

### Fase 2 — Calidad de datos y defectos visibles

- [x] **H-06** Completar precios NATURIPE en `DATOS` o documentar la omisión; unificar conteo 83/87 en KPI, Pareto, Materiales y reportes. Criterio cumplido: se documenta la omisión de precios, todos los conteos usan SKUs con eventos (87 en el libro nuevo) y la alerta/notas explican los SKUs de costo $0.
- [x] **H-07** Confirmar corte de campaña 11/11 vs datos hasta 14/12; actualizar vista por defecto o etiquetarla. Criterio cumplido: la vista por defecto se etiqueta como cerrada al 11/11, muestra la fecha máxima disponible (14/12/2026) y avisa con acceso directo a “Todo el registro”; queda pendiente la confirmación de negocio para extender la campaña.
- [x] **H-08** Actualizar/agregar pruebas de paridad con el libro nuevo y separar documentación histórica.
- [x] **H-09** Ampliar límite de Pareto (máx. 108 → holgado).
- [x] **H-10** Etiqueta dinámica de semanas en escenarios.
- [x] **H-11** Formatear `costo_top` como moneda en dashboard.

### Fase 3 — Endurecimiento y futuras cargas

- [x] **H-12** Corregir consulta de aliases/huérfanos y aplicar filtros de rango.
- [x] **H-13** Incorporar año ISO en agrupación semanal cuando el rango cruce años.
- [x] **H-14** Aclarar alcance de acciones en reportes o filtrarlas.
- [ ] Agregar prueba de regresión para el pie de `TOTAL GENERAL` del Excel fuente (validación de carga: detectar que la fila de total no cubre todas las filas).
- [ ] Revisión visual de los gráficos en navegador (mensual, semanal, motivos, familias, programas, Pareto) con datos de campaña y rango completo.

---

## 7. Cómo reproducir la auditoría

```bash
# 1) Crear una base temporal (si no existe) y migrar
docker exec merma-db psql -U merma -d postgres -c "CREATE DATABASE merma_audit;"
cd apps/api
DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_audit npx tsx scripts/migrate.ts

# 2) Cargar el libro nuevo
DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_audit \
  npx tsx src/etl/cli.ts --file "../../REPORTE MERMA .PISO PACKING (1).xlsx" --mode append

# 3) Consultar totales de la base
docker exec merma-db psql -U merma -d merma_audit -c "
select count(*) eventos, count(distinct codigo_material) skus,
       min(fecha), max(fecha), sum(costo_total)::numeric(16,4) costo,
       sum(cantidad)::numeric(16,4) cantidad
from merma.fact_merma;"
```

Para las comprobaciones de API se puede levantar la API apuntando a `merma_audit` y consultar:

- `GET /api/v1/meta`
- `GET /api/v1/kpis?desde=2026-05-08&hasta=2026-11-11`
- `GET /api/v1/series/mensual?desde=2026-05-08&hasta=2026-11-11`
- `GET /api/v1/series/semanal?desde=2026-05-08&hasta=2026-11-11&incluir_wow=true`
- `GET /api/v1/cortes/motivos?desde=2026-05-08&hasta=2026-11-11`
- `GET /api/v1/pareto?desde=2026-05-08&hasta=2026-11-11&limite=15`
- `GET /api/v1/proyeccion?desde=2026-05-08&hasta=2026-11-11`
- `GET /api/v1/alertas?desde=2026-05-08&hasta=2026-11-11`
- `GET /api/v1/resumen-semanal?desde=2026-12-07&hasta=2026-12-13`

---

## 8. Anexo — Cifras de contraste usadas en el informe

| Concepto | Valor |
|---|---:|
| Eventos campaña 08/05–11/11 | 1,629 |
| Costo campaña | $15,659.4153 |
| Pallets campaña | 15.205430 |
| SKUs campaña | 77 |
| Clase A campaña | 17 SKUs / $12,459.1116 / 79.56% |
| Top 15 campaña | $12,001.9464 / 76.64% |
| Eventos rango completo | 2,074 |
| Costo rango completo | $21,497.4495 |
| Pallets rango completo | 21.721031 |
| SKUs con eventos rango completo | 87 |
| SKUs con costo > 0 rango completo | 83 |
| Eventos posteriores al 11/11 | 445 |
| Costo posterior al 11/11 | $5,838.0342 (27.16%) |
| Filas excluidas por `SUBTOTAL` del Excel | 13 (2026-12-14) / 1,869 unidades / $64.1032 |
| Motivos `Por Auditar` campaña | 10, todos `RECEPCION`, $1,051.9381 |
| Motivos `Por Auditar` rango completo | 27 = 16 `RECEPCION` + 11 `MANTENIMIENTO`, $1,298.2124 |
| `SIN CLASIFICAR` en el libro nuevo | 0 eventos |
| Semana 50 resumen | 37 SKUs / 44,631 unidades |
| Semana 46 campaña (parcial) | $478.4988 vs S45 $857.9807 → -44.23% |
| Semana 51 completa (parcial) | $75.9724 vs S50 $1,105.956 → -93.13% |
| Materiales sin precio | 4 NATURIPE / 4 eventos / 318 unidades / costo $0 |
