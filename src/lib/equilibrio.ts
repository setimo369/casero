// =====================================================================
// equilibrio.ts - Punto de equilibrio con VARIOS artículos
// Margen promedio ponderado = suma de (parte de las ventas x margen real)
//   ventas de equilibrio = gastos fijos / margen ponderado
//   ventas para la meta  = (gastos fijos + ganancia deseada) / margen ponderado
// Todo en dinero SIN impuesto (el margen se mide sobre el precio neto).
// =====================================================================

export interface ItemMezcla {
  id: string;
  nombre: string;
  etiqueta: 'caja' | 'unidad';
  precioNeto: number;
  gananciaUnitaria: number;
  /** Peso escrito por el usuario (% de las ventas). Puede no sumar 100. */
  peso: number;
}

export interface FilaMezcla extends ItemMezcla {
  parte: number;                 // 0 a 1, ya normalizada
  margenRealPct: number;
  ventasEquilibrio: number | null;
  unidadesEquilibrio: number | null;
}

export interface ResultadoMezcla {
  filas: FilaMezcla[];
  sumaPesos: number;
  margenPonderadoPct: number;
  ventasEquilibrio: number | null;
  ventasParaMeta: number | null;
  advertencia: string | null;
}

export function equilibrioMezcla(p: {
  items: ItemMezcla[];
  gastosFijos: number;
  metaGanancia: number;
}): ResultadoMezcla {
  const validos = p.items.filter(
    (i) => Number.isFinite(i.precioNeto) && i.precioNeto > 0 && Number.isFinite(i.gananciaUnitaria),
  );
  if (validos.length === 0) {
    return {
      filas: [], sumaPesos: 0, margenPonderadoPct: 0, ventasEquilibrio: null, ventasParaMeta: null,
      advertencia: 'No hay artículos con precio válido para calcular el equilibrio.',
    };
  }

  const pesos = validos.map((i) => (Number.isFinite(i.peso) && i.peso > 0 ? i.peso : 0));
  const sumaPesos = pesos.reduce((s, x) => s + x, 0);
  // Si nadie tiene porcentaje, se reparte por igual
  const efectivos = sumaPesos > 0 ? pesos : pesos.map(() => 1);
  const total = efectivos.reduce((s, x) => s + x, 0);

  const margenes = validos.map((i) => (i.gananciaUnitaria / i.precioNeto) * 100);
  const partes = efectivos.map((x) => x / total);
  const margenPonderadoPct = partes.reduce((s, parte, k) => s + parte * margenes[k], 0);

  if (margenPonderadoPct <= 0) {
    return {
      filas: validos.map((i, k) => ({
        ...i, parte: partes[k], margenRealPct: margenes[k], ventasEquilibrio: null, unidadesEquilibrio: null,
      })),
      sumaPesos, margenPonderadoPct, ventasEquilibrio: null, ventasParaMeta: null,
      advertencia: 'Con este margen promedio nunca se cubren los gastos fijos. Sube los márgenes.',
    };
  }

  const m = margenPonderadoPct / 100;
  const ventasEquilibrio = p.gastosFijos / m;
  const ventasParaMeta = (p.gastosFijos + p.metaGanancia) / m;

  const filas: FilaMezcla[] = validos.map((i, k) => {
    const ventasI = ventasEquilibrio * partes[k];
    return {
      ...i,
      parte: partes[k],
      margenRealPct: margenes[k],
      ventasEquilibrio: ventasI,
      unidadesEquilibrio: partes[k] > 0 ? Math.ceil(ventasI / i.precioNeto - 1e-9) : 0,
    };
  });

  return { filas, sumaPesos, margenPonderadoPct, ventasEquilibrio, ventasParaMeta, advertencia: null };
}
