// =====================================================================
// ImportarExcel.tsx - Carga masiva de artículos desde Excel (.xlsx) o CSV
//   1) Descargas la plantilla  2) La llenas  3) La subes
//   4) Ves una vista previa con los errores marcados  5) Importas
// Solo se importan las filas sin errores. Si el nombre ya existe, se actualiza.
// =====================================================================
import { useEffect, useState, type ChangeEvent } from 'react';
import {
  actualizarProducto, cargarProductos, insertarProductos, registrarMovimientos,
  type Negocio, type PaisDB, type ProductoNuevo,
} from './lib/datos';
import { formatearMoneda } from './lib/formato';
import {
  leerCSV, leerPlanilla, normalizar, plantillaCSV, stockInicialBase,
  type Celda, type FilaImportada, type ResultadoLectura,
} from './lib/importar';
import { factorBase } from './lib/stock';
import { COLOR } from './lib/util';
import { Tarjeta } from './ui';

export default function ImportarExcel(props: {
  negocio: Negocio; pais: PaisDB; alSalir: () => void;
}) {
  const { negocio, pais } = props;
  const [existentes, setExistentes] = useState<Map<string, string> | null>(null);
  const [version, setVersion] = useState(0);
  const [archivo, setArchivo] = useState('');
  const [lectura, setLectura] = useState<ResultadoLectura | null>(null);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let activo = true;
    cargarProductos(negocio.id)
      .then((p) => {
        if (activo) setExistentes(new Map(p.map((x) => [normalizar(x.nombre), x.id])));
      })
      .catch((e) => {
        if (activo) setMensaje({ ok: false, texto: e instanceof Error ? e.message : 'No se pudieron cargar tus artículos.' });
      });
    return () => { activo = false; };
  }, [negocio.id, version]);

  const m = (v: number) => formatearMoneda(v, pais);

  const descargarPlantilla = () => {
    const blob = new Blob([plantillaCSV()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_articulos.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  async function alElegirArchivo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ''; // permite volver a elegir el mismo archivo
    if (!f || !existentes) return;
    setMensaje(null);
    setLectura(null);
    setArchivo(f.name);
    try {
      const nombre = f.name.toLowerCase();
      let datos: Celda[][];
      if (nombre.endsWith('.xlsx')) {
        const { readSheet } = await import('read-excel-file/browser'); // se descarga solo cuando hace falta
        datos = (await readSheet(f)) as unknown as Celda[][];
      } else if (nombre.endsWith('.csv') || nombre.endsWith('.txt')) {
        datos = leerCSV(await f.text());
      } else {
        throw new Error('Usa un archivo .xlsx o .csv. Si tu archivo es .xls, ábrelo en Excel y guárdalo como .xlsx.');
      }
      const r = leerPlanilla(datos, {
        tipoNegocio: negocio.tipo, existentes,
      });
      if (r.columnasFaltantes.length > 0) {
        throw new Error(`Faltan columnas obligatorias: ${r.columnasFaltantes.join(', ')}. Descarga la plantilla para ver el formato.`);
      }
      if (r.filas.length === 0) throw new Error('No encontré artículos en el archivo.');
      setLectura(r);
    } catch (err) {
      setMensaje({ ok: false, texto: err instanceof Error ? err.message : 'No se pudo leer el archivo.' });
    }
  }

  const filas = lectura?.filas ?? [];
  const buenas = filas.filter((f) => f.errores.length === 0);
  const nuevas = buenas.filter((f) => !f.existenteId);
  const actualizan = buenas.filter((f) => f.existenteId);
  const conError = filas.length - buenas.length;

  const aProducto = (f: FilaImportada): ProductoNuevo => ({
    negocio_id: negocio.id,
    nombre: f.nombre,
    costo_compra: f.costo_compra,
    unidades_por_caja: f.unidades_por_caja,
    merma_pct: f.merma_pct,
    vende_caja: f.vende_caja,
    vende_por_unidad: f.vende_por_unidad,
    margen_pct: f.margen_pct,
    margen_unidad_pct: f.margen_unidad_pct,
  });

  // En artículos que ya existen, solo se cambia lo que vino escrito en la planilla.
  const cambiosDe = (f: FilaImportada): Partial<ProductoNuevo> => ({
    nombre: f.nombre,
    costo_compra: f.costo_compra,
    ...(f.indicados.unidades ? { unidades_por_caja: f.unidades_por_caja } : {}),
    ...(f.indicados.merma ? { merma_pct: f.merma_pct } : {}),
    ...(f.indicados.formaVenta ? { vende_caja: f.vende_caja, vende_por_unidad: f.vende_por_unidad } : {}),
    ...(f.margen_pct !== null ? { margen_pct: f.margen_pct } : {}),
    ...(f.margen_unidad_pct !== null ? { margen_unidad_pct: f.margen_unidad_pct } : {}),
  });

  async function importar() {
    setOcupado(true);
    setMensaje(null);
    let etapa = 'crear los artículos nuevos';
    try {
      const creadas = nuevas.length > 0 ? await insertarProductos(nuevas.map(aProducto)) : [];

      etapa = 'registrar el stock inicial (los artículos nuevos sí se crearon; suma el stock desde Inventario)';
      const idPorNombre = new Map(creadas.map((p) => [normalizar(p.nombre), p.id]));
      const movs = nuevas.flatMap((f) => {
        const id = idPorNombre.get(normalizar(f.nombre));
        const base = stockInicialBase(f);
        if (!id || base <= 0) return [];
        return [{
          negocio_id: negocio.id,
          producto_id: id,
          tipo: 'entrada' as const,
          cantidad_base: base,
          costo_unitario_base: f.costo_compra / factorBase(f.vende_por_unidad, f.unidades_por_caja),
          nota: 'Stock inicial (importación)',
        }];
      });
      if (movs.length > 0) await registrarMovimientos(movs);

      etapa = 'actualizar los artículos que ya existían';
      for (const f of actualizan) {
        if (f.existenteId) await actualizarProducto(f.existenteId, cambiosDe(f));
      }

      setMensaje({
        ok: true,
        texto: `Listo: ${nuevas.length} artículos nuevos${movs.length ? ` (${movs.length} con stock inicial)` : ''} y ${actualizan.length} actualizados.${conError ? ` Se omitieron ${conError} filas con errores.` : ''}`,
      });
      setLectura(null);
      setArchivo('');
      setVersion((v) => v + 1);
    } catch (err) {
      setMensaje({ ok: false, texto: `No se pudo ${etapa}: ${err instanceof Error ? err.message : 'error desconocido'}` });
      setVersion((v) => v + 1);
    } finally {
      setOcupado(false);
    }
  }

  const margenTexto = (v: number | null) => (v === null ? 'heredado' : `${v}%`);
  const textoVenta = (f: FilaImportada) =>
    f.vende_caja && f.vende_por_unidad ? `Caja y unidad (${f.unidades_por_caja} unid.)`
      : f.vende_caja ? 'Caja' : `Unidad (${f.unidades_por_caja} por caja)`;
  const textoMargen = (f: FilaImportada) =>
    f.vende_caja && f.vende_por_unidad ? `${margenTexto(f.margen_pct)} / ${margenTexto(f.margen_unidad_pct)}`
      : f.vende_caja ? margenTexto(f.margen_pct) : margenTexto(f.margen_unidad_pct);

  return (
    <div className="app">
      <header className="cabecera">
        <div>
          <h1>Importar desde Excel</h1>
          <p>Carga muchos artículos de una vez. {negocio.nombre} · {pais.moneda_simbolo}</p>
        </div>
        <button className="btn" onClick={props.alSalir}>Salir</button>
      </header>

      {mensaje && <div className={mensaje.ok ? 'msg ok' : 'msg error'}>{mensaje.texto}</div>}

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2>Cómo funciona</h2>
        <ol className="pasos">
          <li><strong>Descarga la plantilla</strong> y ábrela en Excel. Trae dos ejemplos que puedes borrar.</li>
          <li><strong>Llénala</strong> con tus artículos, uno por fila. Solo son obligatorios el <em>Nombre</em> y el <em>Costo de compra</em> (de la caja o bulto).</li>
          <li><strong>Súbela aquí</strong> (.xlsx o .csv). Verás una vista previa con los errores marcados antes de guardar nada.</li>
        </ol>
        <ul className="nota">
          <li>"Vende por caja" y "Vende por unidad": escribe SI o NO. Si los dejas vacíos se usa tu tipo de negocio.</li>
          <li>Los márgenes vacíos quedan "heredados": usan el de la categoría del artículo o tu margen general ({negocio.margen_general_pct}%).</li>
          <li>"Stock inicial" va en <strong>cajas</strong>. Solo se usa en artículos nuevos.</li>
          <li>Si el nombre ya existe, se actualizan sus datos en vez de duplicarlo.</li>
        </ul>
        <div className="acciones">
          <button className="btn" onClick={descargarPlantilla}>Descargar plantilla</button>
          <label className={existentes ? 'btn primario archivo' : 'btn archivo desactivado'}>
            Elegir archivo...
            <input type="file" accept=".xlsx,.csv,.txt" disabled={!existentes || ocupado} onChange={alElegirArchivo} />
          </label>
          {archivo && <span className="nota" style={{ alignSelf: 'center' }}>{archivo}</span>}
        </div>
      </section>

      {lectura && (
        <section className="panel">
          <h2>Vista previa</h2>
          <div className="tarjetas" style={{ marginBottom: 14 }}>
            <Tarjeta titulo="Filas leídas" valor={String(filas.length)} />
            <Tarjeta titulo="Artículos nuevos" valor={String(nuevas.length)} color={COLOR.ganancia} />
            <Tarjeta titulo="Se actualizarán" valor={String(actualizan.length)} color={COLOR.otros} />
            <Tarjeta titulo="Con errores (se omiten)" valor={String(conError)} color={conError ? COLOR.impuesto : undefined} />
          </div>
          {lectura.columnasIgnoradas.length > 0 && (
            <p className="nota">Columnas que no reconocí y se ignoran: {lectura.columnasIgnoradas.join(', ')}.</p>
          )}

          <div className="tabla-scroll alto">
            <table className="tabla-inv">
              <thead>
                <tr><th>Fila</th><th>Estado</th><th>Artículo</th><th>Costo</th><th>Venta</th><th>Margen</th><th>Stock inicial</th><th>Observaciones</th></tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  const estado = f.errores.length > 0 ? 'error' : f.existenteId ? 'actualiza' : 'nuevo';
                  return (
                    <tr key={f.fila}>
                      <td>{f.fila}</td>
                      <td><span className={`estado ${estado}`}>{estado === 'error' ? 'Error' : estado === 'actualiza' ? 'Actualiza' : 'Nuevo'}</span></td>
                      <td>{f.nombre || '—'}</td>
                      <td>{m(f.costo_compra)}</td>
                      <td>{textoVenta(f)}</td>
                      <td>{textoMargen(f)}</td>
                      <td>{f.stock_cajas === null ? '—' : `${f.stock_cajas} ${f.stock_cajas === 1 ? 'caja' : 'cajas'}`}</td>
                      <td>
                        {f.errores.map((t, i) => <div key={`e${i}`} className="obs error">{t}</div>)}
                        {f.avisos.map((t, i) => <div key={`a${i}`} className="obs aviso-txt">{t}</div>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="acciones">
            <button className="btn primario" disabled={ocupado || buenas.length === 0} onClick={importar}>
              {ocupado ? 'Importando...' : `Importar ${buenas.length} artículos`}
            </button>
            <button className="btn" disabled={ocupado} onClick={() => { setLectura(null); setArchivo(''); }}>Cancelar</button>
          </div>
          {conError > 0 && <p className="nota">Corrige las filas con error en tu archivo y vuelve a subirlo, o importa ahora las que están bien.</p>}
        </section>
      )}
    </div>
  );
}
