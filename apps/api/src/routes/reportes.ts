import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { parseFiltros } from "../http/filtros.js";
import { queryBase } from "../http/openapi.js";
import { validarValores } from "../services/catalogos.js";
import { construirReportePdf } from "../services/reporte-pdf.js";
import { construirReporte } from "../services/reportes.js";

const XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PDF = "application/pdf";

export function registrarReportes(app: FastifyInstance, pool: Pool): void {
  app.get(
    "/api/v1/reportes.xlsx",
    {
      attachValidation: true,
      schema: {
        tags: ["Reportes"],
        summary: "Reporte gerencial en Excel con los filtros aplicados",
        description:
          "Libro con hojas de resumen, periodo, materiales, críticos, motivos, familias, programas, gestionabilidad, acciones y proyección para el rango filtrado.",
        querystring: queryBase,
        produces: [XLSX],
      },
    },
    async (request, reply) => {
      const filtros = parseFiltros(request.query);
      await validarValores(pool, filtros);

      const { buffer, nombre } = await construirReporte(pool, filtros);

      return reply
        .type(XLSX)
        .header("content-disposition", `attachment; filename="${nombre}"`)
        .send(buffer);
    },
  );

  app.get(
    "/api/v1/reportes.pdf",
    {
      attachValidation: true,
      schema: {
        tags: ["Reportes"],
        summary: "Reporte gerencial en PDF con los filtros aplicados",
        description:
          "Documento PDF con resumen ejecutivo, indicadores, gráficos de evolución y Pareto, motivos, familias, programas, gestionabilidad, proyección, acciones correctivas y recomendaciones para el rango filtrado.",
        querystring: queryBase,
        produces: [PDF],
      },
    },
    async (request, reply) => {
      const filtros = parseFiltros(request.query);
      await validarValores(pool, filtros);

      const { buffer, nombre } = await construirReportePdf(pool, filtros);

      return reply
        .type(PDF)
        .header("content-disposition", `attachment; filename="${nombre}"`)
        .send(buffer);
    },
  );
}
