import { describe, expect, it } from "vitest";

import { leerPreferenciaTema, resolverTema } from "./tema";

describe("resolverTema", () => {
  it("respeta la preferencia manual", () => {
    expect(resolverTema("oscuro", false)).toBe("dark");
    expect(resolverTema("claro", true)).toBe("light");
  });

  it("sigue al sistema cuando la preferencia es sistema", () => {
    expect(resolverTema("sistema", true)).toBe("dark");
    expect(resolverTema("sistema", false)).toBe("light");
  });
});

describe("leerPreferenciaTema", () => {
  it("usa sistema si no hay valor guardado o es inválido", () => {
    const vacio = { getItem: () => null };
    const invalido = { getItem: () => "morado" };
    const claro = { getItem: () => "claro" };
    expect(leerPreferenciaTema(vacio)).toBe("sistema");
    expect(leerPreferenciaTema(invalido)).toBe("sistema");
    expect(leerPreferenciaTema(claro)).toBe("claro");
  });
});
