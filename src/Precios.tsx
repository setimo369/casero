// =====================================================================
// Precios.tsx - Lista de precios: búsqueda rápida, disponibilidad y compartir
// Los costos y la ganancia están ocultos por defecto, nunca se imprimen
// ni se copian, y se pueden ver con un botón (solo para el dueño).
// =====================================================================
import { useEffect, useState } from 'react';
import { calcularProducto } from './lib/articulo';
import { cargarProductos, cargarStock, type Negocio, type PaisDB, type ProductoDB } from './lib/datos';
import { formatearMoneda, formatearPorcentaje } from './lib/formato';
import { ajustesDeNegocio } from './lib/negocio';
import { normalizar } from './lib/importar';
import {
  armarTextoLista, estadoStock, etiquetaVista, precioSegunVista, type VistaPrecio,
} from './lib/precios';
import { factorBase, textoStock } from './lib/stock';

const TEXTO_ESTADO = { sin: 'Sin stock', poco: 'Poco', hay: 'Disponible' } as const;

export default function Precios(props: { negocio: Negocio; pais: PaisDB; alSalir: () => void }) {
  const { negocio, pais } = props;
  const [productos, setProductos] = useState<ProductoDB[]>([]);
  const [stock, setStock] = useState<Record<string, number>>({});
  const [busqueda, setBusqueda] = useState('');
  const [vista, setVista] = useState<VistaPrecio>('cobro');
  const [soloStock, setSoloStock] = useState(false);
  const [verCostos, setVerCostos] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;
    Promise.all([cargarProductos(negocio.id), cargarStock(negocio.id)])
      .then(([p, s]) => {
        if (!activo) return;
        setProductos(p);
        setStock(s);
        setCargando(false);
      })
      .catch((e) => {
        if (!activo) return;
        setCargando(false);
        setMensaje({ ok: false, texto: e instanceof Error ? e.message : 'No se pudieron cargar los precios.' });
      });
    return () => { activo = false; };
  }, [negocio.id]);

  const m = (v: number) => formatearMoneda(v, pais);
  const margenGeneral = negocio.margen_general_pct;
  const ajustes = ajustesDeNegocio(negocio, pais);

  const clave = normalizar(busqueda);
  const filas = productos
    .map((p) => {
      const f = factorBase(p.vende_por_unidad, p.unidades_por_caja);
      const s = calcularProducto(p, margenGeneral, ajustes);
      return { p, f, st: stock[p.id] ?? 0, s };
    })
    .filter((x) => (clave === '' || normalizar(x.p.nombre).includes(clave)) && (!soloStock || x.st > 0));

  const precio = (r: Parameters<typeof precioSegunVista>[0]) => {
    const v = precioSegunVista(r, vista);
    return v === null ? null : m(v);
  };

  async function copiarLista() {
    const texto = armarTextoLista({
      negocio: negocio.nombre,
      fecha: new Date().toLocaleDateString('es'),
      etiqueta: etiquetaVista(vista, negocio.precios_incluyen_impuesto),
      items: filas.map((x) => ({ nombre: x.p.nombre, caja: precio(x.s.rCaja), unidad: precio(x.s.rUnidad) })),
    });
    try {
      await navigator.clipboard.writeText(texto);
      setMensaje({ ok: true, texto: `Lista copiada (${filas.length} artículos). Pégala en WhatsApp o donde quieras.` });
    } catch {
      setMensaje({ ok: false, texto: 'Tu navegador no permitió copiar. Usa "Imprimir o guardar PDF".' });
    }
  }

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>Lista de precios</h1>
          <p>{negocio.nombre} · {etiquetaVista(vista, negocio.precios_incluyen_impuesto)} · {new Date().toLocaleDateString('es')}</p>
        </div>
        <button className="btn" onClick={props.alSalir}>Salir</button>
      </header>

      {mensaje && <div className={`${mensaje.ok ? 'msg ok' : 'msg error'} no-imprimir`}>{mensaje.texto}</div>}

      <section className="panel">
        <div className="barra-precios no-imprimir">
          <input
            className="buscador" type="search" autoFocus value={busqueda}
            placeholder="Buscar artículo..." onChange={(e) => setBusqueda(e.target.value)}
          />
          <select value={vista} onChange={(e) => setVista(e.target.value as VistaPrecio)}>
            <option value="cobro">Precio que cobro</option>
            <option value="sin">Sin impuesto</option>
            <option value="con">Con impuesto</option>
          </select>
          <label className="check" style={{ margin: 0 }}>
            <input type="checkbox" checked={soloStock} onChange={(e) => setSoloStock(e.target.checked)} />
            Solo con stock
          </label>
        </div>
        <div className="acciones no-imprimir">
          <button className="btn" disabled={filas.length === 0} onClick={copiarLista}>Copiar lista (WhatsApp)</button>
          <button className="btn" disabled={filas.length === 0} onClick={() => window.print()}>Imprimir o guardar PDF</button>
          <button className="btn" onClick={() => setVerCostos(!verCostos)}>
            {verCostos ? 'Ocultar costos y ganancia' : 'Ver costos y ganancia'}
          </button>
        </div>

        {cargando && <p className="nota">Cargando precios...</p>}
        {!cargando && productos.length === 0 && (
          <p className="nota">Aún no tienes artículos. Guárdalos en la Calculadora o impórtalos desde Excel.</p>
        )}
        {!cargando && productos.length > 0 && filas.length === 0 && (
          <p className="nota">Ningún artículo coincide con tu búsqueda.</p>
        )}

        {filas.length > 0 && (
          <div className="tabla-scroll">
            <table className="tabla-inv">
              <thead>
                <tr>
                  <th>Artículo</th><th>Caja</th><th>Unidad</th><th className="no-imprimir">Disponibilidad</th>
                  {verCostos && <th className="solo-pantalla">Costo y ganancia</th>}
                </tr>
              </thead>
              <tbody>
                {filas.map((x) => {
                  const est = estadoStock(x.st, x.f);
                  const pCaja = precio(x.s.rCaja);
                  const pUnidad = precio(x.s.rUnidad);
                  return (
                    <tr key={x.p.id}>
                      <td><strong>{x.p.nombre}</strong></td>
                      <td className="precio">{pCaja ?? <span className="gris">no se vende por caja</span>}</td>
                      <td className="precio">{pUnidad ?? <span className="gris">no se vende por unidad</span>}</td>
                      <td className="no-imprimir">
                        <span className={`pastilla ${est}`}>{TEXTO_ESTADO[est]}</span>
                        <small className="detalle-stock">{textoStock(x.st, x.p.vende_por_unidad, x.p.unidades_por_caja)}</small>
                      </td>
                      {verCostos && (
                        <td className="solo-pantalla">
                          {x.s.rCaja && Number.isFinite(x.s.rCaja.precioNeto) && (
                            <div className="obs">Caja: costo {m(x.s.costoCaja)} · ganas {m(x.s.rCaja.gananciaUnitaria)} ({formatearPorcentaje(x.s.rCaja.margenRealPct, pais, 1)})</div>
                          )}
                          {x.s.rUnidad && Number.isFinite(x.s.rUnidad.precioNeto) && (
                            <div className="obs">Unidad: costo {m(x.s.costoUnidad)} · ganas {m(x.s.rUnidad.gananciaUnitaria)} ({formatearPorcentaje(x.s.rUnidad.margenRealPct, pais, 1)})</div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="nota no-imprimir">
          Disponibilidad: "Poco" significa menos de 2 cajas. Los costos y la ganancia nunca se imprimen ni se copian.
        </p>
      </section>
    </div>
  );
}
