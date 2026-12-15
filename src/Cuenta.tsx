// =====================================================================
// Cuenta.tsx - Datos de tu cuenta, tu plan y cambio de contraseña
// =====================================================================
import { useEffect, useState } from 'react';
import CambiarClave from './CambiarClave';
import { cargarSuscripcion, type SuscripcionDB } from './lib/datos';
import { etiquetaEstado, textoLimite } from './lib/plan';

export default function Cuenta(props: { correo: string; negocioId: string; alSalir: () => void }) {
  const [suscripcion, setSuscripcion] = useState<SuscripcionDB | null>(null);

  useEffect(() => {
    let activo = true;
    cargarSuscripcion(props.negocioId).then((s) => { if (activo) setSuscripcion(s); });
    return () => { activo = false; };
  }, [props.negocioId]);

  const plan = suscripcion?.planes ?? null;

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>Mi cuenta</h1>
          <p>{props.correo}</p>
        </div>
        <button className="btn" onClick={props.alSalir}>Salir</button>
      </header>

      <main className="rejilla">
        {suscripcion && plan && (
          <section className="panel">
            <h2>Mi plan</h2>
            <p><strong style={{ fontSize: '1.3rem' }}>{plan.nombre}</strong> <span className="pastilla hay">{etiquetaEstado(suscripcion.estado)}</span></p>
            {plan.descripcion && <p className="nota">{plan.descripcion}</p>}
            <ul className="nota">
              <li>Artículos: {textoLimite(plan.max_articulos, 'artículos')}</li>
              <li>Usuarios del negocio: {textoLimite(plan.max_usuarios, 'usuarios')}</li>
              {suscripcion.vence_en && <li>Vence el {new Date(suscripcion.vence_en).toLocaleDateString('es')}</li>}
            </ul>
            {plan.precio_mensual === 0 && <p className="nota">Por ahora el uso de la app no tiene costo.</p>}
          </section>
        )}

        <section className="panel">
          <h2>Cambiar contraseña</h2>
          <CambiarClave />
          <p className="nota" style={{ marginTop: 14 }}>
            Si no recuerdas tu contraseña actual, cierra sesión y usa "¿Olvidaste tu contraseña?" en la pantalla de entrada.
          </p>
        </section>
      </main>
    </div>
  );
}
