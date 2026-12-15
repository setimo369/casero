-- =====================================================================
-- APP COMERCIANTES - Script 006
-- 1) Historial automático de cambios de costo y margen de cada artículo.
-- 2) Función para ajustar márgenes de varios artículos de una sola vez
--    (todo o nada: si uno falla, no se cambia ninguno).
-- Requiere haber ejecutado antes los scripts 001 a 005.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) HISTORIAL DE CAMBIOS
-- Se llena SOLO, desde la base de datos, cada vez que cambia el costo o un
-- margen de un artículo (edición, ajuste masivo, importación o una entrada
-- de mercadería con costo nuevo). La app solo lo lee.
-- Se guardan costos y márgenes; los precios se calculan al mostrarlos.
-- ---------------------------------------------------------------------
create table if not exists public.historial_productos (
  id                       uuid primary key default gen_random_uuid(),
  negocio_id               uuid not null references public.negocios(id) on delete cascade,
  producto_id              uuid not null references public.productos(id) on delete cascade,
  costo_anterior           numeric(14,4),
  costo_nuevo              numeric(14,4),
  margen_caja_anterior     numeric(5,2),
  margen_caja_nuevo        numeric(5,2),
  margen_unidad_anterior   numeric(5,2),
  margen_unidad_nuevo      numeric(5,2),
  usuario_id               uuid default auth.uid(),
  creado_en                timestamptz not null default now()
);

create index if not exists historial_negocio_fecha_idx    on public.historial_productos (negocio_id, creado_en desc);
create index if not exists historial_producto_fecha_idx   on public.historial_productos (producto_id, creado_en desc);

create or replace function public.registrar_cambio_producto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.costo_compra      is distinct from old.costo_compra
  or new.margen_pct        is distinct from old.margen_pct
  or new.margen_unidad_pct is distinct from old.margen_unidad_pct then
    insert into public.historial_productos (
      negocio_id, producto_id,
      costo_anterior, costo_nuevo,
      margen_caja_anterior, margen_caja_nuevo,
      margen_unidad_anterior, margen_unidad_nuevo
    ) values (
      new.negocio_id, new.id,
      old.costo_compra, new.costo_compra,
      old.margen_pct, new.margen_pct,
      old.margen_unidad_pct, new.margen_unidad_pct
    );
  end if;
  return new;
end;
$$;

drop trigger if exists productos_historial on public.productos;
create trigger productos_historial
  after update on public.productos
  for each row execute function public.registrar_cambio_producto();

-- Seguridad: cada usuario solo LEE el historial de sus negocios.
-- Nadie escribe desde la app: lo escribe el disparador de arriba.
alter table public.historial_productos enable row level security;

drop policy if exists "historial_select_propios" on public.historial_productos;
create policy "historial_select_propios"
  on public.historial_productos for select
  to authenticated
  using (exists (select 1 from public.negocios n
                 where n.id = historial_productos.negocio_id and n.usuario_id = auth.uid()));

grant select on public.historial_productos to authenticated;

-- ---------------------------------------------------------------------
-- 2) AJUSTE MASIVO DE MÁRGENES
-- Recibe una lista como:
--   [{"id": "...", "margen_pct": 40}, {"id": "...", "margen_unidad_pct": 35}]
-- Solo cambia los márgenes que vienen en la lista, y solo en artículos del
-- usuario (la seguridad por fila lo garantiza). Devuelve cuántos cambió.
-- ---------------------------------------------------------------------
create or replace function public.ajustar_margenes(cambios jsonb)
returns integer
language plpgsql
set search_path = public
as $$
declare
  c jsonb;
  total integer := 0;
begin
  for c in select * from jsonb_array_elements(cambios) loop
    update public.productos
       set margen_pct = case when jsonb_exists(c, 'margen_pct')
                             then (c ->> 'margen_pct')::numeric else margen_pct end,
           margen_unidad_pct = case when jsonb_exists(c, 'margen_unidad_pct')
                                    then (c ->> 'margen_unidad_pct')::numeric else margen_unidad_pct end
     where id = (c ->> 'id')::uuid;
    if found then
      total := total + 1;
    end if;
  end loop;
  return total;
end;
$$;

revoke execute on function public.ajustar_margenes(jsonb) from public, anon;
grant  execute on function public.ajustar_margenes(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 3) VERIFICACIÓN: debe mostrar la tabla, el disparador y la función
-- ---------------------------------------------------------------------
select 'tabla' as tipo, table_name as nombre from information_schema.tables
  where table_schema = 'public' and table_name = 'historial_productos'
union all
select 'disparador', trigger_name from information_schema.triggers
  where trigger_schema = 'public' and event_object_table = 'productos' and trigger_name = 'productos_historial'
union all
select 'función', routine_name from information_schema.routines
  where routine_schema = 'public' and routine_name = 'ajustar_margenes';
