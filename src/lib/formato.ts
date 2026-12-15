// =====================================================================
// formato.ts - Formato de montos y porcentajes según el país
// Usa los datos de la tabla "paises" (símbolo, decimales, separadores).
// =====================================================================

export interface ParametrosPais {
  moneda_simbolo: string;
  decimales: number;
  separador_miles: string;
  separador_decimal: string;
}

export function formatearNumero(valor: number, p: ParametrosPais, decimales = p.decimales): string {
  if (!isFinite(valor)) return '—';
  const negativo = valor < 0;
  const [entera, decimal] = Math.abs(valor).toFixed(decimales).split('.');
  const conMiles = entera.replace(/\B(?=(\d{3})+(?!\d))/g, p.separador_miles);
  const texto = decimal ? `${conMiles}${p.separador_decimal}${decimal}` : conMiles;
  return negativo ? `-${texto}` : texto;
}

export function formatearMoneda(valor: number, p: ParametrosPais): string {
  if (!isFinite(valor)) return '—';
  const negativo = valor < 0;
  const texto = `${p.moneda_simbolo} ${formatearNumero(Math.abs(valor), p)}`;
  return negativo ? `-${texto}` : texto;
}

export function formatearPorcentaje(valorPct: number, p: ParametrosPais, decimales = 1): string {
  if (!isFinite(valorPct)) return '—';
  return `${formatearNumero(valorPct, p, decimales)} %`;
}
