import { describe, it, expect } from 'vitest';
import { MIN_CLAVE, validarClave } from './clave';
import { errorDeEnlace, traducirErrorAuth } from './errores';

describe('validarClave', () => {
  it('pide un largo mínimo', () => {
    expect(validarClave('corta', 'corta')).toContain(String(MIN_CLAVE));
  });
  it('pide que las dos coincidan', () => {
    expect(validarClave('contraseña1', 'contraseña2')).toBe('Las dos contraseñas no coinciden.');
  });
  it('acepta una contraseña válida', () => {
    expect(validarClave('contraseña1', 'contraseña1')).toBeNull();
  });
});

describe('traducirErrorAuth', () => {
  it('traduce los errores comunes', () => {
    expect(traducirErrorAuth('Invalid login credentials')).toBe('Correo o contraseña incorrectos.');
    expect(traducirErrorAuth('New password should be different from the old password.')).toContain('distinta');
    expect(traducirErrorAuth('Email rate limit exceeded')).toContain('Demasiados intentos');
    expect(traducirErrorAuth('Password is known to be weak and easy to guess')).toContain('fácil de adivinar');
  });
  it('deja pasar los que no conoce', () => {
    expect(traducirErrorAuth('Algo raro')).toBe('Algo raro');
  });
});

describe('errorDeEnlace', () => {
  it('detecta un enlace vencido', () => {
    const e = errorDeEnlace('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', '');
    expect(e).toBe('El enlace venció o ya se usó. Pide uno nuevo.');
  });
  it('sin error devuelve null (por ejemplo, un enlace normal de recuperación)', () => {
    expect(errorDeEnlace('#access_token=abc&type=recovery', '')).toBeNull();
    expect(errorDeEnlace('', '')).toBeNull();
  });
  it('también lee el error cuando viene en la consulta', () => {
    expect(errorDeEnlace('', '?error=access_denied&error_code=otp_expired')).toContain('venció');
  });
});
