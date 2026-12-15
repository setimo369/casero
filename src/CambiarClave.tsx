// =====================================================================
// CambiarClave.tsx - Formulario para poner una contraseña nueva
// Lo usan la pantalla de recuperación (llegas desde el correo) y la pestaña Cuenta.
// =====================================================================
import { useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';
import { MIN_CLAVE, validarClave } from './lib/clave';
import { traducirErrorAuth } from './lib/errores';

export default function CambiarClave(props: { onListo?: () => void; boton?: string }) {
  const [nueva, setNueva] = useState('');
  const [repite, setRepite] = useState('');
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setMensaje(null);
    const problema = validarClave(nueva, repite);
    if (problema) { setMensaje({ ok: false, texto: problema }); return; }
    setCargando(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: nueva });
      if (error) throw error;
      setNueva('');
      setRepite('');
      setMensaje({ ok: true, texto: 'Contraseña actualizada.' });
      if (props.onListo) window.setTimeout(props.onListo, 1200);
    } catch (err) {
      setMensaje({ ok: false, texto: traducirErrorAuth(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.') });
    } finally {
      setCargando(false);
    }
  }

  return (
    <form onSubmit={enviar}>
      <label className="campo">
        <span className="campo-etiqueta">Nueva contraseña</span>
        <input type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        <small>Mínimo {MIN_CLAVE} caracteres.</small>
      </label>
      <label className="campo">
        <span className="campo-etiqueta">Repite la nueva contraseña</span>
        <input type="password" autoComplete="new-password" value={repite} onChange={(e) => setRepite(e.target.value)} />
      </label>
      {mensaje && <div className={mensaje.ok ? 'msg ok' : 'msg error'}>{mensaje.texto}</div>}
      <button className="btn primario" type="submit" disabled={cargando}>
        {cargando ? 'Guardando...' : props.boton ?? 'Guardar contraseña'}
      </button>
    </form>
  );
}
