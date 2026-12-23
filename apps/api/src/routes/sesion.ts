import type { FastifyInstance, FastifyRequest } from "fastify";

import { ErrorApi } from "../http/errores.js";
import {
  emitirToken,
  verificarPassword,
  verificarToken,
  type Rol,
  type UsuarioSesion,
} from "../http/sesion.js";
import { envelope } from "../http/respuesta.js";

export type OpcionesSesion = {
  usuarios: UsuarioSesion[];
  secreto: string;
};

/** Rutas que no exigen sesión aunque la API tenga login configurado. */
const RUTAS_PUBLICAS = new Set([
  "/api/v1/salud",
  "/api/v1/auth/login",
]);

/** Rutas de vistas ocultas para el rol de solo lectura. */
const RUTAS_PROHIBIDAS_LECTURA: RegExp[] = [
  /^\/api\/v1\/cargas(?:\/.*)?$/,
  /^\/api\/v1\/acciones-correctivas(?:\/.*)?$/,
  /^\/api\/v1\/materiales$/,
  /^\/api\/v1\/catalogos$/,
  /^\/api\/v1\/admin\/catalogos(?:\/.*)?$/,
];

export function extraerBearer(cabecera: unknown): string | null {
  if (typeof cabecera !== "string") return null;
  const coincidencia = /^Bearer\s+(.+)$/i.exec(cabecera.trim());
  return coincidencia?.[1] ?? null;
}

export function registrarSesion(
  app: FastifyInstance,
  opciones: OpcionesSesion,
): void {
  // Sin este hook la API sigue igual; con él, toda ruta /api/v1 exige sesión
  // excepto salud y login. El rol lectura no puede escribir ni abrir vistas ocultas.
  app.addHook("onRequest", async (request: FastifyRequest) => {
    const ruta = (request.routeOptions as { url?: string }).url;
    if (!ruta || !ruta.startsWith("/api/v1/")) return;
    if (RUTAS_PUBLICAS.has(ruta)) return;

    const sesion = verificarToken(
      extraerBearer(request.headers.authorization),
      opciones.secreto,
    );
    if (!sesion) {
      throw new ErrorApi(
        "SESION_REQUERIDA",
        "Inicia sesión para consultar la API.",
        null,
        401,
      );
    }

    if (sesion.rol !== "lectura") return;

    const escritura = !["GET", "HEAD", "OPTIONS"].includes(request.method);
    const rutaProhibida = RUTAS_PROHIBIDAS_LECTURA.some((patron) =>
      patron.test(request.url.split("?")[0] ?? ""),
    );

    if (escritura || rutaProhibida) {
      throw new ErrorApi(
        "PROHIBIDO",
        "No tienes permiso para realizar esta acción.",
        null,
        403,
      );
    }
  });

  app.post<{ Body: { usuario?: unknown; password?: unknown } }>(
    "/api/v1/auth/login",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["Sistema"],
        summary: "Inicia sesión y devuelve un token de 8 horas",
        body: {
          type: "object",
          required: ["usuario", "password"],
          additionalProperties: false,
          properties: {
            usuario: { type: "string", minLength: 1, maxLength: 120 },
            password: { type: "string", minLength: 1, maxLength: 512 },
          },
        },
      },
    },
    async (request) => {
      const usuario = String(request.body.usuario ?? "");
      const password = String(request.body.password ?? "");

      const candidato = opciones.usuarios.find((item) => item.usuario === usuario);
      const hash = candidato?.passwordHash ?? opciones.usuarios[0]?.passwordHash ?? "";
      const passwordOk = await verificarPassword(password, hash);

      if (!candidato || !passwordOk) {
        throw new ErrorApi(
          "CREDENCIALES_INVALIDAS",
          "Usuario o contraseña incorrectos.",
          null,
          401,
        );
      }

      const { token, expira } = emitirToken(
        candidato.usuario,
        opciones.secreto,
        undefined,
        candidato.rol,
      );
      return envelope({
        token,
        tipo: "Bearer",
        expira: new Date(expira * 1000).toISOString(),
        usuario: candidato.usuario,
        rol: candidato.rol satisfies Rol,
      });
    },
  );
}
