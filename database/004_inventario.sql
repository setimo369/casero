-- =====================================================================
-- APP COMERCIANTES - Script 004
-- Inventario: stock por MOVIMIENTOS y costo promedio ponderado.
-- Requiere haber ejecutado antes los scripts 001, 002 y 003.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
--
-- IDEA CENTRAL
--   El stock NO es un número que se sobrescribe. Es la SUMA de todos los
--   movimientos (entradas, ventas, ajustes, mermas, devoluciones).
--   Los movimientos no se editan ni se borran: un error se corrige con
--   otro movimiento de ajuste. Así queda registro de quién hizo qué.
--
-- UNIDAD BASE DEL STOCK
--   Si el artículo se vende por unidad (vende_por_unidad = true):
--       unidad base = UNIDAD   (una caja = unidades_por_caja unidades)
--   Si solo se vende por caja:
--       unidad base = CAJA
-- =====================================================================

-- 1) Método de costo del negocio: 'promedio' (ponderado) o 'ultimo'
alter table public.negocios
  add column if not exists metodo_costo text not null default 'promedio'
    check (metodo_costo in ('promedio', 'ultimo'));

-- 2) Tabla de movimientos de stock
create table if not exists public.movimientos_stock (
  id                   uuid primary key default gen_random_uuid(),
  negocio_id           uuid not null references public.negocios(id) on delete cascade,
  producto_id          uuid not null references public.productos(id) on delete restrict,
  tipo                 text not null check (tipo in ('entrada', 'venta', 'ajuste', 'merma', 'devolucion')),
  cantidad_base        numeric(14,3) not null check (cantidad_base <> 0),
  costo_unitario_base  numeric(14,4) check (costo_unitario_base is null or costo_unitario_base >= 0),
  nota                 text,
  usuario_id           uuid default auth.uid() references auth.users(id),
  creado_en            timestamptz not null default now(),
  -- entradas y devoluciones suman; ventas y mermas restan; el ajuste puede ser cualquiera
  constraint movimientos_signo check (
    (tipo in ('entrada', 'devolucion') and cantidad_base > 0)
    or (tipo in ('venta', 'merma') and cantidad_base < 0)
    or tipo = 'ajuste'
  )
);

comment on table public.movimientos_stock is 'Libro de movimientos de inventario. Solo se agregan filas; no se editan ni se borran.';
comment on column public.movimientos_stock.cantidad_base is 'Positivo suma stock, negativo resta. En unidad base (ver encabezado del script 004).';
comment on column public.movimientos_stock.costo_unitario_base is 'Solo en entradas: costo de esa compra por unidad base.';

create index if not exists movimientos_negocio_producto_idx on public.movimientos_stock (negocio_id, producto_id);
create index if not exists movimientos_negocio_fecha_idx    on public.movimientos_stock (negocio_id, creado_en desc);

-- 3) Vista con el stock actual de cada producto (respeta la seguridad por usuario)
create or replace view public.stock_productos
  with (security_invoker = true) as
select
  producto_id,
  negocio_id,
  sum(cantidad_base)  as stock_base,
  max(creado_en)      as ultimo_movimiento
from public.movimientos_stock
group by producto_id, negocio_id;

-- 4) Costo promedio ponderado: se recalcula solo en cada ENTRADA con costo
--    costo nuevo = (stock previo x costo previo + cantidad x costo nuevo)
--                  / (stock previo + cantidad)
--    Si no había stock, o el método es 'ultimo', el costo es el de la nueva compra.
--    El resultado se guarda en productos.costo_compra (costo por caja o bulto).
create or replace function public.aplicar_entrada_costo()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_prod        record;
  v_factor      numeric;
  v_stock_prev  numeric;
  v_costo_prev  numeric;
  v_nuevo       numeric;
begin
  if new.tipo <> 'entrada' or new.costo_unitario_base is null then
    return new;
  end if;

  select p.vende_por_unidad, p.unidades_por_caja, p.costo_compra, n.metodo_costo
    into v_prod
    from public.productos p
    join public.negocios n on n.id = p.negocio_id
   where p.id = new.producto_id;

  v_factor := case when v_prod.vende_por_unidad then v_prod.unidades_por_caja else 1 end;

  select coalesce(sum(cantidad_base), 0)
    into v_stock_prev
    from public.movimientos_stock
   where producto_id = new.producto_id
     and id <> new.id;

  v_costo_prev := v_prod.costo_compra / v_factor;

  if v_prod.metodo_costo = 'ultimo' or v_stock_prev <= 0 then
    v_nuevo := new.costo_unitario_base;
  else
    v_nuevo := (v_stock_prev * v_costo_prev + new.cantidad_base * new.costo_unitario_base)
               / (v_stock_prev + new.cantidad_base);
  end if;

  update public.productos
     set costo_compra = round(v_nuevo * v_factor, 4)
   where id = new.producto_id;

  return new;
end;
$$;

drop trigger if exists movimientos_aplicar_costo on public.movimientos_stock;
create trigger movimientos_aplicar_costo
  after insert on public.movimientos_stock
  for each row execute function public.aplicar_entrada_costo();

-- 5) Seguridad (RLS): cada usuario ve y agrega movimientos solo de SUS negocios.
--    No hay políticas de editar ni borrar: el libro es de solo agregar.
alter table public.movimientos_stock enable row level security;

drop policy if exists "movimientos_select_propios" on public.movimientos_stock;
create policy "movimientos_select_propios"
  on public.movimientos_stock for select
  to authenticated
  using (exists (select 1 from public.negocios n
                 where n.id = movimientos_stock.negocio_id and n.usuario_id = auth.uid()));

drop policy if exists "movimientos_insert_propios" on public.movimientos_stock;
create policy "movimientos_insert_propios"
  on public.movimientos_stock for insert
  to authenticated
  with check (
    exists (select 1 from public.negocios n
            where n.id = movimientos_stock.negocio_id and n.usuario_id = auth.uid())
    and exists (select 1 from public.productos p
                where p.id = movimientos_stock.producto_id and p.negocio_id = movimientos_stock.negocio_id)
  );

-- 6) Permisos de la API (explícitos y mínimos)
grant select, insert on public.movimientos_stock to authenticated;
grant select on public.stock_productos to authenticated;

-- 7) VERIFICACIÓN: debe mostrar la tabla, la vista y el trigger
select 'tabla' as tipo, table_name as nombre from information_schema.tables
  where table_schema = 'public' and table_name in ('movimientos_stock', 'stock_productos')
union all
select 'trigger', trigger_name from information_schema.triggers
  where trigger_schema = 'public' and event_object_table = 'movimientos_stock'
union all
select 'columna negocios', column_name from information_schema.columns
  where table_schema = 'public' and table_name = 'negocios' and column_name = 'metodo_costo';
