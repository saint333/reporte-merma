import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { metaQuery } from "./queries";
import type { Filtros, MetaData } from "./types";

export { paramsFiltros } from "./queries";

export const CAMPANIA = {
  id: "campania-28s",
  desde: "2026-05-08",
  hasta: "2026-11-11",
} as const;

const DIMENSIONES = ["mes", "programa", "familia", "gestion"] as const;
export type Dimension = (typeof DIMENSIONES)[number];

export function rangoInicial(
  desde: string | null,
  hasta: string | null,
  meta: Pick<MetaData, "rango"> | undefined,
): Pick<Filtros, "desde" | "hasta"> {
  return {
    desde: desde || meta?.rango.min || CAMPANIA.desde,
    hasta: hasta || meta?.rango.max || CAMPANIA.hasta,
  };
}

export function useFiltros() {
  const [searchParams, setSearchParams] = useSearchParams();
  const meta = useQuery(metaQuery);
  const rango = rangoInicial(
    searchParams.get("desde"),
    searchParams.get("hasta"),
    meta.data,
  );

  const filtros: Filtros = {
    ...rango,
    mes: searchParams.get("mes") ?? undefined,
    programa: searchParams.get("programa") ?? undefined,
    familia: searchParams.get("familia") ?? undefined,
    gestion: searchParams.get("gestion") ?? undefined,
  };

  useEffect(() => {
    if (searchParams.has("desde") && searchParams.has("hasta")) return;
    const minimo = meta.data?.rango.min;
    const maximo = meta.data?.rango.max;
    if (!minimo || !maximo) return;

    const siguiente = new URLSearchParams(searchParams);
    if (!siguiente.get("desde")) siguiente.set("desde", minimo);
    if (!siguiente.get("hasta")) siguiente.set("hasta", maximo);
    setSearchParams(siguiente, { replace: true });
  }, [searchParams, setSearchParams, meta.data?.rango.min, meta.data?.rango.max]);

  function actualizar(mutacion: (siguiente: URLSearchParams) => void) {
    const siguiente = new URLSearchParams(searchParams);
    mutacion(siguiente);
    setSearchParams(siguiente);
  }

  function setFiltro(dimension: Dimension, valor: string) {
    actualizar((siguiente) => {
      siguiente.delete("page");
      if (valor) siguiente.set(dimension, valor);
      else siguiente.delete(dimension);
    });
  }

  function aplicarVista(desde: string, hasta: string) {
    actualizar((siguiente) => {
      siguiente.set("desde", desde);
      siguiente.set("hasta", hasta);
      siguiente.delete("page");
    });
  }

  function limpiar() {
    actualizar((siguiente) => {
      for (const dimension of DIMENSIONES) siguiente.delete(dimension);
      siguiente.delete("page");
    });
  }

  const hayFiltros = DIMENSIONES.some((dimension) => Boolean(filtros[dimension]));

  return {
    filtros,
    setFiltro,
    aplicarVista,
    limpiar,
    hayFiltros,
  };
}

export function avisoCorte(
  filtros: Pick<Filtros, "desde" | "hasta">,
  meta: Pick<MetaData, "rango" | "vistas"> | undefined,
): { max: string } | null {
  const max = meta?.rango.max;
  if (!max || max <= filtros.hasta) return null;

  const vista = meta.vistas.find(
    (opcion) => opcion.desde === filtros.desde && opcion.hasta === filtros.hasta,
  );
  return vista?.id === CAMPANIA.id ? { max } : null;
}
