import { describe, it, expect } from 'vitest';
import { calcularArticulo, calcularProducto, type EntradaArticulo } from './articulo';

const base: EntradaArticulo = {
  costo: 100, unidades: 1, merma: 0, margenCaja: 30, margenUnidad: 30,
  vendeCaja: true, vendeUnidad: false, impuesto: 0, otros: 0, redondeo: 1,
  incluye: false, base: 'neto', decimales: 2,
};

describe('calcularArticulo', () => {
  it('solo caja: compra 100 con margen 30 % vende a 143 y gana 43', () => {
    const s = calcularArticulo(base);
    expect(s.rCaja?.precioNeto).toBe(143);
    expect(s.rCaja?.gananciaUnitaria).toBe(43);
    expect(s.rUnidad).toBeNull();
  });
  it('solo unidad: caja de 120 con 24 unidades cuesta 5 por unidad', () => {
    const s = calcularArticulo({ ...base, costo: 120, unidades: 24, vendeCaja: false, vendeUnidad: true });
    expect(s.costoUnidad).toBe(5);
    expect(s.rCaja).toBeNull();
    expect(s.rUnidad).not.toBeNull();
  });
  it('las dos formas devuelven los dos resultados', () => {
    const s = calcularArticulo({ ...base, costo: 120, unidades: 24, vendeUnidad: true });
    expect(s.rCaja).not.toBeNull();
    expect(s.rUnidad).not.toBeNull();
  });
});

describe('calcularProducto (artículo guardado)', () => {
  const ajustes = { impuesto: 0, otros: 0, redondeo: 1, incluye: false, base: 'neto' as const, decimales: 2 };
  const guardado = {
    costo_compra: 100, unidades_por_caja: 1, merma_pct: 0, vende_caja: true, vende_por_unidad: false,
    margen_pct: null, margen_unidad_pct: null,
  };
  it('sin margen propio usa el margen general del negocio', () => {
    const s = calcularProducto(guardado, 30, ajustes);
    expect(s.rCaja?.precioNeto).toBe(143);
  });
  it('con margen propio manda el del artículo', () => {
    const s = calcularProducto({ ...guardado, margen_pct: 50 }, 30, ajustes);
    expect(s.rCaja?.precioNeto).toBe(200);
  });
});

describe('categoría y precio manual en un artículo guardado', () => {
  const ajustes = { impuesto: 0, otros: 0, redondeo: 1, incluye: false, base: 'neto' as const, decimales: 2 };
  const guardado = {
    costo_compra: 100, unidades_por_caja: 1, merma_pct: 0, vende_caja: true, vende_por_unidad: false,
    margen_pct: null, margen_unidad_pct: null,
  };
  it('hereda el margen de su categoría antes que el general', () => {
    const s = calcularProducto({ ...guardado, margen_categoria_pct: 50 }, 30, ajustes);
    expect(s.rCaja?.precioNeto).toBe(200);
  });
  it('el margen propio manda sobre el de la categoría', () => {
    const s = calcularProducto({ ...guardado, margen_pct: 20, margen_categoria_pct: 50 }, 30, ajustes);
    expect(s.rCaja?.precioNeto).toBe(125);
  });
  it('el precio manual manda sobre todo', () => {
    const s = calcularProducto({ ...guardado, margen_categoria_pct: 50, precio_caja_manual: 180 }, 30, ajustes);
    expect(s.rCaja?.precioPrincipal).toBe(180);
    expect(s.rCaja?.manual).toBe(true);
  });
});
