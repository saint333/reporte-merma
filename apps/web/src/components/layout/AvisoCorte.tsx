import { useQuery } from "@tanstack/react-query";

import { dateLabel } from "../../lib/formatters";
import { avisoCorte, useFiltros } from "../../lib/filters";
import { metaQuery } from "../../lib/queries";

export function AvisoCorte() {
  const { filtros, aplicarVista } = useFiltros();
  const meta = useQuery(metaQuery);
  const aviso = avisoCorte(filtros, meta.data);

  if (!aviso) return null;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pt-3 lg:px-6">
      <div
        role="status"
        className="border-amber/40 bg-amber/10 text-ink flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-[11px] leading-relaxed"
      >
        <p>
          Campaña cerrada al {dateLabel(filtros.hasta)}: no incluye datos
          posteriores. El registro tiene datos hasta el {dateLabel(aviso.max)}.
        </p>
        <button
          type="button"
          onClick={() => aplicarVista(meta.data?.rango.min ?? filtros.desde, aviso.max)}
          className="text-cyan font-semibold underline underline-offset-4"
        >
          Ver todo el registro
        </button>
      </div>
    </div>
  );
}
