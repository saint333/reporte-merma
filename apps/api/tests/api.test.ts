import ExcelJS, { type CellValue } from "exceljs";
import type { FastifyInstance } from "fastify";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { emitirToken, hashPassword } from "../src/http/sesion.js";

import { buildApp } from "../src/app.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const nombreBase = databaseUrl
  ? new URL(databaseUrl).pathname.replace(/^\//, "")
  : "";
const suite =
  databaseUrl && nombreBase.includes("test") ? describe : describe.skip;

suite("API contra Postgres de prueba", () => {
  let pool: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl as string, max: 2 });

    await pool.query(
      "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
    );

    await pool.query(`
      insert into merma.dim_material
        (codigo, descripcion, um, valor_unitario, grupo_material, programa, unidades_por_pallet)
      values
        (90000001, 'BOLSA TEST', 'UNI', 1, 'BOLSAS', 'GENÉRICO', 1000),
        (90000002, 'CLAMSHELL TEST', 'UNI', 1, 'CLAMSHELL', 'UNIFRUTTI', 500)
    `);

    const carga = await pool.query<{ id: number }>(`
      insert into merma.carga
        (archivo, hash_archivo, filas_leidas, filas_insertadas, desde, hasta, estado)
      values ('api-test.xlsx', 'hash-api-test', 4, 4, '2026-09-01', '2026-09-22', 'completada')
      returning id
    `);
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se pudo crear la carga de prueba");

    await pool.query(
      `insert into merma.fact_merma
         (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
          motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
       values
         ($1, '2026-09-01', 36, '2026-09', 90000001, 100, 'ROTURA DE EMBALAJES', 1, 100, 1, 'h1'),
         ($1, '2026-09-08', 37, '2026-09', 90000001,  50, 'CONTRAMUESTRA',       1,  50, 2, 'h2'),
         ($1, '2026-09-15', 38, '2026-09', 90000002,  20, 'ROTURA DE EMBALAJES', 1,  20, 3, 'h3'),
         ($1, '2026-09-22', 39, '2026-09', 90000002,  30, 'ROTURA DE EMBALAJES', 1,  30, 4, 'h4')`,
      [cargaId],
    );

    app = await buildApp({
      pool,
      corsOrigins: ["http://localhost:5173"],
      logger: false,
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (pool) {
      await pool.query(
        "truncate merma.fact_merma, merma.carga, merma.dim_material restart identity cascade",
      );
      await pool.end();
    }
  });

  it("GET /salud responde 200 y reporta la última carga", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/salud",
      headers: { "x-request-id": "prueba-123" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-request-id"]).toBe("prueba-123");
    expect(res.headers["x-robots-tag"]).toBe("noindex");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.json()).toMatchObject({
      estado: "ok",
      db: "ok",
      version: "0.1.0",
      carga_requiere_token: false,
    });
    expect(res.json().ultima_carga).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/,
    );
  });

  it("GET /meta devuelve rango, catálogos, vistas y totales", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/meta" });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.data.rango).toEqual({
      min: "2026-09-01",
      max: "2026-09-22",
      dias: 22,
    });
    expect(body.data.semanas).toEqual([
      "2026-08-31",
      "2026-09-07",
      "2026-09-14",
      "2026-09-21",
    ]);
    expect(body.data.meses).toEqual(["2026-09"]);
    expect(body.data.programas).toEqual(["GENÉRICO", "UNIFRUTTI"]);
    expect(body.data.familias).toEqual(["BOLSAS", "CLAMSHELL"]);
    expect(body.data.gestiones).toEqual([
      "Controlable",
      "Estándar Técnico",
      "Por Auditar",
      "Recuperable Proveedor",
    ]);
    expect(body.data.totales).toEqual({
      registros: 4,
      materiales: 2,
      motivos: 13,
    });
    expect(body.data.vistas.map((vista: { id: string }) => vista.id)).toEqual([
      "campania-28s",
      "todo",
    ]);
    expect(body.data.vistas).toContainEqual({
      id: "campania-28s",
      nombre: "Campaña cerrada al 11/11 (no incluye datos posteriores)",
      desde: "2026-05-08",
      hasta: "2026-11-11",
    });
    expect(body.data.ultima_carga.archivo).toBe("api-test.xlsx");
    expect(typeof body.data.ultima_carga.id).toBe("number");
    expect(body.meta.moneda).toBe("USD");
  });

  it("GET /kpis calcula los indicadores del periodo", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=60");
    const body = res.json();

    expect(body.data).toEqual({
      merma_total: "200.0000",
      eventos: 4,
      ticket_promedio: "50.0000",
      merma_controlable: "150.0000",
      controlable_pct: 0.75,
      pallets_equiv: "0.250000",
      skus_con_merma: 2,
      skus_total: 2,
      semana_pico: { semana_iso: 36, costo: "100.0000" },
      variacion_ultima_semana: 0.5,
    });
    expect(body.meta.filas_base).toBe(4);
    expect(body.meta.filtros).toEqual({
      desde: "2026-09-01",
      hasta: "2026-09-30",
      mes: null,
      programa: null,
      familia: null,
      gestion: null,
    });
  });

  it("GET /kpis respeta familia, gestión, programa y mes", async () => {
    const familia = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&familia=CLAMSHELL",
    });
    expect(familia.statusCode).toBe(200);
    expect(familia.json().data).toMatchObject({
      merma_total: "50.0000",
      eventos: 2,
      controlable_pct: 1,
      pallets_equiv: "0.100000",
      skus_con_merma: 1,
      semana_pico: { semana_iso: 39, costo: "30.0000" },
    });

    const gestion = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&gestion=Controlable",
    });
    expect(gestion.statusCode).toBe(200);
    expect(gestion.json().data).toMatchObject({
      merma_total: "150.0000",
      eventos: 3,
      merma_controlable: "150.0000",
      controlable_pct: 1,
      pallets_equiv: "0.200000",
    });

    const programa = await app.inject({
      method: "GET",
      url: `/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&programa=${encodeURIComponent("GENÉRICO")}`,
    });
    expect(programa.statusCode).toBe(200);
    expect(programa.json().data).toMatchObject({
      merma_total: "150.0000",
      eventos: 2,
      merma_controlable: "100.0000",
      controlable_pct: 0.6667,
      variacion_ultima_semana: -0.5,
    });

    const mes = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&mes=2026-09",
    });
    expect(mes.statusCode).toBe(200);
    expect(mes.json().data.merma_total).toBe("200.0000");

    const varios = await app.inject({
      method: "GET",
      url: `/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&gestion=${encodeURIComponent(
        "Controlable,Estándar Técnico",
      )}`,
    });
    expect(varios.statusCode).toBe(200);
    expect(varios.json().data.merma_total).toBe("200.0000");
  });

  it("GET /kpis responde 200 con ceros si el rango no tiene datos", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2026-01-01&hasta=2026-01-31",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({
      merma_total: "0.0000",
      eventos: 0,
      ticket_promedio: "0.0000",
      merma_controlable: "0.0000",
      controlable_pct: 0,
      pallets_equiv: "0.000000",
      skus_con_merma: 0,
      skus_total: 2,
      semana_pico: null,
      variacion_ultima_semana: null,
    });

    const futuro = await app.inject({
      method: "GET",
      url: "/api/v1/kpis?desde=2030-01-01&hasta=2030-01-31",
    });
    expect(futuro.statusCode).toBe(200);
    expect(futuro.json().data).toMatchObject({
      merma_total: "0.0000",
      eventos: 0,
      semana_pico: null,
    });
  });

  it("GET /kpis rechaza filtros inválidos con 422", async () => {
    const urls = [
      "/api/v1/kpis?desde=2026-09-01",
      "/api/v1/kpis?desde=2026-09-30&hasta=2026-09-01",
      "/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&mes=2026-13",
      "/api/v1/kpis?desde=2026-02-31&hasta=2026-09-30",
      "/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&programa=NO%20EXISTE",
      `/api/v1/kpis?desde=2026-09-01&hasta=2026-09-30&program=${encodeURIComponent("GENÉRICO")}`,
    ];

    for (const url of urls) {
      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode, url).toBe(422);
      expect(res.json().error.codigo).toBe("FILTRO_INVALIDO");
    }
  });

  it("aplica CORS solo a los orígenes permitidos", async () => {
    const permitido = await app.inject({
      method: "GET",
      url: "/api/v1/salud",
      headers: { origin: "http://localhost:5173" },
    });
    expect(permitido.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );

    const denegado = await app.inject({
      method: "GET",
      url: "/api/v1/salud",
      headers: { origin: "http://evil.example" },
    });
    expect(denegado.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("responde 404 con el sobre de error", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/nada" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.codigo).toBe("NO_ENCONTRADO");
  });

  it("GET /salud responde 503 si la base no responde", async () => {
    const poolCaido = new Pool({
      connectionString: "postgresql://x:x@127.0.0.1:1/x",
      connectionTimeoutMillis: 500,
      max: 1,
    });
    const appCaida = await buildApp({
      pool: poolCaido,
      corsOrigins: [],
      logger: false,
    });

    const res = await appCaida.inject({
      method: "GET",
      url: "/api/v1/salud",
    });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.codigo).toBe("BASE_NO_DISPONIBLE");

    await appCaida.close();
    await poolCaido.end();
  });

  it("GET /series/mensual agrupa por mes y calcula participación", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/series/mensual?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual([
      {
        mes: "2026-09",
        eventos: 4,
        costo: "200.0000",
        participacion: "1.0000",
      },
    ]);
    expect(res.json().meta.total).toEqual({ eventos: 4, costo: "200.0000" });
  });

  it("GET /series/semanal genera semanas vacías, WoW y resumen", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/series/semanal?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.data).toHaveLength(5);
    expect(body.data[0]).toMatchObject({
      semana_iso: 36,
      inicio: "2026-08-31",
      eventos: 1,
      costo: "100.0000",
      wow_costo: null,
      wow_pct: null,
      es_atipica: false,
      es_parcial: true,
      dias_en_rango: 6,
    });
    expect(body.data[1]).toMatchObject({
      wow_costo: "-50.0000",
      wow_pct: -0.5,
      es_parcial: false,
      dias_en_rango: 7,
    });
    expect(body.data[4]).toMatchObject({
      semana_iso: 40,
      inicio: "2026-09-28",
      eventos: 0,
      costo: "0.0000",
      wow_pct: -1,
      es_atipica: false,
      es_parcial: true,
      dias_en_rango: 3,
    });
    expect(body.resumen).toEqual({
      semanas: 5,
      promedio: "43.3333",
      promedio_ajustado: "43.3333",
      umbral: "3000.00",
    });

    const sinWow = await app.inject({
      method: "GET",
      url: "/api/v1/series/semanal?desde=2026-09-01&hasta=2026-09-30&incluir_wow=false",
    });
    expect(sinWow.json().data[0]).not.toHaveProperty("wow_pct");
  });

  it("WoW compara el mismo tramo cuando la última semana es parcial", async () => {
    const carga = await pool.query<{ id: number }>(
      "select id from merma.carga where archivo = 'api-test.xlsx' order by id desc limit 1",
    );
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se encontró la carga de prueba");

    const hashes = ["h4-parcial-36"];
    try {
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
            motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
         values
           ($1, '2026-09-02', 36, '2026-09', 90000001, 100, 'ROTURA DE EMBALAJES', 1, 100, 103, $2)`,
        [cargaId, hashes[0]],
      );

      const rango = "desde=2026-08-31&hasta=2026-09-08";
      const kpis = await app.inject({
        method: "GET",
        url: `/api/v1/kpis?${rango}`,
      });
      expect(kpis.statusCode).toBe(200);
      expect(kpis.json().data.variacion_ultima_semana).toBe(-0.5);

      const serie = await app.inject({
        method: "GET",
        url: `/api/v1/series/semanal?${rango}`,
      });
      expect(serie.statusCode).toBe(200);
      expect(serie.json().data).toMatchObject([
        {
          semana_iso: 36,
          costo: "200.0000",
          es_parcial: false,
          dias_en_rango: 7,
        },
        {
          semana_iso: 37,
          costo: "50.0000",
          wow_costo: "-50.0000",
          wow_pct: -0.5,
          es_parcial: true,
          dias_en_rango: 2,
        },
      ]);

      const alertas = await app.inject({
        method: "GET",
        url: `/api/v1/alertas?${rango}`,
      });
      expect(alertas.statusCode).toBe(200);
      const variacion = alertas
        .json()
        .data.find((alerta: { id: string }) => alerta.id === "variacion-wow");
      expect(variacion).toMatchObject({
        titulo: "Caída de 50.0% en la última semana",
        detalle:
          "Semana 37 frente a la semana 36, comparando los mismos 2 días de la semana.",
        valor: "-0.5000",
        formato: "porcentaje",
      });
    } finally {
      await pool.query(
        "delete from merma.fact_merma where hash_fila = any($1::text[])",
        [hashes],
      );
    }
  });

  it("GET /resumen-semanal agrupa cantidades por material ordenadas por código", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-09-01&hasta=2026-09-30",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json();
    expect(body.data).toEqual([
      {
        codigo: 90000001,
        descripcion: "BOLSA TEST",
        um: "UNI",
        eventos: 2,
        cantidad: "150.0000",
      },
      {
        codigo: 90000002,
        descripcion: "CLAMSHELL TEST",
        um: "UNI",
        eventos: 2,
        cantidad: "50.0000",
      },
    ]);
    expect(body.total).toEqual({ eventos: 4, cantidad: "200.0000" });

    const semana36 = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-08-31&hasta=2026-09-06",
    });
    expect(semana36.statusCode).toBe(200);
    expect(semana36.json().data).toEqual([
      expect.objectContaining({ codigo: 90000001, cantidad: "100.0000" }),
    ]);
    expect(semana36.json().total).toEqual({ eventos: 1, cantidad: "100.0000" });

    const lunes = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-09-01&hasta=2026-09-30&dias=1",
    });
    expect(lunes.statusCode).toBe(200);
    expect(lunes.json().data).toEqual([]);
    expect(lunes.json().total).toEqual({ eventos: 0, cantidad: "0.0000" });
    expect(lunes.json().meta.filtros.dias).toEqual([1]);

    const martes = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-09-01&hasta=2026-09-30&dias=2",
    });
    expect(martes.statusCode).toBe(200);
    expect(martes.json().total).toEqual({ eventos: 4, cantidad: "200.0000" });
    expect(martes.json().meta.filtros.dias).toEqual([2]);

    const diasInvalidos = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-09-01&hasta=2026-09-30&dias=9",
    });
    expect(diasInvalidos.statusCode).toBe(422);
    expect(diasInvalidos.json().error.codigo).toBe("FILTRO_INVALIDO");

    const futura = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2030-01-07&hasta=2030-01-13",
    });
    expect(futura.statusCode).toBe(200);
    expect(futura.json().data).toEqual([]);
    expect(futura.json().total).toEqual({ eventos: 0, cantidad: "0.0000" });

    const invalido = await app.inject({
      method: "GET",
      url: "/api/v1/resumen-semanal?desde=2026-09-01",
    });
    expect(invalido.statusCode).toBe(422);
  });

  it("GET /cortes/:dimension agrupa y ordena por costo", async () => {
    const motivos = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/motivos?desde=2026-09-01&hasta=2026-09-30",
    });
    expect(motivos.statusCode).toBe(200);
    expect(motivos.json().data).toHaveLength(2);
    expect(motivos.json().data[0]).toMatchObject({
      clave: "ROTURA DE EMBALAJES",
      gestion: "Controlable",
      eventos: 3,
      costo: "150.0000",
      participacion: "0.7500",
      orden: 1,
    });
    expect(motivos.json().total).toEqual({
      eventos: 4,
      costo: "200.0000",
    });

    const familias = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/familias?desde=2026-09-01&hasta=2026-09-30",
    });
    const bolsas = familias
      .json()
      .data.find((fila: { clave: string }) => fila.clave === "BOLSAS");
    const clamshell = familias
      .json()
      .data.find((fila: { clave: string }) => fila.clave === "CLAMSHELL");
    expect(bolsas).toMatchObject({ costo: "150.0000", pallets_equiv: "0.150000" });
    expect(clamshell).toMatchObject({
      costo: "50.0000",
      pallets_equiv: "0.100000",
    });

    const gestion = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/gestion?desde=2026-09-01&hasta=2026-09-30",
    });
    expect(gestion.json().data[0]).toMatchObject({
      clave: "Controlable",
      costo: "150.0000",
      participacion: "0.7500",
    });

    const invalida = await app.inject({
      method: "GET",
      url: "/api/v1/cortes/no-existe?desde=2026-09-01&hasta=2026-09-30",
    });
    expect(invalida.statusCode).toBe(422);
    expect(invalida.json().error.codigo).toBe("FILTRO_INVALIDO");
  });

  it("GET /pareto calcula ABC y su resumen", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/pareto?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.data).toHaveLength(2);
    expect(body.data[0]).toMatchObject({
      rank: 1,
      codigo: 90000001,
      eventos: 2,
      cantidad: "150.0000",
      costo: "150.0000",
      participacion: "0.750000",
      acumulado: "0.750000",
      clase_abc: "A (Crítico)",
      prioridad: "CRÍTICO (A)",
    });
    expect(body.data[1]).toMatchObject({
      rank: 2,
      clase_abc: "C (Bajo)",
      prioridad: "BAJO IMPACTO",
    });
    expect(body.resumen).toEqual({
      skus: 2,
      clase_a: 1,
      clase_b: 0,
      clase_c: 1,
      costo_top: "200.0000",
      participacion_top: "1.000000",
      costo_clase_a: "150.0000",
      participacion_clase_a: "0.750000",
    });

    const invalido = await app.inject({
      method: "GET",
      url: "/api/v1/pareto?desde=2026-09-01&hasta=2026-09-30&limite=0",
    });
    expect(invalido.statusCode).toBe(422);

    const amplio = await app.inject({
      method: "GET",
      url: "/api/v1/pareto?desde=2026-09-01&hasta=2026-09-30&limite=500",
    });
    expect(amplio.statusCode).toBe(200);
    expect(amplio.json().data).toHaveLength(2);

    const excedido = await app.inject({
      method: "GET",
      url: "/api/v1/pareto?desde=2026-09-01&hasta=2026-09-30&limite=501",
    });
    expect(excedido.statusCode).toBe(422);
  });

  it("cuenta igual los SKUs con eventos de costo 0 en KPI, Pareto, materiales y reportes", async () => {
    const carga = await pool.query<{ id: number }>(
      "select id from merma.carga where archivo = 'api-test.xlsx' order by id desc limit 1",
    );
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se encontró la carga de prueba");

    const hashes = ["h6-sin-precio"];
    try {
      await pool.query(
        `insert into merma.dim_material
           (codigo, descripcion, um, valor_unitario, grupo_material, programa, unidades_por_pallet)
         values (90000003, 'MATERIAL SIN PRECIO', 'UNI', 0, 'BOLSAS', 'GENÉRICO', 1000)`,
      );
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
            motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
         values
           ($1, '2026-09-29', 40, '2026-09', 90000003, 5, 'ROTURA DE EMBALAJES', 0, 0, 105, $2)`,
        [cargaId, hashes[0]],
      );

      const rango = "desde=2026-09-01&hasta=2026-09-29";
      const [kpis, pareto, materiales, alertas, reporte] = await Promise.all([
        app.inject({ method: "GET", url: `/api/v1/kpis?${rango}` }),
        app.inject({ method: "GET", url: `/api/v1/pareto?${rango}` }),
        app.inject({ method: "GET", url: `/api/v1/materiales?${rango}` }),
        app.inject({ method: "GET", url: `/api/v1/alertas?${rango}` }),
        app.inject({ method: "GET", url: `/api/v1/reportes.xlsx?${rango}` }),
      ]);

      expect(kpis.json().data).toMatchObject({
        merma_total: "200.0000",
        eventos: 5,
        skus_con_merma: 3,
      });

      expect(pareto.json().resumen).toMatchObject({
        skus: 3,
        clase_a: 1,
        clase_b: 0,
        clase_c: 2,
      });
      expect(pareto.json().data).toHaveLength(3);
      expect(pareto.json().data[2]).toMatchObject({
        codigo: 90000003,
        costo: "0.0000",
        participacion: "0.000000",
        clase_abc: "C (Bajo)",
      });

      expect(materiales.json().data).toHaveLength(3);
      expect(materiales.json().data).toContainEqual(
        expect.objectContaining({
          codigo: 90000003,
          eventos: 1,
          cantidad: "5.0000",
          costo: "0.0000",
          participacion: "0.0000",
        }),
      );

      const sinPrecio = alertas
        .json()
        .data.find(
          (alerta: { id: string }) => alerta.id === "materiales-sin-precio",
        );
      expect(sinPrecio).toMatchObject({
        titulo: "1 material con eventos sin costo",
        detalle:
          "1 evento y 5.00 unidades sin valor unitario. El costo total no incluye estos eventos; corrige el precio en el maestro.",
        valor: "0.0000",
        formato: "moneda",
        eventos: 1,
        accion: { texto: "Ver materiales", filtro: "/materiales" },
      });

      expect(reporte.statusCode).toBe(200);
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(reporte.rawPayload as unknown as ArrayBuffer);
      const indicadores = new Map<string, CellValue>();
      libro.getWorksheet("Resumen")?.eachRow((fila) => {
        indicadores.set(String(fila.getCell(1).value), fila.getCell(2).value);
      });
      expect(indicadores.get("SKUs con merma")).toBe(3);
      expect(indicadores.get("Materiales con merma")).toBe(3);
      expect(indicadores.get("SKUs con eventos sin costo")).toBe(1);
      expect(libro.getWorksheet("Materiales")?.rowCount).toBe(5);
    } finally {
      await pool.query(
        "delete from merma.fact_merma where hash_fila = any($1::text[])",
        [hashes],
      );
      await pool.query("delete from merma.dim_material where codigo = 90000003");
    }
  });

  it("GET /proyeccion calcula los tres escenarios", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.meta.alcance).toBe("filtrado");
    expect(body.data.parametros).toEqual({
      acumulado: "200.0000",
      semanas_observadas: 4,
      promedio_global: "54.1667",
      promedio_ajustado: "54.1667",
      semanas_excluidas: [],
      semanas_parciales: [36],
      semanas_restantes: 6,
      meta_reduccion: 0.25,
      proporcion_controlable: "0.7500",
    });
    expect(body.data.escenarios[0]).toEqual({
      id: "tendencial",
      nombre: "A. Tendencial histórico",
      tasa: "54.1667",
      proyeccion_6s: "325.0000",
      cierre: "525.0000",
      ahorro: "0.0000",
    });
    expect(body.data.escenarios[2]).toEqual({
      id: "meta",
      nombre: "C. Meta optimizada",
      tasa: "44.0104",
      proyeccion_6s: "264.0625",
      cierre: "464.0625",
      ahorro: "60.9375",
    });

    const insuficiente = await app.inject({
      method: "GET",
      url: "/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-01",
    });
    expect(insuficiente.statusCode).toBe(422);
    expect(insuficiente.json().error.codigo).toBe("SERIE_INSUFICIENTE");
  });

  it("GET /proyeccion aplica los filtros de dimensión", async () => {
    const carga = await pool.query<{ id: number }>(
      "select id from merma.carga where archivo = 'api-test.xlsx' order by id desc limit 1",
    );
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se encontró la carga de prueba");

    const hashes = ["filtro-proyeccion-36", "filtro-proyeccion-37"];
    try {
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
            motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
         values
           ($1, '2026-09-01', 36, '2026-09', 90000002, 10, 'ROTURA DE EMBALAJES', 1, 10, 100, $2),
           ($1, '2026-09-08', 37, '2026-09', 90000002, 10, 'ROTURA DE EMBALAJES', 1, 10, 101, $3)`,
        [cargaId, hashes[0], hashes[1]],
      );

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-30&programa=UNIFRUTTI",
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.meta.alcance).toBe("filtrado");
      expect(body.data.parametros).toEqual({
        acumulado: "70.0000",
        semanas_observadas: 4,
        promedio_global: "17.9167",
        promedio_ajustado: "17.9167",
        semanas_excluidas: [],
        semanas_parciales: [36],
        semanas_restantes: 6,
        meta_reduccion: 0.25,
        proporcion_controlable: "1.0000",
      });
      expect(body.data.escenarios[0]).toMatchObject({
        id: "tendencial",
        tasa: "17.9167",
        cierre: "177.5000",
      });
      expect(body.data.escenarios[2]).toMatchObject({
        id: "meta",
        tasa: "13.4375",
        proyeccion_6s: "80.6250",
        cierre: "150.6250",
        ahorro: "26.8750",
      });
    } finally {
      await pool.query(
        "delete from merma.fact_merma where hash_fila = any($1::text[])",
        [hashes],
      );
    }

    const porFamilia = await app.inject({
      method: "GET",
      url: "/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-30&familia=CLAMSHELL",
    });
    expect(porFamilia.statusCode).toBe(422);
    expect(porFamilia.json().error.codigo).toBe("SERIE_INSUFICIENTE");

    const porGestion = await app.inject({
      method: "GET",
      url: `/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-30&gestion=${encodeURIComponent(
        "Estándar Técnico",
      )}`,
    });
    expect(porGestion.statusCode).toBe(422);
    expect(porGestion.json().error.codigo).toBe("SERIE_INSUFICIENTE");

    const porMes = await app.inject({
      method: "GET",
      url: "/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-30&mes=2026-08",
    });
    expect(porMes.statusCode).toBe(422);
    expect(porMes.json().error.codigo).toBe("SERIE_INSUFICIENTE");
  });

  it("GET /registros pagina, filtra y exporta CSV", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=2",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBeUndefined();
    const body = res.json();
    expect(body.page).toEqual({ page: 1, per_page: 2, total: 4, pages: 2 });
    expect(body.data).toHaveLength(2);
    expect(body.data[0]).toMatchObject({
      fecha: "2026-09-22",
      codigo_material: 90000002,
      costo_total: "30.0000",
    });

    const porMotivo = await app.inject({
      method: "GET",
      url: `/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&motivo=${encodeURIComponent(
        "ROTURA DE EMBALAJES",
      )}`,
    });
    expect(porMotivo.json().page.total).toBe(3);

    const porCodigo = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&codigo=90000002",
    });
    expect(porCodigo.json().page.total).toBe(2);

    const csv = await app.inject({
      method: "GET",
      url: "/api/v1/registros.csv?desde=2026-09-01&hasta=2026-09-30&per_page=2",
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["x-csv-truncado"]).toBe("false");
    expect(csv.body.charCodeAt(0)).toBe(0xfeff);
    expect(csv.body.split("\r\n").filter(Boolean)).toHaveLength(5);

    const ascendente = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&sort=cantidad&order=asc&per_page=1",
    });
    expect(ascendente.json().data[0].cantidad).toBe("20.0000");

    const paginaInvalida = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&page=0",
    });
    expect(paginaInvalida.statusCode).toBe(422);

    const ordenInvalido = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&sort=descripcion",
    });
    expect(ordenInvalido.statusCode).toBe(422);
  });

  it("GET /registros pagina todos los eventos y avisa cuando la exportación se trunca", async () => {
    await pool.query(
      `insert into merma.fact_merma
         (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
          motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
       select 1, '2026-10-15', 42, '2026-10', 90000001, 1,
              'ROTURA DE EMBALAJES', 1, 1, g, 'trunc-' || g
         from generate_series(1, 50001) as g`,
    );

    try {
      const ultima = await app.inject({
        method: "GET",
        url: "/api/v1/registros?desde=2026-10-15&hasta=2026-10-15&codigo=90000001&per_page=500&page=101",
      });
      expect(ultima.statusCode).toBe(200);
      expect(ultima.json().page).toEqual({
        page: 101,
        per_page: 500,
        total: 50001,
        pages: 101,
      });
      expect(ultima.json().data).toHaveLength(1);

      const csv = await app.inject({
        method: "GET",
        url: "/api/v1/registros.csv?desde=2026-10-15&hasta=2026-10-15&codigo=90000001",
      });
      expect(csv.statusCode).toBe(200);
      expect(csv.headers["x-csv-truncado"]).toBe("true");
      expect(csv.body.split("\r\n").filter(Boolean)).toHaveLength(50001);

      const xlsx = await app.inject({
        method: "GET",
        url: "/api/v1/registros.xlsx?desde=2026-10-15&hasta=2026-10-15&codigo=90000001",
      });
      expect(xlsx.statusCode).toBe(200);
      expect(xlsx.headers["x-csv-truncado"]).toBe("true");
    } finally {
      await pool.query("delete from merma.fact_merma where hash_fila like 'trunc-%'");
    }
  }, 60_000);

  it("GET /reportes.xlsx arma el libro con los filtros aplicados", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reportes.xlsx?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    expect(res.headers["content-disposition"]).toContain(
      "reporte-merma-2026-09-01-2026-09-30.xlsx",
    );

    const libro = new ExcelJS.Workbook();
    // exceljs declara su propio `Buffer` como ArrayBuffer; en ejecución acepta el Buffer de Node.
    await libro.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    expect(libro.worksheets.map((hoja) => hoja.name)).toEqual([
      "Resumen",
      "Periodo",
      "Materiales",
      "Criticos",
      "Motivos",
      "Familias",
      "Programas",
      "Gestionabilidad",
      "Acciones",
      "Proyeccion",
    ]);

    function resumen(nombre: string): Map<string, CellValue> {
      const hoja = libro.getWorksheet(nombre);
      if (!hoja) throw new Error(`Falta la hoja ${nombre}`);
      const valores = new Map<string, CellValue>();
      hoja.eachRow((fila) => {
        valores.set(String(fila.getCell(1).value), fila.getCell(2).value);
      });
      return valores;
    }

    const indicadores = resumen("Resumen");
    expect(indicadores.get("Periodo")).toBe("2026-09-01 a 2026-09-30");
    expect(indicadores.get("Costo total")).toBe(200);
    expect(indicadores.get("Eventos")).toBe(4);
    expect(indicadores.get("Pallets equivalentes")).toBeCloseTo(0.25, 6);
    expect(indicadores.get("Materiales con merma")).toBe(2);
    expect(indicadores.get("Alcance de acciones")).toBe(
      "Acciones registradas a la fecha; no se filtran por el periodo seleccionado.",
    );

    const acciones = libro.getWorksheet("Acciones");
    expect(acciones?.getRow(2).getCell(2).value).toBe(
      "Acciones registradas a la fecha; no se filtran por el periodo seleccionado.",
    );

    const periodo = libro.getWorksheet("Periodo");
    expect(periodo?.getRow(2).getCell(1).value).toBe("2026-09");
    expect(periodo?.getRow(2).getCell(2).value).toBe(4);
    expect(periodo?.getRow(2).getCell(3).value).toBe(200);
    expect(periodo?.getRow(3).getCell(1).value).toBe("TOTAL");

    const materiales = libro.getWorksheet("Materiales");
    expect(materiales?.rowCount).toBe(4);
    expect(materiales?.getRow(2).getCell(1).value).toBe(90000002);
    expect(materiales?.getRow(4).getCell(2).value).toBe("TOTAL");
    expect(materiales?.getRow(4).getCell(8).value).toBe(200);

    const criticos = libro.getWorksheet("Criticos");
    expect(criticos?.rowCount).toBe(2);
    expect(criticos?.getRow(2).getCell(2).value).toBe(90000001);

    const familias = libro.getWorksheet("Familias");
    expect(familias?.getRow(2).getCell(1).value).toBe("BOLSAS");
    expect(familias?.getRow(2).getCell(5).value).toBeCloseTo(0.15, 6);
    expect(familias?.getRow(4).getCell(5).value).toBeCloseTo(0.25, 6);

    const motivos = libro.getWorksheet("Motivos");
    expect(motivos?.rowCount).toBe(4);
    expect(motivos?.getRow(2).getCell(1).value).toBe("ROTURA DE EMBALAJES");

    const gestion = libro.getWorksheet("Gestionabilidad");
    expect(gestion?.getRow(2).getCell(1).value).toBe("Controlable");

    const filtrado = await app.inject({
      method: "GET",
      url: "/api/v1/reportes.xlsx?desde=2026-09-01&hasta=2026-09-30&familia=CLAMSHELL",
    });
    expect(filtrado.statusCode).toBe(200);

    const acotado = new ExcelJS.Workbook();
    await acotado.xlsx.load(filtrado.rawPayload as unknown as ArrayBuffer);
    const resumenAcotado = new Map<string, CellValue>();
    acotado
      .getWorksheet("Resumen")
      ?.eachRow((fila) =>
        resumenAcotado.set(String(fila.getCell(1).value), fila.getCell(2).value),
      );
    expect(resumenAcotado.get("Familia")).toBe("CLAMSHELL");
    expect(resumenAcotado.get("Costo total")).toBe(50);
    expect(resumenAcotado.get("Eventos")).toBe(2);
    expect(acotado.getWorksheet("Materiales")?.rowCount).toBe(3);

    const invalido = await app.inject({
      method: "GET",
      url: "/api/v1/reportes.xlsx?desde=2026-12-32&hasta=2026-09-30",
    });
    expect(invalido.statusCode).toBe(422);
  });

  it("GET /reportes.pdf arma el reporte gerencial con los filtros aplicados", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reportes.pdf?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toContain(
      "reporte-gerencial-mermas-2026-09-01-2026-09-30.pdf",
    );
    expect(res.rawPayload.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(res.rawPayload.length).toBeGreaterThan(5_000);

    const filtrado = await app.inject({
      method: "GET",
      url: "/api/v1/reportes.pdf?desde=2026-09-01&hasta=2026-09-30&familia=CLAMSHELL",
    });
    expect(filtrado.statusCode).toBe(200);
    expect(filtrado.rawPayload.subarray(0, 5).toString("latin1")).toBe("%PDF-");

    const invalido = await app.inject({
      method: "GET",
      url: "/api/v1/reportes.pdf?desde=2026-12-32&hasta=2026-09-30",
    });
    expect(invalido.statusCode).toBe(422);
  });

  it("publica OpenAPI 3.1 y Swagger UI", async () => {
    const spec = await app.inject({ method: "GET", url: "/openapi.json" });
    expect(spec.statusCode).toBe(200);

    const body = spec.json();
    expect(body.openapi).toBe("3.1.0");
    expect(body.paths["/api/v1/kpis"]).toBeTruthy();
    expect(
      body.paths["/api/v1/kpis"].get.parameters.some(
        (parametro: { name: string; in: string }) =>
          parametro.name === "desde" && parametro.in === "query",
      ),
    ).toBe(true);

    const docs = await app.inject({ method: "GET", url: "/docs" });
    expect([200, 302]).toContain(docs.statusCode);
  });

  it("aplica rate limit global por IP", async () => {
    const appLimitada = await buildApp({
      pool,
      corsOrigins: [],
      logger: false,
      rateLimitMax: 1,
    });

    const primera = await appLimitada.inject({
      method: "GET",
      url: "/api/v1/meta",
    });
    const segunda = await appLimitada.inject({
      method: "GET",
      url: "/api/v1/meta",
    });

    expect(primera.statusCode).toBe(200);
    expect(segunda.statusCode).toBe(429);
    await appLimitada.close();
  });

  it("GET /alertas deriva pico, concentración y variación", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/alertas?desde=2026-09-01&hasta=2026-09-30",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.data.map((alerta: { id: string }) => alerta.id)).toEqual([
      "pico-semanal",
      "concentracion-sku",
      "variacion-wow",
    ]);
    expect(body.data[0]).toMatchObject({
      valor: "100.0000",
      formato: "moneda",
      eventos: 1,
      severidad: "alta",
      titulo: "La semana 36 concentra 50.0% de la merma",
    });
    expect(body.data[1].titulo).toContain("75.0%");
    expect(body.data[2]).toMatchObject({
      valor: "0.5000",
      formato: "porcentaje",
      severidad: "media",
      titulo: "Aumento de 50.0% en la última semana",
    });

    const vacio = await app.inject({
      method: "GET",
      url: "/api/v1/alertas?desde=2026-09-01&hasta=2026-09-30&familia=RIBBON",
    });
    expect(vacio.json().data).toEqual([
      {
        id: "sin-datos",
        severidad: "media",
        icono: "info",
        titulo: "Sin datos para el rango seleccionado",
        detalle: "Ajusta el rango de fechas o los filtros para ver alertas.",
        valor: "0.0000",
        formato: "moneda",
        eventos: 0,
      },
    ]);
  });

  it("agrupa semanas por inicio y no fusiona el mismo número ISO de años distintos", async () => {
    const carga = await pool.query<{ id: number }>(
      "select id from merma.carga where archivo = 'api-test.xlsx' order by id desc limit 1",
    );
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se encontró la carga de prueba");

    const hashes = ["h13-2027-w37"];
    try {
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
            motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
         values
           ($1, '2027-09-15', 37, '2027-09', 90000001, 60, 'ROTURA DE EMBALAJES', 1, 60, 113, $2)`,
        [cargaId, hashes[0]],
      );

      const rango = "desde=2026-09-01&hasta=2027-09-30";
      const kpis = await app.inject({ method: "GET", url: `/api/v1/kpis?${rango}` });
      expect(kpis.statusCode).toBe(200);
      expect(kpis.json().data.semana_pico).toEqual({
        semana_iso: 36,
        costo: "100.0000",
      });

      const alertas = await app.inject({ method: "GET", url: `/api/v1/alertas?${rango}` });
      expect(alertas.statusCode).toBe(200);
      const pico = alertas
        .json()
        .data.find((alerta: { id: string }) => alerta.id === "pico-semanal");
      expect(pico).toMatchObject({
        titulo: "La semana 36 de 2026 concentra 38.5% de la merma",
        valor: "100.0000",
        eventos: 1,
      });

      const serie = await app.inject({
        method: "GET",
        url: `/api/v1/series/semanal?${rango}`,
      });
      expect(serie.statusCode).toBe(200);
      const semana37 = serie
        .json()
        .data.filter((fila: { semana_iso: number }) => fila.semana_iso === 37);
      expect(semana37).toHaveLength(2);
      expect(semana37.map((fila: { inicio: string }) => fila.inicio)).toEqual([
        "2026-09-07",
        "2027-09-13",
      ]);
    } finally {
      await pool.query(
        "delete from merma.fact_merma where hash_fila = any($1::text[])",
        [hashes],
      );
    }
  });

  it("GET /alertas separa alias de huérfanos y respeta el rango", async () => {
    const carga = await pool.query<{ id: number }>(
      `
      insert into merma.carga
        (archivo, hash_archivo, filas_leidas, filas_insertadas, desde, hasta, estado, detalle)
      values
        ('api-test-motivos.xlsx', 'hash-api-test-motivos', 3, 3,
         '2026-09-25', '2026-10-03', 'completada', $1::jsonb)
      returning id
      `,
      [
        JSON.stringify({
          motivos_alias: [
            { motivo: "MALA IMPRESIÓN", filas: [10, 11], costo: "30.0000" },
          ],
          motivos_no_catalogados: [
            { motivo: "SIN MOTIVO", filas: [12], costo: "5.0000" },
          ],
        }),
      ],
    );
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se pudo crear la carga de prueba");

    try {
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
            motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
         values
           ($1, '2026-09-25', 39, '2026-09', 90000001, 10, 'ROTURA DE EMBALAJES', 1, 10, 10, 'h12-10'),
           ($1, '2026-10-03', 40, '2026-10', 90000001, 20, 'ROTURA DE EMBALAJES', 1, 20, 11, 'h12-11'),
           ($1, '2026-09-25', 39, '2026-09', 90000002, 5, 'ROTURA DE EMBALAJES', 1, 5, 12, 'h12-12')`,
        [cargaId],
      );

      const primera = await app.inject({
        method: "GET",
        url: "/api/v1/alertas?desde=2026-09-25&hasta=2026-09-25",
      });
      expect(primera.statusCode).toBe(200);
      const alertasPrimera = primera.json().data as {
        id: string;
        titulo: string;
        valor: string;
        eventos: number;
      }[];
      expect(alertasPrimera.find((item) => item.id === "motivo-alias")).toMatchObject({
        titulo: "Motivo normalizado por alias: MALA IMPRESIÓN",
        valor: "10.0000",
        eventos: 1,
      });
      expect(alertasPrimera.find((item) => item.id === "motivo-huerfano")).toMatchObject({
        titulo: "Motivo no catalogado: SIN MOTIVO",
        valor: "5.0000",
        eventos: 1,
      });

      const segunda = await app.inject({
        method: "GET",
        url: "/api/v1/alertas?desde=2026-10-01&hasta=2026-10-05",
      });
      expect(segunda.statusCode).toBe(200);
      const alertasSegunda = segunda.json().data as {
        id: string;
        valor: string;
        eventos: number;
      }[];
      expect(alertasSegunda.find((item) => item.id === "motivo-alias")).toMatchObject({
        valor: "20.0000",
        eventos: 1,
      });
      expect(alertasSegunda.find((item) => item.id === "motivo-huerfano")).toBeUndefined();
    } finally {
      await pool.query("delete from merma.fact_merma where carga_id = $1", [cargaId]);
      await pool.query("delete from merma.carga where id = $1", [cargaId]);
    }
  });

  it("GET /alertas reporta los registros Por Auditar con enlace a gestión", async () => {
    const carga = await pool.query<{ id: number }>(
      "select id from merma.carga where archivo = 'api-test.xlsx' order by id desc limit 1",
    );
    const cargaId = carga.rows[0]?.id;
    if (!cargaId) throw new Error("No se encontró la carga de prueba");

    const hashes = ["alerta-por-auditar-30"];
    try {
      await pool.query(
        `insert into merma.fact_merma
           (carga_id, fecha, semana_iso, mes, codigo_material, cantidad,
            motivo_codigo, valor_unitario, costo_total, origen_fila, hash_fila)
         values
           ($1, '2026-09-30', 40, '2026-09', 90000002, 25, 'SIN CLASIFICAR', 1, 25, 102, $2)`,
        [cargaId, hashes[0]],
      );

      const alertas = await app.inject({
        method: "GET",
        url: "/api/v1/alertas?desde=2026-09-30&hasta=2026-09-30&programa=UNIFRUTTI",
      });
      expect(alertas.statusCode).toBe(200);
      const alerta = alertas
        .json()
        .data.find((item: { id: string }) => item.id === "por-auditar");
      expect(alerta).toMatchObject({
        id: "por-auditar",
        valor: "25.0000",
        eventos: 1,
        titulo: "1 registro por auditar ($25.00)",
        accion: {
          texto: "Ver registros",
          filtro: "/registros?gestion=Por%20Auditar",
        },
      });

      const registros = await app.inject({
        method: "GET",
        url: "/api/v1/registros?desde=2026-09-30&hasta=2026-09-30&programa=UNIFRUTTI&gestion=Por%20Auditar",
      });
      expect(registros.statusCode).toBe(200);
      expect(registros.json().page.total).toBe(1);

      const gestion = await app.inject({
        method: "GET",
        url: "/api/v1/cortes/gestion?desde=2026-09-30&hasta=2026-09-30&programa=UNIFRUTTI",
      });
      const fila = gestion
        .json()
        .data.find((item: { clave: string }) => item.clave === "Por Auditar");
      expect(fila).toMatchObject({ clave: "Por Auditar", eventos: 1, costo: "25.0000" });
    } finally {
      await pool.query(
        "delete from merma.fact_merma where hash_fila = any($1::text[])",
        [hashes],
      );
    }
  });

  it("GET /cargas lista el historial de cargas", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/cargas" });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(1);
    expect(res.json().data[0]).toMatchObject({
      archivo: "api-test.xlsx",
      filas_leidas: 4,
      filas_insertadas: 4,
      estado: "completada",
    });
    expect(res.json().data[0].creada_en).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/,
    );
  });

  it("POST /cargas no pide sesión cuando la API no tiene login", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/cargas",
    });

    // Sin sesión configurada (desarrollo y pruebas) la autorización no bloquea
    // y solo falta el archivo.
    expect(res.statusCode).toBe(400);
    expect(res.json().error.codigo).toBe("ARCHIVO_REQUERIDO");
  });

  it("GET /catalogos devuelve materiales y motivos para el formulario", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/catalogos" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=60");

    const body = res.json();
    expect(body.data.materiales).toHaveLength(2);
    expect(body.data.materiales[0]).toMatchObject({
      descripcion: "BOLSA TEST",
      um: "UNI",
      familia: "BOLSAS",
      programa: "GENÉRICO",
      valor_unitario: "1.0000000000",
    });
    expect(body.data.motivos).toHaveLength(13);
    expect(body.data.motivos[0]).toHaveProperty("gestionabilidad");
  });

  it("POST /registros/preview calcula costo y pallets sin escribir", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/registros/preview",
      payload: {
        fecha: "2026-10-05",
        codigo_material: 90000001,
        cantidad: "12.5",
        motivo: "rotura de embalajes",
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toMatchObject({
      fecha: "2026-10-05",
      semana_iso: 41,
      codigo_material: 90000001,
      cantidad: "12.5000",
      motivo: "ROTURA DE EMBALAJES",
      valor_unitario: "1.0000000000",
      costo_total: "12.5000",
      pallets_equiv: "0.012500",
      duplicado: false,
    });

    const hechos = await pool.query<{ n: number }>(
      "select count(*)::int as n from merma.fact_merma",
    );
    expect(hechos.rows[0]?.n).toBe(4);

    const inexistente = await app.inject({
      method: "POST",
      url: "/api/v1/registros/preview",
      payload: {
        fecha: "2026-10-05",
        codigo_material: 12345678,
        cantidad: "1",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(inexistente.statusCode).toBe(422);
    expect(inexistente.json().error.codigo).toBe("MATERIAL_NO_REGISTRADO");
  });

  it("POST /registros crea un evento manual y su carga de auditoría", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-09-29",
        codigo_material: 90000001,
        cantidad: "12.5",
        motivo: "ROTURA DE EMBALAJES",
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();

    expect(typeof body.data.carga_id).toBe("number");
    expect(body.data.registro).toMatchObject({
      fecha: "2026-09-29",
      semana_iso: 40,
      mes: "2026-09",
      codigo_material: 90000001,
      descripcion: "BOLSA TEST",
      cantidad: "12.5000",
      um: "UNI",
      motivo: "ROTURA DE EMBALAJES",
      gestion: "Controlable",
      costo_total: "12.5000",
      es_duplicado: false,
    });

    const cargas = await app.inject({ method: "GET", url: "/api/v1/cargas" });
    expect(cargas.json().data[0]).toMatchObject({
      archivo: "api-test.xlsx",
      estado: "completada",
    });

    const manual = await pool.query<{
      archivo: string;
      filas_leidas: number;
      filas_insertadas: number;
      filas_observadas: number;
      desde: string;
      hasta: string;
      detalle: { modo?: string };
    }>(
      `select archivo, filas_leidas, filas_insertadas, filas_observadas,
              desde::text as desde, hasta::text as hasta, detalle
         from merma.carga
        where archivo = 'Registro manual'
        order by id desc
        limit 1`,
    );
    expect(manual.rows[0]).toMatchObject({
      archivo: "Registro manual",
      filas_leidas: 1,
      filas_insertadas: 1,
      filas_observadas: 0,
      desde: "2026-09-29",
      hasta: "2026-09-29",
      detalle: { modo: "manual" },
    });

    const meta = await app.inject({ method: "GET", url: "/api/v1/meta" });
    expect(meta.json().data.ultima_carga.archivo).toBe("api-test.xlsx");

    const registros = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=100",
    });
    expect(registros.json().page.total).toBe(5);
  });

  it("POST /registros rechaza duplicados, materiales inexistentes y cuerpos inválidos", async () => {
    const duplicado = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-09-29",
        codigo_material: 90000001,
        cantidad: "12.5",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(duplicado.statusCode).toBe(409);
    expect(duplicado.json().error.codigo).toBe("REGISTRO_DUPLICADO");

    const material = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-09-30",
        codigo_material: 99999999,
        cantidad: "1",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(material.statusCode).toBe(422);
    expect(material.json().error.codigo).toBe("MATERIAL_NO_REGISTRADO");

    const motivoVacio = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-09-30",
        codigo_material: 90000001,
        cantidad: "1",
        motivo: "   ",
      },
    });
    expect(motivoVacio.statusCode).toBe(422);
    expect(motivoVacio.json().error.codigo).toBe("FILTRO_INVALIDO");

    const cantidad = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-09-30",
        codigo_material: 90000001,
        cantidad: "0",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(cantidad.statusCode).toBe(422);
    expect(cantidad.json().error.codigo).toBe("FILTRO_INVALIDO");

    const fechaInvalida = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-02-31",
        codigo_material: 90000001,
        cantidad: "1",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(fechaInvalida.statusCode).toBe(422);
  });

  it("POST /registros exige sesión cuando hay login configurado", async () => {
    const secreto = "secreto-de-prueba-con-mas-de-32-caracteres";
    const { token } = emitirToken("admin", secreto);
    const appManual = await buildApp({
      pool,
      corsOrigins: ["http://localhost:5173"],
      logger: false,
      sesion: {
        usuarios: [{ usuario: "admin", passwordHash: "no-usado-aqui", rol: "admin" }],
        secreto,
      },
    });

    const payload = {
      fecha: "2026-09-30",
      codigo_material: 90000002,
      cantidad: "2",
      motivo: "CONTRAMUESTRA",
    };

    const sinToken = await appManual.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload,
    });
    expect(sinToken.statusCode).toBe(401);
    expect(sinToken.json().error.codigo).toBe("SESION_REQUERIDA");

    const conToken = await appManual.inject({
      method: "POST",
      url: "/api/v1/registros",
      headers: { authorization: `Bearer ${token}` },
      payload,
    });
    expect(conToken.statusCode).toBe(201);
    expect(conToken.json().data.registro.costo_total).toBe("2.0000");

    await appManual.close();
  });

  it("POST /cargas valida sesión, tipo de contenido y modo", async () => {
    const secreto = "secreto-de-prueba-con-mas-de-32-caracteres";
    const { token } = emitirToken("admin", secreto);
    const appCarga = await buildApp({
      pool,
      corsOrigins: ["http://localhost:5173"],
      logger: false,
      sesion: {
        usuarios: [{ usuario: "admin", passwordHash: "no-usado-aqui", rol: "admin" }],
        secreto,
      },
    });

    const salud = await appCarga.inject({
      method: "GET",
      url: "/api/v1/salud",
    });
    expect(salud.json().carga_requiere_token).toBe(true);

    const sinToken = await appCarga.inject({
      method: "POST",
      url: "/api/v1/cargas",
    });
    expect(sinToken.statusCode).toBe(401);
    expect(sinToken.json().error.codigo).toBe("SESION_REQUERIDA");

    const tokenIncorrecto = await appCarga.inject({
      method: "POST",
      url: "/api/v1/cargas",
      headers: { authorization: "Bearer token-equivocado-123" },
    });
    expect(tokenIncorrecto.statusCode).toBe(401);

    const historialSinToken = await appCarga.inject({
      method: "GET",
      url: "/api/v1/cargas",
    });
    expect(historialSinToken.statusCode).toBe(401);
    expect(historialSinToken.json().error.codigo).toBe("SESION_REQUERIDA");

    const historialConToken = await appCarga.inject({
      method: "GET",
      url: "/api/v1/cargas",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(historialConToken.statusCode).toBe(200);

    const sinMultipart = await appCarga.inject({
      method: "POST",
      url: "/api/v1/cargas",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      payload: { archivo: "nada" },
    });
    expect(sinMultipart.statusCode).toBe(400);
    expect(sinMultipart.json().error.codigo).toBe("ARCHIVO_REQUERIDO");

    const replaceSinConfirmar = await appCarga.inject({
      method: "POST",
      url: "/api/v1/cargas?modo=replace",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "multipart/form-data; boundary=----merma",
      },
    });
    expect(replaceSinConfirmar.statusCode).toBe(422);
    expect(replaceSinConfirmar.json().error.codigo).toBe(
      "CONFIRMACION_REQUERIDA",
    );

    const preflight = await appCarga.inject({
      method: "OPTIONS",
      url: "/api/v1/cargas",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(preflight.statusCode).toBeLessThan(300);
    expect(preflight.headers["access-control-allow-methods"]).toContain("POST");
    expect(
      String(preflight.headers["access-control-allow-headers"]).toLowerCase(),
    ).toContain("authorization");

    await appCarga.close();
  });

  it("GET /registros/:id devuelve el detalle y 404 si no existe", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=100",
    });
    const objetivo = lista
      .json()
      .data.find((fila: { fecha: string }) => fila.fecha === "2026-09-29");
    expect(objetivo).toBeTruthy();

    const res = await app.inject({
      method: "GET",
      url: `/api/v1/registros/${objetivo.id}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toMatchObject({
      id: objetivo.id,
      fecha: "2026-09-29",
      cantidad: "12.5000",
      motivo: "ROTURA DE EMBALAJES",
    });

    const noExiste = await app.inject({
      method: "GET",
      url: "/api/v1/registros/99999999",
    });
    expect(noExiste.statusCode).toBe(404);
    expect(noExiste.json().error.codigo).toBe("REGISTRO_NO_ENCONTRADO");

    const invalido = await app.inject({
      method: "GET",
      url: "/api/v1/registros/abc",
    });
    expect(invalido.statusCode).toBe(422);
    expect(invalido.json().error.codigo).toBe("FILTRO_INVALIDO");
  });

  it("PATCH /registros/:id recalcula el evento y guarda el antes/después", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=100",
    });
    const objetivo = lista
      .json()
      .data.find((fila: { fecha: string }) => fila.fecha === "2026-09-29");

    const res = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${objetivo.id}`,
      payload: { cantidad: "20", motivo: "CONTRAMUESTRA" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.registro).toMatchObject({
      id: objetivo.id,
      fecha: "2026-09-29",
      semana_iso: 40,
      cantidad: "20.0000",
      motivo: "CONTRAMUESTRA",
      costo_total: "20.0000",
    });

    const historial = await app.inject({
      method: "GET",
      url: `/api/v1/registros/${objetivo.id}/historial`,
    });
    expect(historial.statusCode).toBe(200);
    expect(historial.json().data).toHaveLength(2);
    expect(historial.json().data[0]).toMatchObject({
      accion: "editar",
      fact_id: objetivo.id,
      datos_anteriores: { cantidad: "12.5000", motivo: "ROTURA DE EMBALAJES" },
      datos_nuevos: { cantidad: "20.0000", motivo: "CONTRAMUESTRA" },
    });
    expect(historial.json().data[1].accion).toBe("crear");
  });

  it("PATCH /registros/:id rechaza duplicados, materiales inválidos y cuerpos vacíos", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=100",
    });
    const original = lista
      .json()
      .data.find((fila: { fecha: string }) => fila.fecha === "2026-09-01");
    expect(original).toBeTruthy();

    const duplicado = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${original.id}`,
      payload: {
        fecha: "2026-09-29",
        cantidad: "20",
        motivo: "CONTRAMUESTRA",
      },
    });
    expect(duplicado.statusCode).toBe(409);
    expect(duplicado.json().error.codigo).toBe("REGISTRO_DUPLICADO");

    const material = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${original.id}`,
      payload: { codigo_material: 99999999 },
    });
    expect(material.statusCode).toBe(422);
    expect(material.json().error.codigo).toBe("MATERIAL_NO_REGISTRADO");

    const motivoVacio = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${original.id}`,
      payload: { motivo: "   " },
    });
    expect(motivoVacio.statusCode).toBe(422);
    expect(motivoVacio.json().error.codigo).toBe("FILTRO_INVALIDO");

    const vacio = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${original.id}`,
      payload: {},
    });
    expect(vacio.statusCode).toBe(422);
    expect(vacio.json().error.codigo).toBe("FILTRO_INVALIDO");
  });

  it("DELETE /registros/:id elimina el hecho y conserva el historial del producto", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=100",
    });
    const objetivo = lista
      .json()
      .data.find((fila: { fecha: string }) => fila.fecha === "2026-09-29");

    const res = await app.inject({
      method: "DELETE",
      url: `/api/v1/registros/${objetivo.id}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.registro).toMatchObject({
      fecha: "2026-09-29",
      cantidad: "20.0000",
    });

    const borrado = await app.inject({
      method: "GET",
      url: `/api/v1/registros/${objetivo.id}`,
    });
    expect(borrado.statusCode).toBe(404);

    const historial = await app.inject({
      method: "GET",
      url: `/api/v1/registros/${objetivo.id}/historial`,
    });
    expect(historial.json().data[0]).toMatchObject({
      accion: "eliminar",
      datos_nuevos: null,
      datos_anteriores: { cantidad: "20.0000" },
    });

    const producto = await app.inject({
      method: "GET",
      url: "/api/v1/productos/90000001/historial?per_page=100",
    });
    expect(producto.statusCode).toBe(200);
    expect(producto.json().meta.material).toMatchObject({
      codigo: 90000001,
      descripcion: "BOLSA TEST",
    });
    expect(
      producto.json().data.map((cambio: { accion: string }) => cambio.accion),
    ).toEqual(["eliminar", "editar", "crear"]);
    expect(producto.json().page.total).toBe(3);

    const inexistente = await app.inject({
      method: "GET",
      url: "/api/v1/productos/99999999/historial",
    });
    expect(inexistente.statusCode).toBe(404);
    expect(inexistente.json().error.codigo).toBe("PRODUCTO_NO_ENCONTRADO");
  });

  it("un cambio de material aparece en el historial de ambos productos", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&codigo=90000002&per_page=100",
    });
    const origen = lista
      .json()
      .data.find((fila: { cantidad: string }) => fila.cantidad === "30.0000");
    expect(origen).toBeTruthy();

    const cambio = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${origen.id}`,
      payload: { codigo_material: 90000001 },
    });
    expect(cambio.statusCode).toBe(200);
    expect(cambio.json().data.registro).toMatchObject({
      codigo_material: 90000001,
      descripcion: "BOLSA TEST",
      costo_total: "30.0000",
    });

    const destino = await app.inject({
      method: "GET",
      url: "/api/v1/productos/90000001/historial?per_page=100",
    });
    const desdeDestino = destino
      .json()
      .data.find(
        (fila: { fact_id: number }) => fila.fact_id === origen.id,
      );
    expect(desdeDestino).toMatchObject({
      accion: "editar",
      datos_anteriores: { codigo_material: 90000002 },
      datos_nuevos: { codigo_material: 90000001 },
    });

    const origenHistorial = await app.inject({
      method: "GET",
      url: "/api/v1/productos/90000002/historial?per_page=100",
    });
    expect(
      origenHistorial
        .json()
        .data.some(
          (fila: { fact_id: number; accion: string }) =>
            fila.fact_id === origen.id && fila.accion === "editar",
        ),
    ).toBe(true);
  });

  it("PATCH y DELETE /registros exigen sesión", async () => {
    const secreto = "secreto-de-prueba-con-mas-de-32-caracteres";
    const { token } = emitirToken("admin", secreto);
    const appMutaciones = await buildApp({
      pool,
      corsOrigins: ["http://localhost:5173"],
      logger: false,
      sesion: {
        usuarios: [{ usuario: "admin", passwordHash: "no-usado-aqui", rol: "admin" }],
        secreto,
      },
    });

    const lista = await appMutaciones.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=100",
      headers: { authorization: `Bearer ${token}` },
    });
    const objetivo = lista
      .json()
      .data.find((fila: { fecha: string }) => fila.fecha === "2026-09-08");

    const sinToken = await appMutaciones.inject({
      method: "PATCH",
      url: `/api/v1/registros/${objetivo.id}`,
      payload: { cantidad: "55" },
    });
    expect(sinToken.statusCode).toBe(401);
    expect(sinToken.json().error.codigo).toBe("SESION_REQUERIDA");

    const borrarSinToken = await appMutaciones.inject({
      method: "DELETE",
      url: `/api/v1/registros/${objetivo.id}`,
    });
    expect(borrarSinToken.statusCode).toBe(401);

    const conToken = await appMutaciones.inject({
      method: "PATCH",
      url: `/api/v1/registros/${objetivo.id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { cantidad: "55" },
    });
    expect(conToken.statusCode).toBe(200);
    expect(conToken.json().data.registro.cantidad).toBe("55.0000");

    const preflight = await appMutaciones.inject({
      method: "OPTIONS",
      url: `/api/v1/registros/${objetivo.id}`,
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "DELETE",
        "access-control-request-headers": "authorization",
      },
    });
    expect(preflight.statusCode).toBeLessThan(300);
    expect(preflight.headers["access-control-allow-methods"]).toContain("DELETE");

    await appMutaciones.close();
  });

  it("permite login de lectura y bloquea escrituras y vistas ocultas", async () => {
    const secreto = "secreto-de-prueba-con-mas-de-32-caracteres";
    const adminHash = await hashPassword("clave-admin-123");
    const lecturaHash = await hashPassword("clave-lectura-123");
    const appRoles = await buildApp({
      pool,
      corsOrigins: ["http://localhost:5173"],
      logger: false,
      sesion: {
        usuarios: [
          { usuario: "admin", passwordHash: adminHash, rol: "admin" },
          { usuario: "lectura", passwordHash: lecturaHash, rol: "lectura" },
        ],
        secreto,
      },
    });

    const loginAdmin = await appRoles.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { usuario: "admin", password: "clave-admin-123" },
    });
    expect(loginAdmin.statusCode).toBe(200);
    expect(loginAdmin.json().data.rol).toBe("admin");
    const tokenAdmin = loginAdmin.json().data.token as string;

    const loginLectura = await appRoles.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { usuario: "lectura", password: "clave-lectura-123" },
    });
    expect(loginLectura.statusCode).toBe(200);
    expect(loginLectura.json().data.rol).toBe("lectura");
    const tokenLectura = loginLectura.json().data.token as string;

    const loginIncorrecto = await appRoles.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { usuario: "lectura", password: "otra-clave" },
    });
    expect(loginIncorrecto.statusCode).toBe(401);

    const cabeceraLectura = { authorization: `Bearer ${tokenLectura}` };
    const cabeceraAdmin = { authorization: `Bearer ${tokenAdmin}` };

    for (const url of [
      "/api/v1/meta",
      "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30",
      "/api/v1/proyeccion?desde=2026-09-01&hasta=2026-09-30",
      "/api/v1/cortes/programas?desde=2026-09-01&hasta=2026-09-30",
      "/api/v1/resumen-semanal?desde=2026-09-01&hasta=2026-09-30",
      "/api/v1/registros.csv?desde=2026-09-01&hasta=2026-09-30",
    ]) {
      const permitida = await appRoles.inject({
        method: "GET",
        url,
        headers: cabeceraLectura,
      });
      expect(permitida.statusCode, url).toBe(200);
    }

    for (const url of [
      "/api/v1/cargas",
      "/api/v1/acciones-correctivas",
      "/api/v1/materiales",
      "/api/v1/catalogos",
      "/api/v1/admin/catalogos/motivos",
    ]) {
      const oculta = await appRoles.inject({
        method: "GET",
        url,
        headers: cabeceraLectura,
      });
      expect(oculta.statusCode, url).toBe(403);
      expect(oculta.json().error.codigo).toBe("PROHIBIDO");
    }

    const listaLectura = await appRoles.inject({
      method: "GET",
      url: "/api/v1/registros?desde=2026-09-01&hasta=2026-09-30&per_page=1",
      headers: cabeceraLectura,
    });
    const registroId = listaLectura.json().data[0].id as number;

    const escrituras = await Promise.all([
      appRoles.inject({
        method: "POST",
        url: "/api/v1/registros",
        headers: cabeceraLectura,
        payload: {
          fecha: "2026-09-30",
          codigo_material: 90000002,
          cantidad: "2",
          motivo: "CONTRAMUESTRA",
        },
      }),
      appRoles.inject({
        method: "POST",
        url: "/api/v1/registros/preview",
        headers: cabeceraLectura,
        payload: {
          fecha: "2026-09-30",
          codigo_material: 90000002,
          cantidad: "2",
          motivo: "CONTRAMUESTRA",
        },
      }),
      appRoles.inject({
        method: "PATCH",
        url: `/api/v1/registros/${registroId}`,
        headers: cabeceraLectura,
        payload: { cantidad: "2" },
      }),
      appRoles.inject({
        method: "DELETE",
        url: `/api/v1/registros/${registroId}`,
        headers: cabeceraLectura,
      }),
      appRoles.inject({
        method: "POST",
        url: "/api/v1/cargas",
        headers: cabeceraLectura,
      }),
    ]);
    for (const respuesta of escrituras) {
      expect(respuesta.statusCode).toBe(403);
      expect(respuesta.json().error.codigo).toBe("PROHIBIDO");
    }

    const adminCargas = await appRoles.inject({
      method: "GET",
      url: "/api/v1/cargas",
      headers: cabeceraAdmin,
    });
    expect(adminCargas.statusCode).toBe(200);

    await appRoles.close();
  });

  it("resuelve motivos y observaciones igual que el ETL", async () => {
    const desconocido = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-10-01",
        codigo_material: 90000002,
        cantidad: "3",
        motivo: "MOTIVO INVENTADO",
      },
    });
    expect(desconocido.statusCode).toBe(201);
    expect(desconocido.json().data.registro).toMatchObject({
      motivo: "SIN CLASIFICAR",
      cantidad: "3.0000",
    });
    expect(desconocido.json().data.observaciones).toEqual([
      expect.objectContaining({ codigo: "MOTIVO_NO_CATALOGADO" }),
    ]);

    const alias = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-10-02",
        codigo_material: 90000002,
        cantidad: "4",
        motivo: "MALA IMPRESIÓN",
      },
    });
    expect(alias.statusCode).toBe(201);
    expect(alias.json().data.registro.motivo).toBe("ERROR DE IMPRESIÓN");
    expect(alias.json().data.observaciones).toEqual([
      expect.objectContaining({ codigo: "MOTIVO_ALIAS" }),
    ]);

    const cantidadAlias = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${alias.json().data.registro.id}`,
      payload: { cantidad: "5", motivo: "ERROR DE IMPRESIÓN" },
    });
    expect(cantidadAlias.statusCode).toBe(200);

    const historialAlias = await app.inject({
      method: "GET",
      url: `/api/v1/registros/${alias.json().data.registro.id}/historial`,
    });
    expect(historialAlias.json().data[0]).toMatchObject({
      accion: "editar",
      datos_nuevos: {
        cantidad: "5.0000",
        motivo: "ERROR DE IMPRESIÓN",
        motivo_original: "MALA IMPRESIÓN",
      },
    });

    const atipica = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2026-10-03",
        codigo_material: 90000002,
        cantidad: "20000000",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(atipica.statusCode).toBe(201);
    expect(atipica.json().data.observaciones).toEqual([
      expect.objectContaining({ codigo: "CANTIDAD_ATIPICA" }),
    ]);

    const fueraDeCampania = await app.inject({
      method: "POST",
      url: "/api/v1/registros",
      payload: {
        fecha: "2025-12-31",
        codigo_material: 90000002,
        cantidad: "1",
        motivo: "ROTURA DE EMBALAJES",
      },
    });
    expect(fueraDeCampania.statusCode).toBe(201);
    expect(fueraDeCampania.json().data.observaciones).toEqual([
      expect.objectContaining({ codigo: "FECHA_FUERA_DE_CAMPANIA" }),
    ]);

    const editado = await app.inject({
      method: "PATCH",
      url: `/api/v1/registros/${desconocido.json().data.registro.id}`,
      payload: { motivo: "MALA IMPRESIÓN" },
    });
    expect(editado.statusCode).toBe(200);
    expect(editado.json().data.registro.motivo).toBe("ERROR DE IMPRESIÓN");
    expect(editado.json().data.observaciones).toEqual([
      expect.objectContaining({ codigo: "MOTIVO_ALIAS" }),
    ]);

    const historial = await app.inject({
      method: "GET",
      url: `/api/v1/registros/${desconocido.json().data.registro.id}/historial`,
    });
    expect(historial.json().data[0]).toMatchObject({
      accion: "editar",
      datos_nuevos: {
        motivo: "ERROR DE IMPRESIÓN",
        motivo_original: "MALA IMPRESIÓN",
      },
    });
  });
});
