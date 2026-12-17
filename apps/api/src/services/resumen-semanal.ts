import { Decimal } from "decimal.js";
import type { Pool } from "pg";

import { where, type ResumenSemanalQuery } from "../http/filtros.js";

export type FilaResumenSemanal = {
  codigo: number;
  descripcion: string;
  um: string;
  eventos: number;
  cantidad: string;
};

export async function obtenerResumenSemanal(
  pool: Pool,
  filtros: ResumenSemanalQuery,
): Promise<{
  filas: FilaResumenSemanal[];
  total: { eventos: number; cantidad: string };
}> {
  const filtro = where(filtros);
  const condiciones = [filtro.sql];
  const params = [...filtro.params];

  if (filtros.dias?.length) {
    params.push(filtros.dias);
    condiciones.push(
      `extract(isodow from r.fecha)::int = any($${params.length}::int[])`,
    );
  }

  const { rows } = await pool.query<FilaResumenSemanal>(
    `
    with base as (
      select r.codigo_material::int as codigo,
             r.cantidad,
             m.descripcion,
             m.um
        from merma.fact_merma r
        join merma.dim_material m on m.codigo = r.codigo_material
        join merma.dim_motivo mo on mo.codigo = r.motivo_codigo
       where ${condiciones.join(" and ")}
    )
    select codigo,
           descripcion,
           um,
           count(*)::int as eventos,
           sum(cantidad)::numeric(16,4)::text as cantidad
      from base
     group by codigo, descripcion, um
     order by codigo
    `,
    params,
  );

  const total = rows.reduce(
    (acumulado, fila) => ({
      eventos: acumulado.eventos + fila.eventos,
      cantidad: acumulado.cantidad.plus(fila.cantidad),
    }),
    { eventos: 0, cantidad: new Decimal(0) },
  );

  return {
    filas: rows,
    total: {
      eventos: total.eventos,
      cantidad: total.cantidad
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4),
    },
  };
}
