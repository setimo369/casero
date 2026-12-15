-- =====================================================================
-- APP COMERCIANTES - Consultas de métricas (SOLO LECTURA)
-- Para saber cuántos usuarios tienes y cómo usan la app.
-- Dónde ejecutarlas: Supabase > SQL Editor > New query.
-- Pega UNA consulta a la vez (o selecciona una y presiona Run).
-- No cambian nada: solo leen.
-- OJO: los correos de tus usuarios son datos personales. No los compartas.
-- =====================================================================

-- 1) RESUMEN: cuántos usuarios tienes y cuántos están activos
select
  count(*)                                                                   as usuarios_registrados,
  count(*) filter (where created_at     >= now() - interval '7 days')        as nuevos_ultimos_7_dias,
  count(*) filter (where created_at     >= now() - interval '30 days')       as nuevos_ultimos_30_dias,
  count(*) filter (where last_sign_in_at >= now() - interval '7 days')       as activos_ultimos_7_dias,
  count(*) filter (where last_sign_in_at >= now() - interval '30 days')      as activos_ultimos_30_dias,
  count(*) filter (where email_confirmed_at is null)                         as sin_confirmar_correo
from auth.users;

-- 2) REGISTROS POR SEMANA (para ver si estás creciendo)
select
  date_trunc('week', created_at)::date as semana,
  count(*)                             as usuarios_nuevos
from auth.users
group by 1
order by 1 desc
limit 12;

-- 3) ¿CUÁNTOS LLEGARON A CREAR SU NEGOCIO? (los que se registran y se van, no lo crean)
select
  (select count(*) from auth.users)                       as usuarios_registrados,
  (select count(distinct usuario_id) from public.negocios) as con_negocio_creado;

-- 4) NEGOCIOS POR PAÍS Y TIPO
select
  p.nombre as pais,
  n.tipo,
  count(*) as negocios
from public.negocios n
join public.paises p on p.id = n.pais_id
group by p.nombre, n.tipo
order by negocios desc;

-- 5) USO REAL: artículos y movimientos de inventario por negocio (sin mostrar correos)
select
  n.nombre                                                          as negocio,
  n.creado_en::date                                                 as creado,
  (select count(*) from public.productos pr
    where pr.negocio_id = n.id and pr.activo)                       as articulos,
  (select count(*) from public.movimientos_stock m
    where m.negocio_id = n.id)                                      as movimientos_stock
from public.negocios n
order by articulos desc;

-- 6) LISTA DE USUARIOS (contiene correos: úsala solo tú)
select
  email,
  created_at::date        as se_registro,
  last_sign_in_at::date   as ultima_entrada
from auth.users
order by created_at desc;
