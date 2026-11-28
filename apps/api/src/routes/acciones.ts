import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { exigirAutorizacion } from "../http/autorizacion.js";
import { ErrorApi } from "../http/errores.js";
import { leerEnteroPositivo } from "../http/parametros.js";
import { envelope } from "../http/respuesta.js";
import { extraerBearer } from "./sesion.js";
import { verificarToken } from "../http/sesion.js";
import {
  actualizarAccion,
  crearAccion,
  eliminarAccion,
  esquemaAccion,
  ESTADOS_ACCION,
  listarAcciones,
  PRIORIDADES,
} from "../services/acciones.js";

const paramsId = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "integer", minimum: 1 } },
  additionalProperties: false,
} as const;

export function registrarAcciones(
  app: FastifyInstance,
  pool: Pool,
  opciones: { sesion?: { secreto: string } | null } = {},
): void {
  app.get<{
    Querystring: { estado?: string; prioridad?: string; page?: string; per_page?: string };
  }>(
    "/api/v1/acciones-correctivas",
    {
      schema: {
        tags: ["Acciones"],
        summary: "Lista acciones correctivas con filtros y paginación",
      },
    },
    async (request) => {
      const { estado, prioridad, page, per_page: perPage } = request.query;
      if (estado && !(ESTADOS_ACCION as readonly string[]).includes(estado)) {
        throw new ErrorApi("FILTRO_INVALIDO", "Estado no válido.", null, 422);
      }
      if (prioridad && !(PRIORIDADES as readonly string[]).includes(prioridad)) {
        throw new ErrorApi("FILTRO_INVALIDO", "Prioridad no válida.", null, 422);
      }
      const pagina = page ? leerEnteroPositivo(page, "page") : 1;
      const porPagina = perPage ? Math.min(leerEnteroPositivo(perPage, "per_page"), 100) : 25;

      const { filas, total } = await listarAcciones(pool, {
        estado,
        prioridad,
        page: pagina,
        perPage: porPagina,
      });
      return envelope(filas, { total, page: pagina, per_page: porPagina });
    },
  );

  app.post(
    "/api/v1/acciones-correctivas",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        tags: ["Acciones"],
        summary: "Crea una acción correctiva",
        description: "Requiere sesión si la API tiene login configurado.",
      },
    },
    async (request, reply) => {
      const bearer = extraerBearer(request.headers.authorization);
      exigirAutorizacion(opciones.sesion ?? null, bearer);
      const entrada = esquemaAccion.parse(request.body);
      const usuario = opciones.sesion
        ? (verificarToken(bearer, opciones.sesion.secreto)?.usuario ?? "desconocido")
        : "desarrollo";
      const accion = await crearAccion(pool, entrada, usuario);
      return reply.code(201).send(envelope(accion));
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/api/v1/acciones-correctivas/:id",
    {
      schema: {
        tags: ["Acciones"],
        summary: "Actualiza una acción correctiva",
        params: paramsId,
      },
    },
    async (request) => {
      exigirAutorizacion(opciones.sesion ?? null, extraerBearer(request.headers.authorization));
      const id = leerEnteroPositivo(request.params.id, "id");
      const entrada = esquemaAccion.parse(request.body);
      return envelope(await actualizarAccion(pool, id, entrada));
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/v1/acciones-correctivas/:id",
    {
      schema: {
        tags: ["Acciones"],
        summary: "Elimina una acción correctiva",
        params: paramsId,
      },
    },
    async (request) => {
      exigirAutorizacion(opciones.sesion ?? null, extraerBearer(request.headers.authorization));
      const id = leerEnteroPositivo(request.params.id, "id");
      await eliminarAccion(pool, id);
      return envelope({ eliminado: id });
    },
  );
}
