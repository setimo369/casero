// =====================================================================
// stock.ts - Reglas puras del inventario (sin Supabase ni pantallas)
// =====================================================================

export type MetodoCosto = 'promedio' | 'ultimo';
export type TipoMovimiento = 'entrada' | 'venta' | 'ajuste' | 'merma' | 'devolucion';

/** Cuántas unidades base tiene una caja: si se desglosa, las unidades; si no, 1 (la caja es la unidad). */
export function factorBase(vendePorUnidad: boolean, unidadesPorCaja: number): number {
  return vendePorUnidad ? Math.max(1, Math.round(unidadesPorCaja)) : 1;
}

/** Costo promedio ponderado (misma regla que el trigger de la base de datos). */
export function costoPromedio(
  stockPrevio: number, costoPrevio: number, cantidad: number, costoNuevo: number, metodo: MetodoCosto,
): number {
  if (metodo === 'ultimo' || stockPrevio <= 0) return costoNuevo;
  return (stockPrevio * costoPrevio + cantidad * costoNuevo) / (stockPrevio + cantidad);
}

/** Separa el stock base en cajas completas y unidades sueltas. */
export function partirStock(stockBase: number, factor: number): { cajas: number; sueltas: number } {
  if (factor <= 1) return { cajas: stockBase, sueltas: 0 };
  const cajas = Math.trunc(stockBase / factor);
  return { cajas, sueltas: Number((stockBase - cajas * factor).toFixed(3)) };
}

/** Texto legible del stock: "10 cajas + 5 unidades" o "3 cajas". */
export function textoStock(stockBase: number, vendePorUnidad: boolean, unidadesPorCaja: number): string {
  const f = factorBase(vendePorUnidad, unidadesPorCaja);
  if (!vendePorUnidad) return `${stockBase} ${Math.abs(stockBase) === 1 ? 'caja' : 'cajas'}`;
  const { cajas, sueltas } = partirStock(stockBase, f);
  if (f <= 1) return `${stockBase} unidades`;
  if (cajas === 0) return `${sueltas} unidades`;
  if (sueltas === 0) return `${cajas} ${Math.abs(cajas) === 1 ? 'caja' : 'cajas'}`;
  return `${cajas} ${Math.abs(cajas) === 1 ? 'caja' : 'cajas'} + ${sueltas} unidades`;
}

/** Convierte lo que escribió el usuario (cajas o unidades) a unidad base. */
export function aUnidadBase(cantidad: number, enCajas: boolean, factor: number): number {
  return enCajas ? cantidad * factor : cantidad;
}