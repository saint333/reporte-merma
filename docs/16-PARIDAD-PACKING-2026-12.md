# 16 · Paridad integral `REPORTE MERMA .PISO PACKING (2).xlsx`

**Fecha de revisión:** 2026-12-21
**Alcance:** libro `(2)` con 2,147 registros diarios (2026-05-08 a 2026-12-19) y hoja `RESUMEN A SEMANA`.
**Relación con otros documentos:** este documento agrega la conciliación del libro `(2)` y las reglas de consulta/exportación del historial completo. No reemplaza la documentación histórica del libro `V7_DARK`, del libro `(1)` ni la auditoría de diciembre 2026; esas secciones se conservan y se enlazan al final.

---

## 1. Estructura del archivo fuente

El Excel tiene cuatro hojas:

| Hoja | Encabezado | Contenido | Uso en la app |
|---|---:|---|---|
| `DATOS` | fila 1 | 112 materiales válidos (filas 2–113) y fila 114 `TOTAL GENERAL MAESTRO` | Maestro de materiales: descripción, UM, valor unitario, grupo y programa. La fila de total no se importa. |
| `CATALAGO DE MOTIVOS` | fila 4 | 15 motivos (filas 5–19) | Catálogo de motivos: categoría, área, gestión y acción correctiva. |
| `REJISTRO DIARIO` | fila 3 | 2,147 eventos (filas 4–2150) y fila 2151 `TOTAL GENERAL` | Fuente transaccional única. La fila 2151 no se importa como evento. |
| `RESUMEN A SEMANA` | fila 3 | `B1=49`; 45 materiales en filas 4–48; fila 49 `Total general` con `C49=157864` | Se reconoce y se reporta como hoja `resumen`, pero **no se importa como hechos**. El resumen se calcula desde `merma.fact_merma`. |

> Aclaración: la hoja `DATOS` tiene **112 materiales con código válido**, no 113. La fila 114 es el total del maestro.

### Mapeo de columnas del registro diario

| Columna Excel | Cabecera | Destino en la app |
|---|---|---|
| D | `FECHA` | `fact_merma.fecha`; de ella se calculan `mes` y `semana_iso`. |
| E | `ID FRUSYS` | `fact_merma.codigo_material` → `dim_material.codigo`. |
| J | `CANTIDAD` | `fact_merma.cantidad` (`numeric(16,4)`). Lee número o resultado calculado de fórmula. |
| K | `MOTIVO` | Se resuelve contra `dim_motivo` y alias → `fact_merma.motivo_codigo`. |
| A–C, F–I | año, mes, semana, descripción, UM, grupo, programa | No se confían como fuente: se recalculan o se toman del maestro y catálogo. |
| N–O | valor unitario, costo total | Se recalculan: `valor_unitario` del maestro y costo con `decimal.js`. |

Reglas de lectura:
- Se detectan encabezados por nombre y fila real, no por posición fija.
- Las fechas de Excel se normalizan a `YYYY-MM-DD` y la semana ISO se calcula con lunes como primer día.
- En `CANTIDAD` se leen fórmulas usando su resultado calculado; no se convierten a texto ni a cero.
- Las filas sin fecha (incluida la fila de total general) no se importan.
- Los espacios repetidos en descripciones se normalizan a un espacio simple (igual que el maestro); por eso una descripción de la tabla dinámica puede verse con doble espacio en Excel y con espacio simple en la API.

---

## 2. Reglas de importación

Archivo: `apps/api/src/etl/load-xlsx.ts`.

1. **Reconocimiento de hojas.** Se aceptan los nombres reales (`REJISTRO DIARIO`, `DATOS`, `CATALAGO DE MOTIVOS` o `CATALOGO DE MOTIVOS`) y `RESUMEN A SEMANA` como rol `resumen`. El reporte `hojas` lista las cuatro cuando existen.
2. **Material no catalogado.** Si un código del registro no existe en `DATOS`, la fila se rechaza con `MATERIAL_NO_REGISTRADO` (error). No se inventan descripciones, UM ni valores unitarios.
3. **Motivo no catalogado.** Si el motivo no existe en el catálogo ni en alias, la fila se inserta como `SIN CLASIFICAR` y se reporta en `motivos_no_catalogados` (`MOTIVO_NO_CATALOGADO`). En el libro `(2)` no hay materiales ni motivos ausentes: 0 errores.
4. **Duplicados.** Se calcula un `hash_fila` por evento. Se insertan todas las filas válidas: la primera como hecho base y las repeticiones exactas dentro del mismo archivo con `es_duplicado=true`. Las repeticiones se reportan en `posibles_duplicados` y `duplicadas`; no se eliminan registros legítimos ni se borra automáticamente una repetición.
5. **Idempotencia.** El archivo se identifica por hash y cada fila por `hash_fila`. Reejecutar `--mode append` con el mismo archivo devuelve `ya_cargado: true`, 0 insertadas y no crea otra carga completada. En `--mode replace` la carga es un reemplazo completo: se revierten todas las cargas vigentes y se borran todos los hechos antes de insertar los del archivo nuevo, para que no queden eventos duplicados de cargas anteriores.
6. **Trazabilidad.** Cada evento conserva `carga_id`, `origen_fila`, `hash_fila`, motivo original y fechas de carga. Los historiales de edición se mantienen en `fact_merma_historial`.
7. **Redondeo y precisión.** `cantidad` y `costo_total` se guardan en `numeric(16,4)`. El costo se calcula con `valor_unitario` del maestro usando precisión decimal y se redondea a 4 decimales. Limitación conocida: dos cantidades del Excel tienen 6 decimales (`0.032201` y `0.941034`), por lo que la suma de la base difiere del Excel sin redondear en `0.000035`; el costo total sí coincide.

---

## 3. Consulta de todos los registros, paginación y exportaciones

- **Rango predeterminado dinámico.** `/api/v1/meta` devuelve `rango.min` y `rango.max` de la base. `useFiltros` usa esos límites cuando la URL no trae `desde`/`hasta`. El fallback mientras carga `/meta` sigue siendo la campaña histórica `2026-05-08` a `2026-11-11`.
- **Campaña cerrada.** La vista `campania-28s` se conserva en `/meta` y en la UI con el rango `2026-05-08`–`2026-11-11`; no se elimina. El rango completo se puede seleccionar o pasar por URL y ya incluye los registros posteriores al 11/11.
- **Paginación.** `/api/v1/registros` devuelve `page.total` real y permite recorrer todas las páginas (por defecto 50 filas, configurable hasta 500 por página; para 2,147 registros son 43 páginas de 50 o 5 de 500). No se corta en las primeras 50.
- **Exportación sin falso truncado.** `consultarRegistrosCsv` consulta `LIMITE_CSV + 1` (50,001 filas). Las rutas CSV y XLSX:
  - cortan a 50,000 filas como máximo;
  - envían `x-csv-truncado: false` cuando caben todas;
  - envían `x-csv-truncado: true` solo cuando hay más de 50,000 filas reales.
  La web lee la cabecera y muestra una advertencia cuando la descarga fue truncada. La exportación completa de 2,147 registros no se marca truncada.

---

## 4. Semana ISO y resumen semanal

- `apps/web/src/lib/fechas.ts` calcula semanas ISO con inicio lunes y fin domingo, conservando el año ISO cuando la semana cruza de año (por ejemplo, `2025-12-29`–`2026-01-04` es `2026-W01`).
- `apps/api/src/routes/meta.ts` expone `semanas`: lunes ISO (`YYYY-MM-DD`) que tienen al menos un evento. La pantalla de resumen usa esa lista para ofrecer solo semanas con registros; si la API antigua no la entrega, cae a las semanas calendario del rango.
- La pantalla `ResumenSemanalPage` consulta `/api/v1/resumen-semanal` solo con `desde`/`hasta` de la semana elegida (y `dias` opcionales). **No envía** filtros globales de `mes`, `programa`, `familia` o `gestion`, de modo que esos filtros no ocultan eventos de la semana.
- La API agrupa desde `merma.fact_merma` + `dim_material` + `dim_motivo` por `codigo`, `descripcion` y `um`, devolviendo `eventos` y `cantidad` por material. El frontend muestra la columna **Eventos** y el total general.
- El total general suma cantidades de materiales que pueden tener UM distintas. Por eso la UI lo rotula como **“Total general (suma de cantidades)”** y aclara que no representa una unidad física homogénea. Cada fila conserva su UM.
- Se admite una semana parcial (rango menor a lunes–domingo, por ejemplo `2026-12-02`–`2026-12-04`) y filtros de días ISO (`dias=1,3`). Al cambiar semana o días cambia la clave de React Query y se vuelve a consultar.

---

## 5. Conciliación del libro `(2)`

Validación realizada sobre una base local aislada (`merma_dryrun_2`), migrada y cargada con `append`; no se usó la base de producción.

### 5.1 Resumen de importación

| Concepto | Resultado |
|---|---:|
| Filas diarias leídas | 2,147 |
| Filas insertadas en base vacía | 2,147 |
| Errores | 0 |
| Filas observadas | 10 en la primera lectura con base vacía (4 posibles duplicados + 6 eventos sin valor unitario); 4 en un `dry-run` posterior con el maestro ya cargado |
| Repeticiones exactas reportadas | 4 (grupos de filas 347/348, 350/351, 509/510, 512/513) |
| Rango de fechas | 2026-05-08 a 2026-12-19 (226 días) |
| Materiales del maestro | 112 |
| Motivos del catálogo | 15 (14 usados en datos) |
| Códigos de material usados | 89 |
| Suma de cantidad en base (`numeric(16,4)`) | 2940174.4732 |
| Suma de cantidad sin redondear del Excel | 2940174.473235 |
| Costo total | 23558.2294 |
| Eventos con costo 0 | 6, de 4 materiales NATURIPE sin valor unitario (`24030042`, `24030043`, `28100057`, `28100058`) |

Fórmulas de `CANTIDAD` (10): resultados `6600`, `8162`, `4000`, `534`, `1440`, `984`, `984`, `984`, `104`, `624` (filas 1641, 1692, 1917, 2004, 2031, 2035, 2036, 2037, 2064, 2065). Se guardaron como valores numéricos; la fila 1641 quedó en 6600 en la base.

Idempotencia comprobada: un segundo `append` del mismo archivo respondió `ya_cargado: true`, 0 insertadas, 0 errores; la base mantuvo 2,147 eventos y una carga completada.

El `dry-run` inicial (base aislada vacía) respondió: `leidas=2147`, `insertadas=0`, `duplicadas=4`, `errores=0`, `observaciones=10`, `filas_observadas=10`, `desde=2026-05-08`, `hasta=2026-12-19`, `costo_total=23558.2294`, `hojas=[REJISTRO DIARIO, DATOS, CATALAGO DE MOTIVOS, RESUMEN A SEMANA]`. Un `dry-run` posterior, con el archivo ya cargado y el maestro en base, respondió `ya_cargado: true`, `observaciones=4`, `filas_observadas=4` (solo los duplicados, porque reutiliza el valor unitario ya cargado para los NATURIPE) y las mismas 2,147 filas leídas.

### 5.2 Semana ISO 49 (`2026-11-30` a `2026-12-06`)

| Concepto | Excel `RESUMEN A SEMANA` | API `/resumen-semanal` |
|---|---:|---:|
| Materiales | 45 (filas 4–48) | 45 |
| Eventos | 87 (detalle diario) | 87 |
| Total de cantidad | 157864 (`C49`) | 157864.0000 |

Se compararon **los 45 códigos y sus cantidades individuales** contra la hoja `RESUMEN A SEMANA`: los 45 coinciden. El detalle diario de la semana contiene los mismos **87 eventos** y al agruparlo por código reproduce las cantidades del resumen. Las descripciones coinciden tras normalizar espacios repetidos del Excel.

La hoja `RESUMEN A SEMANA` se reporta en `hojas` con rol `resumen`; sus filas no se insertan como eventos para evitar duplicar la información.

---

## 6. Limitaciones conocidas

- `cantidad` y `costo_total` usan `numeric(16,4)`: las dos cantidades con 6 decimales del libro `(2)` se redondean a 4 en la base (diferencia de suma `0.000035`).
- La tabla dinámica de Excel solo muestra la semana seleccionada en `B1`; la app calcula cualquier semana ISO a partir de los eventos diarios.
- La hoja `RESUMEN A SEMANA` no se usa como fuente de datos; si se edita manualmente sin correspondencia con el registro diario, la app seguirá mostrando el cálculo desde los hechos.
- Las exportaciones de registros tienen tope de 50,000 filas por solicitud; si el resultado supera el tope se avisa en `x-csv-truncado` y en la UI, y se debe acotar por filtros.
- La base contiene 4 repeticiones exactas marcadas con `es_duplicado=true`; no se borran automáticamente porque son registros del archivo original y requieren revisión funcional.
- Los filtros globales de la aplicación siguen aplicando a KPIs, cortes, reportes y registros; el resumen semanal es la excepción explícita para no ocultar eventos de la semana elegida.
- El libro original no se versiona en Git.

---

## 7. Procedimiento seguro de carga

1. **Nunca usar producción ni la base local de trabajo para pruebas destructivas.** Crear o usar una base aislada, por ejemplo `merma_dryrun_2` o `merma_test`, y migrarla:

```bash
DATABASE_URL="postgresql://merma:merma@localhost:5432/merma_dryrun_2" npm --prefix apps/api run db:migrate
```

2. **Validar primero sin escribir** (`dry-run`):

```bash
DATABASE_URL="postgresql://merma:merma@localhost:5432/merma_dryrun_2" \
  npm --prefix apps/api run etl -- \
  --file "../../REPORTE MERMA .PISO PACKING (2).xlsx" --mode dry-run
```

Revisar en el reporte: filas leídas/insertables, observadas, errores, duplicadas, rango de fechas, materiales/motivos no catalogados, `hojas` y `costo_total`.

3. **Cargar solo con `append`** en la base aislada:

```bash
DATABASE_URL="postgresql://merma:merma@localhost:5432/merma_dryrun_2" \
  npm --prefix apps/api run etl -- \
  --file "../../REPORTE MERMA .PISO PACKING (2).xlsx" --mode append
```

4. **Comprobar idempotencia** repitiendo el `append`; debe indicar `ya_cargado: true` y 0 insertadas. No ejecutar `replace`, truncados ni borrados sin autorización expresa.

5. **Validar la API** con la base aislada:

```bash
PARITY_PACK2_DATABASE_URL="postgresql://merma:merma@localhost:5432/merma_dryrun_2" \
  npm --prefix apps/api test -- tests/api.parity.libro-pack2.test.ts
```

6. **Pruebas generales con base de pruebas aislada** (la suite trunca tablas de prueba, por eso el nombre debe contener `test`):

```bash
DATABASE_URL="postgresql://merma:merma@localhost:5432/merma_test_agent" npm --prefix apps/api run db:migrate
TEST_DATABASE_URL="postgresql://merma:merma@localhost:5432/merma_test_agent" npm --prefix apps/api test
npm --prefix apps/web test
npm --prefix apps/api run typecheck
npm --prefix apps/web run build
```

---

## 8. Pruebas de regresión agregadas

- `apps/api/tests/fixtures/libro-pack2.json`: fixture reproducible con rango, totales, control y los 45 materiales de la semana 49 (código, descripción, UM, eventos y cantidad), sin incluir el Excel.
- `apps/api/tests/etl.test.ts`: nombres de hojas, encabezados en filas reales, fechas, cantidades, fórmulas con resultado, exclusión de `TOTAL GENERAL`, material inexistente, motivo no catalogado, duplicados y hoja resumen.
- `apps/api/tests/api.semana49.test.ts`: prueba con base de pruebas que inserta el fixture de 87 eventos y valida los 45 materiales contra la API, el total 157864, el detalle diario, días individuales y semana parcial.
- `apps/api/tests/api.parity.libro-pack2.test.ts`: paridad con base cargada (rango, semanas, registros, exportación, paginación) y, si el Excel `(2)` está presente, lectura independiente de estructura, fórmulas, duplicados, totales y comparación individual de los 45 códigos de la semana 49 contra Excel, API y detalle diario.
- `apps/api/tests/api.test.ts`: `/meta` con semanas, paginación real y encabezado de truncamiento en CSV/XLSX con 50,001 filas.
- `apps/web/src/lib/filters.test.ts`, `api.test.ts`, `fechas.test.ts`: rango inicial dinámico, detección de truncamiento, semana 49 y cruce de año ISO.

---

## 9. Enlaces a documentación histórica

- [`14-IMPLEMENTACION-INTEGRAL/07-CONCILIACION-EXCEL.md`](./14-IMPLEMENTACION-INTEGRAL/07-CONCILIACION-EXCEL.md): contiene la sección del libro `(1)` y la conciliación histórica; se le agregó la sección y el enlace al libro `(2)`.
- [`15-AUDITORIA-DATOS-GRAFICOS-2026-12.md`](./15-AUDITORIA-DATOS-GRAFICOS-2026-12.md): auditoría del libro `(1)`; conserva sus hallazgos y se agregó una nota de alcance para el libro `(2)`.
- [`04-PASO-02-ETL-E-INGESTA.md`](./04-PASO-02-ETL-E-INGESTA.md): reglas originales del libro `V7_DARK`; se conserva y se enlaza este documento para el libro `(2)`.
- [`operacion/carga.md`](./operacion/carga.md): procedimiento operativo histórico; se agregó el flujo seguro del libro `(2)` sin reemplazar las instrucciones anteriores.
