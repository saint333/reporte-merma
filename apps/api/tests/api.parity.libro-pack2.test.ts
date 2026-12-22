import ExcelJS, { type CellValue } from "exceljs";
import { Decimal } from "decimal.js";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.js";

type FilaResumen = {
  codigo: number;
  descripcion: string;
  um: string;
  eventos: number;
  cantidad: string;
};

type Fixture = {
  archivo: string;
  rango: { min: string; max: string; dias: number };
  totales: { registros: number; materiales: number; motivos: number };
  control: {
    cantidad: string;
    costo: string;
    duplicados: number;
    sin_precio_eventos: number;
    excel_cantidad: string;
    filas_formula: number;
    grupos_duplicados: number;
  };
  semana49: {
    semana: number;
    inicio: string;
    fin: string;
    materiales: number;
    eventos: number;
    total: { eventos: number; cantidad: string };
    filas: FilaResumen[];
  };
};

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/libro-pack2.json", import.meta.url), "utf8"),
) as Fixture;
const databaseUrl = process.env.PARITY_PACK2_DATABASE_URL;
const libro = fileURLToPath(
  new URL("../../../REPORTE MERMA .PISO PACKING (2).xlsx", import.meta.url),
);
const hayLibro = existsSync(libro);
const COMPLETO = "desde=2026-05-08&hasta=2026-12-19";
const SEMANA49 = "desde=2026-11-30&hasta=2026-12-06";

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

function normalizar(valor: unknown): string {
  return String(valor ?? "").replace(/\s+/g, " ").trim();
}

describe("Fixture reproducible del libro (2)", () => {
  it("la semana 49 tiene 45 materiales, 87 eventos y suma 157864", () => {
    expect(fixture.semana49.inicio).toBe("2026-11-30");
    expect(fixture.semana49.fin).toBe("2026-12-06");
    expect(fixture.semana49.filas).toHaveLength(45);
    expect(fixture.semana49.filas.reduce((acc, fila) => acc + fila.eventos, 0)).toBe(87);
    const suma = fixture.semana49.filas.reduce(
      (acc, fila) => acc.plus(fila.cantidad),
      new Decimal(0),
    );
    expect(suma.toFixed(4)).toBe("157864.0000");
  });
});

const suite = databaseUrl ? describe : describe.skip;

suite("Paridad de la API con REPORTE MERMA .PISO PACKING (2)", () => {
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

  it("GET /meta expone el rango completo, semanas con datos y vistas", async () => {
    const { data } = await get("/api/v1/meta");

    expect(data.rango).toEqual(fixture.rango);
    expect(data.totales).toEqual(fixture.totales);
    expect(data.semanas).toContain("2026-11-30");
    expect(data.semanas).toContain("2026-05-04");
    expect(data.semanas).toContain("2026-12-14");
    for (const inicio of data.semanas as string[]) {
      expect(new Date(`${inicio}T00:00:00Z`).getUTCDay()).toBe(1);
    }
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
        hasta: "2026-12-19",
      },
    ]);
  });

  it("GET /series/semanal conserva la campaña cerrada al 11/11 como vista histórica", async () => {
    const campania = await get(
      "/api/v1/series/semanal?desde=2026-05-08&hasta=2026-11-11",
    );
    const completo = await get("/api/v1/series/semanal?desde=2026-05-08&hasta=2026-12-19");

    expect(campania.data.at(-1)).toMatchObject({
      semana_iso: 46,
      inicio: "2026-11-09",
      es_parcial: true,
    });
    expect(completo.data.length).toBeGreaterThan(campania.data.length);
    expect(completo.data.at(-1)).toMatchObject({ semana_iso: 51, inicio: "2026-12-14" });
  });

  it("GET /resumen-semanal semana 49 coincide con el fixture y con el detalle diario", async () => {
    const body = await get(`/api/v1/resumen-semanal?${SEMANA49}`);

    expect(body.data).toEqual(fixture.semana49.filas);
    expect(body.total).toEqual(fixture.semana49.total);
    expect(body.total).toEqual({ eventos: 87, cantidad: "157864.0000" });

    const registros = await get(
      `/api/v1/registros?${SEMANA49}&per_page=500`,
    );
    expect(registros.page.total).toBe(87);
    expect(registros.data).toHaveLength(87);
    expect(registros.data.every((fila: { semana_iso: number }) => fila.semana_iso === 49)).toBe(
      true,
    );
  });

  it("GET /resumen-semanal ignora filtros globales que ocultarían eventos", async () => {
    const base = await get(`/api/v1/resumen-semanal?${SEMANA49}`);
    const filtrado = await get(
      `/api/v1/resumen-semanal?${SEMANA49}&gestion=${encodeURIComponent("Controlable")}`,
    );

    expect(filtrado.total.eventos).toBeLessThan(base.total.eventos);
    expect(base.total).toEqual({ eventos: 87, cantidad: "157864.0000" });
  });

  it("GET /registros permite recorrer los 2147 registros sin truncar la paginación", async () => {
    const ids = new Set<number>();
    let total = 0;
    let pages = 0;
    let page = 1;

    do {
      const body = await get(`/api/v1/registros?${COMPLETO}&per_page=500&page=${page}`);
      total = body.page.total;
      pages = body.page.pages;
      expect(body.page.per_page).toBe(500);
      for (const fila of body.data as { id: number }[]) ids.add(fila.id);
      page++;
    } while (page <= pages);

    expect(total).toBe(2147);
    expect(pages).toBe(5);
    expect(ids.size).toBe(2147);
  });

  it("la exportación completa de 2147 filas no se marca como truncada", async () => {
    const csv = await app.inject({
      method: "GET",
      url: `/api/v1/registros.csv?${COMPLETO}`,
    });

    expect(csv.statusCode).toBe(200);
    expect(csv.headers["x-csv-truncado"]).toBe("false");
    expect(csv.body.split("\r\n").filter(Boolean)).toHaveLength(2148);
  });

  it.skipIf(!hayLibro)(
    "el Excel real concilia estructura, fórmulas, duplicados, totales y semana 49",
    async () => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(libro);
      expect(wb.worksheets.map((hoja) => hoja.name)).toEqual([
        "DATOS",
        "CATALAGO DE MOTIVOS",
        "RESUMEN A SEMANA",
        "REJISTRO DIARIO",
      ]);

      const datos = wb.getWorksheet("DATOS")!;
      const catalogo = wb.getWorksheet("CATALAGO DE MOTIVOS")!;
      const registro = wb.getWorksheet("REJISTRO DIARIO")!;
      const resumen = wb.getWorksheet("RESUMEN A SEMANA")!;

      expect(String(datos.getCell("A1").value)).toBe("CODIGO FRUSYS");
      expect(String(catalogo.getCell("A4").value)).toBe("MOTIVO");
      expect(String(registro.getCell("D3").value)).toBe("FECHA");
      expect(String(registro.getCell("J3").value)).toBe("CANTIDAD");

      let materiales = 0;
      for (let fila = 2; fila <= 113; fila++) {
        if (valorExcel(datos.getRow(fila).getCell(1).value) !== null) materiales++;
      }
      expect(materiales).toBe(112);
      expect(String(datos.getRow(114).getCell(2).value)).toContain("TOTAL GENERAL");

      let motivos = 0;
      for (let fila = 5; fila <= 19; fila++) {
        if (catalogo.getRow(fila).getCell(1).value) motivos++;
      }
      expect(motivos).toBe(15);

      let filas = 0;
      let cantidadTotal = new Decimal(0);
      let costoTotal = new Decimal(0);
      const resultadosFormula: number[] = [];
      const codigos = new Set<number>();
      const semana49Diaria = new Map<number, { eventos: number; cantidad: Decimal }>();
      const codigosSinCostoCache = new Set<number>();
      let costosSinResultado = 0;
      let minimo = "9999-12-31";
      let maximo = "0000-01-01";

      for (let indice = 4; indice <= 2151; indice++) {
        const fila = registro.getRow(indice);
        const fecha = fechaExcel(fila.getCell(4).value);
        if (!fecha) continue;

        const codigo = valorExcel(fila.getCell(5).value);
        if (codigo === null) continue;
        const celdaCantidad = fila.getCell(10).value;
        if (
          celdaCantidad &&
          typeof celdaCantidad === "object" &&
          ("formula" in celdaCantidad || "sharedFormula" in celdaCantidad)
        ) {
          const resultado = valorExcel(celdaCantidad);
          expect(resultado).not.toBeNull();
          resultadosFormula.push(resultado as number);
        }
        const cantidad = valorExcel(celdaCantidad);
        const celdaCosto = fila.getCell(15).value;
        const costo = valorExcel(celdaCosto);
        expect(cantidad).not.toBeNull();

        // ExcelJS no adjunta el resultado cacheado de algunas fórmulas
        // compartidas cuyo resultado es 0 (materiales NATURIPE sin precio).
        if (costo === null) {
          expect(celdaCosto).toMatchObject({ sharedFormula: expect.any(String) });
          expect(valorExcel(fila.getCell(14).value) ?? 0).toBe(0);
          costosSinResultado++;
          codigosSinCostoCache.add(codigo);
        }

        filas++;
        codigos.add(codigo);
        cantidadTotal = cantidadTotal.plus(cantidad as number);
        costoTotal = costoTotal.plus(costo ?? 0);
        if (fecha < minimo) minimo = fecha;
        if (fecha > maximo) maximo = fecha;

        if (fecha >= "2026-11-30" && fecha <= "2026-12-06") {
          const actual = semana49Diaria.get(codigo) ?? {
            eventos: 0,
            cantidad: new Decimal(0),
          };
          actual.eventos++;
          actual.cantidad = actual.cantidad.plus(cantidad as number);
          semana49Diaria.set(codigo, actual);
        }
      }

      expect(filas).toBe(2147);
      expect(new Set(codigos).size).toBe(89);
      expect(minimo).toBe("2026-05-08");
      expect(maximo).toBe("2026-12-19");
      expect(resultadosFormula).toHaveLength(fixture.control.filas_formula);
      expect(resultadosFormula).toEqual([
        6600, 8162, 4000, 534, 1440, 984, 984, 984, 104, 624,
      ]);
      expect(cantidadTotal.toFixed(6)).toBe(fixture.control.excel_cantidad);
      expect(costoTotal.toFixed(4)).toBe(fixture.control.costo);
      expect(costosSinResultado).toBe(6);
      expect([...codigosSinCostoCache].sort((a, b) => a - b)).toEqual([
        24030042, 24030043, 28100057, 28100058,
      ]);
      expect(String(registro.getCell("F2151").value)).toContain("TOTAL GENERAL");

      expect(valorExcel(resumen.getCell("B1").value)).toBe(49);
      expect(String(resumen.getCell("A49").value)).toBe("Total general");
      expect(valorExcel(resumen.getCell("C49").value)).toBe(157864);

      const resumenExcel = new Map<
        number,
        { descripcion: string; cantidad: Decimal }
      >();
      for (let fila = 4; fila <= 48; fila++) {
        const codigo = valorExcel(resumen.getRow(fila).getCell(1).value);
        if (codigo === null) continue;
        resumenExcel.set(codigo, {
          descripcion: normalizar(resumen.getRow(fila).getCell(2).value),
          cantidad: new Decimal(valorExcel(resumen.getRow(fila).getCell(3).value) ?? 0),
        });
      }

      expect(resumenExcel.size).toBe(45);
      expect(semana49Diaria.size).toBe(45);
      expect(
        [...semana49Diaria.values()].reduce((acc, fila) => acc + fila.eventos, 0),
      ).toBe(87);

      const api = await get(`/api/v1/resumen-semanal?${SEMANA49}`);
      const apiPorCodigo = new Map(
        (api.data as FilaResumen[]).map((fila) => [fila.codigo, fila]),
      );
      expect(apiPorCodigo.size).toBe(45);

      for (const [codigo, delResumen] of resumenExcel) {
        const delDia = semana49Diaria.get(codigo);
        expect(delDia).toBeDefined();
        expect(delDia!.cantidad.toFixed(4)).toBe(delResumen.cantidad.toFixed(4));

        const deApi = apiPorCodigo.get(codigo);
        expect(deApi).toBeDefined();
        expect(deApi!.cantidad).toBe(delResumen.cantidad.toFixed(4));
        expect(deApi!.eventos).toBe(delDia!.eventos);
        expect(normalizar(deApi!.descripcion)).toBe(delResumen.descripcion);
      }
      expect(api.total).toEqual({ eventos: 87, cantidad: "157864.0000" });
    },
  );
});
