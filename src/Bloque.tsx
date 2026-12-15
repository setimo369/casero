// =====================================================================
// Bloque.tsx - Resultados de una presentación (caja o unidad) con su gráfico de colores
// Está aparte de ui.tsx porque usa la librería de gráficos, que es la parte más pesada.
// =====================================================================
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { ResultadoPrecio } from './lib/calculos';
import { formatearMoneda, formatearNumero, formatearPorcentaje, type ParametrosPais } from './lib/formato';
import { COLOR } from './lib/util';
import { Tarjeta } from './ui';

/** Resultados de una presentación (caja o unidad). */
export function Bloque(props: {
  titulo: string; r: ResultadoPrecio; costoU: number; otrosPct: number; incluye: boolean; pais: ParametrosPais;
}) {
  const { r, pais } = props;
  const m = (v: number) => formatearMoneda(v, pais);
  const pct = (v: number) => formatearPorcentaje(v, pais, 1);
  const ok = Number.isFinite(r.precioNeto);
  const otrosMonto = ok ? r.precioNeto * (props.otrosPct / 100) : 0;
  const composicion = ok
    ? [{
        nombre: 'Precio',
        Costo: Number(props.costoU.toFixed(4)),
        'Otros impuestos': Number(otrosMonto.toFixed(4)),
        Ganancia: Number(Math.max(r.gananciaUnitaria, 0).toFixed(4)),
        Impuesto: Number(r.impuestoEnPrecio.toFixed(4)),
      }]
    : [];

  return (
    <div className="bloque">
      <h3>{props.titulo} {r.manual && <span className="pastilla poco">Precio manual</span>}</h3>
      {r.advertencia && <div className="aviso">{r.advertencia}</div>}
      {ok && (
        <>
          <div className="tarjetas">
            <Tarjeta titulo="Costo" valor={m(props.costoU)} color={COLOR.costo} />
            <Tarjeta titulo="Precio sin impuesto" valor={m(r.precioNeto)} nota={!props.incluye ? 'Es el que cobras' : undefined} />
            <Tarjeta titulo="Precio con impuesto" valor={m(r.precioConImpuesto)} nota={props.incluye ? 'Es el que cobras' : undefined} />
            <Tarjeta titulo="Ganancia" valor={m(r.gananciaUnitaria)} color={r.gananciaUnitaria >= 0 ? COLOR.ganancia : COLOR.impuesto} />
            <Tarjeta titulo="Margen real" valor={pct(r.margenRealPct)} color={COLOR.ganancia} nota="Tras redondear el precio" />
            <Tarjeta titulo="Markup real" valor={pct(r.markupRealPct)} />
          </div>
          <div className="grafico" style={{ height: 130 }}>
            <ResponsiveContainer>
              <BarChart layout="vertical" data={composicion} margin={{ left: 0, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => formatearNumero(Number(v), pais)} />
                <YAxis type="category" dataKey="nombre" hide />
                <Tooltip formatter={(v) => m(Number(v))} />
                <Legend />
                <Bar dataKey="Costo" stackId="a" fill={COLOR.costo} />
                <Bar dataKey="Otros impuestos" stackId="a" fill={COLOR.otros} />
                <Bar dataKey="Ganancia" stackId="a" fill={COLOR.ganancia} />
                <Bar dataKey="Impuesto" stackId="a" fill={COLOR.impuesto} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}
