-- =====================================================================
-- APP COMERCIANTES - Script 001 (versión 2)
-- Crea: paises (valores sugeridos por país) y negocios (datos del comerciante)
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada (también si ya
-- ejecutaste la versión 1).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) TABLA PAISES
-- Una fila por país con valores SUGERIDOS. El comerciante puede
-- cambiarlos en su negocio (ver tabla negocios más abajo).
-- ---------------------------------------------------------------------
create table if not exists public.paises (
  id                    bigint generated always as identity primary key,
  codigo_iso            text not null unique,          -- 'BO', 'PE', 'AR'...
  nombre                text not null,                 -- 'Bolivia'
  moneda_codigo         text not null,                 -- 'BOB' (estándar ISO 4217)
  moneda_simbolo        text not null,                 -- 'Bs'
  decimales             smallint not null default 2 check (decimales between 0 and 4),
  separador_miles       text not null default '.',
  separador_decimal     text not null default ',',
  impuesto_ventas_pct   numeric(5,2) not null default 0 check (impuesto_ventas_pct >= 0 and impuesto_ventas_pct < 100),
  redondeo_precio       numeric(8,2) not null default 0.50 check (redondeo_precio > 0),
  idioma                text not null default 'es',
  activo                boolean not null default true
);

comment on table public.paises is 'Valores sugeridos por país. Los impuestos son referenciales; cada negocio puede editar los suyos.';

-- ---------------------------------------------------------------------
-- 2) TABLA NEGOCIOS
-- Cada comerciante (usuario de Supabase Auth) puede tener negocios.
-- Los campos de impuesto y redondeo son EDITABLES por el comerciante.
-- Si se dejan vacíos (null), la app usa el valor sugerido del país.
-- ---------------------------------------------------------------------
create table if not exists public.negocios (
  id                        uuid primary key default gen_random_uuid(),
  usuario_id                uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre                    text not null,
  tipo                      text not null check (tipo in ('mayorista', 'minorista')),
  pais_id                   bigint not null references public.paises(id),
  margen_general_pct        numeric(5,2) not null default 30 check (margen_general_pct >= 0 and margen_general_pct <= 95),
  precios_incluyen_impuesto boolean not null default false,
  creado_en                 timestamptz not null default now()
);

-- Columnas editables (se agregan solo si todavía no existen)
alter table public.negocios
  add column if not exists impuesto_ventas_pct numeric(5,2)
    check (impuesto_ventas_pct is null or (impuesto_ventas_pct >= 0 and impuesto_ventas_pct < 100));

alter table public.negocios
  add column if not exists otros_impuestos_pct numeric(5,2) not null default 0
    check (otros_impuestos_pct >= 0 and otros_impuestos_pct < 100);

alter table public.negocios
  add column if not exists redondeo_precio numeric(8,2)
    check (redondeo_precio is null or redondeo_precio > 0);

comment on column public.negocios.impuesto_ventas_pct is 'Impuesto a las ventas editable (ej. IVA). Null = usar el sugerido del país.';
comment on column public.negocios.otros_impuestos_pct is 'Otros impuestos sobre la venta (ej. impuesto a las transacciones). Editable.';
comment on column public.negocios.redondeo_precio     is 'Redondeo de precios editable. Null = usar el sugerido del país.';

create index if not exists negocios_usuario_idx on public.negocios (usuario_id);

-- ---------------------------------------------------------------------
-- 3) SEGURIDAD (RLS = Row Level Security)
-- paises: cualquier usuario con sesión puede LEER, nadie puede editar desde la app.
-- negocios: cada usuario ve y modifica SOLO sus propios negocios.
-- ---------------------------------------------------------------------
alter table public.paises   enable row level security;
alter table public.negocios enable row level security;

drop policy if exists "paises_lectura" on public.paises;
create policy "paises_lectura"
  on public.paises for select
  to authenticated
  using (true);

drop policy if exists "negocios_select_propios" on public.negocios;
create policy "negocios_select_propios"
  on public.negocios for select
  to authenticated
  using (usuario_id = auth.uid());

drop policy if exists "negocios_insert_propios" on public.negocios;
create policy "negocios_insert_propios"
  on public.negocios for insert
  to authenticated
  with check (usuario_id = auth.uid());

drop policy if exists "negocios_update_propios" on public.negocios;
create policy "negocios_update_propios"
  on public.negocios for update
  to authenticated
  using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid());

drop policy if exists "negocios_delete_propios" on public.negocios;
create policy "negocios_delete_propios"
  on public.negocios for delete
  to authenticated
  using (usuario_id = auth.uid());

-- ---------------------------------------------------------------------
-- 4) PERMISOS DE LA API
-- Como en Supabase está desactivado "conceder acceso API a nuevas tablas
-- automáticamente", aquí damos los permisos de forma explícita y mínima.
-- (Las políticas RLS de arriba siguen filtrando qué filas puede ver cada uno.)
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select on public.paises to authenticated;
grant select, insert, update, delete on public.negocios to authenticated;

-- ---------------------------------------------------------------------
-- 5) DATOS INICIALES DE PAISES (valores sugeridos)
-- IMPORTANTE: los impuestos son REFERENCIALES. Verificar con una fuente
-- oficial o un contador local antes de lanzar en cada país.
-- (EE.UU. = 0 porque el impuesto a las ventas varía por estado.)
-- ---------------------------------------------------------------------
insert into public.paises
  (codigo_iso, nombre,      moneda_codigo, moneda_simbolo, decimales, separador_miles, separador_decimal, impuesto_ventas_pct, redondeo_precio, idioma)
values
  ('BO', 'Bolivia',        'BOB', 'Bs',  2, '.', ',', 13.00, 0.50,  'es'),
  ('AR', 'Argentina',      'ARS', '$',   2, '.', ',', 21.00, 1.00,  'es'),
  ('PE', 'Perú',           'PEN', 'S/',  2, ',', '.', 18.00, 0.10,  'es'),
  ('CL', 'Chile',          'CLP', '$',   0, '.', ',', 19.00, 10.00, 'es'),
  ('MX', 'México',         'MXN', '$',   2, ',', '.', 16.00, 0.50,  'es'),
  ('CO', 'Colombia',       'COP', '$',   0, '.', ',', 19.00, 50.00, 'es'),
  ('ES', 'España',         'EUR', '€',   2, '.', ',', 21.00, 0.05,  'es'),
  ('US', 'Estados Unidos', 'USD', '$',   2, ',', '.', 0.00,  0.01,  'en')
on conflict (codigo_iso) do nothing;

-- ---------------------------------------------------------------------
-- 6) VERIFICACIÓN: debe mostrar los 8 países
-- ---------------------------------------------------------------------
select id, codigo_iso, nombre, moneda_codigo, moneda_simbolo, impuesto_ventas_pct
from public.paises
order by nombre;
