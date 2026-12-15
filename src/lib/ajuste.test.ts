import { describe, it, expect } from 'vitest';
import { nuevoMargen, planearAjuste, type AjustesNegocio, type ProductoAjustable } from './ajuste';

const ajustes: AjustesNegocio = { impuesto: 0, otros: 0, redondeo: 0.5, incluye: false, base: 'neto', decimales: 2 };

const azucar: ProductoAjustable = {
  id: 'azucar', nombre: 'Azúcar', costo_compra: 325, unidades_por_caja: 1, merma_pct: 0,
  vende_caja: true, vende_por_unidad: false, margen_pct: 30, margen_unidad_pct: null,
};
const galletas: ProductoAjustable = {
  id: 'galletas', nombre: 'Galletas', costo_compra: 120, unidades_por_caja: 24, merma_pct: 0,
  vende_caja: true, vende_por_unidad: true, margen_pct: 15, margen_unidad_pct: 35,
};

const plan = (extra: Partial<Parameters<typeof planearAjuste>[0]>) => planearAjuste({
  productos: [azucar], ajustes, margenGeneral: 30, modo: 'puntos', valor: 10, aplicaCaja: true, aplicaUnidad: true, ...extra,
});

describe('nuevoMargen', () => {
  it('sumar puntos y fijar', () => {
    expect(nuevoMargen('puntos', 10, 30, 0)).toBe(40);
    expect(nuevoMargen('puntos', -5, 30, 0)).toBe(25);
    expect(nuevoMargen('fijar', 35, 30, 0)).toBe(35);
  });
  it('subir precios 10 %: de 30 % de margen pasa a 36,36 %', () => {
    expect(nuevoMargen('precio', 10, 30, 0)).toBeCloseTo(36.3636, 3);
  });
  it('subir precios 0 % no cambia el margen', () => {
    expect(nuevoMargen('precio', 0, 30, 0)).toBeCloseTo(30, 8);
  });
  it('con otros impuestos el cálculo sigue subiendo el precio lo pedido', () => {
    const m1 = nuevoMargen('precio', 10, 30, 3);
    // neto = costo/(1-m-o): el cociente de netos debe ser 1,10
    const cociente = (1 - 0.30 - 0.03) / (1 - m1 / 100 - 0.03);
    expect(cociente).toBeCloseTo(1.1, 6);
  });
});

describe('planearAjuste', () => {
  it('caso del Azúcar: compra 325, de 30 % a 40 % sube de 464,50 a 542', () => {
    const { filas, cambios } = plan({});
    expect(filas[0].precioAntes).toBe(464.5);
    expect(filas[0].precioDespues).toBe(542);
    expect(filas[0].cambioPrecioPct).toBeCloseTo(16.7, 1);
    expect(cambios).toEqual([{ id: 'azucar', margen_pct: 40 }]);
  });

  it('subir precios 10 %: el precio sube cerca de 10 %', () => {
    const { filas } = plan({ modo: 'precio', valor: 10 });
    expect(filas[0].cambioPrecioPct).toBeGreaterThan(9.5);
    expect(filas[0].cambioPrecioPct).toBeLessThan(10.5);
  });

  it('respeta "solo caja" y "solo unidad"', () => {
    const soloCaja = planearAjuste({ productos: [galletas], ajustes, margenGeneral: 30, modo: 'puntos', valor: 5, aplicaCaja: true, aplicaUnidad: false });
    expect(soloCaja.cambios).toEqual([{ id: 'galletas', margen_pct: 20 }]);
    const soloUnidad = planearAjuste({ productos: [galletas], ajustes, margenGeneral: 30, modo: 'puntos', valor: 5, aplicaCaja: false, aplicaUnidad: true });
    expect(soloUnidad.cambios).toEqual([{ id: 'galletas', margen_unidad_pct: 40 }]);
  });

  it('un artículo que se vende por las dos formas genera dos filas', () => {
    const r = planearAjuste({ productos: [galletas], ajustes, margenGeneral: 30, modo: 'puntos', valor: 5, aplicaCaja: true, aplicaUnidad: true });
    expect(r.filas.length).toBe(2);
    expect(r.cambios).toEqual([{ id: 'galletas', margen_pct: 20, margen_unidad_pct: 40 }]);
  });

  it('limita el margen a 95 % y avisa', () => {
    const { filas, cambios } = plan({ valor: 80 });
    expect(filas[0].margenDespues).toBe(95);
    expect(filas[0].avisos.join(' ')).toContain('95');
    expect(cambios[0].margen_pct).toBe(95);
  });

  it('limita a 0 % cuando se resta de más', () => {
    const { filas } = plan({ valor: -50 });
    expect(filas[0].margenDespues).toBe(0);
  });

  it('si el margen no cambia, no genera cambios', () => {
    const { filas, cambios } = plan({ modo: 'fijar', valor: 30 });
    expect(filas[0].sinCambio).toBe(true);
    expect(cambios).toEqual([]);
  });

  it('avisa cuando el precio baja', () => {
    const { filas } = plan({ valor: -10 });
    expect(filas[0].avisos).toContain('El precio baja.');
  });

  it('usa el margen general si el artículo no tiene uno propio', () => {
    const sinMargen: ProductoAjustable = { ...azucar, margen_pct: null };
    const { filas } = plan({ productos: [sinMargen] });
    expect(filas[0].margenAntes).toBe(30);
    expect(filas[0].margenDespues).toBe(40);
  });
});

describe('ajuste con categoría y precio manual', () => {
  it('toma el margen de la categoría como margen actual', () => {
    const delaCategoria: ProductoAjustable = { ...azucar, margen_pct: null, margen_categoria_pct: 25 };
    const { filas } = plan({ productos: [delaCategoria] });
    expect(filas[0].margenAntes).toBe(25);
    expect(filas[0].margenDespues).toBe(35);
  });
  it('un artículo con precio manual no cambia y avisa', () => {
    const manual: ProductoAjustable = { ...azucar, precio_caja_manual: 500 };
    const { filas, cambios } = plan({ productos: [manual] });
    expect(filas[0].sinCambio).toBe(true);
    expect(filas[0].avisos.join(' ')).toContain('precio manual');
    expect(cambios).toEqual([]);
  });
});
