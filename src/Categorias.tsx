// =====================================================================
// Categorias.tsx - Categorías de artículos con margen propio
// Un artículo sin margen propio hereda el de su categoría; si la categoría
// no tiene margen, usa el general del negocio.
// =====================================================================
import { useState } from 'react';
import {
  actualizarCategoria, asignarCategoria, crearCategoria, eliminarCategoria,
  type CategoriaDB, type Negocio, type ProductoDB,
} from './lib/datos';
import { num } from './lib/util';

interface Edicion { nombre: string; margen: string }

export default function Categorias(props: {
  negocio: Negocio;
  categorias: CategoriaDB[];
  productos: ProductoDB[];
  seleccion: Set<string>;
  ocupado: boolean;
  ejecutar: (accion: () => Promise<string>) => Promise<void>;
  alCambiar: () => void;
}) {
  const { negocio, categorias, productos, seleccion, ocupado, ejecutar, alCambiar } = props;
  const [ediciones, setEdiciones] = useState<Record<string, Edicion>>({});
  const [nombreNueva, setNombreNueva] = useState('');
  const [margenNueva, setMargenNueva] = useState('');
  const [destino, setDestino] = useState('');

  const valor = (c: CategoriaDB): Edicion =>
    ediciones[c.id] ?? { nombre: c.nombre, margen: c.margen_pct === null ? '' : String(c.margen_pct) };
  const cambiar = (c: CategoriaDB, parte: Partial<Edicion>) =>
    setEdiciones({ ...ediciones, [c.id]: { ...valor(c), ...parte } });

  const leerMargen = (txt: string): number | null => {
    if (txt.trim() === '') return null;
    const v = num(txt);
    if (v < 0 || v > 95) throw new Error('El margen debe estar entre 0 y 95 %.');
    return v;
  };

  const crear = () => ejecutar(async () => {
    if (!nombreNueva.trim()) throw new Error('Escribe el nombre de la categoría.');
    await crearCategoria(negocio.id, nombreNueva.trim(), leerMargen(margenNueva));
    setNombreNueva('');
    setMargenNueva('');
    alCambiar();
    return 'Categoría creada.';
  });

  const guardar = (c: CategoriaDB) => ejecutar(async () => {
    const v = valor(c);
    if (!v.nombre.trim()) throw new Error('La categoría necesita un nombre.');
    await actualizarCategoria(c.id, { nombre: v.nombre.trim(), margen_pct: leerMargen(v.margen) });
    const resto = { ...ediciones };
    delete resto[c.id];
    setEdiciones(resto);
    alCambiar();
    return `Categoría "${v.nombre.trim()}" guardada. Los precios de los artículos que la heredan ya cambiaron.`;
  });

  const quitar = (c: CategoriaDB) => ejecutar(async () => {
    if (!window.confirm(`¿Eliminar la categoría "${c.nombre}"? Sus artículos quedarán sin categoría y usarán el margen general.`)) {
      return 'No se eliminó nada.';
    }
    await eliminarCategoria(c.id);
    alCambiar();
    return `Categoría "${c.nombre}" eliminada.`;
  });

  const asignar = () => ejecutar(async () => {
    if (seleccion.size === 0) throw new Error('Primero elige artículos en la sección 1.');
    await asignarCategoria([...seleccion], destino || null);
    alCambiar();
    return `${seleccion.size} artículo(s) ${destino ? 'asignados a la categoría' : 'quedaron sin categoría'}.`;
  });

  return (
    <section className="panel ancho">
      <h2>Categorías</h2>
      <p className="nota">
        El margen de una categoría lo heredan los artículos que no tienen uno propio. Si la dejas sin margen, usan el general del negocio ({negocio.margen_general_pct} %).
        Cambiarlo cambia de una vez los precios de esos artículos.
      </p>

      {categorias.length === 0 && <p className="nota">Aún no tienes categorías. Crea la primera aquí abajo.</p>}
      <div className="tabla-scroll">
        <table className="tabla-inv">
          <thead><tr><th>Categoría</th><th>Margen</th><th>Artículos</th><th></th></tr></thead>
          <tbody>
            {categorias.map((c) => {
              const v = valor(c);
              const n = productos.filter((p) => p.categoria_id === c.id).length;
              return (
                <tr key={c.id}>
                  <td><input className="input-texto" value={v.nombre} onChange={(e) => cambiar(c, { nombre: e.target.value })} /></td>
                  <td>
                    <span className="campo-input">
                      <input className="input-peso" inputMode="decimal" placeholder="general" value={v.margen} onChange={(e) => cambiar(c, { margen: e.target.value })} />
                      <em>%</em>
                    </span>
                  </td>
                  <td>{n}</td>
                  <td>
                    <div className="acciones" style={{ margin: 0 }}>
                      <button className="btn" disabled={ocupado} onClick={() => guardar(c)}>Guardar</button>
                      <button className="btn peligro" disabled={ocupado} onClick={() => quitar(c)}>Eliminar</button>
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr>
              <td><input className="input-texto" placeholder="Nueva categoría..." value={nombreNueva} onChange={(e) => setNombreNueva(e.target.value)} /></td>
              <td>
                <span className="campo-input">
                  <input className="input-peso" inputMode="decimal" placeholder="general" value={margenNueva} onChange={(e) => setMargenNueva(e.target.value)} />
                  <em>%</em>
                </span>
              </td>
              <td></td>
              <td><button className="btn primario" disabled={ocupado} onClick={crear}>Crear</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Asignar artículos a una categoría</h3>
      <p className="nota">Elige artículos en la sección 1 y luego la categoría de destino.</p>
      <div className="acciones">
        <select value={destino} onChange={(e) => setDestino(e.target.value)} style={{ maxWidth: 260 }}>
          <option value="">Sin categoría</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <button className="btn primario" disabled={ocupado || seleccion.size === 0} onClick={asignar}>
          Asignar {seleccion.size} artículo(s) elegido(s)
        </button>
      </div>
    </section>
  );
}
