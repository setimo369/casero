-- =====================================================================
-- APP COMERCIANTES - Script 002
-- Crea: categorias, productos y gastos_fijos
-- Ajusta: negocios (base del impuesto y meta de ganancia mensual)
-- Requiere haber ejecutado antes el script 001.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) AJUSTES A NEGOCIOS
-- base_impuesto: sobre qué se calcula el impuesto
--    'neto'  -> precio con impuesto = precio neto x (1 + impuesto)
--    'final' -> el impuesto es un % del precio final que paga el cliente
--    (verificar con un contador local cuál corresponde en cada país)
-- meta_ganancia_mensual: cuánto quiere ganar al mes (para calcular las
--    ventas necesarias además del punto de equilibrio)
-- ---------------------------------------------------------------------
alter table public.negocios
  add column if not exists base_impuesto text not null default 'neto'
    check (base_impuesto in ('neto', 'final'));

alter table public.negocios
  add column if not exists meta_ganancia_mensual numeric(14,2) not null default 0
    check (meta_ganancia_mensual >= 0);

-- ---------------------------------------------------------------------
-- 2) CATEGORIAS
-- Agrupan productos. Pueden tener su propio margen (opcional).
-- Prioridad del margen: producto > categoría > general del negocio.
-- ---------------------------------------------------------------------
create table if not exists public.categorias (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references public.negocios(id) on delete cascade,
  nombre      text not null,
  margen_pct  numeric(5,2) check (margen_pct is null or (margen_pct >= 0 and margen_pct <= 95)),
  creado_en   timestamptz not null default now(),
  unique (negocio_id, nombre)
);

comment on column public.categorias.margen_pct is 'Margen propio de la categoría. Null = usa el margen general del negocio.';

-- ---------------------------------------------------------------------
-- 3) PRODUCTOS
-- costo_compra: lo que paga por la unidad de compra (la caja o bulto).
-- unidades_por_caja: cuántas unidades trae esa compra.
--    Mayorista: normalmente 1 (vende el bulto completo).
--    Minorista: la caja se desglosa -> costo unitario =
--               costo_compra / unidades_por_caja x (1 + merma)
-- ---------------------------------------------------------------------
create table if not exists public.productos (
  id                       uuid primary key default gen_random_uuid(),
  negocio_id               uuid not null references public.negocios(id) on delete cascade,
  categoria_id             uuid references public.categorias(id) on delete set null,
  nombre                   text not null,
  costo_compra             numeric(14,4) not null check (costo_compra >= 0),
  unidades_por_caja        integer not null default 1 check (unidades_por_caja >= 1),
  merma_pct                numeric(5,2) not null default 0 check (merma_pct >= 0 and merma_pct < 100),
  vende_por_unidad         boolean not null default false,
  margen_pct               numeric(5,2) check (margen_pct is null or (margen_pct >= 0 and margen_pct <= 95)),
  precio_incluye_impuesto  boolean,
  precio_venta_manual      numeric(14,4) check (precio_venta_manual is null or precio_venta_manual >= 0),
  activo                   boolean not null default true,
  creado_en                timestamptz not null default now()
);

comment on column public.productos.margen_pct is 'Margen propio del producto. Null = hereda de la categoría o del negocio.';
comment on column public.productos.precio_incluye_impuesto is 'Null = hereda la opción del negocio. true/false = manda la del producto.';
comment on column public.productos.precio_venta_manual is 'Precio final que el comerciante decidió cobrar (ej. ya redondeado). Null = usar el sugerido.';

create index if not exists productos_negocio_idx  on public.productos (negocio_id);
create index if not exists productos_categoria_idx on public.productos (categoria_id);

-- ---------------------------------------------------------------------
-- 4) GASTOS FIJOS (montos mensuales)
-- Alquiler, luz, agua, internet, otros... Sirven para el punto de equilibrio.
-- ---------------------------------------------------------------------
create table if not exists public.gastos_fijos (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references public.negocios(id) on delete cascade,
  concepto    text not null,
  monto       numeric(14,2) not null check (monto >= 0),
  creado_en   timestamptz not null default now()
);

create index if not exists gastos_fijos_negocio_idx on public.gastos_fijos (negocio_id);

-- ---------------------------------------------------------------------
-- 5) SEGURIDAD (RLS)
-- Cada usuario accede solo a las filas de SUS negocios.
-- ---------------------------------------------------------------------
alter table public.categorias    enable row level security;
alter table public.productos     enable row level security;
alter table public.gastos_fijos  enable row level security;

drop policy if exists "categorias_propias" on public.categorias;
create policy "categorias_propias"
  on public.categorias for all
  to authenticated
  using (exists (select 1 from public.negocios n where n.id = categorias.negocio_id and n.usuario_id = auth.uid()))
  with check (exists (select 1 from public.negocios n where n.id = categorias.negocio_id and n.usuario_id = auth.uid()));

drop policy if exists "productos_propios" on public.productos;
create policy "productos_propios"
  on public.productos for all
  to authenticated
  using (exists (select 1 from public.negocios n where n.id = productos.negocio_id and n.usuario_id = auth.uid()))
  with check (exists (select 1 from public.negocios n where n.id = productos.negocio_id and n.usuario_id = auth.uid()));

drop policy if exists "gastos_fijos_propios" on public.gastos_fijos;
create policy "gastos_fijos_propios"
  on public.gastos_fijos for all
  to authenticated
  using (exists (select 1 from public.negocios n where n.id = gastos_fijos.negocio_id and n.usuario_id = auth.uid()))
  with check (exists (select 1 from public.negocios n where n.id = gastos_fijos.negocio_id and n.usuario_id = auth.uid()));

-- ---------------------------------------------------------------------
-- 6) PERMISOS DE LA API (explícitos y mínimos)
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.categorias   to authenticated;
grant select, insert, update, delete on public.productos    to authenticated;
grant select, insert, update, delete on public.gastos_fijos to authenticated;

-- ---------------------------------------------------------------------
-- 7) VERIFICACIÓN: debe listar las columnas de las 3 tablas nuevas
-- y las 2 columnas nuevas de negocios
-- ---------------------------------------------------------------------
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and (
    table_name in ('categorias', 'productos', 'gastos_fijos')
    or (table_name = 'negocios' and column_name in ('base_impuesto', 'meta_ganancia_mensual'))
  )
order by table_name, ordinal_position;
