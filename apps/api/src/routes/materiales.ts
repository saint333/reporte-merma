import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { claveCache } from "../http/cache.js";
import { filtrosMeta, parseFiltros } from "../http/filtros.js";
import { queryBase } from "../http/openapi.js";
import { envelope } from "../http/respuesta.js";
import { obtenerMateriales } from "../services/materiales.js";

export function registrarMateriales(app: FastifyInstance, pool: Pool): void {
  app.get(
    "/api/v1/materiales",
    {
      schema: {
        tags: ["Materiales"],
        summary: "Acumulados de merma por material bajo los filtros globales",
        querystring: queryBase,
      },
    },
    async (request) => {
      const filtros = parseFiltros(request.query);
      const { filas, total } = await app.cache.obtener(
        claveCache("materiales", request.query),
        () => obtenerMateriales(pool, filtros),
      );

      return {
        ...envelope(filas, { filtros: filtrosMeta(filtros) }),
        total,
      };
    },
  );
}
