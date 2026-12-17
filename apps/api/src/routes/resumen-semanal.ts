import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { claveCache } from "../http/cache.js";
import { filtrosMeta, parseResumenSemanal } from "../http/filtros.js";
import { queryResumenSemanal } from "../http/openapi.js";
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
        summary:
          "Cantidad de merma por material en el rango o semana ISO, con filtro opcional de días de la semana",
        querystring: queryResumenSemanal,
      },
    },
    async (request) => {
      const filtros = parseResumenSemanal(request.query);
      const { filas, total } = await app.cache.obtener(
        claveCache("resumen-semanal", request.query),
        () => obtenerResumenSemanal(pool, filtros),
      );

      return {
        ...envelope(filas, {
          filtros: { ...filtrosMeta(filtros), dias: filtros.dias ?? null },
        }),
        total,
      };
    },
  );
}
