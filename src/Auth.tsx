// =====================================================================
// Auth.tsx - Inicio de sesión, registro y recuperación de contraseña
// =====================================================================
import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';
import { MIN_CLAVE } from './lib/clave';
import { errorDeEnlace, traducirErrorAuth } from './lib/errores';

type Modo = 'entrar' | 'registro' | 'recuperar';

const TITULO: Record<Modo, string> = {
  entrar: 'Entra a tu cuenta',
  registro: 'Crea tu cuenta para guardar tu negocio',
  recuperar: 'Te enviaremos un enlace para elegir una contraseña nueva',
};

export default function Auth() {
  const [modo, setModo] = useState<Modo>('entrar');
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [cargando, setCargando] = useState(false);

  // Si llegaste desde un enlace del correo que ya venció, te lo explicamos.
  useEffect(() => {
    const e = errorDeEnlace(window.location.hash, window.location.search);
    if (e) {
      setMensaje({ ok: false, texto: e });
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const cambiarModo = (m: Modo) => { setModo(m); setMensaje(null); };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setMensaje(null);
    if (!correo.trim()) { setMensaje({ ok: false, texto: 'Escribe tu correo.' }); return; }
    if (modo === 'entrar' && clave === '') { setMensaje({ ok: false, texto: 'Escribe tu contraseña.' }); return; }
    if (modo === 'registro' && clave.length < MIN_CLAVE) {
      setMensaje({ ok: false, texto: `La contraseña debe tener al menos ${MIN_CLAVE} caracteres.` });
      return;
    }
    setCargando(true);
    try {
      if (modo === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave });
        if (error) throw error;
      } else if (modo === 'registro') {
        const { data, error } = await supabase.auth.signUp({ email: correo.trim(), password: clave });
        if (error) throw error;
        if (!data.session) {
          setMensaje({ ok: true, texto: 'Cuenta creada. Revisa tu correo y confirma tu cuenta para poder entrar.' });
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(correo.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
        setMensaje({
          ok: true,
          texto: 'Listo. Si ese correo tiene una cuenta, te enviamos un enlace para elegir una contraseña nueva. Revisa también la carpeta de spam.',
        });
      }
    } catch (err) {
      setMensaje({ ok: false, texto: traducirErrorAuth(err instanceof Error ? err.message : 'Ocurrió un error.') });
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-tarjeta panel">
        <h1>Calculadora de ganancias</h1>
        <p className="nota">{TITULO[modo]}</p>
        <form onSubmit={enviar}>
          <label className="campo">
            <span className="campo-etiqueta">Correo</span>
            <input type="email" autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} />
          </label>
          {modo !== 'recuperar' && (
            <label className="campo">
              <span className="campo-etiqueta">Contraseña</span>
              <input type="password" autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} value={clave} onChange={(e) => setClave(e.target.value)} />
              {modo === 'registro' && <small>Mínimo {MIN_CLAVE} caracteres.</small>}
            </label>
          )}
          {mensaje && <div className={mensaje.ok ? 'msg ok' : 'msg error'}>{mensaje.texto}</div>}
          <button className="btn primario ancho-total" type="submit" disabled={cargando}>
            {cargando ? 'Un momento...' : modo === 'entrar' ? 'Entrar' : modo === 'registro' ? 'Crear cuenta' : 'Enviarme el enlace'}
          </button>
        </form>
        {modo === 'entrar' && (
          <button className="enlace" onClick={() => cambiarModo('recuperar')}>¿Olvidaste tu contraseña?</button>
        )}
        {modo === 'recuperar' ? (
          <button className="enlace" onClick={() => cambiarModo('entrar')}>Volver a entrar</button>
        ) : (
          <button className="enlace" onClick={() => cambiarModo(modo === 'entrar' ? 'registro' : 'entrar')}>
            {modo === 'entrar' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Entra'}
          </button>
        )}
      </div>
    </div>
  );
}