import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Card } from "primereact/card";
import { Skeleton } from "primereact/skeleton";
import { Tag } from "primereact/tag";

import { CambioHistorialItem } from "../components/history/CambioHistorialItem";
import { ErrorState } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { Dato } from "../components/ui/Dato";
import { dateLabel, decimal, integer, money4, monthLabel } from "../lib/formatters";
import { historialRegistroQuery, registroQuery } from "../lib/queries";
import { puedeEscribir } from "../lib/sesion";

const ENLACE_ACCION =
  "border-border text-ink hover:border-cyan/50 focus-visible:ring-cyan focus-visible:ring-offset-page inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-semibold transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none";

export default function RegistroDetallePage() {
  const { id } = useParams();
  const registroId = Number(id);
  const permiteEscribir = puedeEscribir();
  const valido = Number.isInteger(registroId) && registroId > 0;

  const registro = useQuery(registroQuery(registroId));
  const historial = useQuery(historialRegistroQuery(registroId));

  if (!valido) {
    return (
      <div className="space-y-4">
        <PageHeader
          eyebrow="Datos"
          titulo="Detalle del evento"
          descripcion="El identificador del evento no es válido."
        />
        <ErrorState error={new Error("El identificador del evento no es válido.")} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Datos"
        titulo={`Evento #${registroId}`}
        descripcion={
          registro.data
            ? `${registro.data.descripcion} · ${registro.data.familia} · ${registro.data.programa}`
            : "Cálculos del evento y trazabilidad de sus cambios."
        }
        acciones={
          <>
            {registro.data && (
              <Tag
                value={registro.data.motivo}
                severity="info"
                className="tag-app"
              />
            )}
            {permiteEscribir && (
              <Link to={`/registros/${registroId}/editar`} className={ENLACE_ACCION}>
                Editar evento
              </Link>
            )}
            {registro.data && (
              <Link
                to={`/productos/${registro.data.codigo_material}`}
                className={ENLACE_ACCION}
              >
                Historial del producto
              </Link>
            )}
          </>
        }
      />

      {registro.isPending ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : registro.error ? (
        <ErrorState
          error={registro.error}
          onRetry={() => void registro.refetch()}
        />
      ) : registro.data ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Card
            title="Cálculos del evento"
            subTitle="Costo y pallets se recalculan en el backend con el maestro de materiales."
          >
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              <Dato
                etiqueta="Cantidad"
                valor={`${decimal(registro.data.cantidad, 4)} ${registro.data.um}`}
                detalle={`SKU ${registro.data.codigo_material}`}
              />
              <Dato
                etiqueta="Valor unitario"
                valor={money4(registro.data.valor_unitario)}
                detalle="histórico del evento"
              />
              <Dato
                etiqueta="Costo total"
                valor={money4(registro.data.costo_total)}
                detalle="cantidad × valor unitario"
              />
              <Dato
                etiqueta="Pallets equivalentes"
                valor={decimal(registro.data.pallets_equiv, 6)}
                detalle={`${integer(registro.data.unidades_por_pallet)} un. por pallet`}
              />
              <Dato
                etiqueta="Fecha"
                valor={dateLabel(registro.data.fecha)}
                detalle={`Semana S${registro.data.semana_iso}`}
              />
              <Dato
                etiqueta="Mes"
                valor={monthLabel(registro.data.mes)}
                detalle={registro.data.mes}
              />
              <Dato
                etiqueta="Gestión"
                valor={registro.data.gestion}
                detalle={registro.data.area_responsable}
              />
              <Dato
                etiqueta="Origen"
                valor={
                  registro.data.origen_fila
                    ? `Excel · fila ${registro.data.origen_fila}`
                    : "Alta manual"
                }
                detalle={
                  registro.data.es_duplicado
                    ? "marcado como duplicado"
                    : "sin duplicado"
                }
              />
              <Dato
                etiqueta="Motivo"
                valor={registro.data.motivo}
                detalle={registro.data.programa}
              />
            </div>

            <p className="text-muted border-border mt-4 border-t pt-3 font-mono text-[11px] leading-relaxed">
              {decimal(registro.data.cantidad, 4)} {registro.data.um} ×{" "}
              {money4(registro.data.valor_unitario)} ={" "}
              {money4(registro.data.costo_total)}
              <br />
              {decimal(registro.data.cantidad, 4)} ÷{" "}
              {integer(registro.data.unidades_por_pallet)} ={" "}
              {decimal(registro.data.pallets_equiv, 6)} pallets
            </p>
          </Card>

          <Card
            title="Trazabilidad"
            subTitle="Altas, ediciones y eliminaciones registradas para este evento."
          >
            {historial.isPending ? (
              <div className="space-y-2">
                {[0, 1, 2].map((indice) => (
                  <Skeleton key={indice} className="h-20 w-full" />
                ))}
              </div>
            ) : historial.error ? (
              <ErrorState
                error={historial.error}
                onRetry={() => void historial.refetch()}
                compact
              />
            ) : !historial.data?.length ? (
              <p className="text-muted text-[11px] leading-relaxed">
                Sin cambios registrados. Los eventos importados desde el Excel
                conservan la fila de origen como rastro.
              </p>
            ) : (
              <ul className="space-y-2">
                {historial.data.map((cambio) => (
                  <CambioHistorialItem key={cambio.id} cambio={cambio} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
