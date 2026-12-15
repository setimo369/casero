import { describe, it, expect } from 'vitest';
import { etiquetaEstado, porcentaje, textoLimite } from './plan';

describe('plan', () => {
  it('etiquetas de estado', () => {
    expect(etiquetaEstado('activa')).toBe('Activa');
    expect(etiquetaEstado('prueba')).toBe('En prueba');
  });
  it('límite sin tope o con tope', () => {
    expect(textoLimite(null, 'artículos')).toBe('sin límite');
    expect(textoLimite(undefined, 'artículos')).toBe('sin límite');
    expect(textoLimite(50, 'artículos')).toBe('hasta 50 artículos');
  });
  it('porcentaje seguro', () => {
    expect(porcentaje(1, 4)).toBe(25);
    expect(porcentaje(3, 0)).toBe(0);
  });
});
