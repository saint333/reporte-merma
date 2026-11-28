import { useQuery } from "@tanstack/react-query";
import { Card } from "primereact/card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Skeleton } from "primereact/skeleton";
import { Tag } from "primereact/tag";
import { Link } from "react-router-dom";

import { ErrorState } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { useFiltros } from "../lib/filters";
import { decimal, integer, money, percentFromString } from "../lib/formatters";
import { corteQuery } from "../lib/queries";
import type { FilaCorte } from "../lib/types";

export default function ProgramasPage() {
  const { filtros } = useFiltros();
  const programas = useQuery(corteQuery("programas", filtros));

  const filas = programas.data?.data ?? [];
  const total = programas.data?.total;

  function detalle(clave: string) {
    const params = new URLSearchParams({
      desde: filtros.desde,
      hasta: filtros.hasta,
      programa: clave,
    });

    return `/registros?${params.toString()}`;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Estudios"
        titulo="Programas"
        descripcion="Merma acumulada por programa del maestro de materiales. Abre un programa para ver sus registros en el corte actual."
        acciones={
          total ? (
            <>
              <Tag
                value={`${integer(filas.length)} programas`}
                severity="info"
                className="tag-app"
              />
              <Tag
                value={money(total.costo)}
                severity="warning"
                className="tag-app"
              />
            </>
          ) : undefined
        }
      />

      <Card
        title="Impacto por programa"
        subTitle="Ordenado por costo, bajo los filtros globales"
      >
        {programas.isPending ? (
          <div className="space-y-2">
            {[0, 1, 2].map((indice) => (
              <Skeleton key={indice} className="h-8 w-full" />
            ))}
          </div>
        ) : programas.error ? (
          <ErrorState
            error={programas.error}
            onRetry={() => void programas.refetch()}
            compact
          />
        ) : (
          <DataTable<FilaCorte[]>
            value={filas}
            dataKey="clave"
            size="small"
            stripedRows
            emptyMessage="No hay mermas para los filtros seleccionados."
          >
            <Column
              header="Programa"
              body={(fila: FilaCorte) => (
                <Link
                  to={detalle(fila.clave)}
                  className="text-cyan text-xs font-semibold underline underline-offset-4"
                >
                  {fila.clave}
                </Link>
              )}
            />
            <Column
              header="Eventos"
              body={(fila: FilaCorte) => integer(fila.eventos)}
              style={{ textAlign: "right" }}
            />
            <Column
              header="Costo"
              body={(fila: FilaCorte) => money(fila.costo)}
              style={{ textAlign: "right" }}
            />
            <Column
              header="Participación"
              body={(fila: FilaCorte) =>
                percentFromString(fila.participacion)
              }
              style={{ textAlign: "right" }}
            />
            <Column
              header="Pallets"
              body={(fila: FilaCorte) =>
                fila.pallets_equiv ? decimal(fila.pallets_equiv, 3) : "—"
              }
              style={{ textAlign: "right" }}
            />
          </DataTable>
        )}
      </Card>
    </div>
  );
}
