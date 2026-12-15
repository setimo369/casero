// =====================================================================
// Inventario.tsx - Stock por movimientos, totales y costo promedio
//   - Entrada de mercadería (ej. llegaron 10 cajas de galletas)
//   - Conteo físico (la app calcula la diferencia y la registra como ajuste)
//   - Merma o pérdida
// Los movimientos no se editan ni se borran: un error se corrige con otro ajuste.
// =====================================================================
import { useEffect, useState } from 'react';
import { calcularProducto } from './lib/articulo';
import {
  actualizarNegocio, cargarMovimientos, cargarProductos, cargarStock, registrarMovimiento,
  type Movimiento, type Negocio, type PaisDB, type ProductoDB,
} from './lib/datos';
import { formatearMoneda, formatearNumero } from './lib/formato';
import {
  aUnidadBase, costoPromedio, factorBase, textoStock, type MetodoCosto, type TipoMovimiento,
} from './lib/stock';
import { ajustesDeNegocio } from './lib/negocio';
import { COLOR, num } from './lib/util';
import { useAccion } from './lib/useAccion';
import { Campo, Tarjeta } from './ui';

type Modo = 'entrada' | 'conteo' | 'merma';

const ETIQUETA_TIPO: Record<TipoMovimiento, string> = {
  entrada: 'Entrada', venta: 'Venta', ajuste: 'Ajuste', merma: 'Merma', devolucion: 'Devolución',
};

export default function Inventario(props: {
  negocio: Negocio; pais: PaisDB; alSalir: () => void; alCambiarNegocio: (n: Negocio) => void;
}) {
  const { negocio, pais } = props;
  const [productos, setProductos] = useState<ProductoDB[]>([]);
  const [stock, setStock] = useState<Record<string, number>>({});
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [version, setVersion] = useState(0);
  const { mensaje, setMensaje, ocupado, ejecutar } = useAccion();

  const [modo, setModo] = useState<Modo>('entrada');
  const [productoId, setProductoId] = useState('');
  const [enCajas, setEnCajas] = useState(true);
  const [cantidad, setCantidad] = useState('');
  const [costo, setCosto] = useState('');
  const [nota, setNota] = useState('');

  useEffect(() => {
    let activo = true;
    Promise.all([cargarProductos(negocio.id), cargarStock(negocio.id), cargarMovimientos(negocio.id)])
      .then(([p, s, mv]) => {
        if (!activo) return;
        setProductos(p);
        setStock(s);
        setMovs(mv);
      })
      .catch((e) => {
        if (activo) setMensaje({ ok: false, texto: e instanceof Error ? e.message : 'No se pudo cargar el inventario.' });
      });
    return () => { activo = false; };
  }, [negocio.id, version]);

  const m = (v: number) => formatearMoneda(v, pais);
  const nStock = (v: number) => formatearNumero(v, pais, Number.isInteger(v) ? 0 : 2);

  // ---------------- Cálculo de totales ----------------
  const margenGeneral = negocio.margen_general_pct;
  const ajustes = ajustesDeNegocio(negocio, pais);

  const filas = productos.map((p) => {
    const f = factorBase(p.vende_por_unidad, p.unidades_por_caja);
    const st = stock[p.id] ?? 0;
    const s = calcularProducto(p, margenGeneral, ajustes);
    // Valor a precio de venta: si se desglosa, usa el precio por unidad; si no, el de la caja.
    const rBase = p.vende_por_unidad ? s.rUnidad : s.rCaja;
    const precioBase = rBase && Number.isFinite(rBase.precioNeto) ? rBase.precioNeto : 0;
    const vendible = p.vende_por_unidad ? 1 - p.merma_pct / 100 : 1;
    const positivo = Math.max(st, 0);
    return {
      p, f, st,
      valorCosto: positivo * (p.costo_compra / f),
      valorVenta: positivo * vendible * precioBase,
    };
  });
  const totalCosto = filas.reduce((s, x) => s + x.valorCosto, 0);
  const totalVenta = filas.reduce((s, x) => s + x.valorVenta, 0);
  const negativos = filas.filter((x) => x.st < 0).length;

  // ---------------- Formulario ----------------
  const sel = productos.find((p) => p.id === productoId) ?? null;
  const f = sel ? factorBase(sel.vende_por_unidad, sel.unidades_por_caja) : 1;
  const puedeUnidad = sel !== null && f > 1;
  const cajasEfectivo = puedeUnidad ? enCajas : true;
  const nombreUnidad = cajasEfectivo ? 'cajas' : 'unidades';

  const costoSugerido = (p: ProductoDB, cajas: boolean) => {
    const fp = factorBase(p.vende_por_unidad, p.unidades_por_caja);
    return String(Number((cajas ? p.costo_compra : p.costo_compra / fp).toFixed(4)));
  };

  const elegirProducto = (id: string) => {
    setProductoId(id);
    setEnCajas(true);
    const p = productos.find((x) => x.id === id);
    setCosto(p ? costoSugerido(p, true) : '');
  };

  const cambiarUnidad = (cajas: boolean) => {
    setEnCajas(cajas);
    if (sel) setCosto(costoSugerido(sel, cajas));
  };

  const cantBase = aUnidadBase(num(cantidad), cajasEfectivo, f);
  const costoNuevoBase = cajasEfectivo ? num(costo) / f : num(costo);

  // Vista previa del costo después de la entrada
  let vistaCosto: string | null = null;
  if (modo === 'entrada' && sel && cantBase > 0 && num(costo) > 0) {
    const nuevoBase = costoPromedio(
      stock[sel.id] ?? 0, sel.costo_compra / f, cantBase, costoNuevoBase, negocio.metodo_costo,
    );
    vistaCosto = `El costo de ${sel.nombre} quedará en ${m(nuevoBase * f)} por caja (hoy ${m(sel.costo_compra)}).`;
  }

  const registrar = () => ejecutar(async () => {
    if (!sel) throw new Error('Elige un artículo.');
    const notaLimpia = nota.trim() || null;
    let tipo: TipoMovimiento;
    let cantidadBase: number;
    let costoBase: number | null = null;
    let texto: string;

    if (modo === 'entrada') {
      if (cantBase <= 0) throw new Error('Escribe una cantidad mayor que cero.');
      tipo = 'entrada';
      cantidadBase = cantBase;
      costoBase = num(costo) > 0 ? costoNuevoBase : null;
      texto = `Entrada registrada: ${nStock(num(cantidad))} ${nombreUnidad} de ${sel.nombre}.`;
    } else if (modo === 'merma') {
      if (cantBase <= 0) throw new Error('Escribe una cantidad mayor que cero.');
      tipo = 'merma';
      cantidadBase = -cantBase;
      texto = `Merma registrada: ${nStock(num(cantidad))} ${nombreUnidad} de ${sel.nombre}.`;
    } else {
      if (cantidad.trim() === '') throw new Error('Escribe cuánto contaste (puede ser cero).');
      const actual = stock[sel.id] ?? 0;
      const diferencia = Number((cantBase - actual).toFixed(3));
      if (diferencia === 0) return 'El conteo coincide con el sistema. No hace falta ajustar nada.';
      tipo = 'ajuste';
      cantidadBase = diferencia;
      texto = `Ajuste registrado: ${diferencia > 0 ? '+' : ''}${nStock(diferencia)} (en ${sel.vende_por_unidad ? 'unidades' : 'cajas'}) de ${sel.nombre}.`;
    }

    await registrarMovimiento({
      negocio_id: negocio.id, producto_id: sel.id, tipo,
      cantidad_base: cantidadBase, costo_unitario_base: costoBase, nota: notaLimpia,
    });
    setCantidad('');
    setNota('');
    setVersion((v) => v + 1);
    return texto;
  });

  const cambiarMetodo = (metodo: MetodoCosto) => ejecutar(async () => {
    const n = await actualizarNegocio(negocio.id, { metodo_costo: metodo });
    props.alCambiarNegocio(n);
    return metodo === 'promedio' ? 'Se usará el costo promedio ponderado.' : 'Se usará siempre el último costo.';
  });

  const nombreDe = (id: string) => productos.find((x) => x.id === id)?.nombre ?? 'Artículo archivado';

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>Inventario</h1>
          <p>{negocio.nombre} · {pais.nombre} ({pais.moneda_simbolo})</p>
        </div>
        <button className="btn" onClick={props.alSalir}>Salir</button>
      </header>

      {mensaje && <div className={mensaje.ok ? 'msg ok' : 'msg error'}>{mensaje.texto}</div>}

      <div className="tarjetas" style={{ marginBottom: 16 }}>
        <Tarjeta titulo="Inventario a costo" valor={m(totalCosto)} color={COLOR.costo} nota="Dinero invertido en mercadería" />
        <Tarjeta titulo="Inventario a precio de venta" valor={m(totalVenta)} color={COLOR.otros} nota="Sin impuesto, si vendes todo" />
        <Tarjeta titulo="Ganancia potencial" valor={m(totalVenta - totalCosto)} color={totalVenta - totalCosto >= 0 ? COLOR.ganancia : COLOR.impuesto} />
        {negativos > 0 && <Tarjeta titulo="Artículos con stock negativo" valor={String(negativos)} color={COLOR.impuesto} nota="Revisa los conteos" />}
      </div>

      <main className="rejilla">
        {/* ---------- Formulario de movimientos ---------- */}
        <section className="panel">
          <h2>Registrar movimiento</h2>
          <div className="segmento" style={{ marginBottom: 14 }}>
            <button className={modo === 'entrada' ? 'activo' : ''} onClick={() => setModo('entrada')}>Entrada</button>
            <button className={modo === 'conteo' ? 'activo' : ''} onClick={() => setModo('conteo')}>Conteo físico</button>
            <button className={modo === 'merma' ? 'activo' : ''} onClick={() => setModo('merma')}>Merma</button>
          </div>

          {productos.length === 0 ? (
            <p className="nota">Primero guarda al menos un artículo en la pestaña Calculadora.</p>
          ) : (
            <>
              <label className="campo">
                <span className="campo-etiqueta">Artículo</span>
                <select value={productoId} onChange={(e) => elegirProducto(e.target.value)}>
                  <option value="">Elige un artículo...</option>
                  {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
                {sel && <small>Stock actual: {textoStock(stock[sel.id] ?? 0, sel.vende_por_unidad, sel.unidades_por_caja)}</small>}
              </label>

              {puedeUnidad && (
                <div className="segmento" style={{ marginBottom: 12 }}>
                  <button className={enCajas ? 'activo' : ''} onClick={() => cambiarUnidad(true)}>En cajas</button>
                  <button className={!enCajas ? 'activo' : ''} onClick={() => cambiarUnidad(false)}>En unidades</button>
                </div>
              )}

              <Campo
                etiqueta={modo === 'conteo' ? `¿Cuántas ${nombreUnidad} contaste?` : `Cantidad (${nombreUnidad})`}
                valor={cantidad} onChange={setCantidad}
                ayuda={modo === 'conteo' ? 'La app calcula la diferencia con el sistema y la registra como ajuste.' : undefined}
              />

              {modo === 'entrada' && (
                <>
                  <Campo
                    etiqueta={`Costo de esta compra por ${cajasEfectivo ? 'caja' : 'unidad'}`}
                    valor={costo} onChange={setCosto} sufijo={pais.moneda_simbolo}
                    ayuda="Si el costo cambió, la app recalcula el costo del artículo."
                  />
                  {vistaCosto && <p className="nota">{vistaCosto}</p>}
                </>
              )}

              <Campo etiqueta="Nota (opcional)" valor={nota} onChange={setNota} texto placeholder="Ej: proveedor, motivo del ajuste..." />
              <button className="btn primario" disabled={ocupado || !sel} onClick={registrar}>
                {modo === 'entrada' ? 'Registrar entrada' : modo === 'conteo' ? 'Registrar conteo' : 'Registrar merma'}
              </button>
            </>
          )}

          <h3>Costo cuando cambia el precio de compra</h3>
          <label className="campo">
            <select value={negocio.metodo_costo} disabled={ocupado} onChange={(e) => cambiarMetodo(e.target.value as MetodoCosto)}>
              <option value="promedio">Costo promedio ponderado (recomendado)</option>
              <option value="ultimo">Siempre el último costo</option>
            </select>
            <small>Ejemplo: 5 cajas a 120 y entran 10 a 125 dejan el costo en 123,33 con el promedio.</small>
          </label>
        </section>

        {/* ---------- Stock actual ---------- */}
        <section className="panel">
          <h2>Stock actual ({productos.length})</h2>
          {productos.length === 0 && <p className="nota">Aún no hay artículos.</p>}
          <div className="tabla-scroll">
            <table className="tabla-inv">
              <thead>
                <tr><th>Artículo</th><th>Stock</th><th>A costo</th><th>A precio de venta</th></tr>
              </thead>
              <tbody>
                {filas.map((x) => (
                  <tr key={x.p.id}>
                    <td>{x.p.nombre}</td>
                    <td className={x.st < 0 ? 'neg' : undefined}>{textoStock(x.st, x.p.vende_por_unidad, x.p.unidades_por_caja)}</td>
                    <td>{m(x.valorCosto)}</td>
                    <td>{m(x.valorVenta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">El stock negativo (en rojo) suele indicar ventas registradas antes de la entrada, o un conteo pendiente.</p>
        </section>

        {/* ---------- Historial ---------- */}
        <section className="panel ancho">
          <h2>Últimos movimientos</h2>
          {movs.length === 0 && <p className="nota">Aún no hay movimientos. Registra tu primera entrada de mercadería.</p>}
          <div className="tabla-scroll">
            <table className="tabla-inv">
              <thead>
                <tr><th>Fecha</th><th>Tipo</th><th>Artículo</th><th>Cantidad</th><th>Costo de la compra</th><th>Nota</th></tr>
              </thead>
              <tbody>
                {movs.map((mv) => {
                  const p = productos.find((x) => x.id === mv.producto_id);
                  const signo = mv.cantidad_base > 0 ? '+' : '−';
                  const cant = p
                    ? textoStock(Math.abs(mv.cantidad_base), p.vende_por_unidad, p.unidades_por_caja)
                    : nStock(Math.abs(mv.cantidad_base));
                  return (
                    <tr key={mv.id}>
                      <td>{new Date(mv.creado_en).toLocaleString('es')}</td>
                      <td>{ETIQUETA_TIPO[mv.tipo]}</td>
                      <td>{nombreDe(mv.producto_id)}</td>
                      <td className={mv.cantidad_base < 0 ? 'neg' : 'pos'}>{signo}{cant}</td>
                      <td>{mv.costo_unitario_base !== null && p
                        ? `${m(mv.costo_unitario_base * factorBase(p.vende_por_unidad, p.unidades_por_caja))} por caja`
                        : '—'}</td>
                      <td>{mv.nota ?? ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
