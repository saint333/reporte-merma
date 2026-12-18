import { Decimal } from "decimal.js";
import type { Pool } from "pg";

import type { where } from "../http/filtros.js";

const REDONDEO = Decimal.ROUND_HALF_UP;

export type SemanaConDias = {
  semana_iso: number;
  inicio: string;
  costo: string;
  dias: Record<string, string>;
};

export type VentanaSemana = {
  inicio: string;
  fin: string;
  dia_inicio: number;
  dia_fin: number;
  dias_en_rango: number;
};

export type ComparacionSemana = {
  variacion: number | null;
  diferencia: Decimal;
  costo_actual: Decimal;
  costo_anterior: Decimal;
  dias_comparados: number;
  es_parcial: boolean;
};

function fechaUtc(fecha: string): Date {
  const [anio = 1970, mes = 1, dia = 1] = fecha.split("-").map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

function aIso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export function anioSemana(fecha: string): number {
  const jueves = fechaUtc(fecha);
  jueves.setUTCDate(jueves.getUTCDate() + 3);
  return jueves.getUTCFullYear();
}

export function sumarDias(fecha: string, dias: number): string {
  const resultado = fechaUtc(fecha);
  resultado.setUTCDate(resultado.getUTCDate() + dias);
  return aIso(resultado);
}

export function diaIso(fecha: string): number {
  const dia = fechaUtc(fecha).getUTCDay();
  return ((dia + 6) % 7) + 1;
}

export function ventanaSemana(
  inicio: string,
  desde: string,
  hasta: string,
): VentanaSemana {
  const fin = sumarDias(inicio, 6);
  const comienzo = inicio > desde ? inicio : desde;
  const termino = fin < hasta ? fin : hasta;
  if (comienzo > termino) {
    return {
      inicio,
      fin,
      dia_inicio: 1,
      dia_fin: 0,
      dias_en_rango: 0,
    };
  }
  return {
    inicio,
    fin,
    dia_inicio: diaIso(comienzo),
    dia_fin: diaIso(termino),
    dias_en_rango:
      Math.round(
        (fechaUtc(termino).getTime() - fechaUtc(comienzo).getTime()) /
          86_400_000,
      ) + 1,
  };
}

export function factorProrrateo(
  inicio: string,
  desde: string,
  hasta: string,
): Decimal {
  const { dias_en_rango } = ventanaSemana(inicio, desde, hasta);
  return dias_en_rango > 0 ? new Decimal(7).div(dias_en_rango) : new Decimal(1);
}

export function esSemanaParcial(
  inicio: string,
  desde: string,
  hasta: string,
): boolean {
  const { dias_en_rango } = ventanaSemana(inicio, desde, hasta);
  return dias_en_rango > 0 && dias_en_rango < 7;
}

function costoEnDias(
  dias: Record<string, string>,
  dia_inicio: number,
  dia_fin: number,
): Decimal {
  let total = new Decimal(0);
  for (let dia = dia_inicio; dia <= dia_fin; dia += 1) {
    total = total.plus(dias[String(dia)] ?? 0);
  }
  return total;
}

export function compararSemanas(
  ultima: SemanaConDias,
  anterior: SemanaConDias,
  desde: string,
  hasta: string,
): ComparacionSemana {
  const ventanaUltima = ventanaSemana(ultima.inicio, desde, hasta);
  const ventanaAnterior = ventanaSemana(anterior.inicio, desde, hasta);
  const diaInicio = Math.max(
    ventanaUltima.dia_inicio,
    ventanaAnterior.dia_inicio,
  );
  const diaFin = Math.min(ventanaUltima.dia_fin, ventanaAnterior.dia_fin);

  if (diaInicio > diaFin) {
    return {
      variacion: null,
      diferencia: new Decimal(0),
      costo_actual: new Decimal(0),
      costo_anterior: new Decimal(0),
      dias_comparados: 0,
      es_parcial: true,
    };
  }

  const costoActual = costoEnDias(ultima.dias, diaInicio, diaFin);
  const costoAnterior = costoEnDias(anterior.dias, diaInicio, diaFin);
  const diferencia = costoActual.minus(costoAnterior);
  const variacion = costoAnterior.gt(0)
    ? diferencia.div(costoAnterior).toDecimalPlaces(4, REDONDEO).toNumber()
    : null;

  return {
    variacion,
    diferencia,
    costo_actual: costoActual,
    costo_anterior: costoAnterior,
    dias_comparados: diaFin - diaInicio + 1,
    es_parcial:
      ventanaUltima.dias_en_rango < 7 ||
      ventanaAnterior.dias_en_rango < 7,
  };
}

export async function obtenerUltimasSemanas(
  pool: Pool,
  filtro: ReturnType<typeof where>,
  limite = 2,
): Promise<SemanaConDias[]> {
  const parametroLimite = filtro.params.length + 1;
  const { rows } = await pool.query<SemanaConDias>(
    `
    with base as (
      select date_trunc('week', r.fecha)::date as inicio,
             extract(isodow from r.fecha)::int as dia,
             r.costo_total
      from merma.fact_merma r
      join merma.dim_material m on m.codigo = r.codigo_material
      join merma.dim_motivo  mo on mo.codigo = r.motivo_codigo
      where ${filtro.sql}
    ),
    totales as (
      select inicio,
             sum(costo_total)::numeric(16,4)::text as costo
      from base
      group by inicio
      order by inicio desc
      limit $${parametroLimite}
    ),
    dias as (
      select inicio,
             dia,
             sum(costo_total)::numeric(16,4)::text as costo
      from base
      where inicio in (select inicio from totales)
      group by inicio, dia
    )
    select to_char(t.inicio, 'IW')::int as semana_iso,
           t.inicio::text as inicio,
           t.costo,
           coalesce(
             (select json_object_agg(d.dia::text, d.costo)
                from dias d
               where d.inicio = t.inicio),
             '{}'::json
           ) as dias
    from totales t
    order by t.inicio desc
    `,
    [...filtro.params, limite],
  );

  return rows.map((fila) => ({
    ...fila,
    dias: fila.dias ?? {},
  }));
}
