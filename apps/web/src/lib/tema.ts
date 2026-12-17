import { useCallback, useEffect, useState } from "react";

export type PreferenciaTema = "oscuro" | "claro" | "sistema";
export type TemaResuelto = "dark" | "light";

export const CLAVE_TEMA = "merma-tema";

const HOJAS: Record<TemaResuelto, string> = {
  dark: "/themes/lara-dark-teal.css",
  light: "/themes/lara-light-teal.css",
};

export function esPreferenciaTema(valor: unknown): valor is PreferenciaTema {
  return valor === "oscuro" || valor === "claro" || valor === "sistema";
}

export function leerPreferenciaTema(
  almacen?: Pick<Storage, "getItem">,
): PreferenciaTema {
  try {
    const fuente = almacen ?? (typeof localStorage !== "undefined" ? localStorage : null);
    const valor = fuente?.getItem(CLAVE_TEMA);
    return esPreferenciaTema(valor) ? valor : "sistema";
  } catch {
    return "sistema";
  }
}

export function resolverTema(
  preferencia: PreferenciaTema,
  prefiereOscuro: boolean,
): TemaResuelto {
  if (preferencia === "sistema") return prefiereOscuro ? "dark" : "light";
  return preferencia === "oscuro" ? "dark" : "light";
}

function prefiereOscuroSistema(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function aplicarTema(preferencia: PreferenciaTema): TemaResuelto {
  const resuelto = resolverTema(preferencia, prefiereOscuroSistema());
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resuelto;
    const enlace = document.getElementById("tema-prime");
    if (enlace instanceof HTMLLinkElement) {
      const destino = HOJAS[resuelto];
      if (!enlace.getAttribute("href")?.endsWith(destino)) {
        enlace.setAttribute("href", destino);
      }
    }
  }
  return resuelto;
}

export function guardarPreferenciaTema(preferencia: PreferenciaTema): void {
  try {
    localStorage.setItem(CLAVE_TEMA, preferencia);
  } catch {
    // Sin almacenamiento disponible: el tema se aplica solo en esta sesión.
  }
  aplicarTema(preferencia);
}

export function useTema() {
  const [preferencia, setPreferencia] = useState<PreferenciaTema>(() =>
    leerPreferenciaTema(),
  );

  useEffect(() => {
    aplicarTema(preferencia);
    if (
      preferencia !== "sistema" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const consulta = window.matchMedia("(prefers-color-scheme: dark)");
    const alCambiar = () => aplicarTema("sistema");
    consulta.addEventListener("change", alCambiar);
    return () => consulta.removeEventListener("change", alCambiar);
  }, [preferencia]);

  const cambiar = useCallback((valor: PreferenciaTema) => {
    guardarPreferenciaTema(valor);
    setPreferencia(valor);
  }, []);

  return { preferencia, cambiar };
}
