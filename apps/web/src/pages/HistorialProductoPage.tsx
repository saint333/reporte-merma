import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "primereact/button";
import { Link, useParams } from "react-router-dom";

import { CambioHistorialItem } from "../components/history/CambioHistorialItem";
import { ColdStartNotice } from "../components/feedback/ColdStartNotice";
import { ErrorState } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { Card } from "primereact/card";
import { Tag } from "primereact/tag";
import { Skeleton } from "primereact/skeleton";
import { integer } from "../lib/formatters";
import { historialProductoQuery } from "../lib/queries";

export default function HistorialProductoPage() {
  const { codigo } = useParams();
  const codigoProducto = Number(codigo);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [codigoProducto]);

  const historial = useQuery(historialProductoQuery(codigoProducto, page));

  if (!Number.isInteger(codigoProducto) || codigoProducto <= 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          eyebrow="Historial"
          titulo="Historial del producto"
          descripcion="El código del producto no es válido."
        />
        <ErrorState error={new Error("El código del producto no es válido.")} />
      </div>
    );
  }

  const material = historial.data?.meta.material;
  const total = historial.data?.page.total ?? 0;
  const paginas = historial.data?.page.pages ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Historial"
        titulo={material?.descripcion ?? "Historial del producto"}
        descripcion={
          material
            ? `SKU ${material.codigo} · ${material.familia} · ${material.programa} · ${material.um}`
            : "Altas, ediciones y eliminaciones de cada evento del producto."
        }
        acciones={
          <>
            <Tag
              value={`${integer(total)} cambios`}
              severity="info"
              className="tag-app"
            />
            <Link
              to={`/registros?q=${codigoProducto}`}
              className="border-border text-ink hover:border-cyan/50 focus-visible:ring-cyan focus-visible:ring-offset-page inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-semibold transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              Ver registros
            </Link>
          </>
        }
      />

      {historial.isPending && historial.failureCount > 0 && <ColdStartNotice />}

      <Card
        header={
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-ink text-sm font-semibold">
                Cambios registrados
              </h2>
              <p className="text-muted mt-1 text-xs leading-relaxed">
                De la más reciente a la más antigua. Los eventos cargados desde
                el Excel aparecen con su alta inicial.
              </p>
            </div>
            <div className="shrink-0">
              {historial.data ? (
                <span className="text-muted text-[11px]">
                  Página {page} de {Math.max(1, paginas)}
                </span>
              ) : undefined}
            </div>
          </div>
        }
      >
        {historial.isPending ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((indice) => (
              <Skeleton key={indice} className="h-20 w-full" />
            ))}
          </div>
        ) : historial.error ? (
          <ErrorState
            error={historial.error}
            onRetry={() => void historial.refetch()}
            compact
          />
        ) : !historial.data?.data.length ? (
          <p className="text-muted text-xs">
            Este producto todavía no tiene cambios registrados.
          </p>
        ) : (
          <ul className="space-y-2">
            {historial.data.data.map((cambio) => (
              <CambioHistorialItem key={cambio.id} cambio={cambio} />
            ))}
          </ul>
        )}

        {historial.data && total > 0 && (
          <div className="border-border mt-4 flex items-center justify-between gap-2 border-t pt-3">
            <p className="text-muted text-[11px]">
              {integer(total)} cambios registrados
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                label="Anterior"
                icon="pi pi-chevron-left"
                size="small"
                outlined
                severity="secondary"
                disabled={page <= 1}
                onClick={() => setPage((actual) => Math.max(1, actual - 1))}
              />
              <Button
                type="button"
                label="Siguiente"
                icon="pi pi-chevron-right"
                iconPos="right"
                size="small"
                outlined
                severity="secondary"
                disabled={page >= paginas}
                onClick={() => setPage((actual) => actual + 1)}
              />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
