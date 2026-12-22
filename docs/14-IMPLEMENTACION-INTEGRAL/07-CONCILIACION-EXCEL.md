# 07 · Conciliación del Excel

Este documento compara las cifras de `PROYECCION_Y_PARETO` y `DASHBOARD_GERENCIAL` del Excel de referencia con lo que calcula la API y la web. No se declara "correcto" una cifra que no esté aquí conciliada.

> **Alcance:** las secciones de abajo documentan la conciliación del **libro histórico** `REPORTE_MERMA_DIARIA_GERENCIAL_V7_DARK (1) (6).xlsx` (1,795 registros, $20,383.7525). La conciliación del **libro vigente** `REPORTE MERMA .PISO PACKING (1).xlsx` (2,074 registros, $21,497.4495) está en la sección [Libro vigente](#libro-vigente-piso-packing).

Archivo de referencia histórico: `REPORTE_MERMA_DIARIA_GERENCIAL_V7_DARK (1) (6).xlsx`. Los valores son los calculados que guardó Excel (`result`), leídos con ExcelJS.

## Libro vigente (PISO PACKING)

Libro fuente: `REPORTE MERMA .PISO PACKING (1).xlsx`. La API y el ETL leen la hoja `REJISTRO DIARIO` completa (filas 4 a 2077). Las cifras de control viven en `apps/api/tests/fixtures/libro-nuevo.json` y se validan con `apps/api/tests/api.parity.libro-nuevo.test.ts`.

| Concepto | Valor |
|---|---|
| Rango con datos | 2026-05-08 a 2026-12-14 (221 días, 8 meses) |
| Registros / materiales / motivos | 2,074 / 112 / 15 |
| Campaña 08/05–11/11 | 1,629 eventos, $15,659.4153, 77 SKUs con merma, $11,939.3347 controlable (76.24%), 15.205430 pallets |
| Rango completo | 2,074 eventos, $21,497.4495, 87 SKUs con merma |
| Artículos sin precio | 4 NATURIPE (`24030042`, `24030043`, `28100057`, `28100058`): 318 unidades, costo $0; se cuentan y se reportan en la alerta `materiales-sin-precio` |
| Pico semanal | Semana 39: $3,437.7601 (22.0% de la campaña) |
| Pareto campaña | 77 SKUs; 17 clase A por $12,459.1116 (79.56%); top 15 $12,001.9464 |
| Proyección campaña | Excluye S39; parciales S19 y S46; promedio ajustado $476.2978; cierres tendencial $19,151.8012, base $18,517.2021, meta $17,972.5080 |
| Alertas campaña | `por-auditar` (10 eventos, $1,051.9381), `duplicados` (4, $24.3581), `pico-semanal` (S39) |

### Diferencia del subtotal del libro vigente

- La fila `TOTAL GENERAL` de `REJISTRO DIARIO` (fila 2078) usa `SUBTOTAL(109,O4:O2064)`, pero los datos llegan a la fila 2077. El subtotal del Excel es **$21,433.3463**.
- Quedan fuera las filas 2065 a 2077 (13 registros del 12/11 al 14/12) por **$64.1032**. La suma completa de las 2,074 filas es **$21,497.4495**, que es el total que devuelve la API.
- No se corrige el Excel: se documenta y la prueba de paridad verifica tanto el subtotal como la diferencia. La suma de la API coincide con todas las filas del libro.

### Pruebas del libro vigente

- Local: `DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_audit npm run etl -- --file "../../REPORTE MERMA .PISO PACKING (1).xlsx" --mode append` y luego `PARITY_LIBRO_NUEVO_DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_audit npm test -- tests/api.parity.libro-nuevo.test.ts`.
- CI: si el archivo del libro está presente, el job crea `merma_parity`, migra, carga el libro y ejecuta `tests/api.parity.libro-nuevo.test.ts`. El libro está en `.gitignore`, así que en un checkout normal se omite.
- La suite del libro histórico (`tests/api.parity.test.ts`) se conserva con `PARITY_DATABASE_URL` para referencia y se ejecuta a demanda.

## Libro `(2)` (PISO PACKING, diciembre 2026)

Libro fuente: `REPORTE MERMA .PISO PACKING (2).xlsx`. Se conserva la conciliación del libro `(1)` de arriba y se agrega la del libro `(2)`. Detalle completo, reglas, limitaciones y procedimiento de carga: [`../16-PARIDAD-PACKING-2026-12.md`](../16-PARIDAD-PACKING-2026-12.md).

| Concepto | Valor |
|---|---|
| Rango con datos | 2026-05-08 a 2026-12-19 (226 días) |
| Registros / materiales / motivos | 2,147 / 112 / 15 |
| Códigos usados / errores de carga | 89 / 0 |
| Fórmulas de `CANTIDAD` | 10, leídas con su resultado calculado |
| Duplicados exactos reportados | 4 repeticiones (filas 348, 351, 510 y 513 respecto de 347, 350, 509 y 512) |
| Cantidad total en base (`numeric(16,4)`) | 2,940,174.4732 (Excel sin redondear: 2,940,174.473235) |
| Costo total | $23,558.2294 |
| Semana ISO 49 | 2026-11-30 a 2026-12-06: 45 materiales, 87 eventos, **157,864.0000**; los 45 códigos y cantidades coinciden individualmente con `RESUMEN A SEMANA` (fila 49 = 157,864) |
| Idempotencia | Segundo `append`: `ya_cargado: true`, 0 insertadas; 2,147 eventos y 1 carga completada |

Las cifras de control viven en `apps/api/tests/fixtures/libro-pack2.json` y se validan con `apps/api/tests/api.semana49.test.ts` (base de pruebas con fixture) y `apps/api/tests/api.parity.libro-pack2.test.ts` (base cargada y Excel real).

### Pruebas del libro `(2)`

- Local sobre base aislada `merma_dryrun_2`: `PARITY_PACK2_DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_dryrun_2 npm --prefix apps/api test -- tests/api.parity.libro-pack2.test.ts`.
- La hoja `RESUMEN A SEMANA` se reconoce en `reporte.hojas` con rol `resumen`, pero no se importa como hechos.

## Estado de la conciliación (libro histórico)

La base de prueba `merma_test` estaba vacía. Se cargó el Excel con `npm run etl -- --mode append`: 1,795 leídas, 1,795 insertadas, 0 errores, 7 observaciones. Después se comparó la API (`/api/v1/proyeccion` y `/api/v1/pareto`, rango 2026-05-04 a 2026-11-15) contra las celdas del Excel.

**Resultado: el costo semanal coincide en 27 de 28 semanas. La diferencia de acumulado viene de un límite de rango dentro del propio Excel (ver abajo).**

### Pruebas de paridad

- `PARITY_DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_test npm test -- tests/api.parity.test.ts`: **11 de 11 pasan** contra la carga del libro histórico.
- **Riesgo:** las suites `api.test.ts` y `etl.integration.test.ts` ejecutan `TRUNCATE merma.fact_merma, merma.carga, ...` sobre `TEST_DATABASE_URL`. Si esa variable apunta a `merma_test`, borran la carga del Excel. Por eso solo corren si el nombre de la base contiene "test", y la base de referencia `merma_test` **no** debe usarse como `TEST_DATABASE_URL`.
- Para la suite completa se usa una base aislada, `merma_ci_test`: `TEST_DATABASE_URL=postgresql://merma:merma@localhost:5432/merma_ci_test npm test` → 63 pasan, 11 omitidas (paridad). Esa base se puede reconstruir sin afectar `merma_test`.
- `merma_test` conserva 1,795 hechos y 1 carga tras estas pruebas.

## Cifras reales de proyección (API) frente al Excel

| Concepto | Celda Excel | Excel | API | Diferencia | Causa |
|---|---|---|---|---|---|
| Acumulado S19–S46 | C5 | 17,999.6033 | 18,725.0608 | +725.46 | Ver "Límite de rango del Excel" |
| Promedio global | C6 | 642.8430 | 668.7522 | +25.91 | Mismo acumulado / 28 semanas |
| Promedio ajustado | C7 | 342.6986 | 370.6008 | +27.90 | Excel excluye solo S39; la API excluye S39 y S40 |
| Semanas restantes | C8 | 6 | 6 | 0 | Igual |
| Meta de reducción | C9 | 0.25 | 0.25 | 0 | Igual |
| Proporción controlable | (fija 0.624) | 0.624 | 0.6386 | +0.0146 | Ver "Factor 0.624" |
| Cierre tendencial | I6 | 21,856.6611 | 22,737.5738 | +880.91 | Efecto de acumulado y promedio |
| Cierre base | I7 | 20,055.7947 | 20,948.6655 | +892.87 | Efecto de promedio ajustado |
| Cierre meta | I8 | 19,735.0289 | 20,593.6670 | +858.64 | Efecto de promedio y proporción |
| Ahorro vs tendencial (meta) | J8 | 2,121.6323 | 2,143.9068 | +22.27 | Diferencia pequeña por el factor |

### Límite de rango del Excel (causa principal)

- `CONSOLIDADO_SEMANAL` suma `REGISTRO_MERMAS!$P$5:$P$1622`, pero la hoja `REGISTRO_MERMAS` tiene 1,795 filas con fecha (hasta la fila 1799).
- Las filas 1623 a 1799 (177 registros, costo $2,384.15) no entran en ninguna fórmula del consolidado.
- Por eso la semana 46 difiere: el Excel tiene 57 registros y $488.21; la base tiene 104 registros y $1,213.66 (las 47 filas faltantes son del 12 y 13 de noviembre).
- Las otras 27 semanas coinciden en costo y número de registros.
- La API lee todas las filas. Es el comportamiento correcto; el Excel subestima el consolidado. **No se corrige el Excel**, solo se documenta: el rango de las fórmulas debe ampliarse para reflejar la carga completa.

### Factor 0.624

- El Excel usa un 0.624 fijo en la fórmula de la meta. Es un valor de una corrida anterior.
- La API calcula la proporción controlable real de la base cargada: 0.6386.
- **Decisión: la API no cambia.** Cambiar la fórmula modificaría las cifras que ya ve gerencia sin que lo hayas pedido. La diferencia se documenta como supuesto; la pantalla muestra la proporción usada.

## Proyección (`PROYECCION_Y_PARETO`, celdas C5 a I8)

| Concepto | Celda Excel | Valor Excel | Cálculo en la API | Estado |
|---|---|---|---|---|
| Merma acumulada real (S19–S46) | C5 | 17,999.6033 | `parametros.acumulado` | Pendiente de comparar |
| Promedio semanal global | C6 | 642.8430 | `promedio_global` = total / semanas | Pendiente de comparar |
| Promedio ajustado (sin semanas ≥ 3,000) | C7 | 342.6986 | `promedio_ajustado` | Pendiente de comparar |
| Semanas restantes | C8 | 6 | `semanas_restantes` (default 6) | Pendiente de comparar |
| Meta de reducción controlable | C9 | 0.25 | `meta_reduccion` (default 0.25) | Pendiente de comparar |
| Escenario A, cierre tendencial | I6 | 21,856.6611 | `tendencial` | Pendiente de comparar |
| Escenario B, cierre base | I7 | 20,055.7947 | `base` | Pendiente de comparar |
| Escenario C, cierre meta | I8 | 19,735.0289 | `meta` | Pendiente de comparar |

### Diferencia de fórmula conocida

- **Factor de controlable.** El Excel usa `C7*(1-(C9*0.624))` en la celda de la meta. El `0.624` es una constante fija en la fórmula. La API no usa constante: calcula `proporcion_controlable = controlable / total` (ver `apps/api/src/services/proyeccion.ts`, líneas ~96–101). Si la proporción real de la base es 0.624, los dos cálculos coinciden; si no, difieren. Esto se resuelve al conciliar con datos reales, no antes.
- **Escenario de meta.** En el Excel, la meta aplica `C7 × (1 − 25% × 0.624)` a las 6 semanas. La API aplica `promedio_ajustado × (1 − meta × proporción)`. Misma forma, distinta fuente del factor.

## Pareto (`PROYECCION_Y_PARETO`, filas 13–28)

- Top 15 materiales desde `MAESTRO_MATERIALES`, ordenados por costo.
- Subtotal Excel (fila 28): costo 14,596.5068, participación 81.09%.
- La API tiene `GET /api/v1/pareto`. Pendiente de comparar el orden, el costo y el % acumulado con datos reales.
- El título de la hoja dice "81.2%". El subtotal calculado es 81.09%. Diferencia de redondeo o de texto fijo; se documenta, no se corrige en el Excel.

## Dashboard (`DASHBOARD_GERENCIAL`)

Texto fijo que puede quedar desactualizado respecto de los datos:

- "Sep-26 alcanzó $9,108.95 (50.6% del total)" y "Semana 39 registró $5,635". Son textos, no fórmulas. La web los calcula desde `/api/v1/series` y no los copia.
- "14 SKUs Clase A concentran el 79.3%" frente a "Solo 14 SKUs de 108 explican $14,274" y "PARETO CLASE A (79.3%)". Coinciden entre sí.
- "Reducir 25% la merma controlable ahorra $1,124.21 (Cierre Meta: $20,732.45 vs $21,856.66)". Este texto **no coincide** con la celda I8 (19,735.03) ni con el ahorro de la hoja (2,121.63). El texto es anterior a la fórmula actual y queda marcado como desactualizado.
- "7 registros del 02/10 ($1,118.13) sin motivo asignado". Texto fijo. La API lo detecta en `motivos_no_catalogados` y en las alertas de datos.

## Supuestos que la pantalla debe mostrar

La pantalla `AnalisisPage.tsx` ya muestra acumulado, semanas observadas, promedio ajustado, semanas restantes, proporción controlable, meta y semanas atípicas excluidas. Falta explicar la fuente de cada escenario. Esa explicación queda para la siguiente iteración, después de conciliar cifras reales.

## Pendiente para cerrar la fase (libro histórico)

> Esta lista corresponde al libro histórico y se conserva como registro. El libro vigente ya tiene fixture y prueba de paridad en la sección inicial.

1. Cargar el Excel en una base limpia de pruebas (requiere confirmación, porque escribe datos).
2. Llenar la columna "Valor API" de la tabla de proyección y la del Pareto.
3. Decidir si el factor `0.624` se reemplaza por la proporción calculada o se documenta como supuesto fijo.
4. Corregir el texto desactualizado de la meta en el dashboard o marcarlo como supuesto.
