import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { registrarErrores } from "../src/http/errores.js";

describe("errores de validación", () => {
  it("ZodError responde 422 con el campo y el mensaje", async () => {
    const app = Fastify({ logger: false });
    registrarErrores(app);
    app.post("/valida", async (request) => z.object({ titulo: z.string().min(3) }).parse(request.body));

    const res = await app.inject({ method: "POST", url: "/valida", payload: { titulo: "a" } });

    expect(res.statusCode).toBe(422);
    expect(res.json().error.codigo).toBe("VALIDACION_INVALIDA");
    expect(res.json().error.detalle[0].campo).toBe("titulo");
    await app.close();
  });
});

describe("errores no controlados", () => {
  it("500 incluye el id de la solicitud en detalle", async () => {
    const app = Fastify({ logger: false });
    registrarErrores(app);
    app.get("/fallo", async () => {
      throw new Error("boom");
    });

    const res = await app.inject({ method: "GET", url: "/fallo" });

    expect(res.statusCode).toBe(500);
    expect(res.json().error.codigo).toBe("ERROR_INTERNO");
    expect(res.json().error.detalle.id_incidente).toBeTruthy();
    await app.close();
  });
});
