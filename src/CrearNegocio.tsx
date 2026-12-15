// =====================================================================
// CrearNegocio.tsx - Primer paso después de registrarse: datos del negocio
// =====================================================================
import { useState, type FormEvent } from 'react';
import { crearNegocio, type Negocio, type PaisDB } from './lib/datos';
import { Campo } from './ui';
import { num } from './lib/util';

export default function CrearNegocio(props: {
  paises: PaisDB[]; onCreado: (n: Negocio) => void; onSalir: () => void;
}) {
  const bolivia = props.paises.find((p) => p.codigo_iso === 'BO') ?? props.paises[0];
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<'mayorista' | 'minorista'>('minorista');
  const [paisId, setPaisId] = useState<number>(bolivia?.id ?? 0);
  const [margen, setMargen] = useState('30');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nombre.trim()) { setError('Escribe el nombre de tu negocio.'); return; }
    if (!paisId) { setError('Elige un país.'); return; }
    const m = num(margen);
    if (m < 0 || m > 95) { setError('El margen debe estar entre 0 y 95 %.'); return; }
    setCargando(true);
    try {
      const n = await crearNegocio({ nombre: nombre.trim(), tipo, pais_id: paisId, margen_general_pct: m });
      props.onCreado(n);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el negocio.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-tarjeta panel">
        <h1>Crea tu negocio</h1>
        <p className="nota">Solo una vez. Después puedes ajustar impuestos y márgenes cuando quieras.</p>
        <form onSubmit={enviar}>
          <Campo etiqueta="Nombre del negocio" valor={nombre} onChange={setNombre} texto placeholder="Ej: Distribuidora El Sol" />
          <label className="campo">
            <span className="campo-etiqueta">País</span>
            <select value={paisId} onChange={(e) => setPaisId(Number(e.target.value))}>
              {props.paises.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.moneda_simbolo})</option>)}
            </select>
            <small>Define la moneda, el formato de números y el impuesto sugerido.</small>
          </label>
          <div className="segmento" style={{ marginBottom: 12 }}>
            <button type="button" className={tipo === 'minorista' ? 'activo' : ''} onClick={() => setTipo('minorista')}>Minorista</button>
            <button type="button" className={tipo === 'mayorista' ? 'activo' : ''} onClick={() => setTipo('mayorista')}>Mayorista</button>
          </div>
          <Campo etiqueta="Margen general que quieres ganar" valor={margen} onChange={setMargen} sufijo="%" ayuda="Se usará como punto de partida en tus artículos; luego puedes cambiarlo por artículo." />
          {error && <div className="msg error">{error}</div>}
          <button className="btn primario ancho-total" type="submit" disabled={cargando}>
            {cargando ? 'Creando...' : 'Crear negocio'}
          </button>
        </form>
        <button className="enlace" onClick={props.onSalir}>Salir</button>
      </div>
    </div>
  );
}
