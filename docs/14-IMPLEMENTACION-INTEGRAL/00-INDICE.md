# 14 · Implementación integral del sistema de mermas

Documentación del trabajo pedido en el brief "Implementación integral del sistema de control de mermas". Se divide en varios archivos para que cada tema sea revisable por separado.

| Archivo | Contenido |
|---|---|
| [01-ESTADO-ACTUAL.md](01-ESTADO-ACTUAL.md) | Qué ya existe en el proyecto y qué se entregó en las fases 1 a 4. |
| [02-BRECHAS.md](02-BRECHAS.md) | Comparación pantalla por pantalla y requisito por requisito del brief contra el estado actual. |
| [03-REGLAS-Y-FORMULAS.md](03-REGLAS-Y-FORMULAS.md) | Fórmulas del brief, cómo se calculan hoy y qué falta conciliar con el Excel. |
| [04-ROLES-Y-PERMISOS.md](04-ROLES-Y-PERMISOS.md) | Decisión: el proyecto no tendrá roles. Control de la carga inicial sin roles. |
| [05-PLAN-DE-FASES.md](05-PLAN-DE-FASES.md) | Orden propuesto de implementación con criterio de salida por fase. |
| [06-CRITERIOS-DE-ACEPTACION.md](06-CRITERIOS-DE-ACEPTACION.md) | Los 20 criterios del brief con su estado actual. |

## Convenciones de estado

- **Hecho:** implementado y verificado con pruebas, typecheck o build.
- **Parcial:** existe una parte, o está implementado sin verificación visual.
- **Pendiente:** no existe.
- **Decidir:** requiere una decisión de producto antes de implementar.

## Fuentes

- Brief original (texto pegado por el usuario, 14 secciones).
- `docs/13-PLAN-TABLERO-ALMACEN.md` (roles fuera de alcance).
- Decisión del usuario: el proyecto no tendrá roles.
- `docs/11-AUDITORIA-PROYECTO.md` (hallazgos abiertos).
- Commits `506093b`, `f2abc7e`, `3c801fe`, `dd20af5` en `main`.
