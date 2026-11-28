# 06 · Criterios de aceptación

Estado al cierre de las fases 1 a 4. "Parcial" significa que hay implementación sin verificación completa.

| # | Criterio | Estado | Nota |
|---|---|---|---|
| 1 | El proyecto existente sigue funcionando | Parcial | Pruebas API: 62 pasan. Web: typecheck y build pasan. Falta verificación en navegador. |
| 2 | Diseño respeta paleta y tecnologías | Hecho | No se cambió paleta ni librerías. |
| 3 | Todas las pantallas necesarias implementadas | Parcial | Ver `02-BRECHAS.md`. |
| 4 | Dashboard consume información real | Parcial | Consume la API (`/api/v1/kpis`, `/pareto`, `/proyeccion`). Falta revisar filtros completos. |
| 5 | Gráficos reproducen los análisis del Excel | Pendiente | Sin conciliación (ver `03`). |
| 6 | Filtros funcionan de manera consistente | Pendiente | Falta verificación de todos los componentes. |
| 7 | Se puede importar el Excel histórico desde la app | Hecho | Verificado con el archivo real en base de prueba. |
| 8 | La importación valida y reporta errores | Hecho | Valida, muestra conteos, `detalle_errores` y `detalle_observaciones`; `/cargas` descarga el reporte de errores en CSV. |
| 9 | Se puede registrar merma sin Excel | Hecho | Registro manual con vista previa de costo, pallets, semana y observaciones antes de confirmar. |
| 10 | Datos del formulario se completan desde catálogos | Pendiente | Verificar autocompletado en el formulario. |
| 11 | Costos y pallets se calculan correctamente | Hecho | Costo verificado con Excel. Pallets conciliados en `api.parity.test.ts`: campaña 14.898022 exacto y libro completo 17.303301 contra 17.300395 del Excel, diferencia explicada por la fórmula desfasada `K1799` (ver H13 de `01`). |
| 12 | Se pueden administrar materiales y motivos | Hecho | Catálogos en `/catalogos`; acumulados por material en `/materiales` con historial. |
| 13 | Se pueden consultar y exportar registros | Hecho | CSV y Excel con filtros. |
| 14 | Proyecciones documentadas y validadas | Pendiente | Falta conciliación. |
| 15 | Trazabilidad de operaciones | Parcial | Catálogos y acciones auditados. Registros no uniformemente. |
| 16 | Permisos en frontend y backend | No aplica | Fuera de alcance: el proyecto no tendrá roles (ver `04`). |
| 17 | Sin datos ficticios en pantallas terminadas | Parcial | No se añadieron datos simulados. Revisar pantallas nuevas en navegador. |
| 18 | Sin errores críticos de compilación o ejecución | Parcial | Compila. Errores de ejecución en navegador no revisados. |
| 19 | Pruebas principales pasan | Hecho | 65 pasan, 16 omitidas (paridad sin `PARITY_DATABASE_URL`); con la base real, paridad 16/16. |
| 20 | No se han roto funcionalidades existentes | Parcial | Pruebas existentes pasan. No hay prueba de regresión visual. |
| 21 | Se puede descargar el reporte gerencial con los filtros activos | Hecho | `GET /api/v1/reportes.xlsx` y `/reportes`; diez hojas compuestas de los servicios existentes. Cifras conciliadas con el KPI en `api.test.ts` y `api.parity.test.ts` (ETIQUETAS: 732 eventos, 5635.0527, 41 materiales). |
| 22 | Se puede ver el detalle de un evento con sus cálculos | Hecho | `/registros/:id` muestra cantidad, valor unitario, costo, pallets equivalentes (derivados de `unidades_por_pallet`), fecha/semana/mes, gestión, área y origen, más la trazabilidad del evento. |
| 23 | La proyección se puede ajustar sin modificar los datos | Hecho | `/proyecciones` permite editar meta, semanas restantes y umbral atípico; `esquemaProyeccion` valida los rangos y el cálculo es de solo lectura. |

## Resumen

- Hechos: 11 (2, 7, 8, 9, 11, 12, 13, 19, 21, 22, 23).
- Parciales: 7 (1, 3, 4, 15, 17, 18, 20).
- Pendientes: 4 (5, 6, 10, 14).
- No aplica: 16 (sin roles).

No hay criterio marcado como cumplido sin evidencia.
