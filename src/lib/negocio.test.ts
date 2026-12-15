import { describe, it, expect } from 'vitest';
import { ajustesDeNegocio } from './negocio';
import type { Negocio, PaisDB } from './datos';

const pais = {
  id: 1, codigo_iso: 'BO', nombre: 'Bolivia', moneda_codigo: 'BOB', moneda_simbolo: 'Bs', decimales: 2,
  separador_miles: '.', separador_decimal: ',', impuesto_ventas_pct: 13, redondeo_precio: 0.5,
} as PaisDB;

const negocio = {
  id: 'n', nombre: 'Tienda', tipo: 'minorista', pais_id: 1, margen_general_pct: 30,
  precios_incluyen_impuesto: false, impuesto_ventas_pct: null, otros_impuestos_pct: 0,
  redondeo_precio: null, base_impuesto: 'neto', meta_ganancia_mensual: 0, metodo_costo: 'promedio',
} as Negocio;

describe('ajustesDeNegocio', () => {
  it('sin valores propios usa los sugeridos del país', () => {
    const a = ajustesDeNegocio(negocio, pais);
    expect(a.impuesto).toBe(13);
    expect(a.redondeo).toBe(0.5);
    expect(a.decimales).toBe(2);
  });
  it('los valores propios del negocio mandan sobre los del país', () => {
    const a = ajustesDeNegocio({ ...negocio, impuesto_ventas_pct: 16, redondeo_precio: 1, otros_impuestos_pct: 3 }, pais);
    expect(a.impuesto).toBe(16);
    expect(a.redondeo).toBe(1);
    expect(a.otros).toBe(3);
  });
});
