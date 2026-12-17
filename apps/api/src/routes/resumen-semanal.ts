import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { claveCache } from "../http/cache.js";
import { filtrosMeta, parseFiltros } from "../http/filtros.js";
import { queryBase } from "../http/openapi.js";
import { envelope } from "../http/respuesta.js";
import { obtenerResumenSemanal } from "../services/resumen-semanal.js";

export function registrarResumenSemanal(
  app: FastifyInstance,
  pool: Pool,
): void {
  app.get(
    "/api/v1/resumen-semanal",
    {
      attachValidation: true,
      schema: {
        tags: ["Series"],
        summary: "Cantidad de merma por material en el rango o semana ISO",
        querystring: queryBase,
      },
    },
    async (request) => {
      const filtros = parseFiltros(request.query);
      const { filas, total } = await app.cache.obtener(
        claveCache("resumen-semanal", request.query),
        () => obtenerResumenSemanal(pool, filtros),
      );

      return {
        ...envelope(filas, { filtros: filtrosMeta(filtros) }),
        total,
      };
    },
  );
}
