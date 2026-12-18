import { Tag } from "primereact/tag";

import { cx } from "../../lib/cx";
import { money } from "../../lib/formatters";
import type { Proyeccion } from "../../lib/types";

export function EscenariosProyeccion({
  escenarios,
  semanasRestantes = 6,
}: {
  escenarios: Proyeccion["escenarios"];
  semanasRestantes?: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {escenarios.map((escenario) => (
        <div
          key={escenario.id}
          className={cx(
            "border-border rounded-md border p-4",
            escenario.id === "meta"
              ? "bg-green/5 border-green/30"
              : "bg-header/40",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-muted text-[10px] font-medium tracking-[0.1em] uppercase">
              {escenario.nombre}
            </p>
            {escenario.id === "meta" && (
              <Tag value="objetivo" severity="info" className="tag-app" />
            )}
          </div>
          <p
            className={cx(
              "mt-2 text-2xl font-semibold tabular-nums",
              escenario.id === "meta" ? "text-green" : "text-ink",
            )}
          >
            {money(escenario.cierre)}
          </p>
          <dl className="text-muted mt-3 space-y-1 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt>Tasa semanal</dt>
              <dd className="text-ink tabular-nums">{money(escenario.tasa)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>
                Próximas {semanasRestantes}{" "}
                {semanasRestantes === 1 ? "semana" : "semanas"}
              </dt>
              <dd className="text-ink tabular-nums">
                {money(escenario.proyeccion_6s)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>Ahorro vs tendencial</dt>
              <dd className="text-ink tabular-nums">
                {money(escenario.ahorro)}
              </dd>
            </div>
          </dl>
        </div>
      ))}
    </div>
  );
}
