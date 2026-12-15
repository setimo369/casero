// =====================================================================
// clave.ts - Reglas de las contraseñas nuevas (registro, recuperación, cambio)
// La entrada a la cuenta NO exige largo mínimo: así siguen funcionando
// las contraseñas creadas antes de esta regla.
// =====================================================================

export const MIN_CLAVE = 8;

export function validarClave(nueva: string, repite: string): string | null {
  if (nueva.length < MIN_CLAVE) return `La contraseña debe tener al menos ${MIN_CLAVE} caracteres.`;
  if (nueva !== repite) return 'Las dos contraseñas no coinciden.';
  return null;
}
