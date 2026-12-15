-- =====================================================================
-- APP COMERCIANTES - Script 008
-- PREPARA la app para cobrar más adelante. HOY NO CAMBIA NADA para los
-- usuarios: todos quedan en el plan "Gratis" y sin límites.
--
-- Qué deja listo:
--   1) planes          -> el catálogo de planes (hoy solo "Gratis")
--   2) suscripciones   -> el plan de cada negocio (y datos para un cobro futuro)
--   3) límites         -> la base de datos YA sabe hacer respetar un máximo
--                         de artículos por plan (hoy sin tope, no limita a nadie)
--   4) administrador   -> solo TÚ puedes ver las estadísticas de la plataforma
--
-- Requiere haber ejecutado antes los scripts 001 a 007.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) PLANES (catálogo)
-- Un límite en NULL significa "sin límite".
-- `funciones` sirve para encender o apagar funciones por plan más adelante.
-- ---------------------------------------------------------------------
create table if not exists public.planes (
  id               text primary key,                  -- código estable: 'gratis', 'basico', 'pro'
  nombre           text not null,
  descripcion      text,
  precio_mensual   numeric(10,2) not null default 0 check (precio_mensual >= 0),
  moneda           text not null default 'BOB',
  max_articulos    integer check (max_articulos is null or max_articulos > 0),
  max_usuarios     integer check (max_usuarios  is null or max_usuarios  > 0),   -- dueño + encargados (para más adelante)
  funciones        jsonb not null default '{}'::jsonb,
  activo           boolean not null default true,
  orden            smallint not null default 0
);

insert into public.planes (id, nombre, descripcion, precio_mensual, orden)
values ('gratis', 'Gratis', 'Todas las funciones, sin cobro por ahora.', 0, 0)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2) SUSCRIPCIONES (una por negocio)
-- proveedor_pago e id_externo quedan vacíos hasta que conectes un servicio de cobro.
-- ---------------------------------------------------------------------
create table if not exists public.suscripciones (
  id               uuid primary key default gen_random_uuid(),
  negocio_id       uuid not null unique references public.negocios(id) on delete cascade,
  plan_id          text not null references public.planes(id),
  estado           text not null default 'activa' check (estado in ('prueba', 'activa', 'vencida', 'cancelada')),
  inicio           timestamptz not null default now(),
  vence_en         timestamptz,                        -- NULL = no vence
  proveedor_pago   text,                               -- ej. 'manual' o el nombre del servicio de cobro
  id_externo       text,                               -- id de la suscripción en ese servicio
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);

-- Los negocios que ya existen pasan al plan Gratis
insert into public.suscripciones (negocio_id, plan_id)
select n.id, 'gratis' from public.negocios n
on conflict (negocio_id) do nothing;

-- Cada negocio nuevo nace con su suscripción al plan Gratis
create or replace function public.crear_suscripcion_inicial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.suscripciones (negocio_id, plan_id)
  values (new.id, 'gratis')
  on conflict (negocio_id) do nothing;
  return new;
end;
$$;

drop trigger if exists negocios_suscripcion_inicial on public.negocios;
create trigger negocios_suscripcion_inicial
  after insert on public.negocios
  for each row execute function public.crear_suscripcion_inicial();

-- ---------------------------------------------------------------------
-- 3) LÍMITES POR PLAN
-- limite_articulos(negocio): máximo de artículos que permite su plan (NULL = sin límite).
-- Si la suscripción está vencida o cancelada, se aplica el límite del plan Gratis.
-- ---------------------------------------------------------------------
create or replace function public.limite_articulos(p_negocio uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.suscripciones s
                 where s.negocio_id = p_negocio
                   and s.estado in ('prueba', 'activa')
                   and (s.vence_en is null or s.vence_en > now()))
      then (select p.max_articulos
              from public.suscripciones s
              join public.planes p on p.id = s.plan_id
             where s.negocio_id = p_negocio)
    else (select max_articulos from public.planes where id = 'gratis')
  end;
$$;

-- La base de datos hace respetar el límite (así nadie puede saltárselo desde la app).
-- Mientras el plan no tenga tope, esto no limita a nadie.
create or replace function public.validar_limite_articulos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limite   integer;
  v_actuales integer;
begin
  v_limite := public.limite_articulos(new.negocio_id);
  if v_limite is null then
    return new;
  end if;
  select count(*) into v_actuales
    from public.productos
   where negocio_id = new.negocio_id and activo;
  if v_actuales >= v_limite then
    raise exception 'LIMITE_PLAN: tu plan permite hasta % artículos. Mejora tu plan para agregar más.', v_limite;
  end if;
  return new;
end;
$$;

drop trigger if exists productos_limite on public.productos;
create trigger productos_limite
  before insert on public.productos
  for each row execute function public.validar_limite_articulos();

-- ---------------------------------------------------------------------
-- 4) ADMINISTRADOR DE LA PLATAFORMA (solo tú)
-- ---------------------------------------------------------------------
create table if not exists public.administradores (
  usuario_id  uuid primary key references auth.users(id) on delete cascade,
  creado_en   timestamptz not null default now()
);

create or replace function public.es_administrador()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.administradores where usuario_id = auth.uid());
$$;

-- Estadísticas de toda la plataforma. Si quien pregunta no es administrador, da error.
create or replace function public.estadisticas_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo para el administrador de la plataforma.';
  end if;

  return jsonb_build_object(
    'usuarios',     (select count(*) from auth.users),
    'nuevos_7',     (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'nuevos_30',    (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'activos_7',    (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'activos_30',   (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days'),
    'con_negocio',  (select count(distinct usuario_id) from public.negocios),
    'negocios',     (select count(*) from public.negocios),
    'por_plan',     (select coalesce(jsonb_object_agg(plan_id, n), '{}'::jsonb)
                       from (select plan_id, count(*) as n from public.suscripciones group by plan_id) t),
    'por_pais',     (select coalesce(jsonb_agg(jsonb_build_object('pais', nombre, 'negocios', n) order by n desc), '[]'::jsonb)
                       from (select p.nombre, count(*) as n
                               from public.negocios ng join public.paises p on p.id = ng.pais_id
                              group by p.nombre) t),
    'registros_semanales', (select coalesce(jsonb_agg(jsonb_build_object('semana', semana, 'usuarios', n) order by semana), '[]'::jsonb)
                              from (select date_trunc('week', created_at)::date as semana, count(*) as n
                                      from auth.users group by 1 order by 1 desc limit 12) t)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 5) SEGURIDAD (RLS) y PERMISOS
-- Los comerciantes solo LEEN su suscripción y los planes. Nadie escribe desde la app:
-- los cambios los hacen estas funciones o tú desde el SQL Editor.
-- `administradores` no tiene ninguna política: desde la app nadie puede leerla ni editarla.
-- ---------------------------------------------------------------------
alter table public.planes          enable row level security;
alter table public.suscripciones   enable row level security;
alter table public.administradores enable row level security;

drop policy if exists "planes_lectura" on public.planes;
create policy "planes_lectura"
  on public.planes for select
  to authenticated
  using (activo);

drop policy if exists "suscripciones_select_propias" on public.suscripciones;
create policy "suscripciones_select_propias"
  on public.suscripciones for select
  to authenticated
  using (exists (select 1 from public.negocios n
                 where n.id = suscripciones.negocio_id and n.usuario_id = auth.uid()));

grant select on public.planes        to authenticated;
grant select on public.suscripciones to authenticated;

revoke execute on function public.es_administrador()        from public, anon;
revoke execute on function public.estadisticas_plataforma() from public, anon;
revoke execute on function public.limite_articulos(uuid)    from public, anon;
grant  execute on function public.es_administrador()        to authenticated;
grant  execute on function public.estadisticas_plataforma() to authenticated;

-- ---------------------------------------------------------------------
-- 6) VERIFICACIÓN: debe mostrar 3 tablas, 2 disparadores y el plan Gratis
-- ---------------------------------------------------------------------
select 'tabla' as tipo, table_name as nombre from information_schema.tables
  where table_schema = 'public' and table_name in ('planes', 'suscripciones', 'administradores')
union all
select 'disparador', trigger_name from information_schema.triggers
  where trigger_schema = 'public' and trigger_name in ('negocios_suscripcion_inicial', 'productos_limite')
union all
select 'plan', id || ' (' || nombre || ')' from public.planes;

-- ---------------------------------------------------------------------
-- PASO MANUAL (una sola vez): conviértete en administrador.
-- Cambia el correo por el TUYO y ejecuta ESTA instrucción aparte:
--
--   insert into public.administradores (usuario_id)
--   select id from auth.users where email = 'tu-correo@ejemplo.com'
--   on conflict do nothing;
-- ---------------------------------------------------------------------
