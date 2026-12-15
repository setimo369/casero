// =====================================================================
// articulo.ts - Calcula los resultados de UN artículo (caja y/o unidad)
// Lo usan la calculadora y la lista de "Mis artículos".
// =====================================================================
import {
  calcularPrecio, costoPorUnidad,
  type BaseImpuesto, type ResultadoPrecio,
} from './calculos';

export interface EntradaArticulo {
  costo: number;          // costo de compra de la caja o bulto
  unidades: number;       // unidades por caja
  merma: number;          // % de merma al desglosar
  margenCaja: number;
  margenUnidad: number;
  vendeCaja: boolean;
  vendeUnidad: boolean;
  impuesto: number;
  otros: number;
  redondeo: number;
  incluye: boolean;
  base: BaseImpuesto;
  decimales: number;
  precioManualCaja?: number | null;    // precio fijado a mano para la caja
  precioManualUnidad?: number | null;  // precio fijado a mano para la unidad
}

export interface SalidaArticulo {
  costoCaja: number;
  costoUnidad: number;
  rCaja: ResultadoPrecio | null;
  rUnidad: ResultadoPrecio | null;
}

export function calcularArticulo(e: EntradaArticulo): SalidaArticulo {
  const costoCaja = costoPorUnidad({
    costoCompra: e.costo, unidadesPorCaja: 1, mermaPct: 0, vendePorUnidad: false,
  });
  const costoUnidad = costoPorUnidad({
    costoCompra: e.costo, unidadesPorCaja: e.unidades || 1, mermaPct: e.merma, vendePorUnidad: true,
  });
  const comun = {
    impuestoPct: e.impuesto,
    otrosImpuestosPct: e.otros,
    baseImpuesto: e.base,
    preciosIncluyenImpuesto: e.incluye,
    redondeo: e.redondeo,
    decimales: e.decimales,
  };
  return {
    costoCaja,
    costoUnidad,
    rCaja: e.vendeCaja ? calcularPrecio({ ...comun, costoUnitario: costoCaja, margenPct: e.margenCaja, precioManual: e.precioManualCaja }) : null,
    rUnidad: e.vendeUnidad ? calcularPrecio({ ...comun, costoUnitario: costoUnidad, margenPct: e.margenUnidad, precioManual: e.precioManualUnidad }) : null,
  };
}

/** Ajustes de precio que son del negocio (impuestos, redondeo, base del impuesto). */
export type AjustesNegocio = Pick<EntradaArticulo, 'impuesto' | 'otros' | 'redondeo' | 'incluye' | 'base' | 'decimales'>;

/** Lo mínimo que hace falta de un artículo guardado para calcular sus precios. */
export interface ProductoCalculable {
  costo_compra: number;
  unidades_por_caja: number;
  merma_pct: number;
  vende_caja: boolean;
  vende_por_unidad: boolean;
  margen_pct: number | null;
  margen_unidad_pct: number | null;
  margen_categoria_pct?: number | null;  // margen de su categoría (si tiene)
  precio_caja_manual?: number | null;
  precio_unidad_manual?: number | null;
}

/** Calcula los precios de un artículo guardado. Margen: el propio, o el de su categoría, o el general. */
export function calcularProducto(p: ProductoCalculable, margenGeneral: number, ajustes: AjustesNegocio): SalidaArticulo {
  return calcularArticulo({
    costo: p.costo_compra, unidades: p.unidades_por_caja, merma: p.merma_pct,
    margenCaja: p.margen_pct ?? p.margen_categoria_pct ?? margenGeneral,
    margenUnidad: p.margen_unidad_pct ?? p.margen_categoria_pct ?? margenGeneral,
    precioManualCaja: p.precio_caja_manual ?? null, precioManualUnidad: p.precio_unidad_manual ?? null,
    vendeCaja: p.vende_caja, vendeUnidad: p.vende_por_unidad, ...ajustes,
  });
}
