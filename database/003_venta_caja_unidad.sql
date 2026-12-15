-- =====================================================================
-- APP COMERCIANTES - Script 003
-- Permite que CUALQUIER comerciante (mayorista o minorista) venda cada
-- producto por caja, por unidad o por las dos formas, con margen propio
-- para cada una.
-- Requiere haber ejecutado antes los scripts 001 y 002.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- 1) vende_caja: el producto se vende por caja o bulto completo.
--    (vende_por_unidad ya existe desde el script 002.)
alter table public.productos
  add column if not exists vende_caja boolean not null default true;

-- 2) margen_unidad_pct: margen propio cuando se vende por unidad.
--    margen_pct (script 002) pasa a ser el margen de la CAJA.
alter table public.productos
  add column if not exists margen_unidad_pct numeric(5,2)
    check (margen_unidad_pct is null or (margen_unidad_pct >= 0 and margen_unidad_pct <= 95));

comment on column public.productos.vende_caja is 'true = se vende por caja o bulto completo.';
comment on column public.productos.vende_por_unidad is 'true = se vende desglosando la caja en unidades.';
comment on column public.productos.margen_pct is 'Margen al vender por CAJA. Null = hereda de la categoría o del negocio.';
comment on column public.productos.margen_unidad_pct is 'Margen al vender por UNIDAD. Null = hereda de la categoría o del negocio.';

-- 3) Regla: todo producto se vende por al menos una forma.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'productos_vende_algo') then
    alter table public.productos
      add constraint productos_vende_algo check (vende_caja or vende_por_unidad);
  end if;
end $$;

-- 4) VERIFICACIÓN: debe mostrar las 2 columnas nuevas
select column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'productos'
  and column_name in ('vende_caja', 'vende_por_unidad', 'margen_pct', 'margen_unidad_pct')
order by column_name;
