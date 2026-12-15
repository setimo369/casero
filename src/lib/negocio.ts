// =====================================================================
// negocio.ts - Ajustes de precio del negocio (una sola definición para todas las pantallas)
// Si el negocio no tiene un valor propio, se usa el sugerido por su país.
// =====================================================================
import type { AjustesNegocio } from './articulo';
import type { Negocio, PaisDB } from './datos';

export function ajustesDeNegocio(negocio: Negocio, pais: PaisDB): AjustesNegocio {
  return {
    impuesto: negocio.impuesto_ventas_pct ?? pais.impuesto_ventas_pct,
    otros: negocio.otros_impuestos_pct,
    redondeo: negocio.redondeo_precio ?? pais.redondeo_precio,
    incluye: negocio.precios_incluyen_impuesto,
    base: negocio.base_impuesto,
    decimales: pais.decimales,
  };
}
