-- =====================================================================
-- APP COMERCIANTES - Script 005
-- Mezcla de ventas: guarda qué porcentaje de tus ventas (en dinero)
-- representa cada artículo. Sirve para calcular el punto de equilibrio
-- con TODOS los artículos (margen promedio ponderado).
-- Requiere haber ejecutado antes los scripts 001 a 004.
-- Dónde ejecutarlo: Supabase > SQL Editor > New query > pegar > Run
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

alter table public.productos
  add column if not exists peso_ventas_pct numeric(6,2)
    check (peso_ventas_pct is null or peso_ventas_pct >= 0);

comment on column public.productos.peso_ventas_pct is
  'Porcentaje estimado de las ventas (en dinero) que representa este artículo. Null = sin definir. Más adelante se calculará solo con las ventas reales.';

-- VERIFICACIÓN: debe mostrar 1 fila
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'productos' and column_name = 'peso_ventas_pct';
