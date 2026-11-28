import { useRef, useState, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "primereact/button";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Dialog } from "primereact/dialog";
import { Dropdown } from "primereact/dropdown";
import { InputNumber } from "primereact/inputnumber";
import { InputText } from "primereact/inputtext";
import { Tag } from "primereact/tag";
import { Toast } from "primereact/toast";

import { ErrorState, mensajeDeError } from "../components/feedback/ErrorState";
import { PageHeader } from "../components/layout/PageHeader";
import { CLASE_ETIQUETA, CLASE_INPUT } from "../components/ui/estilos";
import { cambiarActivoCatalogo, getJson, guardarMaterial, guardarMotivo } from "../lib/api";
import {
  GESTIONABILIDADES,
  type EntradaMaterial,
  type EntradaMotivo,
  type MaterialAdmin,
  type MotivoAdmin,
} from "../lib/types";

type Pestana = "motivos" | "materiales";

const motivosAdminQuery = {
  queryKey: ["catalogos", "motivos-admin"] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    getJson<{ data: MotivoAdmin[] }>("/api/v1/admin/catalogos/motivos", {}, signal),
  staleTime: 30_000,
};

const materialesAdminQuery = (busqueda: string) => ({
  queryKey: ["catalogos", "materiales-admin", busqueda] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    getJson<{ data: MaterialAdmin[] }>(
      "/api/v1/admin/catalogos/materiales",
      { q: busqueda || undefined },
      signal,
    ),
  staleTime: 30_000,
  placeholderData: keepPreviousData,
});

const PESTANAS: { valor: Pestana; etiqueta: string }[] = [
  { valor: "motivos", etiqueta: "Motivos" },
  { valor: "materiales", etiqueta: "Materiales" },
];

export default function CatalogosPage() {
  const [pestana, setPestana] = useState<Pestana>("motivos");
  const [busqueda, setBusqueda] = useState("");
  const [motivoEditando, setMotivoEditando] = useState<MotivoAdmin | null>(null);
  const [materialEditando, setMaterialEditando] = useState<MaterialAdmin | null>(null);
  const toast = useRef<Toast>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const motivos = useQuery(motivosAdminQuery);
  const materiales = useQuery({
    ...materialesAdminQuery(busqueda.trim()),
    enabled: pestana === "materiales",
  });

  async function alternarActivo(tabla: Pestana, codigo: string, activo: boolean) {
    try {
      await cambiarActivoCatalogo(tabla === "motivos" ? "motivos" : "materiales", codigo, activo);
      await queryClient.invalidateQueries({ queryKey: ["catalogos"] });
      toast.current?.show({
        severity: "success",
        summary: activo ? "Activado" : "Desactivado",
        life: 2500,
      });
    } catch (error) {
      toast.current?.show({
        severity: "error",
        summary: "No se pudo cambiar el estado",
        detail: mensajeDeError(error).mensaje,
        life: 4000,
      });
    }
  }

  return (
    <>
      <Toast ref={toast} />
      <PageHeader
        eyebrow="Datos"
        titulo="Catálogos"
        descripcion="Administra motivos y materiales. Los inactivos dejan de aparecer al registrar mermas."
      />

      <div className="mb-4 flex gap-2">
        {PESTANAS.map((p) => (
          <Button
            key={p.valor}
            label={p.etiqueta}
            size="small"
            outlined={pestana !== p.valor}
            onClick={() => setPestana(p.valor)}
          />
        ))}
      </div>

      {pestana === "motivos" ? (
        motivos.isError ? (
          <ErrorState error={motivos.error} onRetry={() => motivos.refetch()} />
        ) : (
          <DataTable
            value={motivos.data?.data ?? []}
            loading={motivos.isPending}
            dataKey="codigo"
            stripedRows
            size="small"
            emptyMessage="Sin motivos."
          >
            <Column field="codigo" header="Código" />
            <Column field="categoria" header="Categoría" />
            <Column field="area_responsable" header="Área responsable" />
            <Column field="gestionabilidad" header="Gestionabilidad" />
            <Column
              header="Estado"
              body={(fila: MotivoAdmin) => (
                <Tag value={fila.activo ? "Activo" : "Inactivo"} severity={fila.activo ? "success" : "info"} />
              )}
            />
            <Column
              header=""
              body={(fila: MotivoAdmin) => (
                <div className="flex gap-2">
                  <Button label="Editar" size="small" outlined onClick={() => setMotivoEditando(fila)} />
                  {fila.accion_correctiva ? (
                    <Button
                      label="Crear acción"
                      size="small"
                      text
                      onClick={() =>
                        navigate(
                          `/acciones-correctivas?${new URLSearchParams({
                            motivo: fila.codigo,
                            recomendacion: fila.accion_correctiva ?? "",
                          })}`,
                        )
                      }
                    />
                  ) : null}
                  <Button
                    label={fila.activo ? "Desactivar" : "Activar"}
                    size="small"
                    severity={fila.activo ? "secondary" : "success"}
                    text
                    onClick={() => alternarActivo("motivos", fila.codigo, !fila.activo)}
                  />
                </div>
              )}
            />
          </DataTable>
        )
      ) : (
        <>
          <div className="mb-3">
            <InputText
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por descripción o código"
              className={CLASE_INPUT}
            />
          </div>
          {materiales.isError ? (
            <ErrorState error={materiales.error} onRetry={() => materiales.refetch()} />
          ) : (
            <DataTable
              value={materiales.data?.data ?? []}
              loading={materiales.isPending}
              dataKey="codigo"
              stripedRows
              size="small"
              emptyMessage="Sin materiales."
            >
              <Column field="codigo" header="Código" />
              <Column field="descripcion" header="Descripción" />
              <Column field="um" header="UM" />
              <Column field="grupo_material" header="Familia" />
              <Column field="programa" header="Programa" />
              <Column
                header="Estado"
                body={(fila: MaterialAdmin) => (
                  <Tag value={fila.activo ? "Activo" : "Inactivo"} severity={fila.activo ? "success" : "info"} />
                )}
              />
              <Column
                header=""
                body={(fila: MaterialAdmin) => (
                  <div className="flex gap-2">
                    <Button label="Editar" size="small" outlined onClick={() => setMaterialEditando(fila)} />
                    <Button
                      label={fila.activo ? "Desactivar" : "Activar"}
                      size="small"
                      severity={fila.activo ? "secondary" : "success"}
                      text
                      onClick={() => alternarActivo("materiales", String(fila.codigo), !fila.activo)}
                    />
                  </div>
                )}
              />
            </DataTable>
          )}
        </>
      )}

      <EditarMotivoDialogo
        motivo={motivoEditando}
        onCerrar={() => setMotivoEditando(null)}
        onGuardado={() => {
          setMotivoEditando(null);
          queryClient.invalidateQueries({ queryKey: ["catalogos"] });
          toast.current?.show({ severity: "success", summary: "Motivo guardado", life: 2500 });
        }}
        toast={toast}
      />
      <EditarMaterialDialogo
        material={materialEditando}
        onCerrar={() => setMaterialEditando(null)}
        onGuardado={() => {
          setMaterialEditando(null);
          queryClient.invalidateQueries({ queryKey: ["catalogos"] });
          toast.current?.show({ severity: "success", summary: "Material guardado", life: 2500 });
        }}
        toast={toast}
      />
    </>
  );
}

function EditarMotivoDialogo({
  motivo,
  onCerrar,
  onGuardado,
  toast,
}: {
  motivo: MotivoAdmin | null;
  onCerrar: () => void;
  onGuardado: () => void;
  toast: RefObject<Toast | null>;
}) {
  if (!motivo) return null;
  return (
    <Dialog visible header={`Editar motivo ${motivo.codigo}`} onHide={onCerrar} style={{ width: "32rem" }} modal>
      <FormularioMotivo key={motivo.codigo} motivo={motivo} onGuardado={onGuardado} toast={toast} />
    </Dialog>
  );
}

function FormularioMotivo({
  motivo,
  onGuardado,
  toast,
}: {
  motivo: MotivoAdmin;
  onGuardado: () => void;
  toast: RefObject<Toast | null>;
}) {
  const [valores, setValores] = useState<EntradaMotivo>({
    categoria: motivo.categoria,
    area_responsable: motivo.area_responsable,
    gestionabilidad: motivo.gestionabilidad,
    accion_correctiva: motivo.accion_correctiva,
  });
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setGuardando(true);
    try {
      await guardarMotivo(motivo.codigo, valores);
      onGuardado();
    } catch (error) {
      toast.current?.show({
        severity: "error",
        summary: "No se pudo guardar",
        detail: mensajeDeError(error).mensaje,
        life: 4000,
      });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className={CLASE_ETIQUETA}>
        Categoría
        <InputText
          value={valores.categoria}
          onChange={(e) => setValores({ ...valores, categoria: e.target.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Área responsable
        <InputText
          value={valores.area_responsable}
          onChange={(e) => setValores({ ...valores, area_responsable: e.target.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Gestionabilidad
        <Dropdown
          value={valores.gestionabilidad}
          options={[...GESTIONABILIDADES]}
          onChange={(e) => setValores({ ...valores, gestionabilidad: e.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Acción correctiva recomendada
        <InputText
          value={valores.accion_correctiva ?? ""}
          onChange={(e) => setValores({ ...valores, accion_correctiva: e.target.value || null })}
          className={CLASE_INPUT}
        />
      </label>
      <div className="flex justify-end">
        <Button label="Guardar" loading={guardando} onClick={guardar} />
      </div>
    </div>
  );
}

function EditarMaterialDialogo({
  material,
  onCerrar,
  onGuardado,
  toast,
}: {
  material: MaterialAdmin | null;
  onCerrar: () => void;
  onGuardado: () => void;
  toast: RefObject<Toast | null>;
}) {
  if (!material) return null;
  return (
    <Dialog visible header={`Editar material ${material.codigo}`} onHide={onCerrar} style={{ width: "32rem" }} modal>
      <FormularioMaterial key={material.codigo} material={material} onGuardado={onGuardado} toast={toast} />
    </Dialog>
  );
}

function FormularioMaterial({
  material,
  onGuardado,
  toast,
}: {
  material: MaterialAdmin;
  onGuardado: () => void;
  toast: RefObject<Toast | null>;
}) {
  const [valores, setValores] = useState<EntradaMaterial>({
    descripcion: material.descripcion,
    um: material.um,
    valor_unitario: Number(material.valor_unitario),
    cod_subgrupo: material.cod_subgrupo,
    grupo_material: material.grupo_material,
    programa: material.programa,
    unidades_por_pallet: material.unidades_por_pallet,
  });
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setGuardando(true);
    try {
      await guardarMaterial(material.codigo, valores);
      onGuardado();
    } catch (error) {
      toast.current?.show({
        severity: "error",
        summary: "No se pudo guardar",
        detail: mensajeDeError(error).mensaje,
        life: 4000,
      });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className={CLASE_ETIQUETA}>
        Descripción
        <InputText
          value={valores.descripcion}
          onChange={(e) => setValores({ ...valores, descripcion: e.target.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Unidad de medida
        <InputText
          value={valores.um}
          onChange={(e) => setValores({ ...valores, um: e.target.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Valor unitario (USD)
        <InputNumber
          value={valores.valor_unitario}
          onValueChange={(e) => setValores({ ...valores, valor_unitario: e.value ?? 0 })}
          minFractionDigits={2}
          maxFractionDigits={10}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Familia
        <InputText
          value={valores.grupo_material}
          onChange={(e) => setValores({ ...valores, grupo_material: e.target.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Programa
        <InputText
          value={valores.programa}
          onChange={(e) => setValores({ ...valores, programa: e.target.value })}
          className={CLASE_INPUT}
        />
      </label>
      <label className={CLASE_ETIQUETA}>
        Unidades por pallet
        <InputNumber
          value={valores.unidades_por_pallet}
          onValueChange={(e) => setValores({ ...valores, unidades_por_pallet: e.value ?? 1 })}
          min={1}
          useGrouping={false}
          className={CLASE_INPUT}
        />
      </label>
      <div className="flex justify-end">
        <Button label="Guardar" loading={guardando} onClick={guardar} />
      </div>
    </div>
  );
}
