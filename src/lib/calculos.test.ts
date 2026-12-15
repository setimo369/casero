import { describe, it, expect } from 'vitest';
import {
  calcularPrecio, costoPorUnidad, margenAMarkup, markupAMargen,
  puntoEquilibrio, resolverMargen, resolverIncluyeImpuesto, compararCajaVsUnidades,
} from './calculos';

const sinImpuesto = {
  impuestoPct: 0, otrosImpuestosPct: 0, baseImpuesto: 'neto' as const,
  preciosIncluyenImpuesto: false, redondeo: 1, decimales: 2,
};

describe('margen vs markup', () => {
  it('50 % de markup es 33.33 % de margen', () => {
    expect(markupAMargen(50)).toBeCloseTo(33.333, 2);
  });
  it('33.33 % de margen es 50 % de markup', () => {
    expect(margenAMarkup(33.3333333)).toBeCloseTo(50, 3);
  });
});

describe('ejemplo del documento: compra 100, margen 30 %', () => {
  const r = calcularPrecio({ ...sinImpuesto, costoUnitario: 100, margenPct: 30 });
  it('vende a 143 y gana 43', () => {
    expect(r.precioNeto).toBe(143);
    expect(r.gananciaUnitaria).toBe(43);
  });
  it('el margen real queda en 30.07 %', () => {
    expect(r.margenRealPct).toBeCloseTo(30.07, 2);
  });
});

describe('margen 50 %', () => {
  it('compra 100 se vende a 200 y gana 100', () => {
    const r = calcularPrecio({ ...sinImpuesto, costoUnitario: 100, margenPct: 50 });
    expect(r.precioNeto).toBe(200);
    expect(r.gananciaUnitaria).toBe(100);
  });
});

describe('con impuesto (13 %, sobre el neto)', () => {
  const base = { ...sinImpuesto, impuestoPct: 13, costoUnitario: 100, margenPct: 30, redondeo: 0.5 };
  it('cobrando sin impuesto: neto redondeado y precio con impuesto aparte', () => {
    const r = calcularPrecio(base);
    expect(r.precioNeto).toBe(143);
    expect(r.precioConImpuesto).toBeCloseTo(161.59, 2);
  });
  it('cobrando con impuesto incluido: el margen real se mantiene cerca de 30 %', () => {
    const r = calcularPrecio({ ...base, preciosIncluyenImpuesto: true });
    expect(r.precioConImpuesto).toBe(161.5);
    expect(r.margenRealPct).toBeGreaterThan(29.9);
    expect(r.margenRealPct).toBeLessThan(30.1);
  });
});

describe('impuesto calculado sobre el precio final', () => {
  it('el neto es el final x (1 - impuesto)', () => {
    const r = calcularPrecio({
      ...sinImpuesto, impuestoPct: 13, baseImpuesto: 'final', costoUnitario: 100, margenPct: 30, redondeo: 0.5,
    });
    expect(r.precioNeto).toBe(143);
    expect(r.precioConImpuesto).toBeCloseTo(164.37, 2);
  });
});

describe('minorista: desglosar la caja', () => {
  it('caja de 24 a 120 con 2 % de merma', () => {
    const c = costoPorUnidad({ costoCompra: 120, unidadesPorCaja: 24, mermaPct: 2, vendePorUnidad: true });
    expect(c).toBeCloseTo(5.102, 3);
  });
  it('mayorista: vende la caja completa', () => {
    const c = costoPorUnidad({ costoCompra: 120, unidadesPorCaja: 24, mermaPct: 0, vendePorUnidad: false });
    expect(c).toBe(120);
  });
});

describe('herencia de opciones', () => {
  it('producto manda sobre categoría y negocio', () => {
    expect(resolverMargen(45, 20, 30)).toBe(45);
    expect(resolverMargen(null, 20, 30)).toBe(20);
    expect(resolverMargen(null, null, 30)).toBe(30);
    expect(resolverIncluyeImpuesto(null, true)).toBe(true);
    expect(resolverIncluyeImpuesto(false, true)).toBe(false);
  });
});

describe('punto de equilibrio con gastos fijos de 715', () => {
  const eq = puntoEquilibrio({
    gastosFijos: 715, margenPromedioPct: 30, gananciaPromedioPorUnidad: 43, metaGananciaMensual: 0,
  });
  it('ventas de equilibrio = 2383.33', () => {
    expect(eq.ventasEquilibrio).toBeCloseTo(2383.33, 2);
  });
  it('unidades de equilibrio = 17', () => {
    expect(eq.unidadesEquilibrio).toBe(17);
  });
  it('con meta de 500 se necesitan más ventas', () => {
    const m = puntoEquilibrio({ gastosFijos: 715, margenPromedioPct: 30, gananciaPromedioPorUnidad: 43, metaGananciaMensual: 500 });
    expect(m.ventasParaMeta).toBeCloseTo(4050, 0);
  });
  it('margen cero devuelve advertencia', () => {
    const z = puntoEquilibrio({ gastosFijos: 715, margenPromedioPct: 0, gananciaPromedioPorUnidad: 0, metaGananciaMensual: 0 });
    expect(z.ventasEquilibrio).toBeNull();
    expect(z.advertencia).not.toBeNull();
  });
});


describe('casos límite', () => {
  it('margen + otros impuestos >= 100 % no revienta, avisa', () => {
    const r = calcularPrecio({ ...sinImpuesto, costoUnitario: 100, margenPct: 95, otrosImpuestosPct: 5 });
    expect(r.advertencia).not.toBeNull();
    expect(Number.isNaN(r.precioNeto)).toBe(true);
  });
});

describe('caja entera vs desglosada (mayorista que también vende por unidad)', () => {
  const fino = { ...sinImpuesto, redondeo: 0.01 };
  const caja = calcularPrecio({ ...fino, costoUnitario: 120, margenPct: 15 });
  const costoU = costoPorUnidad({ costoCompra: 120, unidadesPorCaja: 24, mermaPct: 0, vendePorUnidad: true });

  it('con margen mayor en la unidad, desglosar deja más ganancia', () => {
    const unidad = calcularPrecio({ ...fino, costoUnitario: costoU, margenPct: 35 });
    const c = compararCajaVsUnidades({
      unidadesPorCaja: 24, mermaPct: 0,
      precioNetoCaja: caja.precioNeto, gananciaCaja: caja.gananciaUnitaria,
      precioNetoUnidad: unidad.precioNeto, gananciaUnidad: unidad.gananciaUnitaria,
    });
    expect(c.diferencia).toBeGreaterThan(0);
    expect(c.alerta).toBeNull();
  });

  it('avisa si las unidades sueltas suman menos que la caja', () => {
    const unidad = calcularPrecio({ ...fino, costoUnitario: costoU, margenPct: 5 });
    const c = compararCajaVsUnidades({
      unidadesPorCaja: 24, mermaPct: 0,
      precioNetoCaja: caja.precioNeto, gananciaCaja: caja.gananciaUnitaria,
      precioNetoUnidad: unidad.precioNeto, gananciaUnidad: unidad.gananciaUnitaria,
    });
    expect(c.alerta).not.toBeNull();
  });
});

describe('precio manual', () => {
  const base = { ...sinImpuesto, costoUnitario: 100, margenPct: 30 };
  it('el precio manual manda y el margen real sale de él', () => {
    const r = calcularPrecio({ ...base, precioManual: 150 });
    expect(r.manual).toBe(true);
    expect(r.precioPrincipal).toBe(150);
    expect(r.gananciaUnitaria).toBe(50);
    expect(r.margenRealPct).toBeCloseTo(33.33, 2);
  });
  it('sin precio manual se calcula como siempre', () => {
    const r = calcularPrecio({ ...base, precioManual: null });
    expect(r.manual).toBe(false);
    expect(r.precioNeto).toBe(143);
  });
  it('con impuesto incluido, el precio manual ya trae el impuesto', () => {
    const r = calcularPrecio({ ...base, impuestoPct: 13, preciosIncluyenImpuesto: true, precioManual: 226 });
    expect(r.precioConImpuesto).toBe(226);
    expect(r.precioNeto).toBeCloseTo(200, 6);
    expect(r.gananciaUnitaria).toBeCloseTo(100, 6);
  });
  it('con impuesto aparte, el precio manual es el neto y se le suma el impuesto', () => {
    const r = calcularPrecio({ ...base, impuestoPct: 13, preciosIncluyenImpuesto: false, precioManual: 200 });
    expect(r.precioNeto).toBe(200);
    expect(r.precioConImpuesto).toBeCloseTo(226, 6);
  });
  it('avisa si el precio manual da pérdida', () => {
    const r = calcularPrecio({ ...base, precioManual: 80 });
    expect(r.gananciaUnitaria).toBe(-20);
    expect(r.advertencia).not.toBeNull();
  });
});
