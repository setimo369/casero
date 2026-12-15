// =====================================================================
// plan.ts - Textos y cuentas sencillas sobre planes y estadísticas
// (sin Supabase ni pantallas, para poder probarlas)
// =====================================================================

export type EstadoSuscripcion = 'prueba' | 'activa' | 'vencida' | 'cancelada';

const ESTADOS: Record<EstadoSuscripcion, string> = {
  prueba: 'En prueba',
  activa: 'Activa',
  vencida: 'Vencida',
  cancelada: 'Cancelada',
};

export function etiquetaEstado(estado: EstadoSuscripcion): string {
  return ESTADOS[estado] ?? estado;
}

/** "sin límite" cuando el plan no pone tope; si no, "hasta 50 artículos". */
export function textoLimite(max: number | null | undefined, unidad: string): string {
  return max === null || max === undefined ? 'sin límite' : `hasta ${max} ${unidad}`;
}

/** Porcentaje entero de a sobre b (0 si b es 0). */
export function porcentaje(a: number, b: number): number {
  return b > 0 ? Math.round((a / b) * 100) : 0;
}
