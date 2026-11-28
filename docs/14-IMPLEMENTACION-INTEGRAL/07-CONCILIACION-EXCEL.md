# 07 · Conciliación del Excel

Este documento compara las cifras de `PROYECCION_Y_PARETO` y `DASHBOARD_GERENCIAL` del Excel de referencia con lo que calcula la API y la web. No se declara "correcto" una cifra que no esté aquí conciliada.

Archivo de referencia: `REPORTE_MERMA_DIARIA_GERENCIAL_V7_DARK (1) (6).xlsx`. Los valores son los calculados que guardó Excel (`result`), leídos con ExcelJS.

## Estado de la conciliación

**No está completa.** La base de prueba no contiene los registros del Excel, así que `GET /api/v1/proyeccion` responde `SERIE_INSUFICIENTE` y no hay cifra de la API que comparar. Para conciliar hay que cargar el Excel en una base limpia y ejecutar la comparación. Esa carga escribe datos y requiere confirmación.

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

## Pendiente para cerrar la fase

1. Cargar el Excel en una base limpia de pruebas (requiere confirmación, porque escribe datos).
2. Llenar la columna "Valor API" de la tabla de proyección y la del Pareto.
3. Decidir si el factor `0.624` se reemplaza por la proporción calculada o se documenta como supuesto fijo.
4. Corregir el texto desactualizado de la meta en el dashboard o marcarlo como supuesto.
