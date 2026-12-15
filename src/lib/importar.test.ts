import { describe, it, expect } from 'vitest';
import {
  leerCSV, leerNumero, leerPlanilla, leerSiNo, normalizar, plantillaCSV, stockInicialBase,
  type ContextoImport,
} from './importar';

const ctx: ContextoImport = { tipoNegocio: 'minorista', existentes: new Map() };

describe('normalizar', () => {
  it('quita tildes, espacios y símbolos', () => {
    expect(normalizar('Margen caja %')).toBe('margencaja');
    expect(normalizar('Stock inicial (cajas)')).toBe('stockinicialcajas');
    expect(normalizar('Unidades por Caja')).toBe('unidadesporcaja');
  });
});

describe('leerNumero', () => {
  it('entiende los formatos habituales', () => {
    expect(leerNumero('12,5')).toBe(12.5);
    expect(leerNumero('12.5')).toBe(12.5);
    expect(leerNumero('1.234,56')).toBe(1234.56);
    expect(leerNumero('1,234.56')).toBe(1234.56);
    expect(leerNumero('1.234')).toBe(1234);
    expect(leerNumero('Bs 120')).toBe(120);
    expect(leerNumero(35)).toBe(35);
  });
  it('vacío es null y texto no numérico es NaN', () => {
    expect(leerNumero('')).toBeNull();
    expect(leerNumero(null)).toBeNull();
    expect(Number.isNaN(leerNumero('abc'))).toBe(true);
  });
});

describe('leerSiNo', () => {
  it('reconoce SI/NO y variantes', () => {
    expect(leerSiNo('SI')).toBe(true);
    expect(leerSiNo('Sí')).toBe(true);
    expect(leerSiNo('x')).toBe(true);
    expect(leerSiNo('NO')).toBe(false);
    expect(leerSiNo('')).toBeNull();
    expect(leerSiNo('tal vez')).toBeUndefined();
  });
});

describe('leerCSV', () => {
  it('lee la plantilla con punto y coma y comillas', () => {
    const filas = leerCSV(plantillaCSV());
    expect(filas.length).toBe(3);
    expect(filas[0][0]).toBe('Nombre');
    expect(filas[1][0]).toBe('Galletas');
  });
  it('detecta la coma como separador y respeta comillas', () => {
    const filas = leerCSV('Nombre,Costo\n"Aceite, 1L",85\n');
    expect(filas[1]).toEqual(['Aceite, 1L', '85']);
  });
});

describe('leerPlanilla', () => {
  it('la plantilla de ejemplo no tiene errores', () => {
    const r = leerPlanilla(leerCSV(plantillaCSV()), ctx);
    expect(r.columnasFaltantes).toEqual([]);
    expect(r.filas.length).toBe(2);
    expect(r.filas.every((f) => f.errores.length === 0)).toBe(true);
    const galletas = r.filas[0];
    expect(galletas.vende_por_unidad).toBe(true);
    expect(galletas.vende_caja).toBe(false);
    expect(galletas.margen_unidad_pct).toBe(35);
    expect(galletas.margen_pct).toBeNull(); // vacío -> hereda (categoría o general)
    expect(stockInicialBase(galletas)).toBe(240); // 10 cajas x 24
    expect(stockInicialBase(r.filas[1])).toBe(5);  // solo caja: 5 cajas
  });

  it('avisa si faltan columnas obligatorias', () => {
    const r = leerPlanilla([['Producto', 'Precio']], ctx);
    expect(r.columnasFaltantes).toEqual(['Costo de compra']);
  });

  it('marca errores por fila', () => {
    const r = leerPlanilla([
      ['Nombre', 'Costo de compra', 'Unidades por caja', 'Vende por caja', 'Vende por unidad'],
      ['', '100', '', 'SI', 'NO'],
      ['Mal costo', 'abc', '', 'SI', 'NO'],
      ['Sin unidades', '50', '', 'NO', 'SI'],
      ['Ninguna forma', '50', '', 'NO', 'NO'],
    ], ctx);
    expect(r.filas[0].errores).toContain('Falta el nombre.');
    expect(r.filas[1].errores.length).toBeGreaterThan(0);
    expect(r.filas[2].errores.some((e) => e.includes('unidades'))).toBe(true);
    expect(r.filas[3].errores.some((e) => e.includes('por caja, por unidad'))).toBe(true);
  });

  it('detecta nombres repetidos y artículos existentes', () => {
    const existentes = new Map([[normalizar('Aceite 1L'), 'id-1']]);
    const r = leerPlanilla([
      ['Nombre', 'Costo de compra'],
      ['Galletas', '10'],
      ['galletas', '12'],
      ['Aceite 1L', '85'],
    ], { ...ctx, existentes });
    expect(r.filas[1].errores.some((e) => e.includes('repetido'))).toBe(true);
    expect(r.filas[2].existenteId).toBe('id-1');
  });

  it('sin indicar cómo se vende usa el tipo de negocio', () => {
    const datos = [['Nombre', 'Costo de compra'], ['Arroz', '40']];
    expect(leerPlanilla(datos, { ...ctx, tipoNegocio: 'mayorista' }).filas[0].vende_caja).toBe(true);
    expect(leerPlanilla(datos, { ...ctx, tipoNegocio: 'minorista' }).filas[0].vende_por_unidad).toBe(true);
  });
});

describe('artículos que ya existen: lo vacío no se cambia', () => {
  const existentes = new Map([[normalizar('Aceite 1L'), 'id-1']]);
  it('marca qué datos vinieron escritos', () => {
    const r = leerPlanilla([
      ['Nombre', 'Costo de compra', 'Unidades por caja', 'Merma %'],
      ['Aceite 1L', '90', '', ''],
      ['Aceite 1L nuevo', '90', '12', '2'],
    ], { ...ctx, existentes });
    expect(r.filas[0].indicados).toEqual({ unidades: false, merma: false, formaVenta: false });
    expect(r.filas[1].indicados).toEqual({ unidades: true, merma: true, formaVenta: false });
  });
  it('un artículo existente sin unidades ni forma de venta no da error', () => {
    const r = leerPlanilla([['Nombre', 'Costo de compra'], ['Aceite 1L', '90']], { ...ctx, existentes });
    expect(r.filas[0].errores).toEqual([]);
    expect(r.filas[0].avisos.join(' ')).toContain('no se cambia');
  });
});
