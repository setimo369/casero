// =====================================================================
// Calculadora.tsx - Pantalla principal del comerciante (ya con sesión)
// Calcula precios y ganancias, y guarda en Supabase:
//   - ajustes del negocio (impuestos, redondeo, meta)
//   - artículos ("Mis artículos")
//   - gastos fijos
// =====================================================================
import { useEffect, useState } from 'react';
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { compararCajaVsUnidades, puntoEquilibrio, type BaseImpuesto } from './lib/calculos';
import { calcularArticulo, calcularProducto } from './lib/articulo';
import { equilibrioMezcla, type ItemMezcla } from './lib/equilibrio';
import {
  actualizarNegocio, cargarCategorias, cargarGastos, cargarProductos, crearCategoria, eliminarProducto, guardarGastos, guardarPesos, guardarProducto,
  type CategoriaDB, type Negocio, type PaisDB, type ProductoDB,
} from './lib/datos';
import { formatearMoneda, formatearNumero, formatearPorcentaje } from './lib/formato';
import { normalizar } from './lib/importar';
import { COLOR, num } from './lib/util';
import { useAccion } from './lib/useAccion';
import { Bloque } from './Bloque';
import { Campo, Margen, Tarjeta } from './ui';

interface Gasto { id: string; concepto: string; monto: string }

const GASTOS_SUGERIDOS = ['Alquiler', 'Luz', 'Agua', 'Internet', 'Otros'];
const gastosIniciales = (): Gasto[] =>
  GASTOS_SUGERIDOS.map((c) => ({ id: crypto.randomUUID(), concepto: c, monto: '0' }));

export default function Calculadora(props: {
  negocio: Negocio; pais: PaisDB; alSalir: () => void; alCambiarNegocio: (n: Negocio) => void;
}) {
  const { negocio, pais } = props;
  const esMayorista = negocio.tipo === 'mayorista';
  const margenGeneral = String(negocio.margen_general_pct);

  // ---------- Artículo en pantalla ----------
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [costo, setCosto] = useState('120');
  const [unidades, setUnidades] = useState('24');
  const [merma, setMerma] = useState('0');
  const [margenCaja, setMargenCaja] = useState(margenGeneral);
  const [margenUnidad, setMargenUnidad] = useState(margenGeneral);
  const [heredaCaja, setHeredaCaja] = useState(true);       // true = usa el margen de su categoría o el general
  const [heredaUnidad, setHeredaUnidad] = useState(true);
  const [categoriaId, setCategoriaId] = useState('');
  const [categorias, setCategorias] = useState<CategoriaDB[]>([]);
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [precioCajaTxt, setPrecioCajaTxt] = useState('');   // precio manual (opcional)
  const [precioUnidadTxt, setPrecioUnidadTxt] = useState('');
  const [vendeCaja, setVendeCaja] = useState(esMayorista);
  const [vendeUnidad, setVendeUnidad] = useState(!esMayorista);

  // ---------- Ajustes del negocio ----------
  const [impuesto, setImpuesto] = useState(String(negocio.impuesto_ventas_pct ?? pais.impuesto_ventas_pct));
  const [otros, setOtros] = useState(String(negocio.otros_impuestos_pct));
  const [redondeo, setRedondeo] = useState(String(negocio.redondeo_precio ?? pais.redondeo_precio));
  const [incluye, setIncluye] = useState(negocio.precios_incluyen_impuesto);
  const [base, setBase] = useState<BaseImpuesto>(negocio.base_impuesto);
  const [meta, setMeta] = useState(String(negocio.meta_ganancia_mensual));

  // ---------- Datos guardados ----------
  const [productos, setProductos] = useState<ProductoDB[]>([]);
  const [gastos, setGastos] = useState<Gasto[]>(gastosIniciales);
  const [baseEq, setBaseEq] = useState<'caja' | 'unidad'>('unidad');
  const [modoEq, setModoEq] = useState<'todos' | 'uno'>('todos');
  const [pesos, setPesos] = useState<Record<string, string>>({});
  const [presEq, setPresEq] = useState<Record<string, 'caja' | 'unidad'>>({});
  const { mensaje, setMensaje, ocupado, ejecutar } = useAccion();

  useEffect(() => {
    let activo = true;
    Promise.all([cargarProductos(negocio.id), cargarGastos(negocio.id), cargarCategorias(negocio.id)])
      .then(([p, g, cats]) => {
        if (!activo) return;
        setProductos(p);
        setCategorias(cats);
        setPesos(Object.fromEntries(p.map((x) => [x.id, x.peso_ventas_pct == null ? '' : String(x.peso_ventas_pct)])));
        if (g.length > 0) setGastos(g.map((x) => ({ id: x.id, concepto: x.concepto, monto: String(x.monto) })));
      })
      .catch((e) => {
        if (activo) setMensaje({ ok: false, texto: e instanceof Error ? e.message : 'No se pudieron cargar tus datos.' });
      });
    return () => { activo = false; };
  }, [negocio.id]);

  // Siempre debe quedar al menos una forma de venta activa.
  const alternarCaja = (v: boolean) => { if (!v && !vendeUnidad) return; setVendeCaja(v); };
  const alternarUnidad = (v: boolean) => { if (!v && !vendeCaja) return; setVendeUnidad(v); };

  // ---------------- Cálculos ----------------
  const ajustes = {
    impuesto: num(impuesto), otros: num(otros), redondeo: num(redondeo),
    incluye, base, decimales: pais.decimales,
  };
  // Margen que hereda el artículo: el de su categoría, o si no tiene, el general del negocio
  const margenCategoria = categorias.find((x) => x.id === categoriaId)?.margen_pct ?? null;
  const margenHeredado = margenCategoria ?? negocio.margen_general_pct;
  const fuenteHeredada = margenCategoria !== null ? 'de su categoría' : 'general del negocio';
  const manualCaja = num(precioCajaTxt) > 0 ? num(precioCajaTxt) : null;
  const manualUnidad = num(precioUnidadTxt) > 0 ? num(precioUnidadTxt) : null;
  const { costoCaja, costoUnidad, rCaja, rUnidad } = calcularArticulo({
    costo: num(costo), unidades: Math.max(1, Math.round(num(unidades))), merma: num(merma),
    margenCaja: heredaCaja ? margenHeredado : num(margenCaja),
    margenUnidad: heredaUnidad ? margenHeredado : num(margenUnidad),
    precioManualCaja: manualCaja, precioManualUnidad: manualUnidad,
    vendeCaja, vendeUnidad, ...ajustes,
  });
  const okCaja = rCaja !== null && Number.isFinite(rCaja.precioNeto);
  const okUnidad = rUnidad !== null && Number.isFinite(rUnidad.precioNeto);

  const comparacion = rCaja && rUnidad && okCaja && okUnidad
    ? compararCajaVsUnidades({
        unidadesPorCaja: Math.max(1, Math.round(num(unidades))),
        mermaPct: num(merma),
        precioNetoCaja: rCaja.precioNeto,
        gananciaCaja: rCaja.gananciaUnitaria,
        precioNetoUnidad: rUnidad.precioNeto,
        gananciaUnidad: rUnidad.gananciaUnitaria,
      })
    : null;

  const usoEq: 'caja' | 'unidad' = vendeCaja && vendeUnidad ? baseEq : vendeUnidad ? 'unidad' : 'caja';
  const rEq = usoEq === 'unidad' ? rUnidad : rCaja;
  const okEq = rEq !== null && Number.isFinite(rEq.precioNeto);
  const etiquetaEq = usoEq === 'unidad' ? 'unidades' : 'cajas';

  const totalGastos = gastos.reduce((s, g) => s + num(g.monto), 0);
  const eq = rEq && okEq
    ? puntoEquilibrio({
        gastosFijos: totalGastos,
        margenPromedioPct: rEq.margenRealPct,
        gananciaPromedioPorUnidad: rEq.gananciaUnitaria,
        metaGananciaMensual: num(meta),
      })
    : null;

  const m = (v: number) => formatearMoneda(v, pais);
  const pct = (v: number) => formatearPorcentaje(v, pais, 1);
  const de = nombre.trim() ? ` de ${nombre.trim()}` : '';

  const unidadesEq = eq?.unidadesEquilibrio ?? 0;
  const maxU = Math.max(Math.ceil(unidadesEq * 2), 10);
  const lineaEq = rEq && okEq && eq && eq.unidadesEquilibrio !== null
    ? Array.from({ length: 11 }, (_, i) => {
        const u = Math.round((maxU * i) / 10);
        return { unidades: u, ganancia: Number((u * rEq.gananciaUnitaria - totalGastos).toFixed(2)) };
      })
    : [];

  // ---------------- Equilibrio con todos los artículos ----------------
  const usaTodos = modoEq === 'todos' && productos.length > 0;
  const presentacionDe = (p: ProductoDB): 'caja' | 'unidad' => {
    if (p.vende_caja && p.vende_por_unidad) return presEq[p.id] ?? (esMayorista ? 'caja' : 'unidad');
    return p.vende_por_unidad ? 'unidad' : 'caja';
  };
  const itemsMezcla: ItemMezcla[] = productos.flatMap((p) => {
    const s = calcularProducto(p, negocio.margen_general_pct, ajustes);
    const pres = presentacionDe(p);
    const r = pres === 'unidad' ? s.rUnidad : s.rCaja;
    if (!r || !Number.isFinite(r.precioNeto)) return [];
    return [{
      id: p.id, nombre: p.nombre, etiqueta: pres,
      precioNeto: r.precioNeto, gananciaUnitaria: r.gananciaUnitaria, peso: num(pesos[p.id] ?? ''),
    }];
  });
  const mezcla = equilibrioMezcla({ items: itemsMezcla, gastosFijos: totalGastos, metaGanancia: num(meta) });
  const sumaPesos = productos.reduce((s, p) => s + num(pesos[p.id] ?? ''), 0);
  const maxVentas = mezcla.ventasEquilibrio !== null ? Math.max(mezcla.ventasEquilibrio * 2, mezcla.ventasParaMeta ?? 0) : 0;
  const lineaMezcla = mezcla.ventasEquilibrio !== null
    ? Array.from({ length: 11 }, (_, i) => {
        const v = Math.round((maxVentas * i) / 10);
        return { ventas: v, ganancia: Number(((v * mezcla.margenPonderadoPct) / 100 - totalGastos).toFixed(2)) };
      })
    : [];

  // ---------------- Acciones ----------------
  const nuevoArticulo = () => {
    setEditandoId(null);
    setNombre('');
    setCosto('120');
    setUnidades('24');
    setMerma('0');
    setMargenCaja(margenGeneral);
    setMargenUnidad(margenGeneral);
    setHeredaCaja(true);
    setHeredaUnidad(true);
    setCategoriaId('');
    setPrecioCajaTxt('');
    setPrecioUnidadTxt('');
    setVendeCaja(esMayorista);
    setVendeUnidad(!esMayorista);
  };

  const abrirArticulo = (p: ProductoDB) => {
    setEditandoId(p.id);
    setNombre(p.nombre);
    setCosto(String(p.costo_compra));
    setUnidades(String(p.unidades_por_caja));
    setMerma(String(p.merma_pct));
    const heredado = p.margen_categoria_pct ?? negocio.margen_general_pct;
    setHeredaCaja(p.margen_pct == null);
    setHeredaUnidad(p.margen_unidad_pct == null);
    setMargenCaja(String(p.margen_pct ?? heredado));
    setMargenUnidad(String(p.margen_unidad_pct ?? heredado));
    setCategoriaId(p.categoria_id ?? '');
    setPrecioCajaTxt(p.precio_caja_manual ? String(p.precio_caja_manual) : '');
    setPrecioUnidadTxt(p.precio_unidad_manual ? String(p.precio_unidad_manual) : '');
    setVendeCaja(p.vende_caja);
    setVendeUnidad(p.vende_por_unidad);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const guardarArticulo = () => ejecutar(async () => {
    if (!nombre.trim()) throw new Error('Escribe el nombre del artículo antes de guardarlo.');
    if (productos.some((x) => x.id !== editandoId && normalizar(x.nombre) === normalizar(nombre))) {
      throw new Error(`Ya tienes un artículo llamado "${nombre.trim()}". Ábrelo desde las sugerencias para editarlo.`);
    }
    if (num(costo) <= 0) throw new Error('El costo debe ser mayor que cero.');
    const guardado = await guardarProducto({
      negocio_id: negocio.id,
      nombre: nombre.trim(),
      costo_compra: num(costo),
      unidades_por_caja: Math.max(1, Math.round(num(unidades))),
      merma_pct: num(merma),
      vende_caja: vendeCaja,
      vende_por_unidad: vendeUnidad,
      margen_pct: heredaCaja ? null : num(margenCaja),
      margen_unidad_pct: heredaUnidad ? null : num(margenUnidad),
      categoria_id: categoriaId || null,
      precio_caja_manual: vendeCaja ? manualCaja : null,
      precio_unidad_manual: vendeUnidad ? manualUnidad : null,
    }, editandoId ?? undefined);
    setEditandoId(guardado.id);
    setProductos(await cargarProductos(negocio.id));
    return `Artículo "${guardado.nombre}" guardado.`;
  });

  const crearCategoriaRapida = () => ejecutar(async () => {
    if (!nuevaCategoria.trim()) throw new Error('Escribe el nombre de la categoría.');
    const cat = await crearCategoria(negocio.id, nuevaCategoria.trim(), null);
    setCategorias(await cargarCategorias(negocio.id));
    setCategoriaId(cat.id);
    setNuevaCategoria('');
    return `Categoría "${cat.nombre}" creada. Su margen lo defines en la pestaña Ajuste de precios.`;
  });

  const quitarArticulo = (p: ProductoDB) => ejecutar(async () => {
    if (!window.confirm(`¿Quitar "${p.nombre}" de tu lista?`)) return 'No se quitó nada.';
    await eliminarProducto(p.id);
    setProductos(await cargarProductos(negocio.id));
    if (editandoId === p.id) nuevoArticulo();
    return `"${p.nombre}" se quitó de tu lista.`;
  });

  const guardarAjustes = () => ejecutar(async () => {
    const n = await actualizarNegocio(negocio.id, {
      impuesto_ventas_pct: num(impuesto),
      otros_impuestos_pct: num(otros),
      redondeo_precio: num(redondeo),
      precios_incluyen_impuesto: incluye,
      base_impuesto: base,
      meta_ganancia_mensual: num(meta),
    });
    props.alCambiarNegocio(n);
    return 'Ajustes del negocio guardados.';
  });

  const guardarGastosFijos = () => ejecutar(async () => {
    await guardarGastos(negocio.id, gastos.map((g) => ({
      id: g.id, concepto: g.concepto.trim() || 'Sin nombre', monto: num(g.monto),
    })));
    return 'Gastos fijos guardados.';
  });

  const guardarMezcla = () => ejecutar(async () => {
    await guardarPesos(productos.map((p) => {
      const t = (pesos[p.id] ?? '').trim();
      return { id: p.id, peso: t === '' ? null : num(t) };
    }));
    setProductos(await cargarProductos(negocio.id));
    return 'Mezcla de ventas guardada.';
  });

  const repartirIgual = () => {
    if (productos.length === 0) return;
    const v = String(Number((100 / productos.length).toFixed(2)));
    setPesos(Object.fromEntries(productos.map((p) => [p.id, v])));
  };

  // Resumen de cada artículo guardado (precio que cobras)
  const resumen = (p: ProductoDB) => {
    const s = calcularProducto(p, negocio.margen_general_pct, ajustes);
    const partes: string[] = [];
    if (s.rCaja) partes.push(`Caja: ${m(s.rCaja.precioPrincipal)}`);
    if (s.rUnidad) partes.push(`Unidad: ${m(s.rUnidad.precioPrincipal)}`);
    return partes.join('  ·  ');
  };

  // Sugerencias: artículos ya guardados que se parecen a lo que escribes
  const claveNombre = normalizar(nombre);
  const sugerencias = claveNombre.length >= 2
    ? productos.filter((x) => x.id !== editandoId && normalizar(x.nombre).includes(claveNombre)).slice(0, 5)
    : [];

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>{negocio.nombre}</h1>
          <p>{esMayorista ? 'Mayorista' : 'Minorista'} · {pais.nombre} ({pais.moneda_simbolo}) · Margen general {pct(negocio.margen_general_pct)}</p>
        </div>
        <button className="btn" onClick={props.alSalir}>Salir</button>
      </header>

      {mensaje && <div className={mensaje.ok ? 'msg ok' : 'msg error'}>{mensaje.texto}</div>}

      <main className="rejilla">
        {/* ---------- Datos del artículo ---------- */}
        <section className="panel">
          <h2>{editandoId ? '1. Editando artículo' : '1. Tu artículo'}</h2>
          <Campo etiqueta="Nombre del artículo" valor={nombre} onChange={setNombre} texto placeholder="Ej: bombones, aceite, galletas..." />
          {sugerencias.length > 0 && (
            <div className="sugerencias">
              <small>Ya tienes artículos parecidos. Toca uno para abrirlo y consultar su precio:</small>
              {sugerencias.map((x) => (
                <button key={x.id} className="sugerencia" onClick={() => abrirArticulo(x)}>
                  <strong>{x.nombre}</strong> <span>{resumen(x)}</span>
                </button>
              ))}
            </div>
          )}
          <Campo etiqueta={(vendeUnidad ? 'Costo de la caja' : 'Costo de compra') + de} valor={costo} onChange={setCosto} sufijo={pais.moneda_simbolo} />

          <label className="campo">
            <span className="campo-etiqueta">Categoría (opcional)</span>
            <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
              <option value="">Sin categoría</option>
              {categorias.map((x) => (
                <option key={x.id} value={x.id}>{x.nombre}{x.margen_pct !== null ? ` · margen ${x.margen_pct} %` : ''}</option>
              ))}
            </select>
            <small>Una categoría puede tener su propio margen. Los artículos que no fijan uno propio lo heredan.</small>
          </label>
          <div className="campo-input" style={{ marginBottom: 12 }}>
            <input type="text" placeholder="Nueva categoría..." value={nuevaCategoria} onChange={(e) => setNuevaCategoria(e.target.value)} />
            <button className="btn" disabled={ocupado} onClick={crearCategoriaRapida}>Crear</button>
          </div>

          <h3>¿Cómo lo vendes?</h3>
          <label className="check">
            <input type="checkbox" checked={vendeCaja} onChange={(e) => alternarCaja(e.target.checked)} />
            Vendo por caja o bulto completo
          </label>
          <label className="check">
            <input type="checkbox" checked={vendeUnidad} onChange={(e) => alternarUnidad(e.target.checked)} />
            Vendo por unidad (desgloso la caja)
          </label>

          {vendeUnidad && (
            <>
              <Campo etiqueta="Unidades por caja" valor={unidades} onChange={setUnidades} ayuda="La caja se desglosa: cada unidad lleva su parte del costo." />
              <Campo etiqueta="Merma al desglosar (pérdida o daño)" valor={merma} onChange={setMerma} sufijo="%" />
            </>
          )}

          {vendeCaja && (
            <>
              <Margen
                etiqueta="Margen por caja" valor={margenCaja} onChange={setMargenCaja} pais={pais}
                heredado={{ valor: margenHeredado, fuente: fuenteHeredada, usar: heredaCaja, onUsar: (b) => { setHeredaCaja(b); if (!b) setMargenCaja(String(margenHeredado)); } }}
              />
              <Campo etiqueta="Precio manual por caja (opcional)" valor={precioCajaTxt} onChange={setPrecioCajaTxt} sufijo={pais.moneda_simbolo}
                ayuda="Si lo llenas, se usa este precio en lugar del calculado y el margen real sale de él." />
            </>
          )}
          {vendeUnidad && (
            <>
              <Margen
                etiqueta="Margen por unidad" valor={margenUnidad} onChange={setMargenUnidad} pais={pais}
                heredado={{ valor: margenHeredado, fuente: fuenteHeredada, usar: heredaUnidad, onUsar: (b) => { setHeredaUnidad(b); if (!b) setMargenUnidad(String(margenHeredado)); } }}
              />
              <Campo etiqueta="Precio manual por unidad (opcional)" valor={precioUnidadTxt} onChange={setPrecioUnidadTxt} sufijo={pais.moneda_simbolo}
                ayuda="Igual que arriba: tu precio manda y el margen real se calcula de él." />
            </>
          )}
          {vendeCaja && vendeUnidad && (
            <p className="nota">Lo habitual es ganar menos margen en la caja (mayoreo) y más en la unidad (detalle).</p>
          )}
          <p className="nota">Margen = ganancia sobre el precio de venta, no sobre la compra.</p>

          <div className="acciones">
            <button className="btn primario" disabled={ocupado} onClick={guardarArticulo}>
              {editandoId ? 'Guardar cambios' : 'Guardar artículo'}
            </button>
            {editandoId && <button className="btn" onClick={nuevoArticulo}>Nuevo artículo</button>}
          </div>

          <h3>Impuestos y precio (de todo tu negocio)</h3>
          <Campo etiqueta="Impuesto a las ventas" valor={impuesto} onChange={setImpuesto} sufijo="%" ayuda="Valor sugerido del país; puedes cambiarlo." />
          <Campo etiqueta="Otros impuestos sobre la venta" valor={otros} onChange={setOtros} sufijo="%" />
          <Campo etiqueta="Redondeo del precio" valor={redondeo} onChange={setRedondeo} sufijo={pais.moneda_simbolo} />
          <label className="check">
            <input type="checkbox" checked={incluye} onChange={(e) => setIncluye(e.target.checked)} />
            Mi precio de venta ya incluye el impuesto
          </label>
          <label className="campo">
            <span className="campo-etiqueta">¿Sobre qué se calcula el impuesto?</span>
            <select value={base} onChange={(e) => setBase(e.target.value as BaseImpuesto)}>
              <option value="neto">Sobre el precio sin impuesto</option>
              <option value="final">Sobre el precio final</option>
            </select>
            <small>Depende de cada país; confírmalo con un contador.</small>
          </label>
          <button className="btn" disabled={ocupado} onClick={guardarAjustes}>Guardar ajustes del negocio</button>
        </section>

        {/* ---------- Resultados ---------- */}
        <section className="panel">
          <h2>2. Resultados{de}</h2>
          {rCaja && <Bloque titulo="Por caja" r={rCaja} costoU={costoCaja} otrosPct={num(otros)} incluye={incluye} pais={pais} />}
          {rUnidad && <Bloque titulo="Por unidad" r={rUnidad} costoU={costoUnidad} otrosPct={num(otros)} incluye={incluye} pais={pais} />}

          {comparacion && (
            <div className="bloque">
              <h3>¿Caja entera o desglosada?</h3>
              {comparacion.alerta && <div className="aviso">{comparacion.alerta}</div>}
              <div className="tarjetas">
                <Tarjeta titulo="Ganancia vendiendo la caja entera" valor={m(comparacion.gananciaCajaEntera)} color={COLOR.costo} />
                <Tarjeta titulo="Ganancia vendiéndola por unidades" valor={m(comparacion.gananciaDesglosada)} color={COLOR.ganancia} nota={`${formatearNumero(comparacion.unidadesVendibles, pais, 1)} unidades vendibles`} />
                <Tarjeta
                  titulo="Diferencia"
                  valor={m(comparacion.diferencia)}
                  color={comparacion.diferencia >= 0 ? COLOR.ganancia : COLOR.impuesto}
                  nota={comparacion.diferencia >= 0 ? 'Desglosar deja más' : 'Vender la caja entera deja más'}
                />
              </div>
            </div>
          )}
        </section>

        {/* ---------- Mis artículos ---------- */}
        <section className="panel ancho">
          <h2>Mis artículos ({productos.length})</h2>
          {productos.length === 0 && <p className="nota">Aún no guardaste artículos. Llena el formulario y presiona "Guardar artículo".</p>}
          <div className="lista-art">
            {productos.map((p) => (
              <div className={p.id === editandoId ? 'art activo' : 'art'} key={p.id}>
                <div>
                  <strong>{p.nombre}</strong>
                  <small>Compra: {m(p.costo_compra)}{p.vende_por_unidad ? ` · ${p.unidades_por_caja} unidades por caja` : ''}</small>
                  <small>{resumen(p)}</small>
                </div>
                <div className="acciones">
                  <button className="btn" onClick={() => abrirArticulo(p)}>Abrir</button>
                  <button className="btn peligro" disabled={ocupado} onClick={() => quitarArticulo(p)}>Quitar</button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Gastos y equilibrio ---------- */}
        <section className="panel ancho">
          <h2>3. Gastos fijos y punto de equilibrio</h2>
          {productos.length > 0 && (
            <div className="segmento" style={{ width: 'fit-content', marginBottom: 14 }}>
              <button className={usaTodos ? 'activo' : ''} onClick={() => setModoEq('todos')}>Con todos mis artículos ({productos.length})</button>
              <button className={!usaTodos ? 'activo' : ''} onClick={() => setModoEq('uno')}>Solo con el artículo en pantalla</button>
            </div>
          )}
          {!usaTodos && vendeCaja && vendeUnidad && (
            <div className="segmento" style={{ width: 'fit-content', marginBottom: 14 }}>
              <button className={baseEq === 'caja' ? 'activo' : ''} onClick={() => setBaseEq('caja')}>Calcular con cajas</button>
              <button className={baseEq === 'unidad' ? 'activo' : ''} onClick={() => setBaseEq('unidad')}>Calcular con unidades</button>
            </div>
          )}
          <div className="dos-col">
            <div>
              {gastos.map((g) => (
                <div className="gasto" key={g.id}>
                  <input className="gasto-nombre" value={g.concepto}
                    onChange={(e) => setGastos(gastos.map((x) => x.id === g.id ? { ...x, concepto: e.target.value } : x))} />
                  <input className="gasto-monto" inputMode="decimal" value={g.monto}
                    onChange={(e) => setGastos(gastos.map((x) => x.id === g.id ? { ...x, monto: e.target.value } : x))} />
                  <button className="quitar" title="Quitar" onClick={() => setGastos(gastos.filter((x) => x.id !== g.id))}>×</button>
                </div>
              ))}
              <button className="agregar" onClick={() => setGastos([...gastos, { id: crypto.randomUUID(), concepto: 'Nuevo gasto', monto: '0' }])}>
                + Agregar gasto
              </button>
              <p className="total">Total de gastos fijos: <strong style={{ color: COLOR.impuesto }}>{m(totalGastos)}</strong></p>
              <Campo etiqueta="Ganancia mensual que quieres" valor={meta} onChange={setMeta} sufijo={pais.moneda_simbolo} />
              <div className="acciones">
                <button className="btn primario" disabled={ocupado} onClick={guardarGastosFijos}>Guardar gastos fijos</button>
                <button className="btn" disabled={ocupado} onClick={guardarAjustes}>Guardar meta</button>
              </div>
            </div>

            {usaTodos ? (
              <div>
                {mezcla.advertencia && <div className="aviso">{mezcla.advertencia}</div>}
                {mezcla.ventasEquilibrio !== null && (
                  <div className="tarjetas">
                    <Tarjeta titulo="Margen promedio ponderado" valor={pct(mezcla.margenPonderadoPct)} color={COLOR.ganancia} nota="Según tu mezcla de ventas" />
                    <Tarjeta titulo="Para quedar en cero, vende" valor={m(mezcla.ventasEquilibrio)} color={COLOR.otros} nota="al mes, sin impuesto" />
                    <Tarjeta titulo="Para tu meta, vende" valor={m(mezcla.ventasParaMeta ?? 0)} color={COLOR.ganancia} nota="al mes, sin impuesto" />
                  </div>
                )}
                <p className="nota">Lo que vendes por encima del equilibrio no es ganancia pura: cada boliviano vendido deja en promedio el {pct(mezcla.margenPonderadoPct)}.</p>
              </div>
            ) : (
              <div>
                {eq?.advertencia && <div className="aviso">{eq.advertencia}</div>}
                {eq && eq.ventasEquilibrio !== null && (
                  <div className="tarjetas">
                    <Tarjeta titulo="Para quedar en cero, vende" valor={m(eq.ventasEquilibrio)} color={COLOR.otros} nota={`≈ ${formatearNumero(eq.unidadesEquilibrio ?? 0, pais, 0)} ${etiquetaEq}`} />
                    <Tarjeta titulo="Para tu meta, vende" valor={m(eq.ventasParaMeta ?? 0)} color={COLOR.ganancia} nota={`≈ ${formatearNumero(eq.unidadesParaMeta ?? 0, pais, 0)} ${etiquetaEq}`} />
                  </div>
                )}
                {rEq && okEq && (
                  <p className="nota">Lo que vendes por encima del equilibrio no es ganancia pura: cada venta deja solo el {pct(rEq.margenRealPct)} de margen.</p>
                )}
              </div>
            )}
          </div>

          {usaTodos && (
            <>
              <h3>Tu mezcla de ventas</h3>
              <p className="nota">
                Escribe qué porcentaje de tus ventas (en dinero) representa cada artículo. Si no escribes ninguno, se reparten por igual;
                si escribes solo algunos, los vacíos cuentan 0 %. Si no suman 100 %, la app los ajusta proporcionalmente.
                Más adelante este dato saldrá solo de tus ventas reales.
              </p>
              <div className="tabla-scroll">
                <table className="tabla-inv">
                  <thead>
                    <tr><th>Artículo</th><th>Vendido por</th><th>Precio sin impuesto</th><th>Margen real</th><th>% de tus ventas</th><th>Para el equilibrio, vende</th></tr>
                  </thead>
                  <tbody>
                    {mezcla.filas.map((f) => {
                      const prod = productos.find((x) => x.id === f.id);
                      const ambas = prod ? prod.vende_caja && prod.vende_por_unidad : false;
                      return (
                        <tr key={f.id}>
                          <td><strong>{f.nombre}</strong></td>
                          <td>
                            {ambas ? (
                              <select value={f.etiqueta} onChange={(e) => setPresEq({ ...presEq, [f.id]: e.target.value as 'caja' | 'unidad' })}>
                                <option value="caja">Caja</option>
                                <option value="unidad">Unidad</option>
                              </select>
                            ) : (f.etiqueta === 'caja' ? 'Caja' : 'Unidad')}
                          </td>
                          <td>{m(f.precioNeto)}</td>
                          <td>{pct(f.margenRealPct)}</td>
                          <td>
                            <span className="campo-input">
                              <input className="input-peso" inputMode="decimal" value={pesos[f.id] ?? ''} placeholder={pct(f.parte * 100)}
                                onChange={(e) => setPesos({ ...pesos, [f.id]: e.target.value })} />
                              <em>%</em>
                            </span>
                          </td>
                          <td>
                            {f.ventasEquilibrio === null || f.unidadesEquilibrio === null ? '—'
                              : `${formatearNumero(f.unidadesEquilibrio, pais, 0)} ${f.etiqueta === 'caja' ? 'cajas' : 'unidades'} (${m(f.ventasEquilibrio)})`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className={sumaPesos === 0 || Math.abs(sumaPesos - 100) < 0.01 ? 'nota' : 'nota suma-mal'}>
                Suma de porcentajes: {formatearNumero(sumaPesos, pais, 1)} %
                {sumaPesos > 0 && Math.abs(sumaPesos - 100) >= 0.01 ? ' (la app los ajusta para que sumen 100 %)' : ''}
              </p>
              <div className="acciones">
                <button className="btn" onClick={repartirIgual}>Repartir por igual</button>
                <button className="btn primario" disabled={ocupado} onClick={guardarMezcla}>Guardar mezcla de ventas</button>
              </div>
              {productos.length > mezcla.filas.length && (
                <p className="nota">{productos.length - mezcla.filas.length} artículo(s) no entran porque no tienen un precio válido. Ábrelos y revisa su costo y margen.</p>
              )}
            </>
          )}

          {usaTodos && lineaMezcla.length > 0 && (
            <>
              <h3>Ganancia o pérdida según lo que vendes al mes</h3>
              <div className="grafico" style={{ height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={lineaMezcla} margin={{ left: 8, right: 16, top: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" dataKey="ventas" domain={[0, 'dataMax']} tickFormatter={(v) => formatearNumero(Number(v), pais, 0)}
                      label={{ value: 'Ventas del mes (sin impuesto)', position: 'insideBottom', offset: -2 }} />
                    <YAxis tickFormatter={(v) => formatearNumero(Number(v), pais, 0)} />
                    <Tooltip formatter={(v) => m(Number(v))} labelFormatter={(l) => `Ventas: ${m(Number(l))}`} />
                    <ReferenceLine y={0} stroke={COLOR.impuesto} strokeDasharray="4 4" label="Cero" />
                    {mezcla.ventasEquilibrio !== null && <ReferenceLine x={Math.round(mezcla.ventasEquilibrio)} stroke={COLOR.otros} strokeDasharray="4 4" />}
                    <Line type="monotone" dataKey="ganancia" name="Ganancia" stroke={COLOR.ganancia} strokeWidth={3} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="nota">Debajo de la línea roja pierdes; encima, ganas. La línea naranja marca tu punto de equilibrio.</p>
            </>
          )}

          {!usaTodos && lineaEq.length > 0 && rEq && (
            <>
              <h3>Ganancia o pérdida según las {etiquetaEq} vendidas al mes</h3>
              <div className="grafico" style={{ height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={lineaEq} margin={{ left: 8, right: 16, top: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="unidades" label={{ value: `${etiquetaEq[0].toUpperCase()}${etiquetaEq.slice(1)} vendidas`, position: 'insideBottom', offset: -2 }} />
                    <YAxis tickFormatter={(v) => formatearNumero(Number(v), pais, 0)} />
                    <Tooltip formatter={(v) => m(Number(v))} labelFormatter={(l) => `${l} ${etiquetaEq}`} />
                    <ReferenceLine y={0} stroke={COLOR.impuesto} strokeDasharray="4 4" label="Cero" />
                    <ReferenceLine x={Math.round(unidadesEq)} stroke={COLOR.otros} strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="ganancia" name="Ganancia" stroke={COLOR.ganancia} strokeWidth={3} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="nota">Debajo de la línea roja pierdes; encima, ganas.</p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
