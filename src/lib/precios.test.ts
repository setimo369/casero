import { describe, it, expect } from 'vitest';
import { calcularPrecio } from './calculos';
import { armarTextoLista, estadoStock, etiquetaVista, precioSegunVista } from './precios';

const r = calcularPrecio({
  costoUnitario: 100, margenPct: 30, impuestoPct: 13, otrosImpuestosPct: 0, baseImpuesto: 'neto',
  preciosIncluyenImpuesto: false, redondeo: 1, decimales: 2,
});

describe('precioSegunVista', () => {
  it('sin impuesto es el neto; con impuesto suma el 13 %', () => {
    expect(precioSegunVista(r, 'sin')).toBe(143);
    expect(precioSegunVista(r, 'con')).toBeCloseTo(161.59, 2);
  });
  it('"cobro" devuelve el precio principal según la configuración', () => {
    expect(precioSegunVista(r, 'cobro')).toBe(143); // no incluye impuesto -> cobra el neto
  });
  it('sin resultado válido devuelve null', () => {
    expect(precioSegunVista(null, 'cobro')).toBeNull();
  });
});

describe('estadoStock', () => {
  it('rojo con 0 o negativo, ámbar con menos de 2 cajas, verde con más', () => {
    expect(estadoStock(0, 24)).toBe('sin');
    expect(estadoStock(-5, 24)).toBe('sin');
    expect(estadoStock(30, 24)).toBe('poco');
    expect(estadoStock(48, 24)).toBe('hay');
    expect(estadoStock(1, 1)).toBe('poco');
    expect(estadoStock(2, 1)).toBe('hay');
  });
});

describe('texto para compartir', () => {
  it('arma la lista sin costos', () => {
    const t = armarTextoLista({
      negocio: 'El Sol', fecha: '11/12/2026', etiqueta: etiquetaVista('cobro', true),
      items: [
        { nombre: 'Galletas', caja: 'Bs 142', unidad: 'Bs 7,5' },
        { nombre: 'Aceite', caja: 'Bs 120', unidad: null },
      ],
    });
    expect(t).toContain('*Lista de precios - El Sol*');
    expect(t).toContain('• Galletas: Caja Bs 142 · Unidad Bs 7,5');
    expect(t).toContain('• Aceite: Caja Bs 120');
    expect(t).toContain('Precios con impuesto incluido');
  });
});
