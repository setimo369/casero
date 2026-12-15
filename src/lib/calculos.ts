// =====================================================================
// calculos.ts - Módulo de cálculo de la APP COMERCIANTES
// Funciones puras (sin Supabase ni pantallas): reciben números y devuelven
// números. Así son rápidas, fáciles de probar y confiables.
//
// Conceptos clave:
//  - MARGEN = ganancia / precio de venta NETO (sin impuesto)
//  - MARKUP = ganancia / costo
//  - precio neto = costo / (1 - margen - otrosImpuestos)
// Todos los porcentajes entran como número normal: 30 significa 30 %.
// =====================================================================

export const MARGEN_MAXIMO_PCT = 95;

export type BaseImpuesto = 'neto' | 'final';

// ---------------------------------------------------------------------
// Conversiones margen <-> markup
// ---------------------------------------------------------------------
/** Margen sobre la venta -> markup sobre el costo. 33.33 % de margen = 50 % de markup. */
export function margenAMarkup(margenPct: number): number {
  const m = margenPct / 100;
  if (m >= 1) return Infinity;
  return (m / (1 - m)) * 100;
}

/** Markup sobre el costo -> margen sobre la venta. 50 % de markup = 33.33 % de margen. */
export function markupAMargen(markupPct: number): number {
  const k = markupPct / 100;
  return (k / (1 + k)) * 100;
}

// ---------------------------------------------------------------------
// Herencia de opciones: producto > categoría > negocio
// ---------------------------------------------------------------------
export function resolverMargen(
  margenProducto: number | null | undefined,
  margenCategoria: number | null | undefined,
  margenNegocio: number,
): number {
  return margenProducto ?? margenCategoria ?? margenNegocio;
}

export function resolverIncluyeImpuesto(
  incluyeProducto: boolean | null | undefined,
  incluyeNegocio: boolean,
): boolean {
  return incluyeProducto ?? incluyeNegocio;
}

// ---------------------------------------------------------------------
// Costo por unidad vendida
// Mayorista: vende la caja completa  -> vendePorUnidad = false (divide entre 1)
// Minorista: desglosa la caja        -> divide entre las unidades
// La merma es el % de unidades que se pierde o se daña: el costo se reparte
// entre las unidades que SÍ se pueden vender.
// ---------------------------------------------------------------------
export interface EntradaCosto {
  costoCompra: number;
  unidadesPorCaja: number;
  mermaPct: number;
  vendePorUnidad: boolean;
}

export function costoPorUnidad(e: EntradaCosto): number {
  const unidades = e.vendePorUnidad ? Math.max(1, e.unidadesPorCaja) : 1;
  const vendibles = unidades * (1 - e.mermaPct / 100);
  if (vendibles <= 0) return Infinity;
  return e.costoCompra / vendibles;
}

// ---------------------------------------------------------------------
// Precio sugerido, con y sin impuesto
// ---------------------------------------------------------------------
export interface EntradaPrecio {
  costoUnitario: number;
  margenPct: number;          // margen deseado sobre el precio neto
  impuestoPct: number;        // IVA u otro impuesto a las ventas
  otrosImpuestosPct: number;  // otros impuestos sobre la venta (costo variable)
  baseImpuesto: BaseImpuesto; // 'neto' o 'final'
  preciosIncluyenImpuesto: boolean;
  redondeo: number;           // ej. 0.5 -> redondea hacia arriba de 0.50 en 0.50
  decimales: number;          // decimales de la moneda
  /** Precio que el comerciante fija a mano (el que cobra al cliente). Si viene, se usa en lugar del calculado. */
  precioManual?: number | null;
}

export interface ResultadoPrecio {
  precioNeto: number;          // sin impuesto
  precioConImpuesto: number;   // lo que paga el cliente si se cobra el impuesto
  precioPrincipal: number;     // el que el comerciante cobra según su opción
  impuestoEnPrecio: number;    // monto de impuesto dentro del precio con impuesto
  gananciaUnitaria: number;    // después de otros impuestos
  margenRealPct: number;       // ganancia / precio neto
  markupRealPct: number;       // ganancia / costo
  advertencia: string | null;
  manual: boolean;             // true si el precio lo fijó el comerciante
}

function redondearArriba(valor: number, paso: number, decimales: number): number {
  const p = paso > 0 ? paso : 0;
  const base = p > 0 ? Math.ceil(valor / p - 1e-9) * p : valor;
  const f = 10 ** decimales;
  return Math.round(base * f) / f;
}

function netoAPublico(neto: number, impuestoPct: number, base: BaseImpuesto): number {
  const t = impuestoPct / 100;
  return base === 'neto' ? neto * (1 + t) : neto / (1 - t);
}

function publicoANeto(publico: number, impuestoPct: number, base: BaseImpuesto): number {
  const t = impuestoPct / 100;
  return base === 'neto' ? publico / (1 + t) : publico * (1 - t);
}

export function calcularPrecio(e: EntradaPrecio): ResultadoPrecio {
  // Precio fijado a mano: se respeta tal cual y el margen real se calcula a partir de él.
  if (e.precioManual != null && e.precioManual > 0 && isFinite(e.costoUnitario) && e.costoUnitario >= 0 && e.impuestoPct < 100) {
    const cobrado = e.precioManual;
    const neto = e.preciosIncluyenImpuesto ? publicoANeto(cobrado, e.impuestoPct, e.baseImpuesto) : cobrado;
    const conImpuesto = e.preciosIncluyenImpuesto ? cobrado : netoAPublico(neto, e.impuestoPct, e.baseImpuesto);
    const ganancia = neto - e.costoUnitario - neto * (e.otrosImpuestosPct / 100);
    return {
      precioNeto: neto,
      precioConImpuesto: conImpuesto,
      precioPrincipal: cobrado,
      impuestoEnPrecio: conImpuesto - neto,
      gananciaUnitaria: ganancia,
      margenRealPct: neto > 0 ? (ganancia / neto) * 100 : 0,
      markupRealPct: e.costoUnitario > 0 ? (ganancia / e.costoUnitario) * 100 : 0,
      advertencia: ganancia < 0 ? 'Con este precio pierdes dinero en cada venta.' : null,
      manual: true,
    };
  }

  const m = e.margenPct / 100;
  const o = e.otrosImpuestosPct / 100;
  const divisor = 1 - m - o;

  if (!isFinite(e.costoUnitario) || e.costoUnitario < 0 || divisor <= 1e-6 || e.impuestoPct >= 100) {
    return {
      precioNeto: NaN, precioConImpuesto: NaN, precioPrincipal: NaN, impuestoEnPrecio: NaN,
      gananciaUnitaria: NaN, margenRealPct: NaN, markupRealPct: NaN,
      advertencia: 'Margen más impuestos suman 100 % o más: no se puede calcular un precio. Baja el margen.',
      manual: false,
    };
  }

  const netoExacto = e.costoUnitario / divisor;
  let precioNeto: number;
  let precioConImpuesto: number;

  if (e.preciosIncluyenImpuesto) {
    // El comerciante cobra el precio CON impuesto: se redondea ese precio.
    const publicoExacto = netoAPublico(netoExacto, e.impuestoPct, e.baseImpuesto);
    precioConImpuesto = redondearArriba(publicoExacto, e.redondeo, e.decimales);
    precioNeto = publicoANeto(precioConImpuesto, e.impuestoPct, e.baseImpuesto);
  } else {
    // El comerciante cobra el precio SIN impuesto (y el impuesto se suma aparte).
    precioNeto = redondearArriba(netoExacto, e.redondeo, e.decimales);
    precioConImpuesto = netoAPublico(precioNeto, e.impuestoPct, e.baseImpuesto);
  }

  const gananciaUnitaria = precioNeto - e.costoUnitario - precioNeto * o;
  const margenRealPct = precioNeto > 0 ? (gananciaUnitaria / precioNeto) * 100 : 0;
  const markupRealPct = e.costoUnitario > 0 ? (gananciaUnitaria / e.costoUnitario) * 100 : 0;

  let advertencia: string | null = null;
  if (e.margenPct > MARGEN_MAXIMO_PCT) {
    advertencia = `El margen máximo recomendado es ${MARGEN_MAXIMO_PCT} %.`;
  } else if (gananciaUnitaria < 0) {
    advertencia = 'Con este precio pierdes dinero en cada venta.';
  }

  return {
    precioNeto,
    precioConImpuesto,
    precioPrincipal: e.preciosIncluyenImpuesto ? precioConImpuesto : precioNeto,
    impuestoEnPrecio: precioConImpuesto - precioNeto,
    gananciaUnitaria,
    margenRealPct,
    markupRealPct,
    advertencia,
    manual: false,
  };
}

// ---------------------------------------------------------------------
// Comparación: vender la caja entera vs. venderla desglosada por unidades
// Sirve para ver cuánto "cuesta" dar el precio de mayoreo y para avisar
// cuando las unidades sueltas suman menos que la caja.
// ---------------------------------------------------------------------
export interface EntradaComparacion {
  unidadesPorCaja: number;
  mermaPct: number;
  precioNetoCaja: number;
  gananciaCaja: number;
  precioNetoUnidad: number;
  gananciaUnidad: number;
}

export interface ResultadoComparacion {
  unidadesVendibles: number;
  gananciaCajaEntera: number;
  gananciaDesglosada: number;
  diferencia: number;        // desglosada - entera
  alerta: string | null;
}

export function compararCajaVsUnidades(e: EntradaComparacion): ResultadoComparacion {
  const unidades = Math.max(1, e.unidadesPorCaja);
  const vendibles = unidades * (1 - e.mermaPct / 100);
  const gananciaDesglosada = vendibles * e.gananciaUnidad;

  let alerta: string | null = null;
  if (e.precioNetoUnidad * unidades < e.precioNetoCaja) {
    alerta = 'Las unidades sueltas suman menos que el precio de la caja: a tus clientes les conviene comprar por unidad y el precio de mayoreo pierde sentido.';
  }

  return {
    unidadesVendibles: vendibles,
    gananciaCajaEntera: e.gananciaCaja,
    gananciaDesglosada,
    diferencia: gananciaDesglosada - e.gananciaCaja,
    alerta,
  };
}

// ---------------------------------------------------------------------
// Punto de equilibrio
// En DINERO:    gastos fijos / margen
// En UNIDADES:  gastos fijos / ganancia promedio por unidad
// Meta mensual: (gastos fijos + ganancia deseada) / margen
// Lo que se vende por encima del equilibrio deja solo el % del margen
// como ganancia, no el 100 % de la venta.
// ---------------------------------------------------------------------
export interface ResultadoEquilibrio {
  ventasEquilibrio: number | null;
  unidadesEquilibrio: number | null;
  ventasParaMeta: number | null;
  unidadesParaMeta: number | null;
  advertencia: string | null;
}

export function puntoEquilibrio(params: {
  gastosFijos: number;
  margenPromedioPct: number;
  gananciaPromedioPorUnidad: number;
  metaGananciaMensual: number;
}): ResultadoEquilibrio {
  const { gastosFijos, margenPromedioPct, gananciaPromedioPorUnidad, metaGananciaMensual } = params;
  const m = margenPromedioPct / 100;

  if (m <= 0 || gananciaPromedioPorUnidad <= 0) {
    return {
      ventasEquilibrio: null, unidadesEquilibrio: null, ventasParaMeta: null, unidadesParaMeta: null,
      advertencia: 'Con margen cero o negativo nunca se cubren los gastos fijos. Sube el margen.',
    };
  }

  return {
    ventasEquilibrio: gastosFijos / m,
    unidadesEquilibrio: Math.ceil(gastosFijos / gananciaPromedioPorUnidad - 1e-9),
    ventasParaMeta: (gastosFijos + metaGananciaMensual) / m,
    unidadesParaMeta: Math.ceil((gastosFijos + metaGananciaMensual) / gananciaPromedioPorUnidad - 1e-9),
    advertencia: null,
  };
}
