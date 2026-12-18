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
import {
  dateLabel,
  decimal,
  integer,
  money,
  percentFromString,
} from "../lib/formatters";
import { materialesQuery, type FilaMaterial } from "../lib/queries";

export default function MaterialesPage() {
  const { filtros } = useFiltros();
  const materiales = useQuery(materialesQuery(filtros));

  const filas = materiales.data?.data ?? [];
  const total = materiales.data?.total;
  const sinPrecio = filas.filter((fila) => Number(fila.costo) === 0).length;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Datos"
        titulo="Materiales"
        descripcion={
          sinPrecio > 0
            ? `Acumulados de merma por SKU en el corte seleccionado. Incluye ${integer(sinPrecio)} ${sinPrecio === 1 ? "SKU" : "SKUs"} con eventos de costo $0.00 sin valor unitario: cuentan como SKU con merma, pero no suman al costo. Abre un material para ver su historial de cambios.`
            : "Acumulados de merma por SKU en el corte seleccionado. Abre un material para ver su historial de cambios."
        }
        acciones={
          total ? (
            <>
              <Tag
                value={`${integer(filas.length)} materiales`}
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
        title="Acumulados por material"
        subTitle="Ordenado por costo, bajo los filtros globales"
      >
        {materiales.isPending ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((indice) => (
              <Skeleton key={indice} className="h-8 w-full" />
            ))}
          </div>
        ) : materiales.error ? (
          <ErrorState
            error={materiales.error}
            onRetry={() => void materiales.refetch()}
            compact
          />
        ) : (
          <DataTable<FilaMaterial[]>
            value={filas}
            dataKey="codigo"
            size="small"
            stripedRows
            emptyMessage="No hay mermas para los filtros seleccionados."
            paginator={filas.length > 25}
            rows={25}
          >
            <Column
              header="SKU"
              body={(fila: FilaMaterial) => (
                <Link
                  to={`/productos/${fila.codigo}`}
                  className="text-cyan font-mono text-xs underline underline-offset-4"
                >
                  {fila.codigo}
                </Link>
              )}
              style={{ width: "7rem" }}
            />
            <Column field="descripcion" header="Material" />
            <Column field="familia" header="Familia" />
            <Column field="programa" header="Programa" />
            <Column
              header="Eventos"
              body={(fila: FilaMaterial) => integer(fila.eventos)}
              style={{ textAlign: "right" }}
            />
            <Column
              header="Cantidad"
              body={(fila: FilaMaterial) => `${decimal(fila.cantidad, 2)} ${fila.um}`}
              style={{ textAlign: "right" }}
            />
            <Column
              header="Costo"
              body={(fila: FilaMaterial) => money(fila.costo)}
              style={{ textAlign: "right" }}
            />
            <Column
              header="Participación"
              body={(fila: FilaMaterial) => percentFromString(fila.participacion)}
              style={{ textAlign: "right" }}
            />
            <Column
              header="Último evento"
              body={(fila: FilaMaterial) =>
                fila.ultimo_evento ? dateLabel(fila.ultimo_evento) : "—"
              }
            />
          </DataTable>
        )}
      </Card>
    </div>
  );
}
