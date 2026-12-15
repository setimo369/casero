// =====================================================================
// NuevaClave.tsx - Pantalla a la que llegas desde el enlace del correo de recuperación
// =====================================================================
import CambiarClave from './CambiarClave';

export default function NuevaClave(props: { onListo: () => void }) {
  return (
    <div className="auth">
      <div className="auth-tarjeta panel">
        <h1>Elige tu nueva contraseña</h1>
        <p className="nota">Después de guardarla entrarás a tu cuenta.</p>
        <CambiarClave onListo={props.onListo} boton="Guardar y entrar" />
      </div>
    </div>
  );
}
