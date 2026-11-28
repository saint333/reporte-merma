import type { Pool } from "pg";
import { z } from "zod";

import { ErrorApi } from "../http/errores.js";

export const PRIORIDADES = ["Alta", "Media", "Baja"] as const;
export const ESTADOS_ACCION = [
  "Pendiente",
  "En proceso",
  "En revisión",
  "Completada",
  "Cancelada",
] as const;

const textoOpcional = (max: number) =>
  z
    .union([z.string().max(max), z.null()])
    .transform((valor) => {
      if (valor === null) return null;
      const limpio = valor.trim();
      return limpio.length > 0 ? limpio : null;
    });

const fechaIso = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((valor) => !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)), "Fecha inválida");

const importe = z.union([z.number(), z.null()]).refine(
  (valor) => valor === null || valor >= 0,
  "El ahorro no puede ser negativo.",
);

export const esquemaAccion = z.strictObject({
  titulo: z.string().trim().min(3).max(160),
  motivo_codigo: textoOpcional(120),
  codigo_material: z.union([z.number().int().positive(), z.null()]),
  familia: textoOpcional(120),
  area_responsable: z.string().trim().min(1).max(120),
  responsable: textoOpcional(120),
  prioridad: z.enum(PRIORIDADES),
  estado: z.enum(ESTADOS_ACCION),
  descripcion: textoOpcional(2000),
  fecha_objetivo: z.union([fechaIso, z.null()]),
  resultado: textoOpcional(2000),
  ahorro_estimado: importe,
  ahorro_comprobado: importe,
});

export type EntradaAccion = z.infer<typeof esquemaAccion>;

export type Accion = {
  id: number;
  titulo: string;
  motivo_codigo: string | null;
  codigo_material: number | null;
  familia: string | null;
  area_responsable: string;
  responsable: string | null;
  prioridad: string;
  estado: string;
  descripcion: string | null;
  fecha_creacion: string;
  fecha_objetivo: string | null;
  resultado: string | null;
  ahorro_estimado: string | null;
  ahorro_comprobado: string | null;
  actualizado_en: string;
};

const columnas = `id, titulo, motivo_codigo, codigo_material::int as codigo_material,
  familia, area_responsable, responsable, prioridad, estado, descripcion,
  to_char(fecha_creacion, 'YYYY-MM-DD') as fecha_creacion,
  to_char(fecha_objetivo, 'YYYY-MM-DD') as fecha_objetivo,
  resultado, ahorro_estimado::text as ahorro_estimado,
  ahorro_comprobado::text as ahorro_comprobado,
  actualizado_en::text as actualizado_en`;

export async function listarAcciones(
  pool: Pool,
  filtros: { estado?: string; prioridad?: string; page: number; perPage: number },
): Promise<{ filas: Accion[]; total: number }> {
  const condiciones: string[] = [];
  const valores: unknown[] = [];
  if (filtros.estado) {
    valores.push(filtros.estado);
    condiciones.push(`estado = $${valores.length}`);
  }
  if (filtros.prioridad) {
    valores.push(filtros.prioridad);
    condiciones.push(`prioridad = $${valores.length}`);
  }
  const where = condiciones.length > 0 ? `where ${condiciones.join(" and ")}` : "";

  const total = await pool.query<{ n: number }>(
    `select count(*)::int as n from merma.accion_correctiva ${where}`,
    valores,
  );

  valores.push(filtros.perPage, (filtros.page - 1) * filtros.perPage);
  const { rows } = await pool.query<Accion>(
    `select ${columnas} from merma.accion_correctiva ${where}
     order by case prioridad when 'Alta' then 1 when 'Media' then 2 else 3 end,
              fecha_objetivo nulls last, id desc
     limit $${valores.length - 1} offset $${valores.length}`,
    valores,
  );

  return { filas: rows, total: total.rows[0]?.n ?? 0 };
}

async function validarRelaciones(pool: Pool, entrada: EntradaAccion): Promise<void> {
  if (entrada.motivo_codigo !== null) {
    const { rowCount } = await pool.query(
      "select 1 from merma.dim_motivo where codigo = $1",
      [entrada.motivo_codigo],
    );
    if (rowCount === 0) {
      throw new ErrorApi("MOTIVO_NO_EXISTE", "El motivo no existe en el catálogo.", null, 422);
    }
  }
  if (entrada.codigo_material !== null) {
    const { rowCount } = await pool.query(
      "select 1 from merma.dim_material where codigo = $1",
      [entrada.codigo_material],
    );
    if (rowCount === 0) {
      throw new ErrorApi("MATERIAL_NO_EXISTE", "El material no existe en el maestro.", null, 422);
    }
  }
}

export async function crearAccion(
  pool: Pool,
  entrada: EntradaAccion,
  usuario: string,
): Promise<Accion> {
  await validarRelaciones(pool, entrada);
  const { rows } = await pool.query<Accion>(
    `insert into merma.accion_correctiva
       (titulo, motivo_codigo, codigo_material, familia, area_responsable, responsable,
        prioridad, estado, descripcion, fecha_objetivo, resultado,
        ahorro_estimado, ahorro_comprobado, creado_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     returning ${columnas}`,
    [
      entrada.titulo,
      entrada.motivo_codigo,
      entrada.codigo_material,
      entrada.familia,
      entrada.area_responsable,
      entrada.responsable,
      entrada.prioridad,
      entrada.estado,
      entrada.descripcion,
      entrada.fecha_objetivo,
      entrada.resultado,
      entrada.ahorro_estimado,
      entrada.ahorro_comprobado,
      usuario,
    ],
  );
  return rows[0]!;
}

export async function actualizarAccion(
  pool: Pool,
  id: number,
  entrada: EntradaAccion,
): Promise<Accion> {
  await validarRelaciones(pool, entrada);
  const { rows } = await pool.query<Accion>(
    `update merma.accion_correctiva set
       titulo = $2, motivo_codigo = $3, codigo_material = $4, familia = $5,
       area_responsable = $6, responsable = $7, prioridad = $8, estado = $9,
       descripcion = $10, fecha_objetivo = $11, resultado = $12,
       ahorro_estimado = $13, ahorro_comprobado = $14, actualizado_en = now()
     where id = $1
     returning ${columnas}`,
    [
      id,
      entrada.titulo,
      entrada.motivo_codigo,
      entrada.codigo_material,
      entrada.familia,
      entrada.area_responsable,
      entrada.responsable,
      entrada.prioridad,
      entrada.estado,
      entrada.descripcion,
      entrada.fecha_objetivo,
      entrada.resultado,
      entrada.ahorro_estimado,
      entrada.ahorro_comprobado,
    ],
  );
  if (rows.length === 0) {
    throw new ErrorApi("ACCION_NO_EXISTE", "La acción correctiva no existe.", null, 404);
  }
  return rows[0]!;
}

export async function eliminarAccion(pool: Pool, id: number): Promise<void> {
  const { rowCount } = await pool.query(
    "delete from merma.accion_correctiva where id = $1",
    [id],
  );
  if (rowCount === 0) {
    throw new ErrorApi("ACCION_NO_EXISTE", "La acción correctiva no existe.", null, 404);
  }
}
