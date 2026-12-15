// =====================================================================
// errores.ts - Mensajes de error de la cuenta, en español
// =====================================================================

export function traducirErrorAuth(mensaje: string): string {
  const m = mensaje.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (m.includes('already registered')) return 'Ese correo ya está registrado. Prueba entrando.';
  if (m.includes('email not confirmed')) return 'Debes confirmar tu correo antes de entrar. Revisa tu bandeja de entrada.';
  if (m.includes('should be different from the old password')) return 'La nueva contraseña debe ser distinta de la actual.';
  if (m.includes('reauthentication')) return 'Por seguridad, cierra sesión, vuelve a entrar y cambia la contraseña enseguida.';
  if (m.includes('weak')) return 'Esa contraseña es muy fácil de adivinar. Elige otra, con letras y números.';
  if (m.includes('password should be at least')) return 'La contraseña es demasiado corta.';
  if (m.includes('invalid email') || m.includes('unable to validate email')) return 'El correo no parece válido.';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) {
    return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
  }
  if (m.includes('expired') || m.includes('otp')) return 'El enlace venció o ya se usó. Pide uno nuevo.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'No hay conexión con el servidor. Revisa tu internet.';
  return mensaje;
}

/**
 * Cuando el enlace del correo falla, Supabase vuelve a la app con el error en la dirección
 * (#error=access_denied&error_code=otp_expired...). Devuelve el mensaje en español o null.
 */
export function errorDeEnlace(hash: string, search: string): string | null {
  const parametros = new URLSearchParams(hash.replace(/^#/, ''));
  const consulta = new URLSearchParams(search);
  const codigo = parametros.get('error_code') ?? consulta.get('error_code');
  const descripcion = parametros.get('error_description') ?? consulta.get('error_description');
  if (!codigo && !descripcion && !(parametros.get('error') ?? consulta.get('error'))) return null;
  if (codigo === 'otp_expired') return 'El enlace venció o ya se usó. Pide uno nuevo.';
  return traducirErrorAuth(descripcion ?? 'El enlace no es válido. Pide uno nuevo.');
}
