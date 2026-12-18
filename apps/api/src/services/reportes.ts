import { Decimal } from "decimal.js";
import ExcelJS from "exceljs";
import type { Pool } from "pg";

import { SerieInsuficiente } from "../http/errores.js";
import { filtrosMeta, type Filtros } from "../http/filtros.js";
import { listarAcciones } from "./acciones.js";
import { obtenerCorte } from "./cortes.js";
import { obtenerKpis } from "./kpis.js";
import { obtenerMateriales } from "./materiales.js";
import { obtenerPareto } from "./pareto.js";
import { obtenerProyeccion } from "./proyeccion.js";
import { obtenerSerieMensual } from "./series.js";

const MONEDA = "#,##0.0000";
const ENTERO = "#,##0";
const DECIMAL = "0.000000";
const PORCENTAJE = "0.00%";

const REDONDEO = Decimal.ROUND_HALF_UP;

export const NOTA_ACCIONES =
  "Acciones registradas a la fecha; no se filtran por el periodo seleccionado.";

type Columna = {
  header: string;
  key: string;
  width?: number;
  formato?: string;
};

function numero(valor: string | number | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const convertido = Number(valor);
  return Number.isFinite(convertido) ? convertido : null;
}

function sumar(valores: (string | undefined)[]): string {
  return valores
    .reduce((acumulado, valor) => acumulado.plus(valor ?? 0), new Decimal(0))
    .toDecimalPlaces(6, REDONDEO)
    .toFixed(6);
}

function nuevaHoja(
  libro: ExcelJS.Workbook,
  nombre: string,
  columnas: Columna[],
) {
  const hoja = libro.addWorksheet(nombre, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  hoja.columns = columnas.map((columna) => ({
    header: columna.header,
    key: columna.key,
    width: columna.width ?? 20,
  }));
  hoja.getRow(1).font = { bold: true };

  for (const columna of columnas) {
    if (columna.formato) hoja.getColumn(columna.key).numFmt = columna.formato;
  }

  return hoja;
}

function comoTexto(valores: string[] | null): string {
  return valores?.length ? valores.join(", ") : "Todos";
}

function filaResumen(hoja: ExcelJS.Worksheet, titulo: string): void {
  hoja.addRow([]);
  const fila = hoja.addRow([titulo]);
  fila.font = { bold: true };
}

function indicador(
  hoja: ExcelJS.Worksheet,
  nombre: string,
  valor: string | number | null,
  formato?: string,
): void {
  const fila = hoja.addRow([nombre, valor]);
  if (formato) fila.getCell(2).numFmt = formato;
}

function escribirCorte(
  libro: ExcelJS.Workbook,
  nombre: string,
  tituloClave: string,
  corte: Awaited<ReturnType<typeof obtenerCorte>>,
  opciones: { pallets: boolean },
): void {
  const columnas: Columna[] = [
    { header: tituloClave, key: "clave", width: 34 },
    { header: "Eventos", key: "eventos", formato: ENTERO },
    { header: "Costo", key: "costo", formato: MONEDA },
    { header: "Participación", key: "participacion", formato: PORCENTAJE },
  ];
  if (opciones.pallets) {
    columnas.push({ header: "Pallets equiv.", key: "pallets", formato: DECIMAL });
  }

  const hoja = nuevaHoja(libro, nombre, columnas);

  for (const fila of corte.filas) {
    hoja.addRow({
      clave: fila.clave,
      eventos: fila.eventos,
      costo: numero(fila.costo),
      participacion: numero(fila.participacion),
      pallets: numero(fila.pallets_equiv),
    });
  }

  const total = hoja.addRow({
    clave: "TOTAL",
    eventos: corte.total.eventos,
    costo: numero(corte.total.costo),
    participacion: 1,
    pallets: opciones.pallets
      ? numero(sumar(corte.filas.map((fila) => fila.pallets_equiv)))
      : undefined,
  });
  total.font = { bold: true };
}

export type DatosReporte = {
  kpis: Awaited<ReturnType<typeof obtenerKpis>>;
  serie: Awaited<ReturnType<typeof obtenerSerieMensual>>;
  materiales: Awaited<ReturnType<typeof obtenerMateriales>>;
  pareto: Awaited<ReturnType<typeof obtenerPareto>>;
  motivos: Awaited<ReturnType<typeof obtenerCorte>>;
  familias: Awaited<ReturnType<typeof obtenerCorte>>;
  programas: Awaited<ReturnType<typeof obtenerCorte>>;
  gestion: Awaited<ReturnType<typeof obtenerCorte>>;
  acciones: Awaited<ReturnType<typeof listarAcciones>>;
  proyeccion: Awaited<ReturnType<typeof obtenerProyeccion>> | null;
  proyeccionError: string | null;
};

export async function recolectarReporte(
  pool: Pool,
  filtros: Filtros,
): Promise<DatosReporte> {
  const [
    kpis,
    serie,
    materiales,
    pareto,
    motivos,
    familias,
    programas,
    gestion,
    acciones,
  ] = await Promise.all([
    obtenerKpis(pool, filtros),
    obtenerSerieMensual(pool, filtros),
    obtenerMateriales(pool, filtros),
    obtenerPareto(pool, { ...filtros, limite: 1000 }),
    obtenerCorte(pool, "motivos", filtros),
    obtenerCorte(pool, "familias", filtros),
    obtenerCorte(pool, "programas", filtros),
    obtenerCorte(pool, "gestion", filtros),
    listarAcciones(pool, { page: 1, perPage: 10_000 }),
  ]);

  let proyeccion: Awaited<ReturnType<typeof obtenerProyeccion>> | null = null;
  let proyeccionError: string | null = null;
  try {
    proyeccion = await obtenerProyeccion(pool, filtros);
  } catch (error) {
    if (!(error instanceof SerieInsuficiente)) throw error;
    proyeccionError = error.message;
  }

  return {
    kpis,
    serie,
    materiales,
    pareto,
    motivos,
    familias,
    programas,
    gestion,
    acciones,
    proyeccion,
    proyeccionError,
  };
}

export async function construirReporte(
  pool: Pool,
  filtros: Filtros,
): Promise<{ buffer: Buffer; nombre: string }> {
  const {
    kpis,
    serie,
    materiales,
    pareto,
    motivos,
    familias,
    programas,
    gestion,
    acciones,
    proyeccion,
    proyeccionError,
  } = await recolectarReporte(pool, filtros);

  const libro = new ExcelJS.Workbook();
  libro.creator = "Control de Mermas";
  libro.created = new Date();

  const meta = filtrosMeta(filtros);

  const resumen = libro.addWorksheet("Resumen");
  resumen.columns = [
    { key: "concepto", width: 38 },
    { key: "valor", width: 36 },
  ];
  resumen.getRow(1).values = ["Concepto", "Valor"];
  resumen.getRow(1).font = { bold: true };
  resumen.addRow(["Reporte", "Merma por periodo y dimensiones"]);
  resumen.addRow([
    "Generado",
    new Date().toISOString().slice(0, 19).replace("T", " "),
  ]);
  resumen.addRow(["Periodo", `${filtros.desde} a ${filtros.hasta}`]);
  resumen.addRow(["Mes", comoTexto(meta.mes)]);
  resumen.addRow(["Programa", comoTexto(meta.programa)]);
  resumen.addRow(["Familia", comoTexto(meta.familia)]);
  resumen.addRow(["Gestionabilidad", comoTexto(meta.gestion)]);

  filaResumen(resumen, "Indicadores");
  indicador(resumen, "Costo total", numero(kpis.kpis.merma_total), MONEDA);
  indicador(resumen, "Eventos", kpis.kpis.eventos, ENTERO);
  indicador(resumen, "Ticket promedio", numero(kpis.kpis.ticket_promedio), MONEDA);
  indicador(resumen, "Pallets equivalentes", numero(kpis.kpis.pallets_equiv), DECIMAL);
  indicador(resumen, "Merma controlable", numero(kpis.kpis.merma_controlable), MONEDA);
  indicador(resumen, "% controlable", kpis.kpis.controlable_pct, PORCENTAJE);
  indicador(resumen, "SKUs con merma", kpis.kpis.skus_con_merma, ENTERO);
  indicador(resumen, "SKUs en el maestro", kpis.kpis.skus_total, ENTERO);
  const skusSinPrecio = materiales.filas.filter(
    (fila) => numero(fila.costo) === 0,
  ).length;
  if (skusSinPrecio > 0) {
    indicador(resumen, "SKUs con eventos sin costo", skusSinPrecio, ENTERO);
  }
  indicador(
    resumen,
    "Semana pico",
    kpis.kpis.semana_pico
      ? `Semana ${kpis.kpis.semana_pico.semana_iso} · ${kpis.kpis.semana_pico.costo}`
      : "Sin datos",
  );
  indicador(
    resumen,
    "Variación de la última semana",
    kpis.kpis.variacion_ultima_semana,
    PORCENTAJE,
  );
  indicador(resumen, "Materiales con merma", materiales.filas.length, ENTERO);

  filaResumen(resumen, "Acciones correctivas");
  indicador(resumen, "Acciones registradas", acciones.total, ENTERO);
  indicador(resumen, "Alcance de acciones", NOTA_ACCIONES);

  const periodo = nuevaHoja(libro, "Periodo", [
    { header: "Mes", key: "mes", width: 12 },
    { header: "Eventos", key: "eventos", formato: ENTERO },
    { header: "Costo", key: "costo", formato: MONEDA },
    { header: "Participación", key: "participacion", formato: PORCENTAJE },
  ]);
  for (const fila of serie.filas) {
    periodo.addRow({
      mes: fila.mes,
      eventos: fila.eventos,
      costo: numero(fila.costo),
      participacion: numero(fila.participacion),
    });
  }
  const totalPeriodo = periodo.addRow({
    mes: "TOTAL",
    eventos: serie.total.eventos,
    costo: numero(serie.total.costo),
    participacion: 1,
  });
  totalPeriodo.font = { bold: true };

  const hojaMateriales = nuevaHoja(libro, "Materiales", [
    { header: "Código", key: "codigo", formato: ENTERO },
    { header: "Descripción", key: "descripcion", width: 44 },
    { header: "UM", key: "um", width: 8 },
    { header: "Familia", key: "familia", width: 20 },
    { header: "Programa", key: "programa", width: 18 },
    { header: "Eventos", key: "eventos", formato: ENTERO },
    { header: "Cantidad", key: "cantidad", formato: "#,##0.0000" },
    { header: "Costo", key: "costo", formato: MONEDA },
    { header: "Participación", key: "participacion", formato: PORCENTAJE },
    { header: "Último evento", key: "ultimo_evento", width: 14 },
  ]);
  for (const fila of materiales.filas) {
    hojaMateriales.addRow({
      codigo: fila.codigo,
      descripcion: fila.descripcion,
      um: fila.um,
      familia: fila.familia,
      programa: fila.programa,
      eventos: fila.eventos,
      cantidad: numero(fila.cantidad),
      costo: numero(fila.costo),
      participacion: numero(fila.participacion),
      ultimo_evento: fila.ultimo_evento,
    });
  }
  const totalMateriales = hojaMateriales.addRow({
    descripcion: "TOTAL",
    eventos: materiales.total.eventos,
    costo: numero(materiales.total.costo),
    participacion: 1,
  });
  totalMateriales.font = { bold: true };

  const criticos = nuevaHoja(libro, "Criticos", [
    { header: "Rank", key: "rank", formato: ENTERO, width: 8 },
    { header: "Código", key: "codigo", formato: ENTERO },
    { header: "Descripción", key: "descripcion", width: 44 },
    { header: "Familia", key: "familia", width: 20 },
    { header: "Programa", key: "programa", width: 18 },
    { header: "Eventos", key: "eventos", formato: ENTERO },
    { header: "Costo", key: "costo", formato: MONEDA },
    { header: "Participación", key: "participacion", formato: PORCENTAJE },
    { header: "Acumulado", key: "acumulado", formato: PORCENTAJE },
    { header: "Prioridad", key: "prioridad", width: 18 },
  ]);
  const claseA = pareto.filas.filter((fila) => fila.clase_abc.startsWith("A"));
  for (const fila of claseA) {
    criticos.addRow({
      rank: fila.rank,
      codigo: fila.codigo,
      descripcion: fila.descripcion,
      familia: fila.familia,
      programa: fila.programa,
      eventos: fila.eventos,
      costo: numero(fila.costo),
      participacion: numero(fila.participacion),
      acumulado: numero(fila.acumulado),
      prioridad: fila.prioridad,
    });
  }
  if (claseA.length === 0) {
    criticos.addRow({ descripcion: "Sin materiales clase A en el rango" });
  }

  escribirCorte(libro, "Motivos", "Motivo", motivos, { pallets: false });
  escribirCorte(libro, "Familias", "Familia", familias, { pallets: true });
  escribirCorte(libro, "Programas", "Programa", programas, { pallets: true });
  escribirCorte(libro, "Gestionabilidad", "Gestionabilidad", gestion, {
    pallets: false,
  });

  const hojaAcciones = nuevaHoja(libro, "Acciones", [
    { header: "ID", key: "id", formato: ENTERO, width: 8 },
    { header: "Título", key: "titulo", width: 40 },
    { header: "Motivo", key: "motivo_codigo", width: 26 },
    { header: "Material", key: "codigo_material", formato: ENTERO },
    { header: "Familia", key: "familia", width: 20 },
    { header: "Área responsable", key: "area_responsable", width: 26 },
    { header: "Responsable", key: "responsable", width: 20 },
    { header: "Prioridad", key: "prioridad", width: 10 },
    { header: "Estado", key: "estado", width: 14 },
    { header: "Creación", key: "fecha_creacion", width: 12 },
    { header: "Objetivo", key: "fecha_objetivo", width: 12 },
    { header: "Ahorro estimado", key: "ahorro_estimado", formato: MONEDA },
    { header: "Ahorro comprobado", key: "ahorro_comprobado", formato: MONEDA },
  ]);
  const notaAcciones = hojaAcciones.addRow({ titulo: NOTA_ACCIONES });
  notaAcciones.font = { italic: true };
  for (const fila of acciones.filas) {
    hojaAcciones.addRow({
      id: fila.id,
      titulo: fila.titulo,
      motivo_codigo: fila.motivo_codigo,
      codigo_material: fila.codigo_material,
      familia: fila.familia,
      area_responsable: fila.area_responsable,
      responsable: fila.responsable,
      prioridad: fila.prioridad,
      estado: fila.estado,
      fecha_creacion: fila.fecha_creacion,
      fecha_objetivo: fila.fecha_objetivo,
      ahorro_estimado: numero(fila.ahorro_estimado),
      ahorro_comprobado: numero(fila.ahorro_comprobado),
    });
  }

  const hojaProyeccion = libro.addWorksheet("Proyeccion");
  hojaProyeccion.columns = [
    { key: "concepto", width: 34 },
    { key: "valor", width: 44 },
  ];
  hojaProyeccion.getRow(1).values = ["Concepto", "Valor"];
  hojaProyeccion.getRow(1).font = { bold: true };

  if (proyeccion) {
    hojaProyeccion.addRow(["Acumulado del periodo", proyeccion.parametros.acumulado]);
    hojaProyeccion.addRow([
      "Semanas observadas",
      proyeccion.parametros.semanas_observadas,
    ]);
    hojaProyeccion.addRow([
      "Promedio semanal global",
      proyeccion.parametros.promedio_global,
    ]);
    hojaProyeccion.addRow([
      "Promedio sin semanas atípicas",
      proyeccion.parametros.promedio_ajustado,
    ]);
    hojaProyeccion.addRow([
      "Semanas excluidas",
      proyeccion.parametros.semanas_excluidas.length > 0
        ? proyeccion.parametros.semanas_excluidas
            .map((semana) => `S${semana}`)
            .join(", ")
        : "Ninguna",
    ]);
    hojaProyeccion.addRow([
      "Semanas parciales (prorrateadas)",
      proyeccion.parametros.semanas_parciales.length > 0
        ? proyeccion.parametros.semanas_parciales
            .map((semana) => `S${semana}`)
            .join(", ")
        : "Ninguna",
    ]);
    hojaProyeccion.addRow([
      "Semanas restantes",
      proyeccion.parametros.semanas_restantes,
    ]);
    hojaProyeccion.addRow([
      "Meta de reducción de lo controlable",
      proyeccion.parametros.meta_reduccion,
    ]);
    hojaProyeccion.addRow([
      "Proporción controlable",
      proyeccion.parametros.proporcion_controlable,
    ]);

    filaResumen(hojaProyeccion, "Escenarios de cierre");
    for (const escenario of proyeccion.escenarios) {
      hojaProyeccion.addRow([
        escenario.nombre,
        `cierre ${escenario.cierre} · ahorro ${escenario.ahorro}`,
      ]);
    }
  } else {
    hojaProyeccion.addRow(["Sin proyección", proyeccionError]);
  }

  return {
    buffer: Buffer.from(await libro.xlsx.writeBuffer()),
    nombre: `reporte-merma-${filtros.desde}-${filtros.hasta}.xlsx`,
  };
}
