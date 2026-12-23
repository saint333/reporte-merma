import { ErrorApi } from "./errores.js";
import { verificarToken, type Rol, type Sesion } from "./sesion.js";

/**
 * Con sesión configurada, la escritura exige un Bearer válido con rol permitido.
 * Sin sesión configurada (solo desarrollo y pruebas) la escritura queda abierta.
 */
export function exigirAutorizacion(
  sesion: { secreto: string } | null,
  bearer: string | null,
  rolesPermitidos: Rol[] = ["admin"],
): Sesion | null {
  if (!sesion) return null;

  const actual = verificarToken(bearer, sesion.secreto);
  if (!actual) {
    throw new ErrorApi(
      "NO_AUTORIZADO",
      "Inicia sesión para realizar esta acción.",
      null,
      401,
    );
  }

  if (!rolesPermitidos.includes(actual.rol)) {
    throw new ErrorApi(
      "PROHIBIDO",
      "No tienes permiso para realizar esta acción.",
      null,
      403,
    );
  }

  return actual;
}
