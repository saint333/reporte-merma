import ExcelJS, { type CellValue } from "exceljs";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.js";

const databaseUrl = process.env.PARITY_DATABASE_URL;
const libro = fileURLToPath(
  new URL(
    "../../../REPORTE_MERMA_DIARIA_GERENCIAL_V7_DARK (1) (6).xlsx",
    import.meta.url,
  ),
);
const hayLibro = existsSync(libro);

function numeroExcel(valor: CellValue): number | null {
  if (typeof valor === "number") return valor;
  if (valor && typeof valor === "object" && "result" in valor) {
    return typeof valor.result === "number" ? valor.result : null;
  }
  return null;
}

function unidadPallet(
  divisor: Map<number, number>,
  codigo: number,
  cantidad: number,
): number {
  const unidades = divisor.get(codigo);
  return unidades ? cantidad / unidades : 0;
}
const suite = databaseUrl ? describe : describe.skip;

suite("Paridad de la API con el reporte real", () => {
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

  it("GET /meta coincide con el rango y los totales del libro", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/meta" });
    expect(res.statusCode).toBe(200);

    const { data } = res.json();
    expect(data.rango).toEqual({
      min: "2026-05-08",
      max: "2026-11-23",
      dias: 200,
    });
    expect(data.meses).toEqual([
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(data.totales).toEqual({
      registros: 1795,
      materiales: 108,
      motivos: 13,
    });
    expect(data.vistas).toContainEqual({
      id: "todo",
      nombre: "Todo el registro",
      desde: "2026-05-08",
      hasta: "2026-11-23",
    });
  });

  it("GET /kpis reproduce la ventana de la campaña (08/05–11/11)", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const { data, meta } = res.json();
    expect(data).toEqual({
      merma_total: "17999.6033",
      eventos: 1618,
      ticket_promedio: "11.1246",
      merma_controlable: "11232.0822",
      controlable_pct: 0.624,
      pallets_equiv: "14.898022",
      skus_con_merma: 79,
      skus_total: 108,
      semana_pico: { semana_iso: 40, costo: "5579.3052" },
      variacion_ultima_semana: -0.1478,
    });
    expect(meta.filas_base).toBe(1795);
    expect(meta.filtros.desde).toBe("2026-05-08");
    expect(meta.filtros.hasta).toBe("2026-11-11");
  });

  it("GET /kpis devuelve el total completo del libro", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-05-08&hasta=2026-11-23",
    });
    expect(res.statusCode).toBe(200);

    const { data } = res.json();
    expect(data.merma_total).toBe("20383.7525");
    expect(data.eventos).toBe(1795);
    expect(data.skus_total).toBe(108);
  });

  it("GET /kpis filtra por gestión controlable sin alterar el total", async () => {
    const todos = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11",
    });
    const controlable = await app.inject({
      method: "GET",
      url: `/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11&gestion=${encodeURIComponent("Controlable")}`,
    });

    expect(controlable.statusCode).toBe(200);
    const total = controlable.json().data;
    expect(total.merma_total).toBe(todos.json().data.merma_controlable);
    expect(total.controlable_pct).toBe(1);
  });

  it("GET /series/mensual reproduce los meses del libro", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/series/mensual?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.data).toHaveLength(7);
    expect(body.data[0]).toEqual({
      mes: "2026-05",
      eventos: 84,
      costo: "162.3657",
      participacion: "0.0090",
    });
    expect(body.data[4]).toEqual({
      mes: "2026-09",
      eventos: 320,
      costo: "9108.9505",
      participacion: "0.5061",
    });
    expect(body.meta.total).toEqual({ eventos: 1618, costo: "17999.6033" });
  });

  it("GET /series/semanal reproduce la serie ISO y el pico", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/series/semanal?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.data).toHaveLength(28);
    expect(body.data[0]).toMatchObject({
      semana_iso: 19,
      inicio: "2026-05-04",
      eventos: 1,
      costo: "0.2904",
      es_atipica: false,
      es_parcial: true,
      dias_en_rango: 3,
    });
    expect(body.data[27]).toMatchObject({
      semana_iso: 46,
      inicio: "2026-11-09",
      eventos: 57,
      costo: "488.2063",
      wow_pct: -0.1478,
      es_parcial: true,
      dias_en_rango: 3,
    });

    const pico = body.data.find(
      (fila: { semana_iso: number }) => fila.semana_iso === 40,
    );
    expect(pico).toMatchObject({
      costo: "5579.3052",
      eventos: 79,
      es_atipica: true,
    });
    expect(body.resumen).toEqual({
      semanas: 28,
      promedio: "666.1047",
      promedio_ajustado: "367.7497",
      umbral: "3000.00",
    });
  });

  it("GET /cortes/* reproduce los rankings del dashboard", async () => {
    const motivos = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/motivos?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(motivos.statusCode).toBe(200);
    expect(motivos.json().data).toHaveLength(13);
    expect(motivos.json().data[0]).toMatchObject({
      clave: "CONTRAMUESTRA",
      gestion: "Estándar Técnico",
      eventos: 37,
      costo: "3594.0076",
      participacion: "0.1997",
      orden: 1,
    });
    expect(motivos.json().total).toEqual({
      eventos: 1618,
      costo: "17999.6033",
    });

    const familias = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/familias?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(familias.json().data).toHaveLength(8);
    expect(familias.json().data[0]).toMatchObject({
      clave: "ETIQUETAS",
      eventos: 732,
      costo: "5635.0527",
      pallets_equiv: "0.687946",
      participacion: "0.3131",
      orden: 1,
    });

    const programas = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/programas?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(programas.json().data).toHaveLength(5);
    expect(programas.json().data[0]).toMatchObject({
      clave: "GENÉRICO",
      costo: "14007.7370",
      participacion: "0.7782",
    });

    const gestion = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/gestion?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(gestion.json().data[0]).toMatchObject({
      clave: "Controlable",
      eventos: 1418,
      costo: "11232.0822",
      participacion: "0.6240",
    });
    expect(gestion.json().data[2]).toMatchObject({
      clave: "Por Auditar",
      eventos: 7,
      costo: "1118.1265",
    });
  });

  it("GET /pareto reproduce 14 clase A y el top 15", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/pareto?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.data).toHaveLength(15);
    expect(body.data[0]).toMatchObject({
      rank: 1,
      codigo: 13060001,
      eventos: 6,
      cantidad: "13875.0000",
      costo: "3885.0000",
      participacion: "0.215838",
      acumulado: "0.215838",
      clase_abc: "A (Crítico)",
      prioridad: "CRÍTICO (A)",
    });
    expect(body.data[14]).toMatchObject({
      rank: 15,
      codigo: 31070001,
      costo: "319.5779",
      acumulado: "0.810935",
      clase_abc: "B (Moderado)",
      prioridad: "ALTO IMPACTO",
    });
    expect(body.resumen).toEqual({
      skus: 79,
      clase_a: 14,
      clase_b: 24,
      clase_c: 41,
      costo_top: "14596.5068",
      participacion_top: "0.810935",
      costo_clase_a: "14276.9289",
      participacion_clase_a: "0.793180",
    });
  });

  it("GET /proyeccion reproduce los escenarios A/B/C", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/proyeccion?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const { parametros, escenarios } = res.json().data;
    expect(parametros).toEqual({
      acumulado: "17999.6033",
      semanas_observadas: 28,
      promedio_global: "666.1047",
      promedio_ajustado: "367.7497",
      semanas_excluidas: [39, 40],
      semanas_parciales: [19, 46],
      semanas_restantes: 6,
      meta_reduccion: 0.25,
      proporcion_controlable: "0.6240",
    });
    expect(escenarios).toEqual([
      {
        id: "tendencial",
        nombre: "A. Tendencial histórico",
        tasa: "666.1047",
        proyeccion_6s: "3996.6283",
        cierre: "21996.2316",
        ahorro: "0.0000",
      },
      {
        id: "base",
        nombre: "B. Base operativo",
        tasa: "367.7497",
        proyeccion_6s: "2206.4981",
        cierre: "20206.1014",
        ahorro: "1790.1302",
      },
      {
        id: "meta",
        nombre: "C. Meta optimizada",
        tasa: "310.3807",
        proyeccion_6s: "1862.2844",
        cierre: "19861.8877",
        ahorro: "2134.3439",
      },
    ]);

    const conFiltro = await app.inject({
      method: "GET",
      url: `/api/v1/proyeccion?desde=2026-05-08&hasta=2026-11-11&programa=${encodeURIComponent(
        "GENÉRICO",
      )}`,
    });
    expect(conFiltro.statusCode).toBe(200);
    const filtrado = conFiltro.json();
    expect(filtrado.meta.alcance).toBe("filtrado");
    expect(filtrado.data).not.toEqual(res.json().data);

    const kpisFiltrados = await app.inject({
      method: "GET",
      url: `/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11&programa=${encodeURIComponent(
        "GENÉRICO",
      )}`,
    });
    expect(filtrado.data.parametros.acumulado).toBe(
      kpisFiltrados.json().data.merma_total,
    );
  });

  it("GET /registros pagina, filtra y exporta CSV", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.page).toEqual({
      page: 1,
      per_page: 50,
      total: 1618,
      pages: 33,
    });
    expect(body.data[0].id).toBeGreaterThan(0);
    expect(body.data[0]).toMatchObject({
      fecha: "2026-11-11",
      semana_iso: 46,
      mes: "2026-11",
      motivo: "APILADO",
      gestion: "Controlable",
      costo_total: "58.8703",
      es_duplicado: false,
    });

    const sinClasificar = await app.inject({
      method: "GET",
      url: `/api/v1/registros?desde=2026-05-08&hasta=2026-11-11&motivo=${encodeURIComponent(
        "SIN CLASIFICAR",
      )}`,
    });
    expect(sinClasificar.json().page.total).toBe(7);

    const sku = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-05-08&hasta=2026-11-11&codigo=13060001",
    });
    expect(sku.json().page.total).toBe(6);

    const busqueda = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-05-08&hasta=2026-11-11&q=ATMOSFERA",
    });
    expect(busqueda.json().page.total).toBe(6);

    const csv = await app.inject({
      method: "GET",
      url: "/api/v1/registros.csv?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body.charCodeAt(0)).toBe(0xfeff);
    expect(csv.body.split("\r\n").filter(Boolean)).toHaveLength(1619);
  });

  it("GET /alertas reproduce las cinco alertas del archivo", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/alertas?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(res.statusCode).toBe(200);

    const { data } = res.json();
    expect(data.map((alerta: { id: string }) => alerta.id)).toEqual([
      "por-auditar",
      "duplicados",
      "motivo-alias",
      "pico-semanal",
      "concentracion-sku",
    ]);
    expect(data[0]).toMatchObject({
      valor: "1118.1265",
      formato: "moneda",
      eventos: 7,
      titulo: "7 registros por auditar ($1,118.13)",
      accion: {
        texto: "Ver registros",
        filtro: "/registros?gestion=Por%20Auditar",
      },
    });
    expect(data[1]).toMatchObject({ valor: "24.3581", eventos: 4 });
    expect(data[2]).toMatchObject({
      titulo: "Motivo normalizado por alias: MALA IMPRESIÓN",
      valor: "39.3084",
      eventos: 3,
    });
    expect(data[3]).toMatchObject({
      valor: "5579.3052",
      eventos: 79,
      severidad: "alta",
    });
    expect(data[4]).toMatchObject({ valor: "3885.0000", eventos: 6 });

    const vacio = await app.inject({
      method: "GET",
      url: "/api/v1/alertas?desde=2025-01-01&hasta=2025-01-31",
    });
    expect(vacio.json().data.map((alerta: { id: string }) => alerta.id)).toEqual([
      "sin-datos",
    ]);
  });

  it("un filtro global cambia KPI, corte y registros de forma consistente", async () => {
    const query = "desde=2026-05-08&hasta=2026-11-11&familia=ETIQUETAS";

    const kpis = await app.inject({ method: "GET", url: `/api/v1/kpis?${query}` });
    const familia = await app.inject({
      method: "GET",
      url: `/api/v1/cortes/familias?${query}`,
    });
    const registros = await app.inject({
      method: "GET",
      url: `/api/v1/registros?${query}&per_page=1`,
    });

    expect(kpis.statusCode).toBe(200);
    expect(familia.statusCode).toBe(200);
    expect(registros.statusCode).toBe(200);

    const filtrada = familia.json().data.find(
      (fila: { clave: string }) => fila.clave === "ETIQUETAS",
    );
    expect(filtrada).toMatchObject({ eventos: 732, costo: "5635.0527" });
    expect(kpis.json().data).toMatchObject({
      eventos: 732,
      merma_total: "5635.0527",
    });
    expect(registros.json().page.total).toBe(732);

    const total = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(total.json().data.eventos).toBe(1618);
    expect(total.json().data.eventos).toBeGreaterThan(kpis.json().data.eventos);
  });

  it("materiales suma el mismo costo que el KPI bajo un filtro de familia", async () => {
    const query = "desde=2026-05-08&hasta=2026-11-11&familia=ETIQUETAS";
    const materiales = await app.inject({
      method: "GET",
      url: `/api/v1/materiales?${query}`,
    });
    expect(materiales.statusCode).toBe(200);

    const body = materiales.json();
    const filas = body.data as {
      codigo: number;
      familia: string;
      costo: string;
      eventos: number;
    }[];
    expect(filas).toHaveLength(41);
    expect(filas.every((fila) => fila.familia === "ETIQUETAS")).toBe(true);
    expect(filas[0]).toMatchObject({
      codigo: 28100006,
      costo: "939.7190",
      eventos: 26,
    });
    expect(body.total).toEqual({ eventos: 732, costo: "5635.0527" });

    const kpis = await app.inject({ method: "GET", url: `/api/v1/kpis?${query}` });
    expect(body.total.costo).toBe(kpis.json().data.merma_total);
    expect(body.total.eventos).toBe(kpis.json().data.eventos);
  });

  it("el corte por área responsable reparte el mismo costo del corte total", async () => {
    const areas = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/areas?desde=2026-05-08&hasta=2026-11-11",
    });
    expect(areas.statusCode).toBe(200);

    const filas = areas.json().data as { clave: string; costo: string }[];
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.some((fila) => fila.clave === "Packing / Estiba")).toBe(true);
    expect(areas.json().total).toEqual({
      eventos: 1618,
      costo: "17999.6033",
    });
  });

  it.skipIf(!hayLibro)(
    "los pallets equivalentes concilian con la columna K del libro",
    async () => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(libro);
      const registro = wb.getWorksheet("REGISTRO_MERMAS");
      const maestro = wb.getWorksheet("MAESTRO_MATERIALES");
      expect(registro && maestro).toBeTruthy();

      const divisor = new Map<number, number>();
      maestro!.eachRow((fila, indice) => {
        if (indice < 5 || indice > 112) return;
        const codigo = numeroExcel(fila.getCell(1).value);
        const unidades = numeroExcel(fila.getCell(8).value);
        if (codigo !== null && unidades !== null) divisor.set(codigo, unidades);
      });

      let palletsExcel = 0;
      let palletsExcel1622 = 0;
      let palletsCalculados = 0;
      const porSkuExcel = new Map<number, number>();

      for (let indice = 5; indice <= 1799; indice++) {
        const fila = registro!.getRow(indice);
        if (!fila.getCell(4).value) continue;

        const codigo = numeroExcel(fila.getCell(5).value);
        if (codigo === null) continue;
        const cantidad = numeroExcel(fila.getCell(10).value) ?? 0;
        const pallets = numeroExcel(fila.getCell(11).value) ?? 0;
        const calculado = unidadPallet(divisor, codigo, cantidad);

        palletsExcel += pallets;
        palletsCalculados += calculado;
        if (indice <= 1622) palletsExcel1622 += pallets;
        porSkuExcel.set(codigo, (porSkuExcel.get(codigo) ?? 0) + calculado);
      }

      // El rango que usan las fórmulas del dashboard (filas 5:1622) coincide al
      // sexto decimal con el KPI de la campaña.
      expect(palletsExcel1622.toFixed(6)).toBe("14.898022");
      const campana = await app.inject({
        method: "GET",
        url: "/api/v1/kpis?desde=2026-05-08&hasta=2026-11-11",
      });
      expect(campana.json().data.pallets_equiv).toBe("14.898022");

      // La última fila del libro (K1799) divide por el material de la fila
      // anterior, así que su columna K queda 0.002906 por debajo del libro.
      const formulaUltima = registro!.getCell("K1799").value as
        | { formula?: string }
        | null;
      expect(formulaUltima?.formula).toContain("E1798");
      expect(palletsExcel.toFixed(6)).toBe("17.300395");
      expect(palletsCalculados.toFixed(6)).toBe("17.303301");

      const completo = await app.inject({
        method: "GET",
        url: "/api/v1/kpis?desde=2026-05-08&hasta=2026-11-23",
      });
      expect(completo.json().data.pallets_equiv).toBe("17.303301");
      expect(
        Number(completo.json().data.pallets_equiv) - palletsExcel,
      ).toBeCloseTo(0.002906, 6);

      // Mismo divisor y mismas cantidades material por material.
      const { rows } = await pool.query<{ codigo: string; pallets: string }>(
        `select f.codigo_material::text as codigo,
                sum(f.cantidad / m.unidades_por_pallet)::text as pallets
           from merma.fact_merma f
           join merma.dim_material m on m.codigo = f.codigo_material
          group by 1`,
      );
      expect(rows).toHaveLength(porSkuExcel.size);
      for (const fila of rows) {
        const delLibro = porSkuExcel.get(Number(fila.codigo));
        expect(delLibro).toBeDefined();
        expect(Math.abs(delLibro! - Number(fila.pallets))).toBeLessThan(1e-9);
      }
    },
  );

  it("el reporte Excel coincide con los KPIs bajo un filtro de familia", async () => {
    const query = "desde=2026-05-08&hasta=2026-11-11&familia=ETIQUETAS";
    const [kpis, pareto, reporte] = await Promise.all([
      app.inject({ method: "GET", url: `/api/v1/kpis?${query}` }),
      app.inject({ method: "GET", url: `/api/v1/pareto?${query}` }),
      app.inject({ method: "GET", url: `/api/v1/reportes.xlsx?${query}` }),
    ]);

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
      Number(kpis.json().data.merma_total),
      4,
    );
    expect(resumen.get("Eventos")).toBe(732);
    expect(resumen.get("Materiales con merma")).toBe(41);

    const materiales = datos.getWorksheet("Materiales");
    expect(materiales?.rowCount).toBe(43);
    expect(materiales?.getRow(2).getCell(1).value).toBe(28100006);
    expect(materiales?.getRow(43).getCell(2).value).toBe("TOTAL");
    expect(materiales?.getRow(43).getCell(8).value).toBeCloseTo(5635.0527, 4);

    const criticos = datos.getWorksheet("Criticos");
    expect(criticos?.getRow(2).getCell(2).value).toBe(28100006);
    expect(criticos?.getRow(2).getCell(7).value).toBeCloseTo(939.719, 3);
    const claseA = pareto.json().resumen.clase_a as number;
    expect(criticos?.rowCount).toBe(claseA + 1);

    const familias = datos.getWorksheet("Familias");
    expect(familias?.rowCount).toBe(3);
    expect(familias?.getRow(2).getCell(1).value).toBe("ETIQUETAS");
    expect(familias?.getRow(2).getCell(3).value).toBeCloseTo(5635.0527, 4);
    expect(familias?.getRow(2).getCell(5).value).toBeCloseTo(
      Number(kpis.json().data.pallets_equiv),
      6,
    );

    const gestion = datos.getWorksheet("Gestionabilidad");
    expect(gestion?.getRow(gestion.rowCount).getCell(3).value).toBeCloseTo(
      5635.0527,
      4,
    );

    const proyeccion = datos.getWorksheet("Proyeccion");
    expect(proyeccion?.rowCount).toBeGreaterThan(0);
    expect(datos.worksheets).toHaveLength(10);
  });
});
