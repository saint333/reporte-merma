import { Decimal } from "decimal.js";
import type { Pool } from "pg";

import { where, type Filtros } from "../http/filtros.js";
import {
  anioSemana,
  compararSemanas,
  obtenerUltimasSemanas,
} from "./semanas.js";

type PorAuditar = {
  fecha: string;
  semana_iso: number;
  n: number;
  costo: string;
};

type Pico = {
  semana_iso: number;
  inicio: string;
  costo: string;
  eventos: number;
};

type Resumen = {
  eventos: number;
  costo: string;
};

type TopSku = {
  codigo: number;
  descripcion: string;
  eventos: number;
  costo: string;
  participacion: string;
};


type MotivoCarga = {
  motivo?: string;
  filas?: number[];
  costo?: string;
};

type SinPrecio = {
  skus: number;
  eventos: number;
  cantidad: string;
};

const formatoMonto = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function monto(valor: string): string {
  return `$${formatoMonto.format(Number(valor))}`;
}

function porcentaje(valor: Decimal): string {
  return `${valor.mul(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1)}%`;
}

function fechaCorta(fecha: string): string {
  const [anio = "", mes = "", dia = ""] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

export type FormatoAlerta = "moneda" | "porcentaje";

export type Alerta = {
  id: string;
  severidad: "alta" | "media" | "baja";
  icono: string;
  titulo: string;
  detalle: string;
  valor: string;
  formato: FormatoAlerta;
  eventos: number;
  accion?: { texto: string; filtro: string };
};

async function contarFilasDeMotivo(
  pool: Pool,
  cargaId: number,
  filas: number[],
  filtro: { sql: string; params: unknown[] },
): Promise<{ n: number; costo: string } | undefined> {
  const inicio = filtro.params.length + 1;
  const { rows } = await pool.query<{ n: number; costo: string }>(
    `
    with base as (
      select r.carga_id, r.origen_fila, r.costo_total
      from merma.fact_merma r
      join merma.dim_material m on m.codigo = r.codigo_material
      join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
      where ${filtro.sql}
    )
    select count(*)::int as n,
           coalesce(sum(costo_total), 0)::numeric(16,4)::text as costo
    from base
    where carga_id = $${inicio}
      and origen_fila = any($${inicio + 1}::int[])
    `,
    [...filtro.params, cargaId, filas],
  );
  return rows[0];
}

export async function obtenerAlertas(
  pool: Pool,
  filtros: Filtros,
): Promise<Alerta[]> {
  const filtro = where(filtros);
  const desdeSql = `
    from merma.fact_merma r
    join merma.dim_material m on m.codigo = r.codigo_material
    join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
  `;

  const [porAuditar, duplicados, resumen, topSku, ultimasSemanas, carga, sinPrecio] =
    await Promise.all([
      pool.query<PorAuditar>(
        `
        select r.fecha::text as fecha,
               r.semana_iso,
               count(*)::int as n,
               sum(r.costo_total)::numeric(16,4)::text as costo
        ${desdeSql}
        where ${filtro.sql} and mo.gestionabilidad = 'Por Auditar'
        group by r.fecha, r.semana_iso
        order by r.fecha
        `,
        filtro.params,
      ),
      pool.query<{ n: number; costo: string }>(
        `
        select count(*)::int as n,
               coalesce(sum(r.costo_total), 0)::numeric(16,4)::text as costo
        ${desdeSql}
        where ${filtro.sql} and r.es_duplicado
        `,
        filtro.params,
      ),
      pool.query<{ pico: Pico | null; total: Resumen }>(
        `
        with base as (
          select date_trunc('week', r.fecha)::date as inicio, r.costo_total
          ${desdeSql}
          where ${filtro.sql}
        ),
        semanal as (
          select inicio, sum(costo_total) as costo, count(*)::int as eventos
          from base
          group by inicio
        ),
        total as (
          select count(*)::int as eventos,
                 coalesce(sum(costo_total), 0)::numeric(16,4) as costo
          from base
        )
        select (
                 select json_build_object(
                   'semana_iso', to_char(inicio, 'IW')::int,
                   'inicio', inicio::text,
                   'costo', costo::numeric(16,4)::text,
                   'eventos', eventos
                 )
                 from semanal
                 order by costo desc, inicio
                 limit 1
               ) as pico,
               (
                 select json_build_object(
                   'eventos', eventos,
                   'costo', costo::text
                 )
                 from total
               ) as total
        `,
        filtro.params,
      ),
      pool.query<TopSku>(
        `
        with base as (
          select r.codigo_material,
                 m.descripcion,
                 count(*)::int as eventos,
                 sum(r.costo_total)::numeric(16,4) as costo
          ${desdeSql}
          where ${filtro.sql}
          group by r.codigo_material, m.descripcion
          having sum(r.costo_total) > 0
        ),
        total as (
          select sum(costo) as costo_total
          from base
        ),
        ordenado as (
          select b.*,
                 row_number() over (order by b.costo desc, b.codigo_material)::int as rank,
                 (b.costo / nullif(t.costo_total, 0))::numeric(12,6) as participacion
          from base b
          cross join total t
        )
        select codigo_material::int as codigo,
               descripcion,
               eventos,
               costo::text as costo,
               participacion::text as participacion
        from ordenado
        where rank = 1
        `,
        filtro.params,
      ),
      obtenerUltimasSemanas(pool, filtro, 2),
      pool.query<{
        id: number;
        alias: MotivoCarga[] | null;
        huerfanos: MotivoCarga[] | null;
      }>(
        `
        select id::int as id,
               detalle->'motivos_alias' as alias,
               detalle->'motivos_no_catalogados' as huerfanos
        from merma.carga
        where estado = 'completada'
          and archivo <> 'Registro manual'
        order by creada_en desc, id desc
        limit 1
        `,
      ),
      pool.query<SinPrecio>(
        `
        select count(distinct r.codigo_material)::int as skus,
               count(*)::int as eventos,
               coalesce(sum(r.cantidad), 0)::numeric(16,4)::text as cantidad
        ${desdeSql}
        where ${filtro.sql} and r.costo_total = 0
        `,
        filtro.params,
      ),
    ]);

  const total = resumen.rows[0]?.total ?? { eventos: 0, costo: "0.0000" };
  const pico = resumen.rows[0]?.pico ?? null;

  if (total.eventos === 0) {
    return [
      {
        id: "sin-datos",
        severidad: "media",
        icono: "info",
        titulo: "Sin datos para el rango seleccionado",
        detalle: "Ajusta el rango de fechas o los filtros para ver alertas.",
        valor: "0.0000",
        formato: "moneda",
        eventos: 0,
      },
    ];
  }

  const alertas: Alerta[] = [];
  const totalDecimal = new Decimal(total.costo);

  if (porAuditar.rows.length > 0) {
    const eventos = porAuditar.rows.reduce((suma, fila) => suma + fila.n, 0);
    const costo = porAuditar.rows.reduce(
      (suma, fila) => suma.plus(fila.costo),
      new Decimal(0),
    );
    const fechas = [...new Set(porAuditar.rows.map((fila) => fila.fecha))];
    const detalle =
      fechas.length === 1
        ? `Todos del ${fechaCorta(fechas[0] ?? "")} (semana ${
            porAuditar.rows[0]?.semana_iso
          }). Requiere revisar la clasificación con el área responsable.`
        : `Repartidos en ${fechas.length} fechas. Requiere revisar la clasificación con el área responsable.`;

    alertas.push({
      id: "por-auditar",
      severidad: "alta",
      icono: "alert-triangle",
      titulo: `${eventos} ${eventos === 1 ? "registro" : "registros"} por auditar (${monto(costo.toFixed(4))})`,
      detalle,
      accion: {
        texto: "Ver registros",
        filtro: "/registros?gestion=Por%20Auditar",
      },
      valor: costo.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      formato: "moneda",
      eventos,
    });
  }

  const duplicadosFila = duplicados.rows[0];
  if (duplicadosFila && duplicadosFila.n > 0) {
    alertas.push({
      id: "duplicados",
      severidad: "media",
      icono: "alert-triangle",
      titulo: `${duplicadosFila.n} posibles duplicados`,
      detalle:
        "Filas idénticas en fecha, código, cantidad y motivo. Se suman y se reportan.",
      valor: duplicadosFila.costo,
      formato: "moneda",
      eventos: duplicadosFila.n,
    });
  }

  const sinPrecioFila = sinPrecio.rows[0];
  if (sinPrecioFila && sinPrecioFila.skus > 0) {
    const skus = sinPrecioFila.skus;
    const eventos = sinPrecioFila.eventos;
    alertas.push({
      id: "materiales-sin-precio",
      severidad: "media",
      icono: "alert-triangle",
      titulo: `${skus} ${skus === 1 ? "material" : "materiales"} con eventos sin costo`,
      detalle: `${eventos} ${eventos === 1 ? "evento" : "eventos"} y ${formatoMonto.format(
        Number(sinPrecioFila.cantidad),
      )} unidades sin valor unitario. El costo total no incluye estos eventos; corrige el precio en el maestro.`,
      accion: { texto: "Ver materiales", filtro: "/materiales" },
      valor: "0.0000",
      formato: "moneda",
      eventos,
    });
  }

  const cargaActual = carga.rows[0];
  if (cargaActual) {
    for (const alias of cargaActual.alias ?? []) {
      if (!alias.motivo || !alias.filas?.length) continue;
      const fila = await contarFilasDeMotivo(
        pool,
        cargaActual.id,
        alias.filas,
        filtro,
      );
      if (!fila || fila.n === 0) continue;

      alertas.push({
        id: "motivo-alias",
        severidad: "baja",
        icono: "info",
        titulo: `Motivo normalizado por alias: ${alias.motivo}`,
        detalle:
          "Se resolvió por alias al motivo del catálogo. Revisar la digitación en origen.",
        valor: fila.costo,
        formato: "moneda",
        eventos: fila.n,
      });
    }

    for (const huerfano of cargaActual.huerfanos ?? []) {
      if (!huerfano.motivo || !huerfano.filas?.length) continue;
      const fila = await contarFilasDeMotivo(
        pool,
        cargaActual.id,
        huerfano.filas,
        filtro,
      );
      if (!fila || fila.n === 0) continue;

      alertas.push({
        id: "motivo-huerfano",
        severidad: "media",
        icono: "alert-triangle",
        titulo: `Motivo no catalogado: ${huerfano.motivo}`,
        detalle:
          "No existe en el catálogo ni por alias. Revisar la digitación en origen.",
        valor: fila.costo,
        formato: "moneda",
        eventos: fila.n,
      });
    }
  }

  const cruzaAnios = filtros.desde.slice(0, 4) !== filtros.hasta.slice(0, 4);

  if (pico && totalDecimal.gt(0)) {
    const picoCosto = new Decimal(pico.costo);
    const participacion = picoCosto.div(totalDecimal);
    const semanaPico = cruzaAnios
      ? `${pico.semana_iso} de ${anioSemana(pico.inicio)}`
      : String(pico.semana_iso);
    alertas.push({
      id: "pico-semanal",
      severidad: participacion.gt(0.25) ? "alta" : "media",
      icono: "alert-triangle",
      titulo: `La semana ${semanaPico} concentra ${porcentaje(
        participacion,
      )} de la merma`,
      detalle: `Semana ISO ${semanaPico} con ${
        pico.eventos
      } eventos y ${monto(pico.costo)}.`,
      valor: pico.costo,
      formato: "moneda",
      eventos: pico.eventos,
    });
  }

  const sku = topSku.rows[0];
  if (sku) {
    const participacion = new Decimal(sku.participacion);
    if (participacion.gt(0.2)) {
      alertas.push({
        id: "concentracion-sku",
        severidad: "alta",
        icono: "alert-triangle",
        titulo: `1 SKU concentra ${porcentaje(participacion)} del costo (${
          sku.descripcion
        })`,
        detalle: `Código ${sku.codigo} con ${sku.eventos} eventos y ${monto(
          sku.costo,
        )}.`,
        accion: {
          texto: "Ver registros",
          filtro: `/registros?codigo=${sku.codigo}`,
        },
        valor: sku.costo,
        formato: "moneda",
        eventos: sku.eventos,
      });
    }
  }

  const [ultima, anterior] = ultimasSemanas;
  if (ultima && anterior) {
    const comparacion = compararSemanas(
      ultima,
      anterior,
      filtros.desde,
      filtros.hasta,
    );
    if (comparacion.variacion !== null) {
      const variacion = new Decimal(comparacion.variacion);
      if (variacion.abs().gte(0.5)) {
        const sentido = variacion.isNegative() ? "Caída" : "Aumento";
        const etiquetaUltima = cruzaAnios
          ? `${ultima.semana_iso} de ${anioSemana(ultima.inicio)}`
          : String(ultima.semana_iso);
        const etiquetaAnterior = cruzaAnios
          ? `${anterior.semana_iso} de ${anioSemana(anterior.inicio)}`
          : String(anterior.semana_iso);
        const detalle = comparacion.es_parcial
          ? comparacion.dias_comparados === 1
            ? `Semana ${etiquetaUltima} frente a la semana ${etiquetaAnterior}, comparando el mismo día de la semana.`
            : `Semana ${etiquetaUltima} frente a la semana ${etiquetaAnterior}, comparando los mismos ${comparacion.dias_comparados} días de la semana.`
          : `Semana ${etiquetaUltima} frente a la semana ${etiquetaAnterior}.`;
        alertas.push({
          id: "variacion-wow",
          severidad: "media",
          icono: "alert-triangle",
          titulo: `${sentido} de ${porcentaje(
            variacion.abs(),
          )} en la última semana`,
          detalle,
          valor: variacion
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
            .toFixed(4),
          formato: "porcentaje",
          eventos: 0,
        });
      }
    }
  }

  return alertas;
}
