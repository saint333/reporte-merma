import { createHash, randomUUID } from "node:crypto";

import { Decimal } from "decimal.js";
import type { Pool } from "pg";

import { costoTotal } from "../etl/dinero.js";
import { semanaISO } from "../etl/fechas.js";
import { hashFila } from "../etl/hash.js";
import {
  normalizar,
  validarFila,
  type Observacion,
} from "../etl/reglas.js";
import { ErrorApi } from "../http/errores.js";
import { leerSnapshot, registrarCambio } from "./historial.js";
import {
  consultarRegistroPorId,
  normalizarCantidad,
  type FilaRegistro,
} from "./registros.js";

export type RegistroManualEntrada = {
  fecha: string;
  codigoMaterial: number;
  cantidad: string;
  motivo: string;
};

export type RegistroManualCreado = {
  carga_id: number;
  registro: FilaRegistro;
  observaciones: Observacion[];
};

export type RegistroManualVista = {
  fecha: string;
  semana_iso: number;
  codigo_material: number;
  cantidad: string;
  motivo: string;
  motivo_original: string;
  valor_unitario: string;
  costo_total: string;
  pallets_equiv: string;
  observaciones: Observacion[];
  duplicado: boolean;
};

type Consultable = Pick<Pool, "query">;

type RevisionEntrada = {
  cantidad: string;
  valorUnitario: string;
  unidadesPorPallet: number;
  motivoCodigo: string;
  estado: string;
  observaciones: Observacion[];
};

// Resuelve el material y el motivo con las mismas reglas que el ETL: catálogo,
// alias o SIN CLASIFICAR, con las observaciones de campaña, cantidad atípica y
// pallet singular. Lo comparten el alta manual y la vista previa.
async function revisarEntrada(
  db: Consultable,
  entrada: RegistroManualEntrada,
): Promise<RevisionEntrada> {
  const cantidad = normalizarCantidad(entrada.cantidad);

  const { rows: materiales } = await db.query<{
    valor_unitario: string;
    unidadesPorPallet: number;
  }>(
    `select valor_unitario::text as valor_unitario,
            unidades_por_pallet as "unidadesPorPallet"
       from merma.dim_material
      where codigo = $1 and activo`,
    [entrada.codigoMaterial],
  );

  const material = materiales[0];
  if (!material) {
    throw new ErrorApi(
      "MATERIAL_NO_REGISTRADO",
      `El código ${entrada.codigoMaterial} no existe en el maestro de materiales.`,
      null,
      422,
    );
  }

  const [motivos, aliasFilas] = await Promise.all([
    db.query<{ codigo: string }>(
      "select codigo from merma.dim_motivo where activo",
    ),
    db.query<{ alias: string; motivo_codigo: string }>(
      "select alias, motivo_codigo from merma.dim_motivo_alias",
    ),
  ]);

  const catalogo = new Set(motivos.rows.map((fila) => fila.codigo));
  const alias = new Map(
    aliasFilas.rows.map((fila) => [
      normalizar(fila.alias),
      fila.motivo_codigo,
    ]),
  );

  const revision = validarFila({
    fecha: entrada.fecha,
    codigo: entrada.codigoMaterial,
    cantidad: new Decimal(cantidad),
    motivoOriginal: entrada.motivo,
    material,
    catalogo,
    alias,
    esDuplicado: false,
  });

  if (revision.estado === "error" || !revision.motivoCodigo) {
    const detalle = revision.observaciones[0];
    throw new ErrorApi(
      detalle?.codigo ?? "REGISTRO_INVALIDO",
      detalle?.mensaje ?? "El registro no es válido.",
      null,
      422,
    );
  }

  return {
    cantidad,
    valorUnitario: material.valor_unitario,
    unidadesPorPallet: material.unidadesPorPallet,
    motivoCodigo: revision.motivoCodigo,
    estado: revision.estado,
    observaciones: revision.observaciones,
  };
}

export async function previsualizarRegistro(
  pool: Pool,
  entrada: RegistroManualEntrada,
): Promise<RegistroManualVista> {
  const revision = await revisarEntrada(pool, entrada);
  const costo = costoTotal(revision.cantidad, revision.valorUnitario);

  const { rows: existentes } = await pool.query<{ id: number }>(
    `select id::int as id
       from merma.fact_merma
      where hash_fila = $1
      limit 1`,
    [
      hashFila(
        entrada.fecha,
        entrada.codigoMaterial,
        revision.cantidad,
        revision.motivoCodigo,
      ),
    ],
  );

  return {
    fecha: entrada.fecha,
    semana_iso: semanaISO(entrada.fecha),
    codigo_material: entrada.codigoMaterial,
    cantidad: revision.cantidad,
    motivo: revision.motivoCodigo,
    motivo_original: entrada.motivo,
    valor_unitario: revision.valorUnitario,
    costo_total: costo,
    pallets_equiv: new Decimal(revision.cantidad)
      .div(revision.unidadesPorPallet)
      .toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
      .toFixed(6),
    observaciones: revision.observaciones,
    duplicado: existentes.length > 0,
  };
}

export async function crearRegistroManual(
  pool: Pool,
  entrada: RegistroManualEntrada,
): Promise<RegistroManualCreado> {
  const client = await pool.connect();

  try {
    await client.query("begin");

    const revisionEntrada = await revisarEntrada(client, entrada);
    const cantidadNormalizada = revisionEntrada.cantidad;
    const motivoCodigo = revisionEntrada.motivoCodigo;
    const observaciones = revisionEntrada.observaciones;

    const hash = hashFila(
      entrada.fecha,
      entrada.codigoMaterial,
      cantidadNormalizada,
      motivoCodigo,
    );

    const { rows: existentes } = await client.query<{ id: number }>(
      "select id::int as id from merma.fact_merma where hash_fila = $1 limit 1",
      [hash],
    );

    if (existentes[0]) {
      throw new ErrorApi(
        "REGISTRO_DUPLICADO",
        "Ya existe un registro con la misma fecha, material, cantidad y motivo.",
        { id: existentes[0].id },
        409,
      );
    }

    const costo = costoTotal(cantidadNormalizada, revisionEntrada.valorUnitario);
    const hashArchivo = createHash("sha256")
      .update(`${hash}|${randomUUID()}`)
      .digest("hex");

    const { rows: cargas } = await client.query<{ id: number }>(
      `insert into merma.carga
         (archivo, hash_archivo, filas_leidas, filas_insertadas, filas_observadas,
          desde, hasta, estado, detalle)
       values ('Registro manual', $1, 1, 1, $4, $2, $2, 'completada', $3::jsonb)
       returning id::int as id`,
      [
        hashArchivo,
        entrada.fecha,
        JSON.stringify({
          modo: "manual",
          costo_total: costo,
          codigo_material: entrada.codigoMaterial,
          cantidad: cantidadNormalizada,
          motivo: motivoCodigo,
          motivo_original: entrada.motivo,
          observaciones,
        }),
        revisionEntrada.estado === "observada" ? 1 : 0,
      ],
    );

    const carga = cargas[0];
    if (!carga) throw new Error("No se pudo crear la carga manual");

    const { rows: creados } = await client.query<{ id: number }>(
      `insert into merma.fact_merma
         (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
          motivo_codigo, motivo_original, valor_unitario, costo_total,
          origen_fila, hash_fila, es_duplicado)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, null, $11, false)
       returning id::int as id`,
      [
        carga.id,
        entrada.fecha,
        semanaISO(entrada.fecha),
        entrada.fecha.slice(0, 7),
        entrada.codigoMaterial,
        cantidadNormalizada,
        motivoCodigo,
        entrada.motivo,
        revisionEntrada.valorUnitario,
        costo,
        hash,
      ],
    );

    const creado = creados[0];
    if (!creado) throw new Error("No se pudo insertar el registro manual");

    const despues = await leerSnapshot(client, creado.id);
    if (!despues) throw new Error("No se pudo leer el registro manual");

    await registrarCambio(client, {
      factId: creado.id,
      cargaId: carga.id,
      codigoMaterial: entrada.codigoMaterial,
      accion: "crear",
      antes: null,
      despues,
    });

    const registro = await consultarRegistroPorId(client, creado.id);

    await client.query("commit");

    if (!registro) throw new Error("No se pudo leer el registro manual");

    return {
      carga_id: carga.id,
      registro,
      observaciones,
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
