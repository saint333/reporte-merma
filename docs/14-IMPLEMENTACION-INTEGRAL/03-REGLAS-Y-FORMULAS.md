# 03 · Reglas y fórmulas

Este documento separa lo que el brief pide, lo que el código hace hoy y lo que aún no está conciliado. No se declara ninguna cifra correcta sin conciliación contra el Excel.

## Fórmulas básicas

| Concepto | Fórmula del brief | Estado |
|---|---|---|
| Costo total | Cantidad × valor unitario histórico | Implementado en ETL y registros. Conciliado con el Excel en la carga de prueba (total $20,383.75). |
| Pallets equivalentes | Cantidad / unidades por pallet | Implementado. Pendiente confirmar caso de unidades por pallet = 0 o vacío. |
| Participación | Costo de categoría / costo total del universo filtrado | Implementado en cortes. Confirmar que el denominador respete los filtros activos. |
| Variación WoW absoluta | Costo semana actual − semana anterior | Parcial. Verificar en endpoint de consolidado. |
| Variación WoW porcentual | (actual − anterior) / anterior | Parcial. Definir qué pasa si la semana anterior es 0 (propuesta: mostrar "sin base", no infinito). |
| Pareto | Ordenar por costo descendente y acumular participación | Implementado en `GET /api/v1/pareto` (con prueba de paridad contra el Excel). |
| Clasificación ABC | Umbrales de 80% y 95% | Implementado. **Pendiente:** confirmar con el Excel que los umbrales y el tratamiento de materiales sin merma coinciden. |

## Semana ISO, año y mes

- Semana ISO, año y mes se calculan desde la fecha. El brief pide que el backend los calcule al registrar. Verificar en `registros manuales` y en ETL que usen la misma función.
- **Pendiente:** test explícito de semana ISO en año de transición (p. ej. 2026-12-31 y 2027-01-01).

## Proyecciones

Supuestos del brief que deben estar visibles en la pantalla y en la API:

1. Promedio semanal histórico global.
2. Promedio semanal ajustado sin el evento extraordinario de la semana 39.
3. Semanas restantes del periodo.
4. Meta de reducción de merma controlable del 25%.
5. Factor 0.624 en el escenario optimizado.

**Pendiente:** el brief dice que hay diferencias entre cálculos del Excel. No se han reconciliado. Hasta conciliarlo, la pantalla de proyecciones debe mostrar el supuesto y no una cifra única como verdad.

## Hallazgos del Excel a documentar (pendientes)

No se han auditado las hojas `PROYECCION_Y_PARETO` y `DASHBOARD_GERENCIAL` en esta fase. Antes de declararlas correctas hay que:

- Listar cada celda de resultado y su fórmula.
- Comparar el resultado cacheado con el cálculo de la API.
- Registrar cada diferencia con su valor en ambos lados, sin elegir uno arbitrariamente.

Esta lista se llenará en un archivo aparte (`07-CONCILIACION-EXCEL.md`) cuando se haga la auditoría.

## Distinción de indicadores

El brief pide distinguir cinco tipos. Hoy no todos están separados en la interfaz:

| Tipo | Definición | Estado |
|---|---|---|
| Resultado real | Suma de registros | Hecho |
| Proyección | Estimación con supuesto | Parcial (sin etiqueta uniforme) |
| Meta | Objetivo de reducción | Parcial |
| Ahorro potencial | Diferencia entre escenario tendencial y meta | Parcial |
| Ahorro comprobado | Ahorro medido después de una acción | Pendiente (depende de acciones correctivas con resultado) |

## Valor unitario histórico

El costo de un registro usa el valor unitario vigente al registrarlo. Cambiar el maestro no debe alterar registros anteriores. **Pendiente:** prueba que cambie el maestro y confirme que el costo histórico no cambia.
