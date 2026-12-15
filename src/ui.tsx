// =====================================================================
// ui.tsx - Piezas visuales reutilizables (campos, tarjetas, margen). Sin gráficos: es liviano.
// =====================================================================
import { margenAMarkup } from './lib/calculos';
import { formatearPorcentaje, type ParametrosPais } from './lib/formato';
import { num } from './lib/util';

export function Campo(props: {
  etiqueta: string; valor: string; onChange: (v: string) => void; sufijo?: string; ayuda?: string;
  texto?: boolean; placeholder?: string;
}) {
  return (
    <label className="campo">
      <span className="campo-etiqueta">{props.etiqueta}</span>
      <span className="campo-input">
        <input type="text" inputMode={props.texto ? 'text' : 'decimal'} placeholder={props.placeholder} value={props.valor} onChange={(e) => props.onChange(e.target.value)} />
        {props.sufijo && <em>{props.sufijo}</em>}
      </span>
      {props.ayuda && <small>{props.ayuda}</small>}
    </label>
  );
}

export function Tarjeta(props: { titulo: string; valor: string; color?: string; nota?: string }) {
  return (
    <div className="tarjeta" style={props.color ? { borderTopColor: props.color } : undefined}>
      <span className="tarjeta-titulo">{props.titulo}</span>
      <strong className="tarjeta-valor" style={props.color ? { color: props.color } : undefined}>{props.valor}</strong>
      {props.nota && <small>{props.nota}</small>}
    </div>
  );
}

/** Margen con barra deslizante + campo editable + equivalencia en markup. Puede heredar el de la categoría o el general. */
export function Margen(props: {
  etiqueta: string; valor: string; onChange: (v: string) => void; pais: ParametrosPais;
  heredado?: { valor: number; fuente: string; usar: boolean; onUsar: (usar: boolean) => void };
}) {
  const h = props.heredado;
  const casilla = h && (
    <label className="check">
      <input type="checkbox" checked={h.usar} onChange={(e) => h.onUsar(e.target.checked)} />
      Usar el margen {h.fuente} ({formatearPorcentaje(h.valor, props.pais, 1)})
    </label>
  );
  if (h && h.usar) {
    return <div className="margen"><span className="campo-etiqueta">{props.etiqueta}</span>{casilla}</div>;
  }
  const v = num(props.valor);
  const mk = margenAMarkup(v);
  return (
    <div className="margen">
      {casilla}
      <label className="campo">
        <span className="campo-etiqueta">{props.etiqueta}: {formatearPorcentaje(v, props.pais, 1)}</span>
        <input type="range" min="0" max="90" step="1" value={Math.min(v, 90)} onChange={(e) => props.onChange(e.target.value)} />
      </label>
      <Campo etiqueta="Margen (editable)" valor={props.valor} onChange={props.onChange} sufijo="%" />
      <p className="equivalencia">
        Equivale a un markup de {Number.isFinite(mk) ? formatearPorcentaje(mk, props.pais, 1) : '—'} sobre el costo.
      </p>
    </div>
  );
}
