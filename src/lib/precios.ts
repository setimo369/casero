// =====================================================================
// precios.ts - Reglas puras de la lista de precios
// (qué precio mostrar, semáforo de stock y texto para compartir)
// =====================================================================
import type { ResultadoPrecio } from './calculos';

export type VistaPrecio = 'cobro' | 'sin' | 'con';
export type EstadoStock = 'sin' | 'poco' | 'hay';

/** Precio a mostrar: el que cobras, el neto (sin impuesto) o el que incluye el impuesto. */
export function precioSegunVista(r: ResultadoPrecio | null, vista: VistaPrecio): number | null {
  if (!r || !Number.isFinite(r.precioNeto)) return null;
  if (vista === 'sin') return r.precioNeto;
  if (vista === 'con') return r.precioConImpuesto;
  return r.precioPrincipal;
}

/** Semáforo: sin stock (0 o negativo), poco (menos de 2 cajas) o disponible. */
export function estadoStock(stockBase: number, factor: number): EstadoStock {
  if (stockBase <= 0) return 'sin';
  return stockBase < 2 * Math.max(1, factor) ? 'poco' : 'hay';
}

export function etiquetaVista(vista: VistaPrecio, incluyeImpuesto: boolean): string {
  if (vista === 'sin') return 'Precios sin impuesto';
  if (vista === 'con') return 'Precios con impuesto';
  return incluyeImpuesto ? 'Precios con impuesto incluido' : 'Precios sin impuesto';
}

/** Texto listo para pegar en WhatsApp. Nunca incluye costos ni ganancias. */
export function armarTextoLista(p: {
  negocio: string;
  fecha: string;
  etiqueta: string;
  items: { nombre: string; caja: string | null; unidad: string | null }[];
}): string {
  const lineas = p.items.map((it) => {
    const partes: string[] = [];
    if (it.caja) partes.push(`Caja ${it.caja}`);
    if (it.unidad) partes.push(`Unidad ${it.unidad}`);
    return `• ${it.nombre}: ${partes.join(' · ')}`;
  });
  return [`*Lista de precios - ${p.negocio}*`, `${p.fecha} · ${p.etiqueta}`, '', ...lineas].join('\n');
}
