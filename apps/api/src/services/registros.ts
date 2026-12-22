import { Decimal } from "decimal.js";
import type { Pool, PoolClient } from "pg";

import { ErrorApi } from "../http/errores.js";
import { where, type RegistrosQuery } from "../http/filtros.js";

export type FilaRegistro = {
  id: number;
  fecha: string;
  semana_iso: number;
  mes: string;
  codigo_material: number;
  descripcion: string;
  familia: string;
  programa: string;
  cantidad: string;
  um: string;
  motivo: string;
  gestion: string;
  area_responsable: string;
  valor_unitario: string;
  unidades_por_pallet: number;
  pallets_equiv: string;
  costo_total: string;
  es_duplicado: boolean;
  origen_fila: number | null;
};

export const CANTIDAD_MAXIMA = new Decimal("999999999999.9999");

export function normalizarCantidad(cruda: string | Decimal): string {
  let cantidad: Decimal;
  try {
    cantidad = new Decimal(cruda);
  } catch {
    throw new ErrorApi(
      "CANTIDAD_INVALIDA",
      "La cantidad no es numérica.",
      null,
      422,
    );
  }

  if (!cantidad.isFinite() || cantidad.lte(0) || cantidad.gt(CANTIDAD_MAXIMA)) {
    throw new ErrorApi(
      "CANTIDAD_INVALIDA",
      "La cantidad debe ser mayor que cero y caber en la columna numérica.",
      null,
      422,
    );
  }

  return cantidad.toFixed(4);
}

export const COLUMNAS_REGISTRO = `
  select r.id::int as id,
         r.fecha::text as fecha,
         r.semana_iso,
         r.mes::text as mes,
         r.codigo_material::int as codigo_material,
         m.descripcion,
         m.grupo_material as familia,
         m.programa,
         r.cantidad::text as cantidad,
         m.um,
         r.motivo_codigo as motivo,
         mo.gestionabilidad as gestion,
         mo.area_responsable,
         r.valor_unitario::text as valor_unitario,
         m.unidades_por_pallet,
         coalesce(round(r.cantidad / nullif(m.unidades_por_pallet, 0), 6), 0)::text as pallets_equiv,
         r.costo_total::text as costo_total,
         r.es_duplicado,
         r.origen_fila
    from merma.fact_merma r
    join merma.dim_material m on m.codigo = r.codigo_material
    join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo`;

export async function consultarRegistroPorId(
  ejecutor: Pool | PoolClient,
  id: number,
): Promise<FilaRegistro | null> {
  const { rows } = await ejecutor.query<FilaRegistro>(
    `${COLUMNAS_REGISTRO} where r.id = $1`,
    [id],
  );

  return rows[0] ?? null;
}

const ORDEN: Record<RegistrosQuery["sort"], string> = {
  fecha: "r.fecha",
  costo_total: "r.costo_total",
  cantidad: "r.cantidad",
  semana_iso: "r.semana_iso",
};

function construirWhere(query: RegistrosQuery) {
  const filtro = where(query);
  const condiciones = [filtro.sql];
  const params = [...filtro.params];

  if (query.motivo) {
    params.push(query.motivo);
    condiciones.push(`r.motivo_codigo = $${params.length}`);
  }

  if (query.codigo) {
    params.push(query.codigo);
    condiciones.push(`r.codigo_material = $${params.length}::bigint`);
  }

  if (query.q) {
    params.push(`%${query.q}%`);
    condiciones.push(`(
      m.descripcion ilike $${params.length}
      or r.codigo_material::text ilike $${params.length}
      or r.motivo_codigo ilike $${params.length}
      or coalesce(r.motivo_original, '') ilike $${params.length}
    )`);
  }

  return { sql: condiciones.join(" and "), params };
}

export async function consultarRegistros(
  pool: Pool,
  query: RegistrosQuery,
): Promise<{
  filas: FilaRegistro[];
  total: number;
  pages: number;
}> {
  const filtro = construirWhere(query);
  const limite = query.per_page;
  const offset = (query.page - 1) * limite;

  const [datos, conteo] = await Promise.all([
    pool.query<FilaRegistro>(
      `
      select r.id::int as id,
             r.fecha::text as fecha,
             r.semana_iso,
             r.mes::text as mes,
             r.codigo_material::int as codigo_material,
             m.descripcion,
             m.grupo_material as familia,
             m.programa,
             r.cantidad::text as cantidad,
             m.um,
             r.motivo_codigo as motivo,
             mo.gestionabilidad as gestion,
             mo.area_responsable,
             r.costo_total::text as costo_total,
             r.es_duplicado,
             r.origen_fila
      from merma.fact_merma r
      join merma.dim_material m on m.codigo = r.codigo_material
      join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
      where ${filtro.sql}
      order by ${ORDEN[query.sort]} ${query.order}, r.id desc
      limit $${filtro.params.length + 1}
      offset $${filtro.params.length + 2}
      `,
      [...filtro.params, limite, offset],
    ),
    pool.query<{ total: number }>(
      `
      select count(*)::int as total
      from merma.fact_merma r
      join merma.dim_material m on m.codigo = r.codigo_material
      join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
      where ${filtro.sql}
      `,
      filtro.params,
    ),
  ]);

  const total = conteo.rows[0]?.total ?? 0;

  return {
    filas: datos.rows,
    total,
    pages: total === 0 ? 0 : Math.ceil(total / limite),
  };
}

export const LIMITE_CSV = 50_000;

export async function consultarRegistrosCsv(
  pool: Pool,
  query: RegistrosQuery,
): Promise<FilaRegistro[]> {
  const filtro = construirWhere(query);

  const { rows } = await pool.query<FilaRegistro>(
    `
    select r.id::int as id,
           r.fecha::text as fecha,
           r.semana_iso,
           r.mes::text as mes,
           r.codigo_material::int as codigo_material,
           m.descripcion,
           m.grupo_material as familia,
           m.programa,
           r.cantidad::text as cantidad,
           m.um,
           r.motivo_codigo as motivo,
           mo.gestionabilidad as gestion,
           mo.area_responsable,
           r.costo_total::text as costo_total,
           r.es_duplicado,
           r.origen_fila
    from merma.fact_merma r
    join merma.dim_material m on m.codigo = r.codigo_material
    join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
    where ${filtro.sql}
    order by ${ORDEN[query.sort]} ${query.order}, r.id desc
    limit ${LIMITE_CSV + 1}
    `,
    [...filtro.params],
  );

  return rows;
}
