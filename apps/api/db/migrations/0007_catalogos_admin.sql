-- Auditoría de cambios en catálogos (motivos y materiales).
-- Mismo patrón que fact_merma_historial: valores anteriores y nuevos en jsonb.
create table merma.catalogo_historial (
  id                 bigserial primary key,
  tabla              text not null check (tabla in ('dim_motivo', 'dim_material')),
  clave              text not null,
  accion             text not null check (accion in ('editar', 'activar', 'desactivar')),
  datos_anteriores   jsonb,
  datos_nuevos       jsonb,
  usuario            text not null,
  cambiado_en        timestamptz not null default now()
);

create index ix_catalogo_hist_clave
  on merma.catalogo_historial (tabla, clave, cambiado_en desc);
