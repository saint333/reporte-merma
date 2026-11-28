import { Decimal } from "decimal.js";
import type { Pool } from "pg";

import { where, type Filtros } from "../http/filtros.js";

export type FilaMaterial = {
  codigo: number;
  descripcion: string;
  um: string;
  familia: string;
  programa: string;
  eventos: number;
  cantidad: string;
  costo: string;
  participacion: string;
  ultimo_evento: string | null;
};

export async function obtenerMateriales(
  pool: Pool,
  filtros: Filtros,
): Promise<{ filas: FilaMaterial[]; total: { eventos: number; costo: string } }> {
  const filtro = where(filtros);

  const { rows } = await pool.query<FilaMaterial>(
    `
    with base as (
      select r.codigo_material::int as codigo,
             r.cantidad,
             r.costo_total::numeric(16,4) as costo,
             r.fecha,
             m.descripcion,
             m.um,
             m.grupo_material as familia,
             m.programa
        from merma.fact_merma r
        join merma.dim_material m on m.codigo = r.codigo_material
        join merma.dim_motivo mo on mo.codigo = r.motivo_codigo
       where ${filtro.sql}
    ),
    agrupado as (
      select codigo, descripcion, um, familia, programa,
             count(*)::int as eventos,
             sum(cantidad)::numeric(16,4) as cantidad,
             sum(costo)::numeric(16,4) as costo,
             max(fecha)::text as ultimo_evento
        from base
       group by codigo, descripcion, um, familia, programa
    )
    select codigo,
           descripcion,
           um,
           familia,
           programa,
           eventos,
           cantidad::text as cantidad,
           costo::text as costo,
           (costo / nullif(sum(costo) over (), 0))::numeric(12,4)::text as participacion,
           ultimo_evento
      from agrupado
     order by costo desc, codigo
    `,
    filtro.params,
  );

  const totalCosto = rows.reduce(
    (acumulado, fila) => acumulado.plus(fila.costo),
    new Decimal(0),
  );
  const totalEventos = rows.reduce((acumulado, fila) => acumulado + fila.eventos, 0);

  return {
    filas: rows,
    total: {
      eventos: totalEventos,
      costo: totalCosto.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
    },
  };
}
