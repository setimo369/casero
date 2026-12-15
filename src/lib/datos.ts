// =====================================================================
// datos.ts - Lectura y escritura en Supabase (países, negocio, productos, gastos)
// Todas las funciones lanzan un Error con el mensaje de Supabase si algo falla.
// =====================================================================
import { supabase } from './supabase';
import type { BaseImpuesto } from './calculos';
import type { ParametrosPais } from './formato';
import type { EstadoSuscripcion } from './plan';
import type { MetodoCosto, TipoMovimiento } from './stock';

export interface PaisDB extends ParametrosPais {
  id: number;
  codigo_iso: string;
  nombre: string;
  moneda_codigo: string;
  impuesto_ventas_pct: number;
  redondeo_precio: number;
}

export interface Negocio {
  id: string;
  nombre: string;
  tipo: 'mayorista' | 'minorista';
  pais_id: number;
  margen_general_pct: number;
  precios_incluyen_impuesto: boolean;
  impuesto_ventas_pct: number | null;
  otros_impuestos_pct: number;
  redondeo_precio: number | null;
  base_impuesto: BaseImpuesto;
  meta_ganancia_mensual: number;
  metodo_costo: MetodoCosto;
}

export interface ProductoDB {
  id: string;
  negocio_id: string;
  nombre: string;
  costo_compra: number;
  unidades_por_caja: number;
  merma_pct: number;
  vende_caja: boolean;
  vende_por_unidad: boolean;
  margen_pct: number | null;
  margen_unidad_pct: number | null;
  peso_ventas_pct?: number | null;
  categoria_id?: string | null;
  precio_caja_manual?: number | null;
  precio_unidad_manual?: number | null;
  /** Margen de su categoría (viene de la categoría; no se guarda en el artículo). */
  margen_categoria_pct?: number | null;
}

export type ProductoNuevo = Omit<ProductoDB, 'id' | 'margen_categoria_pct'>;

export interface GastoDB {
  id: string;
  negocio_id: string;
  concepto: string;
  monto: number;
}

/** Quita el prefijo técnico de los avisos de límite del plan para mostrarlos tal cual al usuario. */
const mensajeClaro = (m: string) => m.replace(/^LIMITE_PLAN:\s*/, '');

function revisar<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(mensajeClaro(r.error.message));
  return r.data as T;
}

// ---------------- Países ----------------
export async function cargarPaises(): Promise<PaisDB[]> {
  const r = await supabase.from('paises').select('*').eq('activo', true).order('nombre');
  return revisar(r) as PaisDB[];
}

// ---------------- Negocio ----------------
export async function cargarNegocio(): Promise<Negocio | null> {
  const r = await supabase.from('negocios').select('*').order('creado_en').limit(1).maybeSingle();
  return revisar(r) as Negocio | null;
}

export async function crearNegocio(datos: {
  nombre: string; tipo: 'mayorista' | 'minorista'; pais_id: number; margen_general_pct: number;
}): Promise<Negocio> {
  const r = await supabase.from('negocios').insert(datos).select().single();
  return revisar(r) as Negocio;
}

export async function actualizarNegocio(id: string, cambios: Partial<Negocio>): Promise<Negocio> {
  const r = await supabase.from('negocios').update(cambios).eq('id', id).select().single();
  return revisar(r) as Negocio;
}

// ---------------- Productos ----------------
export async function cargarProductos(negocioId: string): Promise<ProductoDB[]> {
  // Trae también el margen de la categoría, para que todas las pantallas lo usen sin otra consulta.
  const r = await supabase
    .from('productos').select('*, categorias(margen_pct)')
    .eq('negocio_id', negocioId).eq('activo', true).order('nombre');
  const filas = revisar(r) as (ProductoDB & { categorias?: { margen_pct: number | null } | null })[];
  return filas.map(({ categorias, ...resto }) => ({ ...resto, margen_categoria_pct: categorias?.margen_pct ?? null }));
}

/** Cambia solo algunos campos de un artículo. */
export async function actualizarProducto(id: string, cambios: Partial<ProductoNuevo>): Promise<void> {
  const r = await supabase.from('productos').update(cambios).eq('id', id);
  if (r.error) throw new Error(r.error.message);
}

export async function guardarProducto(producto: ProductoNuevo, id?: string): Promise<ProductoDB> {
  const r = id
    ? await supabase.from('productos').update(producto).eq('id', id).select().single()
    : await supabase.from('productos').insert(producto).select().single();
  return revisar(r) as ProductoDB;
}

/** Se "archiva" (activo = false) en lugar de borrar, para no perder historial futuro. */
export async function eliminarProducto(id: string): Promise<void> {
  const r = await supabase.from('productos').update({ activo: false }).eq('id', id);
  if (r.error) throw new Error(r.error.message);
}

// ---------------- Gastos fijos ----------------
export async function cargarGastos(negocioId: string): Promise<GastoDB[]> {
  const r = await supabase.from('gastos_fijos').select('*').eq('negocio_id', negocioId).order('creado_en');
  return revisar(r) as GastoDB[];
}

export async function guardarGastos(
  negocioId: string,
  gastos: { id: string; concepto: string; monto: number }[],
): Promise<void> {
  if (gastos.length > 0) {
    const filas = gastos.map((g) => ({ ...g, negocio_id: negocioId }));
    const up = await supabase.from('gastos_fijos').upsert(filas, { onConflict: 'id' });
    if (up.error) throw new Error(up.error.message);
  }
  // Borra los que el usuario quitó de la lista
  let q = supabase.from('gastos_fijos').delete().eq('negocio_id', negocioId);
  if (gastos.length > 0) q = q.not('id', 'in', `(${gastos.map((g) => g.id).join(',')})`);
  const del = await q;
  if (del.error) throw new Error(del.error.message);
}

// ---------------- Inventario ----------------
export interface Movimiento {
  id: string;
  producto_id: string;
  tipo: TipoMovimiento;
  cantidad_base: number;
  costo_unitario_base: number | null;
  nota: string | null;
  creado_en: string;
}

/** Stock actual por producto, en unidad base: { idProducto: cantidad }. */
export async function cargarStock(negocioId: string): Promise<Record<string, number>> {
  const r = await supabase.from('stock_productos').select('producto_id, stock_base').eq('negocio_id', negocioId);
  const filas = revisar(r) as { producto_id: string; stock_base: number | string }[];
  const mapa: Record<string, number> = {};
  for (const f of filas) mapa[f.producto_id] = Number(f.stock_base);
  return mapa;
}

export async function cargarMovimientos(negocioId: string, limite = 40): Promise<Movimiento[]> {
  const r = await supabase
    .from('movimientos_stock')
    .select('id, producto_id, tipo, cantidad_base, costo_unitario_base, nota, creado_en')
    .eq('negocio_id', negocioId)
    .order('creado_en', { ascending: false })
    .limit(limite);
  return (revisar(r) as Movimiento[]).map((m) => ({
    ...m,
    cantidad_base: Number(m.cantidad_base),
    costo_unitario_base: m.costo_unitario_base === null ? null : Number(m.costo_unitario_base),
  }));
}

export async function registrarMovimiento(mov: {
  negocio_id: string;
  producto_id: string;
  tipo: TipoMovimiento;
  cantidad_base: number;
  costo_unitario_base?: number | null;
  nota?: string | null;
}): Promise<void> {
  const r = await supabase.from('movimientos_stock').insert(mov);
  if (r.error) throw new Error(r.error.message);
}

// ---------------- Importación masiva ----------------
export async function insertarProductos(productos: ProductoNuevo[]): Promise<ProductoDB[]> {
  const r = await supabase.from('productos').insert(productos).select();
  return revisar(r) as ProductoDB[];
}

export async function registrarMovimientos(movs: {
  negocio_id: string;
  producto_id: string;
  tipo: TipoMovimiento;
  cantidad_base: number;
  costo_unitario_base?: number | null;
  nota?: string | null;
}[]): Promise<void> {
  const r = await supabase.from('movimientos_stock').insert(movs);
  if (r.error) throw new Error(r.error.message);
}

// ---------------- Mezcla de ventas (script 005) ----------------
export async function guardarPesos(pesos: { id: string; peso: number | null }[]): Promise<void> {
  const resultados = await Promise.all(
    pesos.map((x) => supabase.from('productos').update({ peso_ventas_pct: x.peso }).eq('id', x.id)),
  );
  const fallo = resultados.find((r) => r.error);
  if (fallo?.error) {
    throw new Error(`${fallo.error.message}. Si dice que falta la columna, ejecuta el script 005 en Supabase.`);
  }
}

// ---------------- Historial de cambios y ajuste masivo (script 006) ----------------
export interface CambioProducto {
  id: string;
  producto_id: string;
  costo_anterior: number | null;
  costo_nuevo: number | null;
  margen_caja_anterior: number | null;
  margen_caja_nuevo: number | null;
  margen_unidad_anterior: number | null;
  margen_unidad_nuevo: number | null;
  precio_caja_anterior: number | null;
  precio_caja_nuevo: number | null;
  precio_unidad_anterior: number | null;
  precio_unidad_nuevo: number | null;
  creado_en: string;
}

const aNumero = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function cargarHistorial(negocioId: string, limite = 100): Promise<CambioProducto[]> {
  const r = await supabase
    .from('historial_productos')
    .select('*')
    .eq('negocio_id', negocioId)
    .order('creado_en', { ascending: false })
    .limit(limite);
  const filas = revisar(r) as Record<string, unknown>[];
  return filas.map((f) => ({
    id: String(f.id),
    producto_id: String(f.producto_id),
    costo_anterior: aNumero(f.costo_anterior),
    costo_nuevo: aNumero(f.costo_nuevo),
    margen_caja_anterior: aNumero(f.margen_caja_anterior),
    margen_caja_nuevo: aNumero(f.margen_caja_nuevo),
    margen_unidad_anterior: aNumero(f.margen_unidad_anterior),
    margen_unidad_nuevo: aNumero(f.margen_unidad_nuevo),
    precio_caja_anterior: aNumero(f.precio_caja_anterior),
    precio_caja_nuevo: aNumero(f.precio_caja_nuevo),
    precio_unidad_anterior: aNumero(f.precio_unidad_anterior),
    precio_unidad_nuevo: aNumero(f.precio_unidad_nuevo),
    creado_en: String(f.creado_en),
  }));
}

/** Cambia los márgenes de varios artículos de una vez (todo o nada). Devuelve cuántos cambió. */
export async function ajustarMargenes(
  cambios: { id: string; margen_pct?: number | null; margen_unidad_pct?: number | null }[],
): Promise<number> {
  const r = await supabase.rpc('ajustar_margenes', { cambios });
  if (r.error) throw new Error(`${r.error.message}. Si dice que no existe la función, ejecuta el script 006 en Supabase.`);
  return Number(r.data);
}

// ---------------- Categorías (tabla del script 002) ----------------
export interface CategoriaDB {
  id: string;
  negocio_id: string;
  nombre: string;
  margen_pct: number | null;
}

const mensajeCategoria = (m: string) =>
  m.includes('duplicate key') ? 'Ya existe una categoría con ese nombre.' : m;

export async function cargarCategorias(negocioId: string): Promise<CategoriaDB[]> {
  const r = await supabase.from('categorias').select('id, negocio_id, nombre, margen_pct').eq('negocio_id', negocioId).order('nombre');
  return (revisar(r) as CategoriaDB[]).map((c) => ({ ...c, margen_pct: aNumero(c.margen_pct) }));
}

export async function crearCategoria(negocioId: string, nombre: string, margen: number | null): Promise<CategoriaDB> {
  const r = await supabase.from('categorias').insert({ negocio_id: negocioId, nombre, margen_pct: margen }).select().single();
  if (r.error) throw new Error(mensajeCategoria(r.error.message));
  return r.data as CategoriaDB;
}

export async function actualizarCategoria(id: string, cambios: { nombre?: string; margen_pct?: number | null }): Promise<void> {
  const r = await supabase.from('categorias').update(cambios).eq('id', id);
  if (r.error) throw new Error(mensajeCategoria(r.error.message));
}

/** Al borrar una categoría, sus artículos quedan sin categoría (y vuelven al margen general). */
export async function eliminarCategoria(id: string): Promise<void> {
  const r = await supabase.from('categorias').delete().eq('id', id);
  if (r.error) throw new Error(r.error.message);
}

export async function asignarCategoria(productoIds: string[], categoriaId: string | null): Promise<void> {
  if (productoIds.length === 0) return;
  const r = await supabase.from('productos').update({ categoria_id: categoriaId }).in('id', productoIds);
  if (r.error) throw new Error(r.error.message);
}

// ---------------- Planes y administrador (script 008) ----------------
export interface PlanDB {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio_mensual: number;
  moneda: string;
  max_articulos: number | null;
  max_usuarios: number | null;
}

export interface SuscripcionDB {
  negocio_id: string;
  plan_id: string;
  estado: EstadoSuscripcion;
  inicio: string;
  vence_en: string | null;
  planes: PlanDB | null;
}

/** El plan del negocio. Si todavía no se ejecutó el script 008, devuelve null (la app sigue igual). */
export async function cargarSuscripcion(negocioId: string): Promise<SuscripcionDB | null> {
  const r = await supabase.from('suscripciones').select('*, planes(*)').eq('negocio_id', negocioId).maybeSingle();
  if (r.error) return null;
  return r.data as SuscripcionDB | null;
}

/** ¿Es el administrador de la plataforma? Si algo falla, responde que no. */
export async function esAdministrador(): Promise<boolean> {
  const r = await supabase.rpc('es_administrador');
  return !r.error && r.data === true;
}

export interface EstadisticasPlataforma {
  usuarios: number;
  nuevos_7: number;
  nuevos_30: number;
  activos_7: number;
  activos_30: number;
  con_negocio: number;
  negocios: number;
  por_plan: Record<string, number>;
  por_pais: { pais: string; negocios: number }[];
  registros_semanales: { semana: string; usuarios: number }[];
}

export async function estadisticasPlataforma(): Promise<EstadisticasPlataforma> {
  const r = await supabase.rpc('estadisticas_plataforma');
  if (r.error) throw new Error(`${r.error.message}. Si dice que no existe la función, ejecuta el script 008 en Supabase.`);
  return r.data as EstadisticasPlataforma;
}
