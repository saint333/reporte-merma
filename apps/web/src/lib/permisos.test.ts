import { describe, expect, it } from "vitest";

import { puedeEscribirRol, puedeVerRuta } from "./permisos";

describe("permisos de solo lectura", () => {
  it("permite las vistas del perfil lectura", () => {
    for (const ruta of [
      "/",
      "/registros",
      "/registros/12",
      "/productos/10012345",
      "/reportes",
      "/resumen-semanal",
    ]) {
      expect(puedeVerRuta("lectura", ruta), ruta).toBe(true);
    }
  });

  it("bloquea las vistas ocultas y las acciones de escritura", () => {
    for (const ruta of [
      "/registros/nuevo",
      "/registros/12/editar",
      "/cargas",
      "/materiales",
      "/catalogos",
      "/analisis",
      "/proyecciones",
      "/programas",
      "/acciones-correctivas",
    ]) {
      expect(puedeVerRuta("lectura", ruta), ruta).toBe(false);
    }
  });

  it("el administrador puede ver todas las rutas y escribir", () => {
    expect(puedeVerRuta("admin", "/cargas")).toBe(true);
    expect(puedeVerRuta("admin", "/acciones-correctivas")).toBe(true);
    expect(puedeEscribirRol("admin")).toBe(true);
    expect(puedeEscribirRol("lectura")).toBe(false);
    expect(puedeEscribirRol(null)).toBe(false);
  });
});
