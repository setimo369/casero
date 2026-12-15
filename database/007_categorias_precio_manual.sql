-- =====================================================================
-- APP COMERCIANTES - Script 007
-- 1) Precio manual por artículo y por forma de venta (caja / unidad).
-- 2) El historial también anota los cambios de precio manual.
-- 3) Seguridad: un artículo solo puede pertenecer a una categoría de SU negocio.
-- (Las categorías con margen propio ya existen en la tabla `categorias`
--  desde el script 002; aquí no hace falta crear nada para ellas.)
-- Requiere haber ejecutado antes los scripts 001 a 006.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) PRECIO MANUAL
-- Es el precio que el comerciante decide cobrar (el mismo que cobra al
-- cliente: incluye impuesto si su negocio cobra con impuesto incluido).
-- Si está lleno, la app usa este precio en lugar del calculado y obtiene
-- el margen real a partir de él. Null = usar el precio calculado.
-- Reemplaza a la columna `precio_venta_manual` del script 002, que nunca
-- se usó y no podía distinguir caja de unidad.
-- ---------------------------------------------------------------------
alter table public.productos drop column if exists precio_venta_manual;

alter table public.productos
  add column if not exists precio_caja_manual numeric(14,4)
    check (precio_caja_manual is null or precio_caja_manual > 0);

alter table public.productos
  add column if not exists precio_unidad_manual numeric(14,4)
    check (precio_unidad_manual is null or precio_unidad_manual > 0);

comment on column public.productos.precio_caja_manual   is 'Precio fijado por el comerciante para la CAJA. Null = usar el calculado.';
comment on column public.productos.precio_unidad_manual is 'Precio fijado por el comerciante para la UNIDAD. Null = usar el calculado.';

-- ---------------------------------------------------------------------
-- 2) HISTORIAL: también anota los cambios de precio manual
-- ---------------------------------------------------------------------
alter table public.historial_productos add column if not exists precio_caja_anterior   numeric(14,4);
alter table public.historial_productos add column if not exists precio_caja_nuevo      numeric(14,4);
alter table public.historial_productos add column if not exists precio_unidad_anterior numeric(14,4);
alter table public.historial_productos add column if not exists precio_unidad_nuevo    numeric(14,4);

create or replace function public.registrar_cambio_producto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.costo_compra         is distinct from old.costo_compra
  or new.margen_pct           is distinct from old.margen_pct
  or new.margen_unidad_pct    is distinct from old.margen_unidad_pct
  or new.precio_caja_manual   is distinct from old.precio_caja_manual
  or new.precio_unidad_manual is distinct from old.precio_unidad_manual then
    insert into public.historial_productos (
      negocio_id, producto_id,
      costo_anterior, costo_nuevo,
      margen_caja_anterior, margen_caja_nuevo,
      margen_unidad_anterior, margen_unidad_nuevo,
      precio_caja_anterior, precio_caja_nuevo,
      precio_unidad_anterior, precio_unidad_nuevo
    ) values (
      new.negocio_id, new.id,
      old.costo_compra, new.costo_compra,
      old.margen_pct, new.margen_pct,
      old.margen_unidad_pct, new.margen_unidad_pct,
      old.precio_caja_manual, new.precio_caja_manual,
      old.precio_unidad_manual, new.precio_unidad_manual
    );
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3) SEGURIDAD: la categoría de un artículo debe ser de su mismo negocio
-- ---------------------------------------------------------------------
drop policy if exists "productos_propios" on public.productos;
create policy "productos_propios"
  on public.productos for all
  to authenticated
  using (exists (select 1 from public.negocios n
                 where n.id = productos.negocio_id and n.usuario_id = auth.uid()))
  with check (
    exists (select 1 from public.negocios n
            where n.id = productos.negocio_id and n.usuario_id = auth.uid())
    and (productos.categoria_id is null
         or exists (select 1 from public.categorias c
                    where c.id = productos.categoria_id and c.negocio_id = productos.negocio_id))
  );

-- ---------------------------------------------------------------------
-- 4) VERIFICACIÓN: debe mostrar 2 columnas de productos y 4 del historial
-- ---------------------------------------------------------------------
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'productos' and column_name in ('precio_caja_manual', 'precio_unidad_manual'))
    or (table_name = 'historial_productos' and column_name like 'precio_%'))
order by table_name, column_name;
