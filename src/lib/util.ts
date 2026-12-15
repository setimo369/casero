// =====================================================================
// util.ts - Utilidades compartidas por las pantallas
// =====================================================================

export const COLOR = {
  costo: '#3b82f6',
  ganancia: '#16a34a',
  impuesto: '#ef4444',
  otros: '#f59e0b',
};

/** Convierte lo que escribe el usuario ("12,5" o "12.5") en número. */
export const num = (s: string): number => {
  const v = parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};