-- Registra quién cargó cada archivo. Nullable: las cargas previas y la CLI
-- sin sesión no tienen usuario que guardar.
alter table merma.carga add column if not exists usuario text;
