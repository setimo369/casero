// =====================================================================
// ajuste.ts - Ajuste masivo de márgenes: calcula la vista previa y los cambios
// Tres formas de pedirlo:
//   'puntos' -> sumar (o restar) puntos de margen: 30 % + 10 = 40 %
//   'fijar'  -> poner el mismo margen a todos: 35 %
//   'precio' -> subir (o bajar) los PRECIOS un x %: la app calcula el margen que lo logra
// =====================================================================
import { calcularProducto, type AjustesNegocio, type ProductoCalculable } from './articulo';
import { MARGEN_MAXIMO_PCT } from './calculos';

export type ModoAjuste = 'puntos' | 'fijar' | 'precio';

export type { AjustesNegocio } from './articulo';

export interface ProductoAjustable extends ProductoCalculable {
  id: string;
  nombre: string;
}

export interface FilaAjuste {
  id: string;
  nombre: string;
  presentacion: 'caja' | 'unidad';
  margenAntes: number;
  margenDespues: number;
  precioAntes: number;
  precioDespues: number;
  cambioPrecioPct: number | null;
  sinCambio: boolean;
  avisos: string[];
}

export interface CambioMargen {
  id: string;
  margen_pct?: number;
  margen_unidad_pct?: number;
}

const redondear2 = (v: number) => Math.round(v * 100) / 100;

/** Margen nuevo (sin limitar) según el modo. NaN si no se puede calcular. */
export function nuevoMargen(modo: ModoAjuste, valor: number, margenActual: number, otrosPct: number): number {
  if (modo === 'puntos') return margenActual + valor;
  if (modo === 'fijar') return valor;
  // precio: neto = costo / (1 - m - o)  ->  m = 1 - o - (1 - m0 - o) / (1 + x)
  const factor = 1 + valor / 100;
  if (factor <= 0) return NaN;
  const o = otrosPct / 100;
  const m0 = margenActual / 100;
  return (1 - o - (1 - m0 - o) / factor) * 100;
}

export function planearAjuste(p: {
  productos: ProductoAjustable[];
  ajustes: AjustesNegocio;
  margenGeneral: number;
  modo: ModoAjuste;
  valor: number;
  aplicaCaja: boolean;
  aplicaUnidad: boolean;
}): { filas: FilaAjuste[]; cambios: CambioMargen[] } {
  const filas: FilaAjuste[] = [];
  const cambios: CambioMargen[] = [];

  for (const prod of p.productos) {
    const mCaja = prod.margen_pct ?? prod.margen_categoria_pct ?? p.margenGeneral;
    const mUnidad = prod.margen_unidad_pct ?? prod.margen_categoria_pct ?? p.margenGeneral;
    const base = (margenCaja: number, margenUnidad: number) =>
      calcularProducto({ ...prod, margen_pct: margenCaja, margen_unidad_pct: margenUnidad }, p.margenGeneral, p.ajustes);
    const antes = base(mCaja, mUnidad);
    const cambio: CambioMargen = { id: prod.id };

    const presentaciones: ('caja' | 'unidad')[] = [];
    if (prod.vende_caja && p.aplicaCaja) presentaciones.push('caja');
    if (prod.vende_por_unidad && p.aplicaUnidad) presentaciones.push('unidad');

    for (const pres of presentaciones) {
      const actual = pres === 'caja' ? mCaja : mUnidad;
      const rAntes = pres === 'caja' ? antes.rCaja : antes.rUnidad;
      const avisos: string[] = [];

      // Con precio manual, cambiar el margen no cambia el precio: se deja como está.
      const manual = pres === 'caja' ? prod.precio_caja_manual : prod.precio_unidad_manual;
      if (manual != null && manual > 0) {
        filas.push({
          id: prod.id, nombre: prod.nombre, presentacion: pres, margenAntes: actual, margenDespues: actual,
          precioAntes: rAntes?.precioPrincipal ?? NaN, precioDespues: rAntes?.precioPrincipal ?? NaN,
          cambioPrecioPct: null, sinCambio: true, avisos: ['Tiene precio manual: cambiar el margen no lo modifica.'],
        });
        continue;
      }

      const bruto = nuevoMargen(p.modo, p.valor, actual, p.ajustes.otros);
      if (!Number.isFinite(bruto)) {
        filas.push({
          id: prod.id, nombre: prod.nombre, presentacion: pres, margenAntes: actual, margenDespues: actual,
          precioAntes: rAntes?.precioPrincipal ?? NaN, precioDespues: NaN, cambioPrecioPct: null, sinCambio: true,
          avisos: ['No se puede calcular con ese valor.'],
        });
        continue;
      }
      let nuevo = redondear2(bruto);
      if (nuevo > MARGEN_MAXIMO_PCT) { nuevo = MARGEN_MAXIMO_PCT; avisos.push(`Se limitó al máximo de ${MARGEN_MAXIMO_PCT} %.`); }
      if (nuevo < 0) { nuevo = 0; avisos.push('Se limitó a 0 %.'); }

      const despues = pres === 'caja' ? base(nuevo, mUnidad) : base(mCaja, nuevo);
      const rDespues = pres === 'caja' ? despues.rCaja : despues.rUnidad;
      const precioAntes = rAntes?.precioPrincipal ?? NaN;
      const precioDespues = rDespues?.precioPrincipal ?? NaN;

      if (!Number.isFinite(precioDespues)) {
        filas.push({
          id: prod.id, nombre: prod.nombre, presentacion: pres, margenAntes: actual, margenDespues: actual,
          precioAntes, precioDespues: NaN, cambioPrecioPct: null, sinCambio: true,
          avisos: ['Con tus impuestos, ese margen es demasiado alto.'],
        });
        continue;
      }

      const sinCambio = Math.abs(nuevo - actual) < 0.005;
      const cambioPrecioPct = precioAntes > 0 ? (precioDespues / precioAntes - 1) * 100 : null;
      if (!sinCambio && cambioPrecioPct !== null && cambioPrecioPct < 0) avisos.push('El precio baja.');

      filas.push({
        id: prod.id, nombre: prod.nombre, presentacion: pres, margenAntes: actual, margenDespues: nuevo,
        precioAntes, precioDespues, cambioPrecioPct, sinCambio, avisos,
      });
      if (!sinCambio) {
        if (pres === 'caja') cambio.margen_pct = nuevo;
        else cambio.margen_unidad_pct = nuevo;
      }
    }
    if (cambio.margen_pct !== undefined || cambio.margen_unidad_pct !== undefined) cambios.push(cambio);
  }
  return { filas, cambios };
}
