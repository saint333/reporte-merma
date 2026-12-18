import ExcelJS, { type CellValue } from "exceljs";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.js";

const databaseUrl = process.env.PARITY_LIBRO_NUEVO_DATABASE_URL;
const libro = fileURLToPath(
  new URL("../../../REPORTE MERMA .PISO PACKING (1).xlsx", import.meta.url),
);
const hayLibro = existsSync(libro);
const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/libro-nuevo.json", import.meta.url), "utf8"),
);
const CAMPANIA = `desde=${fixture.ventana.desde}&hasta=${fixture.ventana.hasta}`;
const COMPLETO = "desde=2026-05-08&hasta=2026-12-14";

function valorExcel(valor: CellValue): number | null {
  if (typeof valor === "number") return valor;
  if (valor && typeof valor === "object" && "result" in valor) {
    return typeof valor.result === "number" ? valor.result : null;
  }
  return null;
}

function fechaExcel(valor: CellValue): string {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === "string") return valor.slice(0, 10);
  if (valor && typeof valor === "object" && "result" in valor) {
    const resultado = valor.result;
    if (resultado instanceof Date) return resultado.toISOString().slice(0, 10);
    if (typeof resultado === "string") return resultado.slice(0, 10);
  }
  return "";
}

const suite = databaseUrl ? describe : describe.skip;

suite("Paridad de la API con el libro vigente (PISO PACKING)", () => {
  let pool: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl as string, max: 2 });
    app = await buildApp({ pool, corsOrigins: [], logger: false });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
  });

  async function get(url: string) {
    const res = await app.inject({ method: "GET", url });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  it("GET /meta coincide con el rango, totales y vistas del libro vigente", async () => {
    const { data } = await get("/api/v1/meta");

    expect(data.rango).toEqual(fixture.rango);
    expect(data.meses).toEqual([
      ...fixture.mensual.map((fila: { mes: string }) => fila.mes),
      "2026-12",
    ]);
    expect(data.totales).toEqual(fixture.totales);
    expect(data.vistas).toEqual([
      {
        id: "campania-28s",
        nombre: "Campaña cerrada al 11/11 (no incluye datos posteriores)",
        desde: "2026-05-08",
        hasta: "2026-11-11",
      },
      {
        id: "todo",
        nombre: "Todo el registro",
        desde: "2026-05-08",
        hasta: "2026-12-14",
      },
    ]);
  });

  it("GET /kpis reproduce la campaña y el rango completo", async () => {
    const campania = await get(`/api/v1/kpis?${CAMPANIA}`);
    expect(campania.data).toEqual(fixture.kpis);
    expect(campania.meta.filas_base).toBe(fixture.totales.registros);

    const completo = await get(`/api/v1/kpis?${COMPLETO}`);
    expect(completo.data).toMatchObject(fixture.completo);
  });

  it("GET /kpis filtra por gestión controlable sin alterar el total", async () => {
    const todos = await get(`/api/v1/kpis?${CAMPANIA}`);
    const controlable = await get(
      `/api/v1/kpis?${CAMPANIA}&gestion=${encodeURIComponent("Controlable")}`,
    );

    expect(controlable.data.merma_total).toBe(todos.data.merma_controlable);
    expect(controlable.data.controlable_pct).toBe(1);
  });

  it("GET /series/mensual reproduce los meses de la campaña", async () => {
    const body = await get(`/api/v1/series/mensual?${CAMPANIA}`);

    expect(body.data).toEqual(fixture.mensual);
    expect(body.meta.total).toEqual({
      eventos: fixture.kpis.eventos,
      costo: fixture.kpis.merma_total,
    });
  });

  it("GET /series/semanal reproduce la serie ISO, semanas parciales y pico", async () => {
    const body = await get(`/api/v1/series/semanal?${CAMPANIA}`);

    expect(body.data).toHaveLength(fixture.semanal.filas);
    expect(body.data[0]).toEqual(fixture.semanal.primera);
    expect(body.data[body.data.length - 1]).toEqual(fixture.semanal.ultima);

    const pico = body.data.find(
      (fila: { semana_iso: number }) => fila.semana_iso === fixture.semanal.pico.semana_iso,
    );
    expect(pico).toEqual(fixture.semanal.pico);
    expect(body.resumen).toEqual(fixture.semanal.resumen);
  });

  it("GET /cortes/* reproduce motivos, familias, programas y gestión", async () => {
    const motivos = await get(`/api/v1/cortes/motivos?${CAMPANIA}`);
    expect(motivos.data).toHaveLength(fixture.motivos.filas);
    expect(motivos.data[0]).toEqual(fixture.motivos.primero);
    expect(motivos.total).toEqual(fixture.motivos.total);

    const familias = await get(`/api/v1/cortes/familias?${CAMPANIA}`);
    expect(familias.data).toHaveLength(fixture.familias.filas);
    expect(familias.data[0]).toEqual(fixture.familias.primero);

    const programas = await get(`/api/v1/cortes/programas?${CAMPANIA}`);
    expect(programas.data).toHaveLength(fixture.programas.filas);
    expect(programas.data[0]).toEqual(fixture.programas.primero);

    const gestion = await get(`/api/v1/cortes/gestion?${CAMPANIA}`);
    expect(gestion.data).toHaveLength(fixture.gestion.filas);
    expect(gestion.data).toEqual(fixture.gestion.datos);
  });

  it("GET /pareto reproduce 17 clase A, el top 15 y los NATURIPE sin precio", async () => {
    const body = await get(`/api/v1/pareto?${CAMPANIA}`);

    expect(body.data).toHaveLength(fixture.pareto.filas);
    expect(body.data[0]).toEqual(fixture.pareto.primero);
    expect(body.data[body.data.length - 1]).toEqual(fixture.pareto.ultimo);
    expect(body.resumen).toEqual(fixture.pareto.resumen);
  });

  it("GET /proyeccion reproduce los parámetros y escenarios A/B/C", async () => {
    const { data } = await get(`/api/v1/proyeccion?${CAMPANIA}`);

    expect(data).toEqual(fixture.proyeccion);
  });

  it("GET /alertas reproduce las alertas de campaña y del rango completo", async () => {
    const resumir = (data: Record<string, unknown>[]) =>
      data.map((alerta) => ({
        id: alerta.id,
        titulo: alerta.titulo,
        valor: alerta.valor,
        formato: alerta.formato,
        eventos: alerta.eventos,
      }));

    const campania = await get(`/api/v1/alertas?${CAMPANIA}`);
    expect(resumir(campania.data)).toEqual(fixture.alertas);

    const completo = await get(`/api/v1/alertas?${COMPLETO}`);
    expect(resumir(completo.data)).toEqual(fixture.alertasCompleto);
    expect(
      completo.data.find(
        (alerta: { id: string }) => alerta.id === "materiales-sin-precio",
      ),
    ).toMatchObject({ eventos: 4, valor: "0.0000", formato: "moneda" });
  });

  it("GET /registros pagina y recorta la campaña", async () => {
    const body = await get(`/api/v1/registros?${CAMPANIA}`);

    expect(body.page).toEqual({
      page: 1,
      per_page: 50,
      total: fixture.registros.total,
      pages: fixture.registros.pages,
    });
    expect(body.data[0]).toEqual(fixture.registros.primero);
  });

  it("un filtro global de familia coincide entre KPIs, materiales y reporte Excel", async () => {
    const query = `${CAMPANIA}&familia=ETIQUETAS`;
    const kpis = await get(`/api/v1/kpis?${query}`);
    const materiales = await get(`/api/v1/materiales?${query}`);
    const pareto = await get(`/api/v1/pareto?${query}`);
    const reporte = await app.inject({
      method: "GET",
      url: `/api/v1/reportes.xlsx?${query}`,
    });

    expect(kpis.data).toMatchObject(fixture.filtroEtiquetas.kpis);
    expect(materiales.data).toHaveLength(fixture.filtroEtiquetas.materiales.filas);
    expect(materiales.data[0]).toEqual(fixture.filtroEtiquetas.materiales.primero);
    expect(materiales.total).toEqual(fixture.filtroEtiquetas.materiales.total);
    expect(pareto.resumen.clase_a).toBe(fixture.filtroEtiquetas.paretoClaseA);

    expect(reporte.statusCode).toBe(200);
    expect(reporte.headers["content-type"]).toContain("spreadsheetml");
    const datos = new ExcelJS.Workbook();
    await datos.xlsx.load(reporte.rawPayload as unknown as ArrayBuffer);
    const resumen = new Map<string, CellValue>();
    datos
      .getWorksheet("Resumen")
      ?.eachRow((fila) =>
        resumen.set(String(fila.getCell(1).value), fila.getCell(2).value),
      );
    expect(resumen.get("Familia")).toBe("ETIQUETAS");
    expect(resumen.get("Costo total")).toBeCloseTo(
      Number(fixture.filtroEtiquetas.kpis.merma_total),
      4,
    );
    expect(resumen.get("Eventos")).toBe(fixture.filtroEtiquetas.kpis.eventos);
    expect(resumen.get("Materiales con merma")).toBe(
      fixture.filtroEtiquetas.materiales.filas,
    );
  });

  it.skipIf(!hayLibro)(
    "las filas del libro vigente concilian con el fixture y la API",
    async () => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(libro);
      const hoja = wb.getWorksheet("REJISTRO DIARIO");
      expect(hoja).toBeTruthy();

      let filas = 0;
      let filasCampania = 0;
      let total = 0;
      let totalCampania = 0;
      let subtotalHoja = 0;
      let sinPrecioEventos = 0;
      let sinPrecioUnidades = 0;
      const codigos = new Set<number>();
      const codigosCampania = new Set<number>();
      const codigosSinPrecio = new Set<number>();

      for (let indice = 4; indice <= 2077; indice++) {
        const fila = hoja!.getRow(indice);
        const fecha = fechaExcel(fila.getCell(4).value);
        if (!fecha) continue;

        const codigo = valorExcel(fila.getCell(5).value);
        if (codigo === null) continue;
        const cantidad = valorExcel(fila.getCell(10).value) ?? 0;
        const costo = valorExcel(fila.getCell(15).value) ?? 0;

        filas++;
        total += costo;
        codigos.add(codigo);
        if (fecha <= "2026-11-11") {
          filasCampania++;
          totalCampania += costo;
          codigosCampania.add(codigo);
        }
        if (indice <= 2064) subtotalHoja += costo;
        if (costo === 0) {
          sinPrecioEventos++;
          sinPrecioUnidades += cantidad;
          codigosSinPrecio.add(codigo);
        }
      }

      expect(filas).toBe(fixture.excel.filas);
      expect(total.toFixed(4)).toBe(fixture.excel.total);
      expect(filasCampania).toBe(fixture.excel.filasCampania);
      expect(totalCampania.toFixed(4)).toBe(fixture.excel.totalCampania);
      expect(codigos.size).toBe(fixture.excel.codigos);
      expect(codigosCampania.size).toBe(fixture.excel.codigosCampania);
      expect(sinPrecioEventos).toBe(fixture.excel.sinPrecioEventos);
      expect(sinPrecioUnidades).toBe(fixture.excel.sinPrecioUnidades);
      expect([...codigosSinPrecio].sort()).toEqual(fixture.excel.codigosSinPrecio);
      expect(subtotalHoja.toFixed(4)).toBe(fixture.excel.subtotalHoja);
      expect((total - subtotalHoja).toFixed(4)).toBe(fixture.excel.diferenciaSubtotal);

      // La fila TOTAL GENERAL del Excel termina en la fila 2064 y omite las
      // últimas 13 filas (12/11 a 14/12). La API sí lee todas las filas.
      const totalGeneral = hoja!.getCell("O2078").value as
        | { formula?: string; result?: number }
        | null;
      expect(totalGeneral?.formula).toContain("O4:O2064");
      expect(Number(totalGeneral?.result).toFixed(4)).toBe(fixture.excel.subtotalHoja);

      const completo = await get(`/api/v1/kpis?${COMPLETO}`);
      expect(completo.data.merma_total).toBe(fixture.excel.total);
      expect(completo.data.eventos).toBe(fixture.excel.filas);
      expect(completo.data.skus_con_merma).toBe(fixture.excel.codigos);
    },
  );
});
