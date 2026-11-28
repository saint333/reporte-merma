import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { exigirAutorizacion } from "../http/autorizacion.js";
import { ErrorApi } from "../http/errores.js";
import { envelope } from "../http/respuesta.js";
import { verificarToken } from "../http/sesion.js";
import { extraerBearer } from "./sesion.js";
import {
  cambiarActivo,
  editarMaterial,
  editarMotivo,
  esquemaActivo,
  esquemaMaterial,
  esquemaMotivo,
  listarMaterialesAdmin,
  listarMotivosAdmin,
} from "../services/catalogos-admin.js";

function validar<T>(esquema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: unknown[] } } }, cuerpo: unknown): T {
  const resultado = esquema.safeParse(cuerpo);
  if (!resultado.success) {
    throw new ErrorApi("DATOS_INVALIDOS", "Los datos enviados no son válidos.", resultado.error.issues, 422);
  }
  return resultado.data;
}

const paramsCodigo = {
  type: "object",
  required: ["codigo"],
  properties: { codigo: { type: "string", minLength: 1, maxLength: 40 } },
  additionalProperties: false,
} as const;

export function registrarCatalogosAdmin(
  app: FastifyInstance,
  pool: Pool,
  opciones: { sesion?: { secreto: string } | null } = {},
): void {
  const usuarioDe = (bearer: string | null): string =>
    opciones.sesion
      ? (verificarToken(bearer, opciones.sesion.secreto)?.usuario ?? "desconocido")
      : "desarrollo";

  app.get(
    "/api/v1/admin/catalogos/motivos",
    {
      schema: { tags: ["Catálogo"], summary: "Lista todos los motivos, incluidos inactivos" },
    },
    async () => envelope(await listarMotivosAdmin(pool)),
  );

  app.get<{ Querystring: { q?: string } }>(
    "/api/v1/admin/catalogos/materiales",
    {
      schema: {
        tags: ["Catálogo"],
        summary: "Lista materiales, incluidos inactivos, con búsqueda por descripción o código",
      },
    },
    async (request) => {
      const q = request.query.q?.trim() || undefined;
      return envelope(await listarMaterialesAdmin(pool, q));
    },
  );

  app.put<{ Params: { codigo: string } }>(
    "/api/v1/admin/catalogos/motivos/:codigo",
    {
      schema: {
        tags: ["Catálogo"],
        summary: "Edita categoría, área, gestionabilidad y acción de un motivo",
        description: "Requiere sesión si la API tiene login configurado.",
        params: paramsCodigo,
      },
    },
    async (request) => {
      const bearer = extraerBearer(request.headers.authorization);
      exigirAutorizacion(opciones.sesion ?? null, bearer);
      const entrada = validar(esquemaMotivo, request.body);
      return envelope(
        await editarMotivo(pool, request.params.codigo, entrada, usuarioDe(bearer)),
      );
    },
  );

  app.put<{ Params: { codigo: string } }>(
    "/api/v1/admin/catalogos/materiales/:codigo",
    {
      schema: {
        tags: ["Catálogo"],
        summary: "Edita los datos maestros de un material",
        description: "Requiere sesión si la API tiene login configurado.",
        params: {
          type: "object",
          required: ["codigo"],
          properties: { codigo: { type: "string", pattern: "^[0-9]{1,18}$" } },
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const bearer = extraerBearer(request.headers.authorization);
      exigirAutorizacion(opciones.sesion ?? null, bearer);
      const entrada = validar(esquemaMaterial, request.body);
      return envelope(
        await editarMaterial(pool, Number(request.params.codigo), entrada, usuarioDe(bearer)),
      );
    },
  );

  app.patch<{ Params: { tabla: string; codigo: string } }>(
    "/api/v1/admin/catalogos/:tabla/:codigo/activo",
    {
      schema: {
        tags: ["Catálogo"],
        summary: "Activa o desactiva un motivo o material",
        description: "Requiere sesión si la API tiene login configurado.",
      },
    },
    async (request) => {
      const bearer = extraerBearer(request.headers.authorization);
      exigirAutorizacion(opciones.sesion ?? null, bearer);
      const tablas = { motivos: "dim_motivo", materiales: "dim_material" } as const;
      const tabla = tablas[request.params.tabla as keyof typeof tablas];
      if (!tabla) {
        throw new ErrorApi("CATALOGO_NO_VALIDO", "Catálogo no válido.", null, 404);
      }
      const { activo } = validar(esquemaActivo, request.body);
      await cambiarActivo(pool, tabla, request.params.codigo, activo, usuarioDe(bearer));
      return envelope({ codigo: request.params.codigo, activo });
    },
  );
}
