import { Tag } from "primereact/tag";

import { dateLabel, dateTimeLabel, decimal, money4 } from "../../lib/formatters";
import type { CambioHistorial, SnapshotRegistro } from "../../lib/types";

type ClaveDiff = "fecha" | "material" | "cantidad" | "motivo" | "costo_total";

const CAMPOS_DIFF: { clave: ClaveDiff; etiqueta: string }[] = [
  { clave: "fecha", etiqueta: "Fecha" },
  { clave: "material", etiqueta: "Material" },
  { clave: "cantidad", etiqueta: "Cantidad" },
  { clave: "motivo", etiqueta: "Motivo" },
  { clave: "costo_total", etiqueta: "Costo" },
];

const TONOS = {
  crear: "info",
  editar: "warning",
  eliminar: "danger",
} as const;

function valorCampo(clave: ClaveDiff, snapshot: SnapshotRegistro): string {
  switch (clave) {
    case "fecha":
      return dateLabel(snapshot.fecha);
    case "material":
      return `${snapshot.codigo_material} · ${snapshot.descripcion}`;
    case "cantidad":
      return `${decimal(snapshot.cantidad, 4)} ${snapshot.um}`;
    case "motivo":
      return snapshot.motivo;
    case "costo_total":
      return money4(snapshot.costo_total);
  }
}

export function CambioHistorialItem({ cambio }: { cambio: CambioHistorial }) {
  const antes = cambio.datos_anteriores;
  const despues = cambio.datos_nuevos;

  return (
    <li className="border-border bg-header/30 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tag
            value={cambio.accion}
            severity={TONOS[cambio.accion]}
            className="tag-app"
          />
          <span className="text-muted font-mono text-[10px]">
            evento #{cambio.fact_id}
          </span>
        </div>
        <time
          dateTime={cambio.cambiado_en}
          className="text-muted text-[11px] whitespace-nowrap"
        >
          {dateTimeLabel(cambio.cambiado_en)}
        </time>
      </div>

      {cambio.accion === "crear" && despues && (
        <p className="text-ink mt-2 text-[11px] leading-relaxed">
          {dateLabel(despues.fecha)} · {decimal(despues.cantidad, 4)}{" "}
          {despues.um} de {despues.descripcion} por {despues.motivo} ·{" "}
          <span className="font-semibold">{money4(despues.costo_total)}</span>
        </p>
      )}

      {cambio.accion === "eliminar" && antes && (
        <p className="mt-2 text-[11px] leading-relaxed text-red-300">
          Eliminado: {dateLabel(antes.fecha)} · {decimal(antes.cantidad, 4)}{" "}
          {antes.um} de {antes.descripcion} por {antes.motivo} ·{" "}
          {money4(antes.costo_total)}
        </p>
      )}

      {cambio.accion === "editar" && antes && despues && (
        <ul className="mt-2 space-y-1">
          {CAMPOS_DIFF.map(({ clave, etiqueta }) => {
            const anterior = valorCampo(clave, antes);
            const nuevo = valorCampo(clave, despues);
            if (anterior === nuevo) return null;

            return (
              <li key={clave} className="text-muted text-[11px]">
                <span className="text-ink font-medium">{etiqueta}:</span>{" "}
                <span className="text-red-300 line-through decoration-red-300/50">
                  {anterior}
                </span>{" "}
                → <span className="text-green">{nuevo}</span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
