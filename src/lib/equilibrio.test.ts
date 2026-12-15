import { describe, it, expect } from 'vitest';
import { equilibrioMezcla, type ItemMezcla } from './equilibrio';

const item = (id: string, ganancia: number, peso: number): ItemMezcla => ({
  id, nombre: id, etiqueta: 'caja', precioNeto: 100, gananciaUnitaria: ganancia, peso,
});

describe('equilibrio con varios artículos', () => {
  it('ejemplo del manual: márgenes 20, 35 y 50 con 50/30/20 de ventas = 30.5 %', () => {
    const r = equilibrioMezcla({
      items: [item('galletas', 20, 50), item('aceite', 35, 30), item('bombones', 50, 20)],
      gastosFijos: 715, metaGanancia: 0,
    });
    expect(r.margenPonderadoPct).toBeCloseTo(30.5, 5);
    expect(r.ventasEquilibrio).toBeCloseTo(2344.26, 2);
    expect(r.filas[0].unidadesEquilibrio).toBe(12); // 2344.26 x 50 % / 100 = 11.7 -> 12
  });

  it('si no hay porcentajes, reparte por igual', () => {
    const r = equilibrioMezcla({
      items: [item('a', 20, 0), item('b', 40, 0)], gastosFijos: 300, metaGanancia: 0,
    });
    expect(r.margenPonderadoPct).toBeCloseTo(30, 5);
    expect(r.filas[0].parte).toBeCloseTo(0.5, 5);
  });

  it('si los porcentajes no suman 100, se ajustan proporcionalmente', () => {
    const r = equilibrioMezcla({
      items: [item('a', 20, 1), item('b', 40, 1)], gastosFijos: 300, metaGanancia: 0,
    });
    expect(r.margenPonderadoPct).toBeCloseTo(30, 5);
  });

  it('un artículo con 0 % no entra en el cálculo', () => {
    const r = equilibrioMezcla({
      items: [item('a', 20, 100), item('b', 90, 0)], gastosFijos: 200, metaGanancia: 0,
    });
    expect(r.margenPonderadoPct).toBeCloseTo(20, 5);
    expect(r.filas[1].unidadesEquilibrio).toBe(0);
  });

  it('la meta aumenta las ventas necesarias', () => {
    const r = equilibrioMezcla({ items: [item('a', 30, 100)], gastosFijos: 715, metaGanancia: 500 });
    expect(r.ventasParaMeta).toBeCloseTo(4050, 0);
  });

  it('sin artículos válidos o con margen cero avisa', () => {
    expect(equilibrioMezcla({ items: [], gastosFijos: 100, metaGanancia: 0 }).advertencia).not.toBeNull();
    const r = equilibrioMezcla({ items: [item('a', 0, 100)], gastosFijos: 100, metaGanancia: 0 });
    expect(r.ventasEquilibrio).toBeNull();
    expect(r.advertencia).not.toBeNull();
  });
});
