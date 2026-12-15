import { describe, it, expect } from 'vitest';
import { aUnidadBase, costoPromedio, factorBase, partirStock, textoStock } from './stock';

describe('costo promedio ponderado', () => {
  it('5 cajas a 120 + 10 cajas a 125 = 123.33', () => {
    expect(costoPromedio(5, 120, 10, 125, 'promedio')).toBeCloseTo(123.333, 3);
  });
  it('sin stock previo, el costo es el de la nueva compra', () => {
    expect(costoPromedio(0, 120, 10, 125, 'promedio')).toBe(125);
  });
  it('con stock negativo, el costo es el de la nueva compra', () => {
    expect(costoPromedio(-3, 120, 10, 125, 'promedio')).toBe(125);
  });
  it('método "ultimo" usa siempre el último costo', () => {
    expect(costoPromedio(5, 120, 10, 125, 'ultimo')).toBe(125);
  });
});

describe('unidad base y conversiones', () => {
  it('si se desglosa, la caja son las unidades; si no, 1', () => {
    expect(factorBase(true, 24)).toBe(24);
    expect(factorBase(false, 24)).toBe(1);
  });
  it('10 cajas de 24 unidades son 240 unidades base', () => {
    expect(aUnidadBase(10, true, 24)).toBe(240);
    expect(aUnidadBase(10, false, 24)).toBe(10);
  });
});

describe('texto del stock', () => {
  it('245 unidades con 24 por caja = 10 cajas + 5 unidades', () => {
    expect(partirStock(245, 24)).toEqual({ cajas: 10, sueltas: 5 });
    expect(textoStock(245, true, 24)).toBe('10 cajas + 5 unidades');
  });
  it('solo cajas', () => {
    expect(textoStock(1, false, 1)).toBe('1 caja');
    expect(textoStock(12, false, 1)).toBe('12 cajas');
  });
  it('menos de una caja y cajas exactas', () => {
    expect(textoStock(5, true, 24)).toBe('5 unidades');
    expect(textoStock(48, true, 24)).toBe('2 cajas');
  });
  it('stock negativo se muestra con signo', () => {
    expect(textoStock(-5, true, 24)).toBe('-5 unidades');
  });
});