import type { Pool, PoolClient } from "pg";
import { z } from "zod";

import { ErrorApi } from "../http/errores.js";

export const GESTIONABILIDADES = [
  "Controlable",
  "Estándar Técnico",
  "Por Auditar",
  "Recuperable Proveedor",
] as const;

const texto = (max: number) => z.string().trim().min(1).max(max);
const textoOpcional = (max: number) =>
  z
    .union([z.string().max(max), z.null()])
    .optional()
    .transform((valor) => {
      if (valor === null || valor === undefined) return null;
      const limpio = valor.trim();
      return limpio.length > 0 ? limpio : null;
    });

export const esquemaMotivo = z.strictObject({
  categoria: texto(120),
  area_responsable: texto(120),
  gestionabilidad: z.enum(GESTIONABILIDADES),
  accion_correctiva: textoOpcional(500),
});

export const esquemaMaterial = z.strictObject({
  descripcion: texto(300),
  um: texto(20),
  valor_unitario: z.number().nonnegative(),
  cod_subgrupo: textoOpcional(60),
  grupo_material: texto(120),
  programa: texto(120),
  unidades_por_pallet: z.number().int().positive(),
});

export const esquemaActivo = z.strictObject({ activo: z.boolean() });

export type EntradaMotivo = z.infer<typeof esquemaMotivo>;
export type EntradaMaterial = z.infer<typeof esquemaMaterial>;

export type MotivoAdmin = EntradaMotivo & { codigo: string; activo: boolean };
export type MaterialAdmin = Omit<EntradaMaterial, "valor_unitario"> & {
  codigo: number;
  activo: boolean;
  valor_unitario: string;
};

export async function listarMotivosAdmin(pool: Pool): Promise<MotivoAdmin[]> {
  const { rows } = await pool.query<MotivoAdmin>(
    `select codigo, categoria, area_responsable, gestionabilidad,
            accion_correctiva, activo
       from merma.dim_motivo
      order by activo desc, gestionabilidad, codigo`,
  );
  return rows;
}

export async function listarMaterialesAdmin(
  pool: Pool,
  busqueda: string | undefined,
): Promise<MaterialAdmin[]> {
  const valores: unknown[] = [];
  let where = "";
  if (busqueda) {
    valores.push(`%${busqueda}%`);
    where = `where descripcion ilike $1 or codigo::text like $1`;
  }
  const { rows } = await pool.query<MaterialAdmin>(
    `select codigo::int as codigo, descripcion, um, cod_subgrupo, grupo_material,
            programa, unidades_por_pallet, activo,
            valor_unitario::text as valor_unitario
       from merma.dim_material ${where}
      order by activo desc, descripcion, codigo
      limit 500`,
    valores,
  );
  return rows;
}

async function registrarCambio(
  cliente: PoolClient,
  tabla: "dim_motivo" | "dim_material",
  clave: string,
  accion: "editar" | "activar" | "desactivar",
  anterior: unknown,
  nuevo: unknown,
  usuario: string,
): Promise<void> {
  await cliente.query(
    `insert into merma.catalogo_historial
       (tabla, clave, accion, datos_anteriores, datos_nuevos, usuario)
     values ($1, $2, $3, $4, $5, $6)`,
    [tabla, clave, accion, anterior, nuevo, usuario],
  );
}

export async function editarMotivo(
  pool: Pool,
  codigo: string,
  entrada: EntradaMotivo,
  usuario: string,
): Promise<MotivoAdmin> {
  const cliente = await pool.connect();
  try {
    await cliente.query("begin");
    const previo = await cliente.query<MotivoAdmin>(
      `select codigo, categoria, area_responsable, gestionabilidad,
              accion_correctiva, activo
         from merma.dim_motivo where codigo = $1 for update`,
      [codigo],
    );
    if (previo.rowCount === 0) {
      throw new ErrorApi("MOTIVO_NO_EXISTE", "El motivo no existe.", null, 404);
    }
    const { rows } = await cliente.query<MotivoAdmin>(
      `update merma.dim_motivo set
         categoria = $2, area_responsable = $3, gestionabilidad = $4,
         accion_correctiva = $5
       where codigo = $1
       returning codigo, categoria, area_responsable, gestionabilidad,
                 accion_correctiva, activo`,
      [
        codigo,
        entrada.categoria,
        entrada.area_responsable,
        entrada.gestionabilidad,
        entrada.accion_correctiva,
      ],
    );
    await registrarCambio(cliente, "dim_motivo", codigo, "editar", previo.rows[0], rows[0], usuario);
    await cliente.query("commit");
    return rows[0]!;
  } catch (error) {
    await cliente.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

export async function editarMaterial(
  pool: Pool,
  codigo: number,
  entrada: EntradaMaterial,
  usuario: string,
): Promise<MaterialAdmin> {
  const cliente = await pool.connect();
  try {
    await cliente.query("begin");
    const previo = await cliente.query<MaterialAdmin>(
      `select codigo::int as codigo, descripcion, um, cod_subgrupo, grupo_material,
              programa, unidades_por_pallet, activo,
              valor_unitario::text as valor_unitario
         from merma.dim_material where codigo = $1 for update`,
      [codigo],
    );
    if (previo.rowCount === 0) {
      throw new ErrorApi("MATERIAL_NO_EXISTE", "El material no existe.", null, 404);
    }
    const { rows } = await cliente.query<MaterialAdmin>(
      `update merma.dim_material set
         descripcion = $2, um = $3, valor_unitario = $4, cod_subgrupo = $5,
         grupo_material = $6, programa = $7, unidades_por_pallet = $8,
         actualizado_en = now()
       where codigo = $1
       returning codigo::int as codigo, descripcion, um, cod_subgrupo, grupo_material,
                 programa, unidades_por_pallet, activo,
                 valor_unitario::text as valor_unitario`,
      [
        codigo,
        entrada.descripcion,
        entrada.um,
        entrada.valor_unitario,
        entrada.cod_subgrupo,
        entrada.grupo_material,
        entrada.programa,
        entrada.unidades_por_pallet,
      ],
    );
    await registrarCambio(cliente, "dim_material", String(codigo), "editar", previo.rows[0], rows[0], usuario);
    await cliente.query("commit");
    return rows[0]!;
  } catch (error) {
    await cliente.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

export async function cambiarActivo(
  pool: Pool,
  tabla: "dim_motivo" | "dim_material",
  clave: string,
  activo: boolean,
  usuario: string,
): Promise<void> {
  const cliente = await pool.connect();
  try {
    await cliente.query("begin");
    const esNumero = tabla === "dim_material";
    const previo = await cliente.query<{ activo: boolean }>(
      `select activo from merma.${tabla} where codigo = $1 for update`,
      [esNumero ? Number(clave) : clave],
    );
    if (previo.rowCount === 0) {
      throw new ErrorApi("NO_EXISTE", "El elemento del catálogo no existe.", null, 404);
    }
    await cliente.query(
      `update merma.${tabla} set activo = $2 where codigo = $1`,
      [esNumero ? Number(clave) : clave, activo],
    );
    await registrarCambio(
      cliente,
      tabla,
      clave,
      activo ? "activar" : "desactivar",
      { activo: previo.rows[0]!.activo },
      { activo },
      usuario,
    );
    await cliente.query("commit");
  } catch (error) {
    await cliente.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}
