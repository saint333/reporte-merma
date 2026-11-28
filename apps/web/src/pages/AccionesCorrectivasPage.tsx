import { useEffect, useRef, useState, type FormEvent } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "primereact/button";
import { Column } from "primereact/column";
import { ConfirmDialog, confirmDialog } from "primereact/confirmdialog";
import { DataTable } from "primereact/datatable";
import { Dialog } from "primereact/dialog";
import { Dropdown } from "primereact/dropdown";
import { InputNumber } from "primereact/inputnumber";
import { InputText } from "primereact/inputtext";
import { Tag } from "primereact/tag";
import { Toast } from "primereact/toast";
import { useSearchParams } from "react-router-dom";

import { ErrorState, mensajeDeError } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { CLASE_ETIQUETA, CLASE_INPUT } from "../components/ui/estilos";
import { eliminarAccion, guardarAccion } from "../lib/api";
import { money } from "../lib/formatters";
import { accionesCorrectivasQuery, catalogosQuery } from "../lib/queries";
import {
  ESTADOS_ACCION,
  PRIORIDADES_ACCION,
  type AccionCorrectiva,
  type EntradaAccion,
} from "../lib/types";

const VACIO: EntradaAccion = {
  titulo: "",
  motivo_codigo: null,
  codigo_material: null,
  familia: null,
  area_responsable: "",
  responsable: null,
  prioridad: "Media",
  estado: "Pendiente",
  descripcion: null,
  fecha_objetivo: null,
  resultado: null,
  ahorro_estimado: null,
  ahorro_comprobado: null,
};

const SEVERIDAD_PRIORIDAD: Record<string, "danger" | "warning" | "info"> = {
  Alta: "danger",
  Media: "warning",
  Baja: "info",
};

function aEntrada(accion: AccionCorrectiva): EntradaAccion {
  return {
    titulo: accion.titulo,
    motivo_codigo: accion.motivo_codigo,
    codigo_material: accion.codigo_material,
    familia: accion.familia,
    area_responsable: accion.area_responsable,
    responsable: accion.responsable,
    prioridad: accion.prioridad,
    estado: accion.estado,
    descripcion: accion.descripcion,
    fecha_objetivo: accion.fecha_objetivo,
    resultado: accion.resultado,
    ahorro_estimado: accion.ahorro_estimado === null ? null : Number(accion.ahorro_estimado),
    ahorro_comprobado:
      accion.ahorro_comprobado === null ? null : Number(accion.ahorro_comprobado),
  };
}

export function AccionesCorrectivasPage() {
  const queryClient = useQueryClient();
  const toast = useRef<Toast>(null);
  const [estado, setEstado] = useState<string | undefined>();
  const [prioridad, setPrioridad] = useState<string | undefined>();
  const [pagina, setPagina] = useState(1);
  const [perPage] = useState(25);
  const [editando, setEditando] = useState<AccionCorrectiva | "nueva" | null>(null);
  const [borrador, setBorrador] = useState<EntradaAccion>(VACIO);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [parametros, setParametros] = useSearchParams();

  // Llegada desde el catálogo de motivos: abre una acción nueva precargada.
  useEffect(() => {
    const motivo = parametros.get("motivo");
    if (!motivo) return;
    const recomendacion = parametros.get("recomendacion");
    setBorrador({
      ...VACIO,
      motivo_codigo: motivo,
      titulo: `Corregir: ${motivo}`,
      descripcion: recomendacion || null,
    });
    setError(null);
    setEditando("nueva");
    setParametros({}, { replace: true });
  }, [parametros, setParametros]);

  const consulta = useQuery({
    ...accionesCorrectivasQuery(estado, prioridad, pagina, perPage),
    placeholderData: keepPreviousData,
  });
  const catalogos = useQuery(catalogosQuery);

  const motivos = (catalogos.data?.motivos ?? []).map((m) => ({
    label: m.codigo,
    value: m.codigo,
  }));

  function abrirNueva() {
    setBorrador(VACIO);
    setError(null);
    setEditando("nueva");
  }

  function abrirEdicion(accion: AccionCorrectiva) {
    setBorrador(aEntrada(accion));
    setError(null);
    setEditando(accion);
  }

  function actualizar<K extends keyof EntradaAccion>(campo: K, valor: EntradaAccion[K]) {
    setBorrador((previo) => ({ ...previo, [campo]: valor }));
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (borrador.titulo.trim().length < 3) {
      setError("El título debe tener al menos 3 caracteres.");
      return;
    }
    if (!borrador.area_responsable.trim()) {
      setError("El área responsable es obligatoria.");
      return;
    }
    setGuardando(true);
    try {
      const id = editando === "nueva" || editando === null ? null : editando.id;
      await guardarAccion(id, borrador);
      await queryClient.invalidateQueries({ queryKey: ["acciones-correctivas"] });
      toast.current?.show({
        severity: "success",
        summary: id === null ? "Acción creada" : "Acción actualizada",
        life: 3000,
      });
      setEditando(null);
    } catch (fallo) {
      setError(mensajeDeError(fallo).mensaje);
    } finally {
      setGuardando(false);
    }
  }

  function confirmarEliminar(accion: AccionCorrectiva) {
    confirmDialog({
      message: `¿Eliminar la acción "${accion.titulo}"? Esta operación no se puede deshacer.`,
      header: "Confirmar eliminación",
      icon: "pi pi-exclamation-triangle",
      acceptLabel: "Eliminar",
      rejectLabel: "Cancelar",
      acceptClassName: "p-button-danger",
      accept: async () => {
        try {
          await eliminarAccion(accion.id);
          await queryClient.invalidateQueries({ queryKey: ["acciones-correctivas"] });
          toast.current?.show({ severity: "success", summary: "Acción eliminada", life: 3000 });
        } catch (fallo) {
          toast.current?.show({
            severity: "error",
            summary: "No se pudo eliminar",
            detail: mensajeDeError(fallo).mensaje,
            life: 5000,
          });
        }
      },
    });
  }

  const paginacion = consulta.data?.meta;
  const totalPaginas = paginacion ? Math.max(1, Math.ceil(paginacion.total / perPage)) : 1;

  return (
    <div className="flex flex-col gap-4">
      <Toast ref={toast} />
      <ConfirmDialog />
      <PageHeader
        eyebrow="Seguimiento"
        titulo="Acciones correctivas"
        descripcion="Seguimiento de acciones derivadas de los motivos de merma, con responsable, prioridad y ahorro comprobado."
        acciones={
          <Button label="Nueva acción" icon="pi pi-plus" onClick={abrirNueva} />
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <span className={CLASE_ETIQUETA}>Estado</span>
          <Dropdown
            value={estado}
            options={ESTADOS_ACCION.map((e) => ({ label: e, value: e }))}
            onChange={(e) => {
              setEstado(e.value ?? undefined);
              setPagina(1);
            }}
            showClear
            placeholder="Todos"
            className="w-48"
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className={CLASE_ETIQUETA}>Prioridad</span>
          <Dropdown
            value={prioridad}
            options={PRIORIDADES_ACCION.map((p) => ({ label: p, value: p }))}
            onChange={(e) => {
              setPrioridad(e.value ?? undefined);
              setPagina(1);
            }}
            showClear
            placeholder="Todas"
            className="w-40"
          />
        </div>
      </div>

      {consulta.isError ? (
        <ErrorState error={consulta.error} onRetry={() => consulta.refetch()} />
      ) : (
        <DataTable
          value={consulta.data?.data ?? []}
          loading={consulta.isPending}
          emptyMessage="No hay acciones correctivas con estos filtros."
          stripedRows
          size="small"
          dataKey="id"
        >
          <Column field="titulo" header="Título" />
          <Column field="motivo_codigo" header="Motivo" body={(a: AccionCorrectiva) => a.motivo_codigo ?? "—"} />
          <Column field="area_responsable" header="Área" />
          <Column field="responsable" header="Responsable" body={(a: AccionCorrectiva) => a.responsable ?? "—"} />
          <Column
            field="prioridad"
            header="Prioridad"
            body={(a: AccionCorrectiva) => (
              <Tag value={a.prioridad} severity={SEVERIDAD_PRIORIDAD[a.prioridad]} />
            )}
          />
          <Column field="estado" header="Estado" />
          <Column field="fecha_objetivo" header="Fecha objetivo" body={(a: AccionCorrectiva) => a.fecha_objetivo ?? "—"} />
          <Column
            header="Ahorro est. / comprob."
            body={(a: AccionCorrectiva) =>
              `${a.ahorro_estimado === null ? "—" : money(Number(a.ahorro_estimado))} / ${
                a.ahorro_comprobado === null ? "—" : money(Number(a.ahorro_comprobado))
              }`
            }
          />
          <Column
            header="Acciones"
            body={(a: AccionCorrectiva) => (
              <div className="flex gap-1">
                <Button icon="pi pi-pencil" text rounded aria-label="Editar" onClick={() => abrirEdicion(a)} />
                <Button
                  icon="pi pi-trash"
                  text
                  rounded
                  severity="danger"
                  aria-label="Eliminar"
                  onClick={() => confirmarEliminar(a)}
                />
              </div>
            )}
          />
        </DataTable>
      )}

      {paginacion && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted">
            {paginacion.total} acciones · página {pagina} de {totalPaginas}
          </span>
          <div className="flex gap-2">
            <Button label="Anterior" text disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} />
            <Button
              label="Siguiente"
              text
              disabled={pagina >= totalPaginas}
              onClick={() => setPagina((p) => p + 1)}
            />
          </div>
        </div>
      )}

      <Dialog
        header={editando === "nueva" ? "Nueva acción correctiva" : "Editar acción correctiva"}
        visible={editando !== null}
        onHide={() => setEditando(null)}
        style={{ width: "min(640px, 95vw)" }}
        modal
      >
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>Título</span>
            <InputText
              className={CLASE_INPUT}
              value={borrador.titulo}
              onChange={(e) => actualizar("titulo", e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Motivo relacionado</span>
              <Dropdown
                value={borrador.motivo_codigo}
                options={motivos}
                onChange={(e) => actualizar("motivo_codigo", e.value ?? null)}
                showClear
                placeholder="Sin motivo"
                filter
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Área responsable</span>
              <InputText
                className={CLASE_INPUT}
                value={borrador.area_responsable}
                onChange={(e) => actualizar("area_responsable", e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Responsable</span>
              <InputText
                className={CLASE_INPUT}
                value={borrador.responsable ?? ""}
                onChange={(e) => actualizar("responsable", e.target.value || null)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Fecha objetivo</span>
              <InputText
                className={CLASE_INPUT}
                type="date"
                value={borrador.fecha_objetivo ?? ""}
                onChange={(e) => actualizar("fecha_objetivo", e.target.value || null)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Prioridad</span>
              <Dropdown
                value={borrador.prioridad}
                options={PRIORIDADES_ACCION.map((p) => ({ label: p, value: p }))}
                onChange={(e) => actualizar("prioridad", e.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Estado</span>
              <Dropdown
                value={borrador.estado}
                options={ESTADOS_ACCION.map((s) => ({ label: s, value: s }))}
                onChange={(e) => actualizar("estado", e.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Ahorro estimado (USD)</span>
              <InputNumber
                value={borrador.ahorro_estimado}
                onValueChange={(e) => actualizar("ahorro_estimado", e.value ?? null)}
                mode="currency"
                currency="USD"
                min={0}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={CLASE_ETIQUETA}>Ahorro comprobado (USD)</span>
              <InputNumber
                value={borrador.ahorro_comprobado}
                onValueChange={(e) => actualizar("ahorro_comprobado", e.value ?? null)}
                mode="currency"
                currency="USD"
                min={0}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>Descripción</span>
            <InputText
              className={CLASE_INPUT}
              value={borrador.descripcion ?? ""}
              onChange={(e) => actualizar("descripcion", e.target.value || null)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={CLASE_ETIQUETA}>Resultado</span>
            <InputText
              className={CLASE_INPUT}
              value={borrador.resultado ?? ""}
              onChange={(e) => actualizar("resultado", e.target.value || null)}
            />
          </label>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" label="Cancelar" text onClick={() => setEditando(null)} />
            <Button type="submit" label="Guardar" loading={guardando} />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
