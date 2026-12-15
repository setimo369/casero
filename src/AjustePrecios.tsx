// =====================================================================
// AjustePrecios.tsx - Cambia los márgenes de varios artículos a la vez
// y consulta el historial de cambios de costo y margen.
// Siempre muestra una vista previa antes de guardar. El cambio es todo o nada.
// =====================================================================
import { useEffect, useState } from 'react';
import { calcularArticulo } from './lib/articulo';
import Categorias from './Categorias';
import { planearAjuste, type ModoAjuste } from './lib/ajuste';
import {
  ajustarMargenes, cargarCategorias, cargarHistorial, cargarProductos,
  type CambioProducto, type CategoriaDB, type Negocio, type PaisDB, type ProductoDB,
} from './lib/datos';
import { formatearMoneda, formatearPorcentaje } from './lib/formato';
import { ajustesDeNegocio } from './lib/negocio';
import { normalizar } from './lib/importar';
import { COLOR, num } from './lib/util';
import { useAccion } from './lib/useAccion';
import { Tarjeta } from './ui';

const AYUDA: Record<ModoAjuste, { titulo: string; etiqueta: string; nota: string }> = {
  puntos: {
    titulo: 'Sumar puntos de margen',
    etiqueta: 'Puntos de margen a sumar (negativo para bajar)',
    nota: 'Ejemplo: 30 % + 10 puntos = 40 %. Ojo: el precio sube más que 10 %; pasar de 30 % a 40 % lo sube cerca de 17 %.',
  },
  fijar: {
    titulo: 'Fijar un margen',
    etiqueta: 'Margen que quieres para todos',
    nota: 'Todos los artículos elegidos quedan con ese mismo margen.',
  },
  precio: {
    titulo: 'Subir los precios un %',
    etiqueta: 'Subir los precios un (negativo para bajar) %',
    nota: 'Útil cuando tu proveedor sube sus costos: la app calcula el margen que logra ese aumento de precio.',
  },
};

export default function AjustePrecios(props: { negocio: Negocio; pais: PaisDB; alSalir: () => void }) {
  const { negocio, pais } = props;
  const [productos, setProductos] = useState<ProductoDB[]>([]);
  const [historial, setHistorial] = useState<CambioProducto[]>([]);
  const [version, setVersion] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  const [filtroHistorial, setFiltroHistorial] = useState('');
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [modo, setModo] = useState<ModoAjuste>('puntos');
  const [valorTxt, setValorTxt] = useState('10');
  const [aplicaCaja, setAplicaCaja] = useState(true);
  const [aplicaUnidad, setAplicaUnidad] = useState(true);
  const { mensaje, setMensaje, ocupado, ejecutar } = useAccion();
  const [categorias, setCategorias] = useState<CategoriaDB[]>([]);
  const [filtroCategoria, setFiltroCategoria] = useState('');

  useEffect(() => {
    let activo = true;
    Promise.all([cargarProductos(negocio.id), cargarHistorial(negocio.id), cargarCategorias(negocio.id)])
      .then(([p, h, cats]) => {
        if (!activo) return;
        setProductos(p);
        setHistorial(h);
        setCategorias(cats);
      })
      .catch((e) => {
        if (activo) setMensaje({ ok: false, texto: e instanceof Error ? e.message : 'No se pudieron cargar los datos.' });
      });
    return () => { activo = false; };
  }, [negocio.id, version]);

  const m = (v: number) => formatearMoneda(v, pais);
  const pct = (v: number) => formatearPorcentaje(v, pais, 1);
  const margenGeneral = negocio.margen_general_pct;
  const ajustes = ajustesDeNegocio(negocio, pais);

  // ---------------- Selección ----------------
  const clave = normalizar(busqueda);
  const visibles = productos.filter((p) =>
    (clave === '' || normalizar(p.nombre).includes(clave)) &&
    (filtroCategoria === '' || (filtroCategoria === 'ninguna' ? !p.categoria_id : p.categoria_id === filtroCategoria)));
  const alternar = (id: string) => {
    const nueva = new Set(seleccion);
    if (nueva.has(id)) nueva.delete(id); else nueva.add(id);
    setSeleccion(nueva);
  };
  const elegirVisibles = () => setSeleccion(new Set([...seleccion, ...visibles.map((p) => p.id)]));
  const quitarTodos = () => setSeleccion(new Set());

  // ---------------- Vista previa ----------------
  const elegidos = productos.filter((p) => seleccion.has(p.id));
  const { filas, cambios } = planearAjuste({
    productos: elegidos, ajustes, margenGeneral, modo, valor: num(valorTxt), aplicaCaja, aplicaUnidad,
  });
  const conCambio = filas.filter((f) => !f.sinCambio);
  const promedio = conCambio.length > 0
    ? conCambio.reduce((s, f) => s + (f.cambioPrecioPct ?? 0), 0) / conCambio.length
    : 0;

  const aplicar = () => {
    if (cambios.length === 0) return;
    if (!window.confirm(`Se cambiarán los márgenes de ${cambios.length} artículo(s) y sus precios se actualizarán. ¿Continuar?`)) return;
    return ejecutar(async () => {
      const n = await ajustarMargenes(cambios);
      setSeleccion(new Set());
      setVersion((v) => v + 1);
      return `Listo: se ajustaron los márgenes de ${n} artículo(s). Quedó registrado en el historial.`;
    });
  };

  // ---------------- Historial ----------------
  const fm = (v: number | null) => (v === null ? 'heredado' : pct(v));
  const fp = (v: number | null) => (v === null ? 'calculado' : m(v));
  const precioEn = (c: CambioProducto, p: ProductoDB, antes: boolean) => calcularArticulo({
    costo: (antes ? c.costo_anterior : c.costo_nuevo) ?? p.costo_compra,
    unidades: p.unidades_por_caja, merma: p.merma_pct,
    margenCaja: (antes ? c.margen_caja_anterior : c.margen_caja_nuevo) ?? p.margen_categoria_pct ?? margenGeneral,
    margenUnidad: (antes ? c.margen_unidad_anterior : c.margen_unidad_nuevo) ?? p.margen_categoria_pct ?? margenGeneral,
    precioManualCaja: antes ? c.precio_caja_anterior : c.precio_caja_nuevo,
    precioManualUnidad: antes ? c.precio_unidad_anterior : c.precio_unidad_nuevo,
    vendeCaja: p.vende_caja, vendeUnidad: p.vende_por_unidad, ...ajustes,
  });
  const claveH = normalizar(filtroHistorial);
  const historialVisible = historial.filter((c) => {
    if (claveH === '') return true;
    const p = productos.find((x) => x.id === c.producto_id);
    return p ? normalizar(p.nombre).includes(claveH) : false;
  });

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>Ajuste de precios</h1>
          <p>Cambia los márgenes de varios artículos a la vez. {negocio.nombre} · {pais.moneda_simbolo}</p>
        </div>
        <button className="btn" onClick={props.alSalir}>Salir</button>
      </header>

      {mensaje && <div className={mensaje.ok ? 'msg ok' : 'msg error'}>{mensaje.texto}</div>}

      <main className="rejilla">
        {/* ---------- 1. Qué artículos ---------- */}
        <section className="panel">
          <h2>1. Elige los artículos</h2>
          <input className="buscador" type="search" value={busqueda} placeholder="Buscar artículo..." onChange={(e) => setBusqueda(e.target.value)} />
          <select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)} style={{ marginTop: 8 }}>
            <option value="">Todas las categorías</option>
            <option value="ninguna">Sin categoría</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          <div className="acciones">
            <button className="btn" onClick={elegirVisibles} disabled={visibles.length === 0}>Elegir todos los que veo</button>
            <button className="btn" onClick={quitarTodos} disabled={seleccion.size === 0}>Quitar selección</button>
          </div>
          {productos.length === 0 && <p className="nota">Aún no tienes artículos guardados.</p>}
          <div className="lista-check">
            {visibles.map((p) => (
              <label className="check fila-check" key={p.id}>
                <input type="checkbox" checked={seleccion.has(p.id)} onChange={() => alternar(p.id)} />
                <span>{p.nombre}{p.categoria_id ? <em className="etiqueta-cat">{categorias.find((c) => c.id === p.categoria_id)?.nombre}</em> : null}</span>
                <small>
                  {p.vende_caja ? `Caja ${pct(p.margen_pct ?? p.margen_categoria_pct ?? margenGeneral)}` : ''}
                  {p.vende_caja && p.vende_por_unidad ? ' · ' : ''}
                  {p.vende_por_unidad ? `Unidad ${pct(p.margen_unidad_pct ?? p.margen_categoria_pct ?? margenGeneral)}` : ''}
                </small>
              </label>
            ))}
          </div>
          <p className="nota">{seleccion.size} artículo(s) elegido(s).</p>
        </section>

        {/* ---------- 2. Qué cambio ---------- */}
        <section className="panel">
          <h2>2. Elige el cambio</h2>
          <div className="segmento" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            {(Object.keys(AYUDA) as ModoAjuste[]).map((k) => (
              <button key={k} className={modo === k ? 'activo' : ''} onClick={() => setModo(k)}>{AYUDA[k].titulo}</button>
            ))}
          </div>
          <label className="campo">
            <span className="campo-etiqueta">{AYUDA[modo].etiqueta}</span>
            <span className="campo-input">
              <input type="text" inputMode="decimal" value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} />
              <em>{modo === 'puntos' ? 'pts' : '%'}</em>
            </span>
            <small>{AYUDA[modo].nota}</small>
          </label>
          <label className="check">
            <input type="checkbox" checked={aplicaCaja} onChange={(e) => setAplicaCaja(e.target.checked)} />
            Aplicar al margen de la caja
          </label>
          <label className="check">
            <input type="checkbox" checked={aplicaUnidad} onChange={(e) => setAplicaUnidad(e.target.checked)} />
            Aplicar al margen de la unidad
          </label>
        </section>

        {/* ---------- 3. Vista previa ---------- */}
        <section className="panel ancho">
          <h2>3. Vista previa</h2>
          {elegidos.length === 0 ? (
            <p className="nota">Elige al menos un artículo para ver cómo cambiarían sus precios.</p>
          ) : (
            <>
              <div className="tarjetas" style={{ marginBottom: 14 }}>
                <Tarjeta titulo="Artículos que cambian" valor={String(cambios.length)} color={COLOR.costo} />
                <Tarjeta titulo="Cambio promedio del precio" valor={`${promedio >= 0 ? '+' : ''}${formatearPorcentaje(promedio, pais, 1)}`} color={promedio >= 0 ? COLOR.ganancia : COLOR.impuesto} />
                <Tarjeta titulo="Con avisos" valor={String(filas.filter((f) => f.avisos.length > 0).length)} color={COLOR.otros} />
              </div>
              <div className="tabla-scroll alto">
                <table className="tabla-inv">
                  <thead>
                    <tr><th>Artículo</th><th>Presentación</th><th>Margen</th><th>Precio</th><th>Cambio</th><th>Avisos</th></tr>
                  </thead>
                  <tbody>
                    {filas.map((f, i) => (
                      <tr key={`${f.id}-${f.presentacion}-${i}`}>
                        <td><strong>{f.nombre}</strong></td>
                        <td>{f.presentacion === 'caja' ? 'Caja' : 'Unidad'}</td>
                        <td>{f.sinCambio ? pct(f.margenAntes) : `${pct(f.margenAntes)} → ${pct(f.margenDespues)}`}</td>
                        <td>{Number.isFinite(f.precioDespues) ? (f.sinCambio ? m(f.precioAntes) : `${m(f.precioAntes)} → ${m(f.precioDespues)}`) : '—'}</td>
                        <td className={f.cambioPrecioPct !== null && f.cambioPrecioPct < 0 ? 'neg' : f.sinCambio ? undefined : 'pos'}>
                          {f.sinCambio || f.cambioPrecioPct === null ? 'sin cambio' : `${f.cambioPrecioPct >= 0 ? '+' : ''}${formatearPorcentaje(f.cambioPrecioPct, pais, 1)}`}
                        </td>
                        <td>{f.avisos.map((a, k) => <div key={k} className="obs aviso-txt">{a}</div>)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="acciones">
                <button className="btn primario" disabled={ocupado || cambios.length === 0} onClick={aplicar}>
                  {ocupado ? 'Aplicando...' : `Aplicar a ${cambios.length} artículo(s)`}
                </button>
              </div>
              <p className="nota">El cambio es todo o nada: si algo falla, no se modifica ningún artículo. Los precios nuevos se redondean con tu configuración.</p>
            </>
          )}
        </section>

        <Categorias
          negocio={negocio} categorias={categorias} productos={productos} seleccion={seleccion}
          ocupado={ocupado} ejecutar={ejecutar} alCambiar={() => setVersion((v) => v + 1)}
        />

        {/* ---------- 4. Historial ---------- */}
        <section className="panel ancho">
          <h2>Historial de cambios</h2>
          <input className="buscador" type="search" value={filtroHistorial} placeholder="Filtrar por artículo..." onChange={(e) => setFiltroHistorial(e.target.value)} />
          {historialVisible.length === 0 && <p className="nota">Aún no hay cambios registrados. Se anotan solos cada vez que cambia el costo o un margen.</p>}
          {historialVisible.length > 0 && (
            <div className="tabla-scroll alto">
              <table className="tabla-inv">
                <thead>
                  <tr><th>Fecha</th><th>Artículo</th><th>Qué cambió</th><th>Precio</th></tr>
                </thead>
                <tbody>
                  {historialVisible.map((c) => {
                    const p = productos.find((x) => x.id === c.producto_id);
                    const lineas: string[] = [];
                    if (c.costo_anterior !== c.costo_nuevo) lineas.push(`Costo: ${m(c.costo_anterior ?? 0)} → ${m(c.costo_nuevo ?? 0)}`);
                    if (c.margen_caja_anterior !== c.margen_caja_nuevo) lineas.push(`Margen caja: ${fm(c.margen_caja_anterior)} → ${fm(c.margen_caja_nuevo)}`);
                    if (c.margen_unidad_anterior !== c.margen_unidad_nuevo) lineas.push(`Margen unidad: ${fm(c.margen_unidad_anterior)} → ${fm(c.margen_unidad_nuevo)}`);
                    if (c.precio_caja_anterior !== c.precio_caja_nuevo) lineas.push(`Precio manual caja: ${fp(c.precio_caja_anterior)} → ${fp(c.precio_caja_nuevo)}`);
                    if (c.precio_unidad_anterior !== c.precio_unidad_nuevo) lineas.push(`Precio manual unidad: ${fp(c.precio_unidad_anterior)} → ${fp(c.precio_unidad_nuevo)}`);
                    const antes = p ? precioEn(c, p, true) : null;
                    const despues = p ? precioEn(c, p, false) : null;
                    const precio = (a: typeof antes, d: typeof despues, nombre: 'rCaja' | 'rUnidad', etiqueta: string) => {
                      const x = a?.[nombre]; const y = d?.[nombre];
                      if (!x || !y || !Number.isFinite(x.precioPrincipal) || !Number.isFinite(y.precioPrincipal)) return null;
                      return <div key={etiqueta} className="obs">{etiqueta}: {m(x.precioPrincipal)} → {m(y.precioPrincipal)}</div>;
                    };
                    return (
                      <tr key={c.id}>
                        <td>{new Date(c.creado_en).toLocaleString('es')}</td>
                        <td>{p ? <strong>{p.nombre}</strong> : 'Artículo archivado'}</td>
                        <td>{lineas.map((l, k) => <div key={k} className="obs">{l}</div>)}</td>
                        <td>{precio(antes, despues, 'rCaja', 'Caja')}{precio(antes, despues, 'rUnidad', 'Unidad')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="nota">Los precios del historial se calculan con tus impuestos y redondeo actuales. Se guardan los costos y los márgenes de cada momento.</p>
        </section>
      </main>
    </div>
  );
}
