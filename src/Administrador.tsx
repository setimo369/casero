// =====================================================================
// Administrador.tsx - Estadísticas de toda la plataforma (solo para ti)
// Los datos vienen de una función de la base de datos que verifica que seas administrador.
// No muestra correos de los usuarios.
// =====================================================================
import { useEffect, useState } from 'react';
import { estadisticasPlataforma, type EstadisticasPlataforma } from './lib/datos';
import { porcentaje } from './lib/plan';
import { COLOR } from './lib/util';
import { Tarjeta } from './ui';

export default function Administrador(props: { alSalir: () => void }) {
  const [datos, setDatos] = useState<EstadisticasPlataforma | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let activo = true;
    estadisticasPlataforma()
      .then((d) => { if (activo) { setDatos(d); setError(null); } })
      .catch((e) => { if (activo) setError(e instanceof Error ? e.message : 'No se pudieron cargar las estadísticas.'); });
    return () => { activo = false; };
  }, [version]);

  const maxSemana = datos ? Math.max(1, ...datos.registros_semanales.map((s) => s.usuarios)) : 1;

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>Administrador</h1>
          <p>Estadísticas de toda la plataforma. Solo tú ves esta pestaña.</p>
        </div>
        <div className="acciones" style={{ margin: 0 }}>
          <button className="btn" onClick={() => setVersion((v) => v + 1)}>Actualizar</button>
          <button className="btn" onClick={props.alSalir}>Salir</button>
        </div>
      </header>

      {error && <div className="msg error">{error}</div>}
      {!datos && !error && <p className="nota">Cargando...</p>}

      {datos && (
        <main className="rejilla">
          <section className="panel ancho">
            <h2>Usuarios</h2>
            <div className="tarjetas">
              <Tarjeta titulo="Usuarios registrados" valor={String(datos.usuarios)} color={COLOR.costo} />
              <Tarjeta titulo="Nuevos (7 días)" valor={String(datos.nuevos_7)} color={COLOR.ganancia} nota={`${datos.nuevos_30} en 30 días`} />
              <Tarjeta titulo="Activos (7 días)" valor={String(datos.activos_7)} color={COLOR.ganancia} nota={`${datos.activos_30} en 30 días`} />
              <Tarjeta
                titulo="Crearon su negocio" valor={String(datos.con_negocio)} color={COLOR.otros}
                nota={`${porcentaje(datos.con_negocio, datos.usuarios)} % de los registrados`}
              />
              <Tarjeta titulo="Negocios" valor={String(datos.negocios)} />
            </div>
          </section>

          <section className="panel">
            <h2>Registros por semana</h2>
            {datos.registros_semanales.length === 0 && <p className="nota">Aún no hay registros.</p>}
            {datos.registros_semanales.map((s) => (
              <div className="barra-fila" key={s.semana}>
                <span className="barra-etiqueta">{new Date(s.semana + 'T00:00:00').toLocaleDateString('es')}</span>
                <span className="barra-fondo"><span className="barra-valor" style={{ width: `${(s.usuarios / maxSemana) * 100}%` }} /></span>
                <strong>{s.usuarios}</strong>
              </div>
            ))}
          </section>

          <section className="panel">
            <h2>Planes y países</h2>
            <h3>Negocios por plan</h3>
            <ul className="nota">
              {Object.entries(datos.por_plan).map(([plan, n]) => <li key={plan}>{plan}: {n}</li>)}
              {Object.keys(datos.por_plan).length === 0 && <li>Sin datos</li>}
            </ul>
            <h3>Negocios por país</h3>
            <ul className="nota">
              {datos.por_pais.map((p) => <li key={p.pais}>{p.pais}: {p.negocios}</li>)}
              {datos.por_pais.length === 0 && <li>Sin datos</li>}
            </ul>
          </section>
        </main>
      )}
    </div>
  );
}
