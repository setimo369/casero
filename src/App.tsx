// =====================================================================
// App.tsx - Decide qué pantalla mostrar:
//   cargando -> inicio de sesión -> crear negocio -> calculadora
// =====================================================================
import { lazy, Suspense, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { cargarNegocio, cargarPaises, esAdministrador, type Negocio, type PaisDB } from './lib/datos';
import Auth from './Auth';
import NuevaClave from './NuevaClave';
import CrearNegocio from './CrearNegocio';

// Estas pantallas se descargan solo cuando se usan: así la entrada a la app carga rápido.
const Calculadora = lazy(() => import('./Calculadora'));
const Precios = lazy(() => import('./Precios'));
const AjustePrecios = lazy(() => import('./AjustePrecios'));
const Inventario = lazy(() => import('./Inventario'));
const ImportarExcel = lazy(() => import('./ImportarExcel'));
const Cuenta = lazy(() => import('./Cuenta'));
const Administrador = lazy(() => import('./Administrador'));

interface Datos { usuario: string; paises: PaisDB[]; negocio: Negocio | null; admin: boolean }

export default function App() {
  const [sesion, setSesion] = useState<Session | null>(null);
  const [sesionLista, setSesionLista] = useState(false);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recuperando, setRecuperando] = useState(false);
  const [vista, setVista] = useState<'calculadora' | 'precios' | 'ajuste' | 'inventario' | 'importar' | 'cuenta' | 'admin'>('calculadora');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSesion(data.session);
      setSesionLista(true);
    });
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      setSesion(s);
      // Llegaste desde el enlace del correo de recuperación: hay que elegir una contraseña nueva
      if (evento === 'PASSWORD_RECOVERY') setRecuperando(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const usuarioId = sesion?.user.id ?? null;

  useEffect(() => {
    if (!usuarioId) return;
    let activo = true;
    Promise.all([cargarPaises(), cargarNegocio(), esAdministrador()])
      .then(([paises, negocio, admin]) => {
        if (activo) { setDatos({ usuario: usuarioId, paises, negocio, admin }); setError(null); }
      })
      .catch((e) => {
        if (activo) setError(e instanceof Error ? e.message : 'No se pudieron cargar tus datos.');
      });
    return () => { activo = false; };
  }, [usuarioId]);

  const salir = () => { void supabase.auth.signOut(); };

  if (!sesionLista) return <div className="pantalla-centro">Cargando...</div>;
  if (!sesion) return <Auth />;
  if (recuperando) return <NuevaClave onListo={() => setRecuperando(false)} />;

  if (error) {
    return (
      <div className="pantalla-centro">
        <div className="msg error">No se pudieron cargar tus datos: {error}</div>
        <button className="btn" onClick={() => window.location.reload()}>Reintentar</button>
        <button className="enlace" onClick={salir}>Salir</button>
      </div>
    );
  }

  if (!datos || datos.usuario !== usuarioId) return <div className="pantalla-centro">Cargando tus datos...</div>;

  if (!datos.negocio) {
    return (
      <CrearNegocio
        paises={datos.paises}
        onCreado={(n) => setDatos({ ...datos, negocio: n })}
        onSalir={salir}
      />
    );
  }

  const negocio = datos.negocio;
  const pais = datos.paises.find((p) => p.id === negocio.pais_id);
  if (!pais) return <div className="pantalla-centro">No se encontró el país de tu negocio.</div>;

  const cambiarNegocio = (n: Negocio) => setDatos({ ...datos, negocio: n });

  return (
    <>
      <nav className="nav">
        <button className={vista === 'calculadora' ? 'activo' : ''} onClick={() => setVista('calculadora')}>Calculadora</button>
        <button className={vista === 'precios' ? 'activo' : ''} onClick={() => setVista('precios')}>Precios</button>
        <button className={vista === 'ajuste' ? 'activo' : ''} onClick={() => setVista('ajuste')}>Ajuste de precios</button>
        <button className={vista === 'inventario' ? 'activo' : ''} onClick={() => setVista('inventario')}>Inventario</button>
        <button className={vista === 'importar' ? 'activo' : ''} onClick={() => setVista('importar')}>Importar Excel</button>
        <button className={vista === 'cuenta' ? 'activo' : ''} onClick={() => setVista('cuenta')}>Cuenta</button>
        {datos.admin && <button className={vista === 'admin' ? 'activo' : ''} onClick={() => setVista('admin')}>Administrador</button>}
      </nav>
      <Suspense fallback={<div className="pantalla-centro">Cargando...</div>}>
        {/* La calculadora se queda montada (oculta) para no perder lo que estás escribiendo */}
        <div hidden={vista !== 'calculadora'}>
          <Calculadora key={negocio.id} negocio={negocio} pais={pais} alSalir={salir} alCambiarNegocio={cambiarNegocio} />
        </div>
        {vista === 'precios' && (
          <Precios key={negocio.id} negocio={negocio} pais={pais} alSalir={salir} />
        )}
        {vista === 'ajuste' && (
          <AjustePrecios key={negocio.id} negocio={negocio} pais={pais} alSalir={salir} />
        )}
        {vista === 'inventario' && (
          <Inventario key={negocio.id} negocio={negocio} pais={pais} alSalir={salir} alCambiarNegocio={cambiarNegocio} />
        )}
        {vista === 'cuenta' && <Cuenta correo={sesion.user.email ?? ''} negocioId={negocio.id} alSalir={salir} />}
          {vista === 'admin' && datos.admin && <Administrador alSalir={salir} />}
        {vista === 'importar' && (
          <ImportarExcel key={negocio.id} negocio={negocio} pais={pais} alSalir={salir} />
        )}
      </Suspense>
    </>
  );
}
