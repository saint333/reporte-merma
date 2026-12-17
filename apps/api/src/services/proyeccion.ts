import { Decimal } from "decimal.js";
import type { Pool } from "pg";

import { SerieInsuficiente } from "../http/errores.js";
import { where, type ProyeccionQuery } from "../http/filtros.js";
import { esSemanaParcial, factorProrrateo } from "./semanas.js";

const REDONDEO = Decimal.ROUND_HALF_UP;

function dinero(valor: Decimal): string {
  return valor.toDecimalPlaces(4, REDONDEO).toFixed(4);
}

type FilaSemana = { semana_iso: number; inicio: string; costo: string };

export async function obtenerProyeccion(pool: Pool, filtros: ProyeccionQuery) {
  const filtro = where(filtros);

  const [semanas, controlable, parametros] = await Promise.all([
    pool.query<FilaSemana>(
      `
      select to_char(s.inicio, 'IW')::int as semana_iso,
             s.inicio::text as inicio,
             s.costo
      from (
        select date_trunc('week', r.fecha)::date as inicio,
               sum(r.costo_total)::numeric(16,4)::text as costo
        from merma.fact_merma r
        join merma.dim_material m on m.codigo = r.codigo_material
        join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
        where ${filtro.sql}
        group by date_trunc('week', r.fecha)::date
      ) s
      order by s.inicio
      `,
      filtro.params,
    ),
    pool.query<{ controlable: string }>(
      `
      select coalesce(
               sum(r.costo_total) filter (where mo.gestionabilidad = 'Controlable'),
               0
             )::numeric(16,4)::text as controlable
      from merma.fact_merma r
      join merma.dim_material m on m.codigo = r.codigo_material
      join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
      where ${filtro.sql}
      `,
      filtro.params,
    ),
    pool.query<{ clave: string; valor: string }>(
      `select clave, valor::text as valor
         from merma.parametro
        where clave in (
          'meta_reduccion_controlable',
          'semanas_restantes',
          'umbral_semana_atipica'
        )`,
    ),
  ]);

  const valores = new Map(parametros.rows.map((fila) => [fila.clave, fila.valor]));
  const umbral = new Decimal(
    String(filtros.umbral_atipico ?? valores.get("umbral_semana_atipica") ?? 3000),
  );
  const metaReduccion = new Decimal(
    String(
      filtros.meta_reduccion ??
        valores.get("meta_reduccion_controlable") ??
        0.25,
    ),
  );
  const semanasRestantes =
    filtros.semanas_restantes ?? Number(valores.get("semanas_restantes") ?? 6);

  const filas = semanas.rows.map((fila) => {
    const costo = new Decimal(fila.costo);
    return {
      semana_iso: fila.semana_iso,
      inicio: fila.inicio,
      costo,
      costoProrrateado: costo.mul(
        factorProrrateo(fila.inicio, filtros.desde, filtros.hasta),
      ),
      es_parcial: esSemanaParcial(fila.inicio, filtros.desde, filtros.hasta),
    };
  });

  const total = filas.reduce(
    (acumulado, fila) => acumulado.plus(fila.costo),
    new Decimal(0),
  );

  if (filas.length === 0 || total.lte(0)) {
    throw new SerieInsuficiente(
      "No hay datos en el rango para proyectar el cierre",
    );
  }

  const validas = filas.filter((fila) => fila.costoProrrateado.lt(umbral));
  if (validas.length < 4) {
    throw new SerieInsuficiente(
      "Se necesitan al menos 4 semanas válidas para proyectar",
      { semanas_validas: validas.length, umbral: umbral.toFixed(2) },
    );
  }

  const promedioGlobal = filas
    .reduce((acumulado, fila) => acumulado.plus(fila.costoProrrateado), new Decimal(0))
    .div(filas.length);
  const promedioAjustado = validas
    .reduce(
      (acumulado, fila) => acumulado.plus(fila.costoProrrateado),
      new Decimal(0),
    )
    .div(validas.length);

  const controlableTotal = new Decimal(controlable.rows[0]?.controlable ?? 0);
  const proporcionControlable = controlableTotal
    .div(total)
    .toDecimalPlaces(4, REDONDEO);

  const tasaMeta = promedioAjustado.mul(
    new Decimal(1).minus(metaReduccion.mul(proporcionControlable)),
  );

  const tendencial = total.plus(promedioGlobal.mul(semanasRestantes));
  const base = total.plus(promedioAjustado.mul(semanasRestantes));
  const meta = total.plus(tasaMeta.mul(semanasRestantes));

  return {
    parametros: {
      acumulado: dinero(total),
      semanas_observadas: filas.length,
      promedio_global: dinero(promedioGlobal),
      promedio_ajustado: dinero(promedioAjustado),
      semanas_excluidas: filas
        .filter((fila) => fila.costoProrrateado.gte(umbral))
        .map((fila) => fila.semana_iso),
      semanas_parciales: filas
        .filter((fila) => fila.es_parcial)
        .map((fila) => fila.semana_iso),
      semanas_restantes: semanasRestantes,
      meta_reduccion: metaReduccion.toNumber(),
      proporcion_controlable: proporcionControlable.toFixed(4),
    },
    escenarios: [
      {
        id: "tendencial",
        nombre: "A. Tendencial histórico",
        tasa: dinero(promedioGlobal),
        proyeccion_6s: dinero(promedioGlobal.mul(semanasRestantes)),
        cierre: dinero(tendencial),
        ahorro: "0.0000",
      },
      {
        id: "base",
        nombre: "B. Base operativo",
        tasa: dinero(promedioAjustado),
        proyeccion_6s: dinero(promedioAjustado.mul(semanasRestantes)),
        cierre: dinero(base),
        ahorro: dinero(tendencial.minus(base)),
      },
      {
        id: "meta",
        nombre: "C. Meta optimizada",
        tasa: dinero(tasaMeta),
        proyeccion_6s: dinero(tasaMeta.mul(semanasRestantes)),
        cierre: dinero(meta),
        ahorro: dinero(tendencial.minus(meta)),
      },
    ],
  };
}
