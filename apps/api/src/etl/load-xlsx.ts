import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Decimal } from "decimal.js";
import ExcelJS from "exceljs";
import type { Pool, PoolClient } from "pg";

import { costoTotal } from "./dinero.js";
import { fechaISO, semanaISO } from "./fechas.js";
import { hashArchivo, hashFila } from "./hash.js";
import { factorPalletReferencia } from "./pallets-referencia.js";
import {
  GESTIONES,
  normalizar,
  resolverMotivo,
  validarFila,
  type Material,
  type Motivo,
} from "./reglas.js";

type HojaRol = "registro" | "maestro" | "catalogo" | "resumen";

type HojasReconocidas = Record<HojaRol, ExcelJS.Worksheet | null>;

function claveHoja(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

// El libro del cliente y el formato anterior usan nombres distintos (incluso
// con errores de tipeo en las hojas), así que las hojas se reconocen por rol.
function resolverHojas(wb: ExcelJS.Workbook): HojasReconocidas {
  const hojas = wb.worksheets.map((ws) => ({ ws, clave: claveHoja(ws.name) }));
  const buscar = (predicado: (clave: string) => boolean) =>
    hojas.find((hoja) => predicado(hoja.clave))?.ws ?? null;

  return {
    registro: buscar(
      (clave) =>
        (clave.includes("REGISTRO") || clave.includes("REJISTRO")) &&
        (clave.includes("MERMA") || clave.includes("DIARIO")),
    ),
    maestro: buscar(
      (clave) =>
        clave === "DATOS" ||
        (clave.includes("MAESTRO") && clave.includes("MATERIAL")),
    ),
    catalogo: buscar(
      (clave) =>
        (clave.includes("CATALOGO") || clave.includes("CATALAGO")) &&
        clave.includes("MOTIVO"),
    ),
    // Hoja de tabla dinámica calculada: se reconoce para el reporte, pero no
    // se importa como hechos porque duplicaría el registro diario.
    resumen: buscar(
      (clave) => clave.includes("RESUMEN") && clave.includes("SEMANA"),
    ),
  };
}

type Campo = { clave: string; alias: string[]; obligatorio?: boolean };

const CAMPOS_REGISTRO: Campo[] = [
  { clave: "fecha", alias: ["FECHA"] },
  {
    clave: "codigo",
    alias: ["ID FRUSYS", "CODIGO FRUSYS", "COD FRUSYS", "CODIGO", "CODIGO MATERIAL"],
  },
  { clave: "cantidad", alias: ["CANTIDAD", "CANT"] },
  { clave: "motivo", alias: ["MOTIVO", "MOTIVO MERMA", "MOTIVO DE MERMA"] },
];

const CAMPOS_MAESTRO: Campo[] = [
  {
    clave: "codigo",
    alias: ["CODIGO FRUSYS", "ID FRUSYS", "COD FRUSYS", "CODIGO", "CODIGO MATERIAL"],
  },
  { clave: "descripcion", alias: ["DESCRIPCION"] },
  { clave: "um", alias: ["U M", "UM", "UND", "UNIDAD", "UNIDAD DE MEDIDA"] },
  { clave: "valorUnitario", alias: ["VALOR UNITARIO", "VALOR UNIT", "COSTO UNITARIO"] },
  { clave: "grupoMaterial", alias: ["GRUPO MATERIAL", "GRUPO", "FAMILIA"] },
  { clave: "programa", alias: ["PROGRAMA"] },
  { clave: "codSubgrupo", alias: ["COD SUBGRUPO", "SUBGRUPO"], obligatorio: false },
  {
    clave: "unidadesPorPallet",
    alias: [
      "UNID X PALLET",
      "UNIDADES X PALLET",
      "UNIDADES POR PALLET",
      "UNID POR PALLET",
      "UNID PALLET",
    ],
    obligatorio: false,
  },
];

const CAMPOS_CATALOGO: Campo[] = [
  { clave: "motivo", alias: ["MOTIVO"] },
  { clave: "categoria", alias: ["CATEGORIA DE PERDIDA", "CATEGORIA"] },
  { clave: "areaResponsable", alias: ["AREA RESPONSABLE", "AREA"] },
  { clave: "gestionabilidad", alias: ["GESTIONABILIDAD"] },
  {
    clave: "accionCorrectiva",
    alias: ["ACCION CORRECTIVA RECOMENDADA", "ACCION CORRECTIVA"],
    obligatorio: false,
  },
];

function normalizarEncabezado(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

type RespaldoEncabezado = { fila: number; columnas: Record<string, number> };

// Libros del formato anterior sin fila de encabezado: se usan las posiciones
// fijas que tenía el ETL original.
const RESPALDO_LEGADO: Record<string, RespaldoEncabezado> = {
  REGISTRO_MERMAS: {
    fila: 4,
    columnas: { fecha: 4, codigo: 5, cantidad: 10, motivo: 12 },
  },
  MAESTRO_MATERIALES: {
    fila: 4,
    columnas: {
      codigo: 1,
      descripcion: 2,
      um: 3,
      valorUnitario: 4,
      codSubgrupo: 5,
      grupoMaterial: 6,
      programa: 7,
      unidadesPorPallet: 8,
    },
  },
  CATALOGO_MOTIVOS: {
    fila: 4,
    columnas: {
      motivo: 1,
      categoria: 2,
      areaResponsable: 3,
      gestionabilidad: 4,
      accionCorrectiva: 5,
    },
  },
};

function respaldoLegado(ws: ExcelJS.Worksheet): RespaldoEncabezado | undefined {
  return RESPALDO_LEGADO[ws.name.trim().toUpperCase()];
}

function detectarEncabezado(
  ws: ExcelJS.Worksheet,
  campos: Campo[],
  respaldo?: RespaldoEncabezado,
): { fila: number; columnas: Record<string, number> } {
  const limite = Math.min(ws.rowCount, 15);
  let mejor: { fila: number; columnas: Record<string, number>; faltan: number } | null =
    null;

  for (let r = 1; r <= limite; r++) {
    const fila = ws.getRow(r);
    const columnas: Record<string, number> = {};

    for (let c = 1; c <= ws.columnCount; c++) {
      const texto = normalizarEncabezado(celda(fila, c));
      if (!texto) continue;

      for (const campo of campos) {
        if (campo.clave in columnas) continue;
        if (campo.alias.includes(texto)) columnas[campo.clave] = c;
      }
    }

    const faltan = campos.filter(
      (campo) => campo.obligatorio !== false && !(campo.clave in columnas),
    ).length;

    if (faltan === 0) return { fila: r, columnas };
    if (!mejor || faltan < mejor.faltan) mejor = { fila: r, columnas, faltan };
  }

  if (respaldo) return respaldo;

  const requeridas = campos
    .filter((campo) => campo.obligatorio !== false)
    .map((campo) => campo.clave)
    .join(", ");
  throw new Error(
    `No se encontró el encabezado en la hoja ${ws.name} (columnas requeridas: ${requeridas})`,
  );
}

const DIR_REPORTES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../data/reports",
);

export type Modo = "dry-run" | "append" | "replace";

type Evento = {
  fecha: string;
  semanaIso: number;
  mes: string;
  codigoMaterial: number;
  cantidad: string;
  motivoCodigo: string;
  motivoOriginal: string;
  valorUnitario: string;
  costoTotal: string;
  origenFila: number;
  hashFila: string;
  esDuplicado: boolean;
};

type Detalle = { fila: number; codigo: string; mensaje: string };

type Grupo = { filas: number[]; costo: Decimal };

export type Reporte = {
  archivo: string;
  hash: string;
  modo: Modo;
  hojas: string[];
  leidas: number;
  insertadas: number;
  omitidas_por_existir: number;
  duplicadas: number;
  errores: number;
  observaciones: number;
  filas_observadas: number;
  desde: string | null;
  hasta: string | null;
  costo_total: string;
  por_estado: { ok: number; observada: number; error: number };
  motivos_alias: { motivo: string; filas: number[]; costo: string }[];
  motivos_no_catalogados: { motivo: string; filas: number[]; costo: string }[];
  posibles_duplicados: {
    fecha: string;
    codigo: number;
    cantidad: string;
    filas: number[];
    costo_extra: string;
  }[];
  detalle_errores: Detalle[];
  detalle_observaciones: Detalle[];
  duracion_ms: number;
  ya_cargado?: boolean;
  reporte?: string;
};

function textoDe(valor: ExcelJS.CellValue): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);

  if (typeof valor === "object") {
    if ("richText" in valor) return valor.richText.map((t) => t.text).join("");
    if ("text" in valor) return String(valor.text);
    if ("result" in valor) return textoDe(valor.result as ExcelJS.CellValue);
    if ("error" in valor) return String(valor.error);
  }

  return String(valor);
}

function celda(fila: ExcelJS.Row, columna: number): string {
  return textoDe(fila.getCell(columna).value).replace(/\s+/g, " ").trim();
}

function leerCatalogo(ws: ExcelJS.Worksheet): Motivo[] {
  const { fila: filaEncabezado, columnas } = detectarEncabezado(
    ws,
    CAMPOS_CATALOGO,
    respaldoLegado(ws),
  );
  if (!columnas.motivo || !columnas.categoria || !columnas.areaResponsable || !columnas.gestionabilidad) {
    throw new Error(`Faltan columnas obligatorias en la hoja ${ws.name}`);
  }

  const motivos: Motivo[] = [];
  for (let r = filaEncabezado + 1; r <= ws.rowCount; r++) {
    const fila = ws.getRow(r);
    const codigo = normalizar(celda(fila, columnas.motivo));
    if (!codigo) continue;

    const gestionabilidad = celda(fila, columnas.gestionabilidad);
    if (!GESTIONES.has(gestionabilidad)) {
      throw new Error(
        `Gestión inválida en ${ws.name} fila ${r}: "${gestionabilidad}"`,
      );
    }

    motivos.push({
      codigo,
      categoria: celda(fila, columnas.categoria),
      areaResponsable: celda(fila, columnas.areaResponsable),
      gestionabilidad,
      accionCorrectiva: columnas.accionCorrectiva
        ? celda(fila, columnas.accionCorrectiva) || null
        : null,
    });
  }

  if (motivos.length === 0) throw new Error(`${ws.name} no tiene filas`);
  return motivos;
}

function leerMaestro(
  ws: ExcelJS.Worksheet,
  existentes: Map<number, Material>,
): Map<number, Material> {
  const { fila: filaEncabezado, columnas } = detectarEncabezado(
    ws,
    CAMPOS_MAESTRO,
    respaldoLegado(ws),
  );
  if (
    !columnas.codigo ||
    !columnas.descripcion ||
    !columnas.um ||
    !columnas.valorUnitario ||
    !columnas.grupoMaterial ||
    !columnas.programa
  ) {
    throw new Error(`Faltan columnas obligatorias en la hoja ${ws.name}`);
  }

  const materiales = new Map<number, Material>();
  for (let r = filaEncabezado + 1; r <= ws.rowCount; r++) {
    const fila = ws.getRow(r);
    const codigoTexto = celda(fila, columnas.codigo);
    if (!codigoTexto) continue;

    const codigo = Number(codigoTexto);
    if (!Number.isInteger(codigo)) continue;

    const valorUnitario = celda(fila, columnas.valorUnitario);
    const descripcion = celda(fila, columnas.descripcion);
    const um = celda(fila, columnas.um);
    const grupoMaterial = normalizar(celda(fila, columnas.grupoMaterial));
    const programa = normalizar(celda(fila, columnas.programa));
    const existente = existentes.get(codigo);

    let valor: Decimal;
    let valorUnitarioFaltante = false;
    if (!valorUnitario) {
      // El libro final trae materiales nuevos sin precio. Se conserva el precio
      // ya cargado o se usa 0 y la fila queda observada.
      if (existente) {
        valor = new Decimal(existente.valorUnitario);
      } else {
        valor = new Decimal(0);
        valorUnitarioFaltante = true;
      }
    } else {
      try {
        valor = new Decimal(valorUnitario);
      } catch {
        throw new Error(`Valor unitario inválido en ${ws.name} fila ${r}`);
      }

      if (!valor.isFinite() || valor.isNegative()) {
        throw new Error(`Valor unitario inválido en ${ws.name} fila ${r}`);
      }
    }

    let unidadesPorPallet: number;
    let unidadesPorPalletFaltante = false;
    if (columnas.unidadesPorPallet) {
      unidadesPorPallet = Number(celda(fila, columnas.unidadesPorPallet));
      if (!Number.isInteger(unidadesPorPallet) || unidadesPorPallet <= 0) {
        throw new Error(`Unidades por pallet inválidas en ${ws.name} fila ${r}`);
      }
    } else {
      // El formato nuevo no trae la columna. Se conserva el valor ya cargado
      // en la base; si no existe o quedó en 1, se usa el maestro de referencia
      // (el libro anterior sí traía UNID x PALLET). Solo si el código es
      // desconocido se usa 1 como referencia mínima.
      const referencia = factorPalletReferencia(codigo);
      if (existente && existente.unidadesPorPallet > 1) {
        unidadesPorPallet = existente.unidadesPorPallet;
      } else if (referencia && referencia > 1) {
        unidadesPorPallet = referencia;
      } else {
        unidadesPorPallet = existente?.unidadesPorPallet ?? 1;
        unidadesPorPalletFaltante = !existente;
      }
    }

    const codSubgrupo = columnas.codSubgrupo
      ? celda(fila, columnas.codSubgrupo) || null
      : (existente?.codSubgrupo ?? null);

    if (!descripcion || !um || !grupoMaterial || !programa) {
      throw new Error(`Datos incompletos en ${ws.name} fila ${r}`);
    }
    if (materiales.has(codigo)) {
      throw new Error(`Código duplicado en ${ws.name}: ${codigo}`);
    }

    materiales.set(codigo, {
      codigo,
      descripcion,
      um,
      valorUnitario: valor.toFixed(10),
      codSubgrupo,
      grupoMaterial,
      programa,
      unidadesPorPallet,
      valorUnitarioFaltante,
      unidadesPorPalletFaltante,
    });
  }

  if (materiales.size === 0) throw new Error(`${ws.name} no tiene filas`);
  return materiales;
}

function leerRegistro(
  ws: ExcelJS.Worksheet,
  materiales: Map<number, Material>,
  catalogo: Set<string>,
  alias: Map<string, string>,
) {
  const { fila: filaEncabezado, columnas } = detectarEncabezado(
    ws,
    CAMPOS_REGISTRO,
    respaldoLegado(ws),
  );
  if (!columnas.fecha || !columnas.codigo || !columnas.cantidad || !columnas.motivo) {
    throw new Error(`Faltan columnas obligatorias en la hoja ${ws.name}`);
  }

  const eventos: Evento[] = [];
  const errores: Detalle[] = [];
  const observaciones: Detalle[] = [];
  const aliasGrupos = new Map<string, Grupo>();
  const huerfanosGrupos = new Map<string, Grupo>();
  const gruposHash = new Map<
    string,
    {
      fecha: string;
      codigo: number;
      cantidad: string;
      filas: number[];
      costoExtra: Decimal;
    }
  >();
  const porEstado = { ok: 0, observada: 0, error: 0 };
  let leidas = 0;
  let costoArchivo = new Decimal(0);
  let desde: string | null = null;
  let hasta: string | null = null;

  const sumarGrupo = (grupo: Map<string, Grupo>, motivo: string, fila: number, costo: string) => {
    const actual = grupo.get(motivo) ?? { filas: [], costo: new Decimal(0) };
    actual.filas.push(fila);
    actual.costo = actual.costo.plus(costo);
    grupo.set(motivo, actual);
  };

  for (let r = filaEncabezado + 1; r <= ws.rowCount; r++) {
    const fila = ws.getRow(r);
    const fechaCruda = fila.getCell(columnas.fecha).value;
    if (fechaCruda === null || fechaCruda === undefined) continue;
    if (typeof fechaCruda === "string" && fechaCruda.trim() === "") continue;

    leidas += 1;
    const fecha = fechaISO(fechaCruda);
    if (!fecha) {
      errores.push({
        fila: r,
        codigo: "FECHA_INVALIDA",
        mensaje: "La celda de fecha no es una fecha válida",
      });
      porEstado.error += 1;
      continue;
    }

    const codigoTexto = celda(fila, columnas.codigo);
    const codigo = Number(codigoTexto);
    let cantidad: Decimal | null = null;
    try {
      cantidad = new Decimal(celda(fila, columnas.cantidad) || "0");
    } catch {
      cantidad = null;
    }

    if (!cantidad || !cantidad.isFinite()) {
      errores.push({
        fila: r,
        codigo: "CANTIDAD_INVALIDA",
        mensaje: `La cantidad "${celda(fila, columnas.cantidad)}" no es numérica`,
      });
      porEstado.error += 1;
      continue;
    }

    const motivoOriginal = celda(fila, columnas.motivo);
    const material = materiales.get(codigo);
    // El hash identifica el evento, no la forma de escribirlo: se calcula con
    // el motivo resuelto del catálogo para que coincida con el alta manual y
    // con los alias ya cargados.
    const motivoResuelto = resolverMotivo(motivoOriginal, catalogo, alias);
    const hash = hashFila(
      fecha,
      codigo,
      cantidad.toFixed(4),
      motivoResuelto.codigo,
    );
    const esDuplicado = gruposHash.has(hash);

    const revision = validarFila({
      fecha,
      codigo,
      cantidad,
      motivoOriginal,
      material,
      catalogo,
      alias,
      esDuplicado,
    });

    if (revision.estado === "error" || !material || !revision.motivoCodigo) {
      for (const observacion of revision.observaciones) {
        errores.push({ fila: r, codigo: observacion.codigo, mensaje: observacion.mensaje });
      }
      porEstado.error += 1;
      continue;
    }

    const costo = costoTotal(cantidad, material.valorUnitario);
    const evento: Evento = {
      fecha,
      semanaIso: semanaISO(fecha),
      mes: fecha.slice(0, 7),
      codigoMaterial: codigo,
      cantidad: cantidad.toFixed(4),
      motivoCodigo: revision.motivoCodigo,
      motivoOriginal,
      valorUnitario: material.valorUnitario,
      costoTotal: costo,
      origenFila: r,
      hashFila: hash,
      esDuplicado,
    };

    eventos.push(evento);
    porEstado[revision.estado] += 1;
    costoArchivo = costoArchivo.plus(costo);
    const minimo = desde;
    const maximo = hasta;
    if (minimo === null || fecha < minimo) desde = fecha;
    if (maximo === null || fecha > maximo) hasta = fecha;

    for (const observacion of revision.observaciones) {
      observaciones.push({ fila: r, codigo: observacion.codigo, mensaje: observacion.mensaje });
    }

    if (revision.observaciones.some((o) => o.codigo === "MOTIVO_ALIAS")) {
      sumarGrupo(aliasGrupos, motivoOriginal, r, costo);
    }
    if (revision.observaciones.some((o) => o.codigo === "MOTIVO_NO_CATALOGADO")) {
      sumarGrupo(huerfanosGrupos, motivoOriginal, r, costo);
    }

    const grupo = gruposHash.get(hash);
    if (grupo) {
      grupo.filas.push(r);
      grupo.costoExtra = grupo.costoExtra.plus(costo);
    } else {
      gruposHash.set(hash, {
        fecha,
        codigo,
        cantidad: cantidad.toFixed(4),
        filas: [r],
        costoExtra: new Decimal(0),
      });
    }
  }

  const duplicados = [...gruposHash.values()].filter((g) => g.filas.length > 1);

  return {
    eventos,
    errores,
    observaciones,
    porEstado,
    leidas,
    costoArchivo,
    desde,
    hasta,
    aliasGrupos,
    huerfanosGrupos,
    duplicados,
  };
}

async function upsertCatalogo(client: PoolClient, motivos: Motivo[]): Promise<void> {
  for (const motivo of motivos) {
    await client.query(
      `insert into merma.dim_motivo
         (codigo, categoria, area_responsable, gestionabilidad, accion_correctiva, activo)
       values ($1, $2, $3, $4, $5, true)
       on conflict (codigo) do update set
         categoria = excluded.categoria,
         area_responsable = excluded.area_responsable,
         gestionabilidad = excluded.gestionabilidad,
         accion_correctiva = excluded.accion_correctiva,
         activo = true`,
      [
        motivo.codigo,
        motivo.categoria,
        motivo.areaResponsable,
        motivo.gestionabilidad,
        motivo.accionCorrectiva,
      ],
    );
  }
}

async function upsertMaestro(
  client: PoolClient,
  materiales: Map<number, Material>,
): Promise<void> {
  for (const material of materiales.values()) {
    await client.query(
      `insert into merma.dim_material
         (codigo, descripcion, um, valor_unitario, cod_subgrupo, grupo_material,
          programa, unidades_por_pallet, activo, actualizado_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, true, now())
       on conflict (codigo) do update set
         descripcion = excluded.descripcion,
         um = excluded.um,
         valor_unitario = excluded.valor_unitario,
         cod_subgrupo = excluded.cod_subgrupo,
         grupo_material = excluded.grupo_material,
         programa = excluded.programa,
         unidades_por_pallet = excluded.unidades_por_pallet,
         activo = true,
         actualizado_en = now()`,
      [
        material.codigo,
        material.descripcion,
        material.um,
        material.valorUnitario,
        material.codSubgrupo,
        material.grupoMaterial,
        material.programa,
        material.unidadesPorPallet,
      ],
    );
  }
}

const SNAPSHOT_HISTORIAL = `jsonb_build_object(
  'fecha', r.fecha::text,
  'semana_iso', r.semana_iso,
  'mes', r.mes::text,
  'codigo_material', r.codigo_material::int,
  'descripcion', m.descripcion,
  'cantidad', r.cantidad::text,
  'um', m.um,
  'motivo', r.motivo_codigo,
  'motivo_original', r.motivo_original,
  'valor_unitario', r.valor_unitario::text,
  'costo_total', r.costo_total::text,
  'origen_fila', r.origen_fila
)`;

async function registrarAltasHistorial(
  client: PoolClient,
  cargaId: number,
): Promise<void> {
  await client.query(
    `insert into merma.fact_merma_historial
       (fact_id, carga_id, codigo_material, accion, datos_anteriores, datos_nuevos)
     select r.id, r.carga_id, r.codigo_material, 'crear', null, ${SNAPSHOT_HISTORIAL}
       from merma.fact_merma r
       join merma.dim_material m on m.codigo = r.codigo_material
      where r.carga_id = $1`,
    [cargaId],
  );
}

async function registrarBajasHistorial(
  client: PoolClient,
  cargaIds: number[] | null,
): Promise<void> {
  await client.query(
    `insert into merma.fact_merma_historial
       (fact_id, carga_id, codigo_material, accion, datos_anteriores, datos_nuevos)
     select r.id, r.carga_id, r.codigo_material, 'eliminar', ${SNAPSHOT_HISTORIAL}, null
       from merma.fact_merma r
       join merma.dim_material m on m.codigo = r.codigo_material
      where $1::bigint[] is null or r.carga_id = any($1::bigint[])`,
    [cargaIds],
  );
}

async function insertarEventos(
  client: PoolClient,
  cargaId: number,
  eventos: Evento[],
): Promise<void> {
  for (let i = 0; i < eventos.length; i += 500) {
    const lote = eventos.slice(i, i + 500);
    const valores: unknown[] = [cargaId];
    const tuplas = lote.map((evento, indice) => {
      const base = indice * 12 + 2;
      valores.push(
        evento.fecha,
        evento.semanaIso,
        evento.mes,
        evento.codigoMaterial,
        evento.cantidad,
        evento.motivoCodigo,
        evento.motivoOriginal,
        evento.valorUnitario,
        evento.costoTotal,
        evento.origenFila,
        evento.hashFila,
        evento.esDuplicado,
      );
      return `($1,${Array.from({ length: 12 }, (_, k) => `$${base + k}`).join(",")})`;
    });

    await client.query(
      `insert into merma.fact_merma
         (carga_id, fecha, semana_iso, mes, codigo_material, cantidad, motivo_codigo,
          motivo_original, valor_unitario, costo_total, origen_fila, hash_fila, es_duplicado)
       values ${tuplas.join(",")}`,
      valores,
    );
  }
}

async function escribirReporte(
  reporte: Reporte,
  directorio: string | null,
  inicio: number,
): Promise<Reporte> {
  reporte.duracion_ms = Date.now() - inicio;
  if (!directorio) return reporte;

  await mkdir(directorio, { recursive: true });

  const sello = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
  const destino = path.join(directorio, `carga-${sello}.json`);
  await writeFile(destino, JSON.stringify(reporte, null, 2), "utf8");

  reporte.reporte = destino;
  return reporte;
}

export type FuenteXlsx =
  | { ruta: string }
  | { bytes: Buffer; nombre: string };

export async function ejecutar(
  fuente: FuenteXlsx,
  modo: Modo = "append",
  opciones: {
    pool: Pool;
    reportDir?: string;
    guardarReporte?: boolean;
    usuario?: string | null;
  },
): Promise<Reporte> {
  const inicio = Date.now();
  const {
    pool,
    reportDir = DIR_REPORTES,
    guardarReporte = true,
    usuario = null,
  } = opciones;
  const destinoReporte = guardarReporte ? reportDir : null;

  const bytes = "bytes" in fuente ? fuente.bytes : await readFile(fuente.ruta);
  const nombre = "bytes" in fuente ? fuente.nombre : path.basename(fuente.ruta);
  const archivoHash = hashArchivo(bytes);
  const wb = new ExcelJS.Workbook();
  // @types/node 22 declara Buffer genérico y ExcelJS espera el Buffer clásico.
  await wb.xlsx.load(bytes as unknown as Parameters<typeof wb.xlsx.load>[0]);

  const hojas = resolverHojas(wb);
  if (!hojas.registro) {
    throw new Error(
      "Faltan hojas en el archivo: registro diario (REGISTRO_MERMAS o REJISTRO DIARIO)",
    );
  }
  // Se valida el encabezado antes de tocar la base para reportar el error de
  // formato de inmediato.
  detectarEncabezado(hojas.registro, CAMPOS_REGISTRO, respaldoLegado(hojas.registro));

  const { rows: motivoRows } = await pool.query<{
    codigo: string;
    categoria: string;
    area_responsable: string;
    gestionabilidad: string;
    accion_correctiva: string | null;
  }>(
    `select codigo, categoria, area_responsable, gestionabilidad, accion_correctiva
       from merma.dim_motivo`,
  );
  const motivosDb: Motivo[] = motivoRows.map((fila) => ({
    codigo: fila.codigo,
    categoria: fila.categoria,
    areaResponsable: fila.area_responsable,
    gestionabilidad: fila.gestionabilidad,
    accionCorrectiva: fila.accion_correctiva,
  }));
  const motivosLibro = hojas.catalogo ? leerCatalogo(hojas.catalogo) : null;
  const motivos = motivosLibro ?? motivosDb;

  const { rows: materialRows } = await pool.query<{
    codigo: string;
    descripcion: string;
    um: string;
    valor_unitario: string;
    cod_subgrupo: string | null;
    grupo_material: string;
    programa: string;
    unidades_por_pallet: number;
  }>(
    `select codigo::text as codigo, descripcion, um, valor_unitario::text as valor_unitario,
            cod_subgrupo, grupo_material, programa, unidades_por_pallet
       from merma.dim_material`,
  );
  const materialesDb = new Map<number, Material>(
    materialRows.map((fila) => [
      Number(fila.codigo),
      {
        codigo: Number(fila.codigo),
        descripcion: fila.descripcion,
        um: fila.um,
        valorUnitario: fila.valor_unitario,
        codSubgrupo: fila.cod_subgrupo,
        grupoMaterial: fila.grupo_material,
        programa: fila.programa,
        unidadesPorPallet: fila.unidades_por_pallet,
      },
    ]),
  );
  const materialesLibro = hojas.maestro
    ? leerMaestro(hojas.maestro, materialesDb)
    : new Map<number, Material>();
  const materiales = new Map([...materialesDb, ...materialesLibro]);

  const hojasReconocidas = [
    hojas.registro.name,
    hojas.maestro?.name,
    hojas.catalogo?.name,
    hojas.resumen?.name,
  ].filter((hoja): hoja is string => Boolean(hoja));

  const client = await pool.connect();
  let enTransaccion = false;

  try {
    const { rows: aliasRows } = await pool.query<{
      alias: string;
      motivo_codigo: string;
    }>("select alias, motivo_codigo from merma.dim_motivo_alias");
    const alias = new Map(
      aliasRows.map((fila) => [normalizar(fila.alias), fila.motivo_codigo]),
    );
    const catalogo = new Set(motivos.map((motivo) => motivo.codigo));

    const lectura = leerRegistro(hojas.registro, materiales, catalogo, alias);
    const reporte: Reporte = {
      archivo: nombre,
      hash: archivoHash,
      modo,
      hojas: hojasReconocidas,
      leidas: lectura.leidas,
      insertadas: 0,
      omitidas_por_existir: 0,
      duplicadas: lectura.eventos.filter((evento) => evento.esDuplicado).length,
      errores: lectura.errores.length,
      observaciones: lectura.observaciones.length,
      filas_observadas: lectura.porEstado.observada,
      desde: lectura.desde,
      hasta: lectura.hasta,
      costo_total: lectura.costoArchivo.toFixed(4),
      por_estado: lectura.porEstado,
      motivos_alias: [...lectura.aliasGrupos.entries()].map(([motivo, grupo]) => ({
        motivo,
        filas: grupo.filas,
        costo: grupo.costo.toFixed(4),
      })),
      motivos_no_catalogados: [...lectura.huerfanosGrupos.entries()].map(
        ([motivo, grupo]) => ({
          motivo,
          filas: grupo.filas,
          costo: grupo.costo.toFixed(4),
        }),
      ),
      posibles_duplicados: lectura.duplicados.map((grupo) => ({
        fecha: grupo.fecha,
        codigo: grupo.codigo,
        cantidad: grupo.cantidad,
        filas: grupo.filas,
        costo_extra: grupo.costoExtra.toFixed(4),
      })),
      detalle_errores: lectura.errores,
      detalle_observaciones: lectura.observaciones,
      duracion_ms: 0,
    };

    const { rows: previas } = await client.query<{ id: number }>(
      `select id from merma.carga
        where hash_archivo = $1 and estado in ('en_proceso', 'completada')`,
      [archivoHash],
    );

    if (previas.length > 0 && modo !== "replace") {
      reporte.ya_cargado = true;
      return await escribirReporte(reporte, destinoReporte, inicio);
    }

    let aInsertar = lectura.eventos;
    if ((modo === "append" || modo === "dry-run") && lectura.eventos.length > 0) {
      const fechas = lectura.eventos.map((evento) => evento.fecha).sort();
      const { rows: existentes } = await client.query<{
        fecha: string;
        codigo_material: string;
        cantidad: string;
        motivo_codigo: string;
      }>(
        `select fecha::text as fecha,
                codigo_material::text as codigo_material,
                cantidad::text as cantidad,
                motivo_codigo
           from merma.fact_merma
          where fecha between $1 and $2`,
        [fechas[0], fechas[fechas.length - 1]],
      );
      // Se recalcula la identidad con los datos canónicos de la base para que
      // un hash_fila antiguo o desactualizado no vuelva a insertar el evento.
      const yaEnBase = new Set(
        existentes.map((fila) =>
          hashFila(
            fila.fecha,
            Number(fila.codigo_material),
            fila.cantidad,
            fila.motivo_codigo,
          ),
        ),
      );

      for (const evento of lectura.eventos) {
        if (yaEnBase.has(evento.hashFila)) evento.esDuplicado = true;
      }
      aInsertar = lectura.eventos.filter((evento) => !yaEnBase.has(evento.hashFila));
      reporte.omitidas_por_existir = lectura.eventos.length - aInsertar.length;
    }

    if (modo === "dry-run") {
      return await escribirReporte(reporte, destinoReporte, inicio);
    }

    await client.query("begin");
    enTransaccion = true;

    if (motivosLibro) await upsertCatalogo(client, motivosLibro);
    if (materialesLibro.size > 0) await upsertMaestro(client, materialesLibro);

    if (modo === "replace") {
      // Reemplazar es una carga desde cero: se revierten todas las cargas
      // vigentes y se borran todos los hechos anteriores, no solo los del mismo
      // archivo. Si no, un Excel corregido con otro hash duplicaría los datos.
      await client.query(
        "update merma.carga set estado = 'revertida' where estado in ('en_proceso', 'completada')",
      );
      await registrarBajasHistorial(client, null);
      await client.query("delete from merma.fact_merma");
    }

    const { rows } = await client.query<{ id: number }>(
      `insert into merma.carga
         (archivo, hash_archivo, filas_leidas, filas_insertadas, filas_duplicadas,
          filas_observadas, desde, hasta, estado, detalle, usuario)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'en_proceso', '{}'::jsonb, $9)
       returning id::int as id`,
      [
        reporte.archivo,
        archivoHash,
        reporte.leidas,
        aInsertar.length,
        reporte.duplicadas,
        reporte.filas_observadas,
        reporte.desde,
        reporte.hasta,
        usuario,
      ],
    );

    const carga = rows[0];
    if (!carga) throw new Error("No se pudo crear la carga");

    await insertarEventos(client, carga.id, aInsertar);
    await registrarAltasHistorial(client, carga.id);
    reporte.insertadas = aInsertar.length;
    reporte.duracion_ms = Date.now() - inicio;

    await client.query(
      `update merma.carga
          set estado = 'completada', detalle = $2
        where id = $1`,
      [carga.id, JSON.stringify(reporte)],
    );

    await client.query("commit");
    enTransaccion = false;

    return await escribirReporte(reporte, destinoReporte, inicio);
  } catch (error) {
    if (enTransaccion) await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
