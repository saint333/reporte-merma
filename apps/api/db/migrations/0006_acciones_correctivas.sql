-- ============================================================
-- 0006 · Acciones correctivas
-- ============================================================
-- Seguimiento de acciones para reducir mermas. Puede originarse en un motivo
-- del catálogo (la recomendación se copia a `descripcion` al crearla) y
-- opcionalmente apuntar a un material o a una familia.

create table merma.accion_correctiva (
  id                  bigserial primary key,
  titulo              text not null check (length(btrim(titulo)) between 3 and 160),
  motivo_codigo       text references merma.dim_motivo(codigo),
  codigo_material     bigint references merma.dim_material(codigo),
  familia             text,
  area_responsable    text not null check (length(btrim(area_responsable)) > 0),
  responsable         text,
  prioridad           text not null default 'Media'
                      check (prioridad in ('Alta', 'Media', 'Baja')),
  estado              text not null default 'Pendiente'
                      check (estado in ('Pendiente', 'En proceso', 'En revisión', 'Completada', 'Cancelada')),
  descripcion         text,
  fecha_creacion      date not null default current_date,
  fecha_objetivo      date,
  resultado           text,
  ahorro_estimado     numeric(16,4) check (ahorro_estimado is null or ahorro_estimado >= 0),
  ahorro_comprobado   numeric(16,4) check (ahorro_comprobado is null or ahorro_comprobado >= 0),
  creado_por          text,
  actualizado_en      timestamptz not null default now(),
  constraint ck_accion_fechas check (fecha_objetivo is null or fecha_objetivo >= fecha_creacion)
);

create index ix_accion_estado on merma.accion_correctiva (estado, prioridad);
create index ix_accion_motivo on merma.accion_correctiva (motivo_codigo);
create index ix_accion_material on merma.accion_correctiva (codigo_material);
