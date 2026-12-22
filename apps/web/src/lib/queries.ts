import { queryOptions } from "@tanstack/react-query";

import { getJson } from "./api";
import type {
  AccionesRespuesta,
  Alerta,
  CambioHistorial,
  CargaHistorial,
  Catalogos,
  HistorialProductoRespuesta,
  Envelope,
  FilaCorte,
  FilaPareto,
  FilaResumenSemanal,
  Filtros,
  Kpis,
  MetaData,
  Pagina,
  Proyeccion,
  Registro,
  ResumenPareto,
  ResumenSemanal,
  Salud,
  SerieMensual,
  SerieSemanal,
} from "./types";

const COMUN = {
  staleTime: 60_000,
  retry: 2,
  refetchOnWindowFocus: false,
} as const;

export function paramsFiltros(filtros: Filtros): Record<string, string> {
  return {
    desde: filtros.desde,
    hasta: filtros.hasta,
    mes: filtros.mes ?? "",
    programa: filtros.programa ?? "",
    familia: filtros.familia ?? "",
    gestion: filtros.gestion ?? "",
  };
}

type Total = { eventos: number; costo: string };

export type RespuestaMensual = Envelope<SerieMensual[]> & {
  meta: { total: Total };
};

export type RespuestaSemanal = Envelope<SerieSemanal[]> & {
  resumen: ResumenSemanal;
  meta: { total: Total };
};

export type RespuestaCorte = {
  data: FilaCorte[];
  total: Total;
};

export type RespuestaPareto = {
  data: FilaPareto[];
  resumen: ResumenPareto;
};

export type RespuestaResumenSemanal = {
  data: FilaResumenSemanal[];
  total: { eventos: number; cantidad: string };
};

export type RespuestaRegistros = {
  data: Registro[];
  page: Pagina;
};

export type QueryRegistros = Filtros & {
  page: number;
  per_page: number;
  sort: "fecha" | "costo_total" | "cantidad" | "semana_iso";
  order: "asc" | "desc";
  q?: string;
  motivo?: string;
  codigo?: string;
};

export const saludQuery = queryOptions({
  queryKey: ["salud"],
  queryFn: ({ signal }) => getJson<Salud>("/api/v1/salud", {}, signal),
  ...COMUN,
});

export const cargasQuery = queryOptions({
  queryKey: ["cargas"],
  queryFn: ({ signal }) =>
    getJson<Envelope<CargaHistorial[]>>(
      "/api/v1/cargas",
      { limite: 20 },
      signal,
    ).then((respuesta) => respuesta.data),
  ...COMUN,
});

export const catalogosQuery = queryOptions({
  queryKey: ["catalogos"],
  queryFn: ({ signal }) =>
    getJson<Envelope<Catalogos>>("/api/v1/catalogos", {}, signal).then(
      (respuesta) => respuesta.data,
    ),
  ...COMUN,
});

export const metaQuery = queryOptions({
  queryKey: ["meta"],
  queryFn: ({ signal }) =>
    getJson<Envelope<MetaData>>("/api/v1/meta", {}, signal).then(
      (respuesta) => respuesta.data,
    ),
  ...COMUN,
});

export function kpisQuery(filtros: Filtros) {
  return queryOptions({
    queryKey: ["kpis", filtros],
    queryFn: ({ signal }) =>
      getJson<Envelope<Kpis>>(
        "/api/v1/kpis",
        paramsFiltros(filtros),
        signal,
      ).then((respuesta) => respuesta.data),
    ...COMUN,
  });
}

export function serieMensualQuery(filtros: Filtros) {
  return queryOptions({
    queryKey: ["serie-mensual", filtros],
    queryFn: ({ signal }) =>
      getJson<RespuestaMensual>(
        "/api/v1/series/mensual",
        paramsFiltros(filtros),
        signal,
      ),
    ...COMUN,
  });
}

export function serieSemanalQuery(filtros: Filtros) {
  return queryOptions({
    queryKey: ["serie-semanal", filtros],
    queryFn: ({ signal }) =>
      getJson<RespuestaSemanal>(
        "/api/v1/series/semanal",
        paramsFiltros(filtros),
        signal,
      ),
    ...COMUN,
  });
}

export function resumenSemanalQuery(filtros: Filtros, dias?: number[]) {
  const params = {
    ...paramsFiltros(filtros),
    dias: dias && dias.length > 0 ? dias.join(",") : "",
  };
  return queryOptions({
    queryKey: ["resumen-semanal", filtros, params.dias],
    queryFn: ({ signal }) =>
      getJson<RespuestaResumenSemanal>(
        "/api/v1/resumen-semanal",
        params,
        signal,
      ),
    ...COMUN,
  });
}

export function corteQuery(
  dimension: "motivos" | "familias" | "programas" | "gestion" | "areas",
  filtros: Filtros,
) {
  return queryOptions({
    queryKey: ["corte", dimension, filtros],
    queryFn: ({ signal }) =>
      getJson<RespuestaCorte>(
        `/api/v1/cortes/${dimension}`,
        paramsFiltros(filtros),
        signal,
      ),
    ...COMUN,
  });
}

export function paretoQuery(filtros: Filtros, limite = 15) {
  return queryOptions({
    queryKey: ["pareto", filtros, limite],
    queryFn: ({ signal }) =>
      getJson<RespuestaPareto>(
        "/api/v1/pareto",
        { ...paramsFiltros(filtros), limite },
        signal,
      ),
    ...COMUN,
  });
}

export type ParametrosProyeccion = {
  meta_reduccion?: number;
  semanas_restantes?: number;
  umbral_atipico?: number;
};

export function proyeccionQuery(
  filtros: Filtros,
  parametros: ParametrosProyeccion = {},
) {
  return queryOptions({
    queryKey: ["proyeccion", filtros, parametros],
    queryFn: ({ signal }) =>
      getJson<Envelope<Proyeccion>>(
        "/api/v1/proyeccion",
        { ...paramsFiltros(filtros), ...parametros },
        signal,
      ).then((respuesta) => respuesta.data),
    ...COMUN,
  });
}

export function alertasQuery(filtros: Filtros) {
  return queryOptions({
    queryKey: ["alertas", filtros],
    queryFn: ({ signal }) =>
      getJson<Envelope<Alerta[]>>(
        "/api/v1/alertas",
        paramsFiltros(filtros),
        signal,
      ).then((respuesta) => respuesta.data),
    ...COMUN,
  });
}

export function registroQuery(id: number) {
  return queryOptions({
    queryKey: ["registro", id],
    queryFn: ({ signal }) =>
      getJson<Envelope<Registro>>(
        `/api/v1/registros/${id}`,
        {},
        signal,
      ).then((respuesta) => respuesta.data),
    enabled: Number.isInteger(id) && id > 0,
    ...COMUN,
  });
}

export type FilaMaterial = {
  codigo: number;
  descripcion: string;
  um: string;
  familia: string;
  programa: string;
  eventos: number;
  cantidad: string;
  costo: string;
  participacion: string;
  ultimo_evento: string | null;
};

export type RespuestaMateriales = {
  data: FilaMaterial[];
  total: Total;
};

export function materialesQuery(filtros: Filtros) {
  return queryOptions({
    queryKey: ["materiales", filtros],
    queryFn: ({ signal }) =>
      getJson<RespuestaMateriales>(
        "/api/v1/materiales",
        paramsFiltros(filtros),
        signal,
      ),
    ...COMUN,
  });
}

export function historialRegistroQuery(id: number) {
  return queryOptions({
    queryKey: ["historial-registro", id],
    queryFn: ({ signal }) =>
      getJson<Envelope<CambioHistorial[]>>(
        `/api/v1/registros/${id}/historial`,
        {},
        signal,
      ).then((respuesta) => respuesta.data),
    enabled: Number.isInteger(id) && id > 0,
    ...COMUN,
  });
}

export function historialProductoQuery(
  codigo: number,
  page: number,
  perPage = 25,
) {
  return queryOptions({
    queryKey: ["historial-producto", codigo, page, perPage],
    queryFn: ({ signal }) =>
      getJson<HistorialProductoRespuesta>(
        `/api/v1/productos/${codigo}/historial`,
        { page, per_page: perPage },
        signal,
      ),
    enabled: Number.isInteger(codigo) && codigo > 0,
    ...COMUN,
  });
}

export function registrosQuery(query: QueryRegistros) {
  return queryOptions({
    queryKey: ["registros", query],
    queryFn: ({ signal }) =>
      getJson<RespuestaRegistros>(
        "/api/v1/registros",
        {
          ...paramsFiltros(query),
          page: query.page,
          per_page: query.per_page,
          sort: query.sort,
          order: query.order,
          q: query.q ?? "",
          motivo: query.motivo ?? "",
          codigo: query.codigo ?? "",
        },
        signal,
      ),
    ...COMUN,
  });
}

export function registrosSkuQuery(
  filtros: Filtros,
  codigo: number | null,
) {
  return queryOptions({
    queryKey: ["registros-sku", filtros, codigo],
    queryFn: ({ signal }) =>
      getJson<RespuestaRegistros>(
        "/api/v1/registros",
        {
          ...paramsFiltros(filtros),
          codigo,
          per_page: 100,
          sort: "fecha",
          order: "desc",
        },
        signal,
      ),
    enabled: codigo !== null,
    ...COMUN,
  });
}

export function accionesCorrectivasQuery(
  estado: string | undefined,
  prioridad: string | undefined,
  page: number,
  perPage = 25,
) {
  return queryOptions({
    queryKey: ["acciones-correctivas", estado, prioridad, page, perPage],
    queryFn: ({ signal }) =>
      getJson<AccionesRespuesta>(
        "/api/v1/acciones-correctivas",
        { estado, prioridad, page, per_page: perPage },
        signal,
      ),
  });
}
