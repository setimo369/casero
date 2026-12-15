// =====================================================================
// importar.ts - Lectura y validación de la planilla de artículos (Excel o CSV)
// Funciones puras: reciben las filas de la planilla y devuelven filas
// validadas, con sus errores y avisos. No tocan Supabase ni la pantalla.
// =====================================================================

export type Celda = string | number | boolean | Date | null | undefined;

export type CampoImport =
  | 'nombre' | 'costo' | 'unidades' | 'vendeCaja' | 'vendeUnidad'
  | 'margenCaja' | 'margenUnidad' | 'merma' | 'stock';

export const ENCABEZADOS_PLANTILLA = [
  'Nombre', 'Costo de compra', 'Unidades por caja', 'Vende por caja', 'Vende por unidad',
  'Margen caja %', 'Margen unidad %', 'Merma %', 'Stock inicial (cajas)',
];

const ALIAS: Record<CampoImport, string[]> = {
  nombre: ['nombre', 'articulo', 'producto', 'nombredelarticulo', 'descripcion'],
  costo: ['costo', 'costodecompra', 'costodelacaja', 'preciodecompra', 'costocaja', 'costobulto'],
  unidades: ['unidades', 'unidadesporcaja', 'unidadescaja', 'undporcaja'],
  vendeCaja: ['vendeporcaja', 'vendecaja', 'caja'],
  vendeUnidad: ['vendeporunidad', 'vendeunidad', 'unidad'],
  margenCaja: ['margencaja', 'margenporcaja', 'margen'],
  margenUnidad: ['margenunidad', 'margenporunidad'],
  merma: ['merma'],
  stock: ['stockinicial', 'stockinicialcajas', 'stock', 'cantidad', 'existencias'],
};

export const MAX_FILAS = 1000;

/** "Margen caja %" -> "margencaja" (sin tildes, espacios ni símbolos). */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

// ---------------------------------------------------------------------
// CSV: detecta el separador (; , o tabulación) y respeta las comillas
// ---------------------------------------------------------------------
export function leerCSV(texto: string): string[][] {
  const limpio = texto.replace(/^\uFEFF/, '');
  const primera = limpio.split(/\r?\n/, 1)[0] ?? '';
  const candidatos = [';', ',', '\t'];
  const sep = candidatos.reduce((mejor, c) =>
    primera.split(c).length > primera.split(mejor).length ? c : mejor, ';');

  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;

  for (let i = 0; i < limpio.length; i++) {
    const ch = limpio[i];
    if (comillas) {
      if (ch === '"' && limpio[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') {
      comillas = true;
    } else if (ch === sep) {
      fila.push(campo); campo = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && limpio[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      filas.push(fila); fila = [];
    } else {
      campo += ch;
    }
  }
  if (campo !== '' || fila.length > 0) { fila.push(campo); filas.push(fila); }
  return filas.filter((f) => f.some((c) => c.trim() !== ''));
}

// ---------------------------------------------------------------------
// Conversión de valores
// ---------------------------------------------------------------------
/** Acepta 12,5 · 12.5 · 1.234,56 · 1,234.56 · "Bs 120". Devuelve null si está vacío y NaN si no es número. */
export function leerNumero(v: Celda): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'boolean' || v instanceof Date) return NaN;
  let t = v.trim().replace(/%/g, '').replace(/[^\d.,\-]/g, '');
  if (t === '') return v.trim() === '' ? null : NaN;
  const punto = t.lastIndexOf('.');
  const coma = t.lastIndexOf(',');
  if (punto >= 0 && coma >= 0) {
    // el último separador es el decimal
    t = punto > coma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  } else if (coma >= 0) {
    t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if (punto >= 0) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/** SI / NO / X / 1 / 0 / verdadero... Devuelve null si está vacío y undefined si no se entiende. */
export function leerSiNo(v: Celda): boolean | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : undefined;
  if (v instanceof Date) return undefined;
  const t = normalizar(v);
  if (t === '') return null;
  if (['si', 's', 'x', '1', 'true', 'yes', 'y', 'verdadero'].includes(t)) return true;
  if (['no', 'n', '0', 'false', 'falso'].includes(t)) return false;
  return undefined;
}

const texto = (v: Celda): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return '';
  return String(v).trim();
};

// ---------------------------------------------------------------------
// Validación fila por fila
// ---------------------------------------------------------------------
export interface FilaImportada {
  fila: number;                 // número de fila en la planilla (la 1 es el encabezado)
  nombre: string;
  costo_compra: number;
  unidades_por_caja: number;
  merma_pct: number;
  vende_caja: boolean;
  vende_por_unidad: boolean;
  margen_pct: number | null;          // null = vacío: hereda (categoría o general)
  margen_unidad_pct: number | null;
  stock_cajas: number | null;   // stock inicial, expresado en cajas
  existenteId: string | null;   // si el nombre ya existe, se actualiza ese artículo
  /** Qué datos vinieron escritos en la planilla. En artículos existentes, lo vacío NO se cambia. */
  indicados: { unidades: boolean; merma: boolean; formaVenta: boolean };
  errores: string[];
  avisos: string[];
}

export interface ResultadoLectura {
  filas: FilaImportada[];
  columnasFaltantes: string[];
  columnasIgnoradas: string[];
}

export interface ContextoImport {
  tipoNegocio: 'mayorista' | 'minorista';
  /** nombre normalizado -> id del artículo ya guardado */
  existentes: Map<string, string>;
}

export function leerPlanilla(datos: Celda[][], ctx: ContextoImport): ResultadoLectura {
  if (datos.length === 0) return { filas: [], columnasFaltantes: ['Nombre', 'Costo de compra'], columnasIgnoradas: [] };

  const encabezados = datos[0].map((c) => normalizar(texto(c)));
  const columna: Partial<Record<CampoImport, number>> = {};
  const usadas = new Set<number>();
  (Object.keys(ALIAS) as CampoImport[]).forEach((campo) => {
    const idx = encabezados.findIndex((h, i) => !usadas.has(i) && ALIAS[campo].includes(h));
    if (idx >= 0) { columna[campo] = idx; usadas.add(idx); }
  });

  const columnasFaltantes: string[] = [];
  if (columna.nombre === undefined) columnasFaltantes.push('Nombre');
  if (columna.costo === undefined) columnasFaltantes.push('Costo de compra');
  const columnasIgnoradas = datos[0]
    .map((c, i) => ({ t: texto(c), i }))
    .filter((x) => x.t !== '' && !usadas.has(x.i))
    .map((x) => x.t);
  if (columnasFaltantes.length > 0) return { filas: [], columnasFaltantes, columnasIgnoradas };

  const get = (fila: Celda[], campo: CampoImport): Celda =>
    columna[campo] === undefined ? undefined : fila[columna[campo] as number];

  const vistos = new Map<string, number>();
  const filas: FilaImportada[] = [];

  datos.slice(1, MAX_FILAS + 1).forEach((celdas, i) => {
    if (celdas.every((c) => texto(c) === '')) return; // fila vacía
    const errores: string[] = [];
    const avisos: string[] = [];
    const numeroFila = i + 2;

    const nombre = texto(get(celdas, 'nombre'));
    if (!nombre) errores.push('Falta el nombre.');
    const clave = normalizar(nombre);
    if (clave) {
      const previa = vistos.get(clave);
      if (previa !== undefined) errores.push(`Nombre repetido (ya está en la fila ${previa}).`);
      else vistos.set(clave, numeroFila);
    }
    const existenteId = clave ? ctx.existentes.get(clave) ?? null : null;

    const costo = leerNumero(get(celdas, 'costo'));
    if (costo === null || Number.isNaN(costo)) errores.push('El costo no es un número válido.');
    else if (costo <= 0) errores.push('El costo debe ser mayor que cero.');

    // Formas de venta
    let vendeCaja = leerSiNo(get(celdas, 'vendeCaja'));
    let vendeUnidad = leerSiNo(get(celdas, 'vendeUnidad'));
    if (vendeCaja === undefined) { errores.push('"Vende por caja" debe decir SI o NO.'); vendeCaja = null; }
    if (vendeUnidad === undefined) { errores.push('"Vende por unidad" debe decir SI o NO.'); vendeUnidad = null; }
    const formaIndicada = !(vendeCaja === null && vendeUnidad === null);
    if (!formaIndicada) {
      const porDefecto = ctx.tipoNegocio === 'mayorista';
      vendeCaja = porDefecto; vendeUnidad = !porDefecto;
      if (!existenteId) avisos.push(`No indicaste cómo se vende: se usó ${porDefecto ? 'caja' : 'unidad'} (según tu tipo de negocio).`);
    } else {
      vendeCaja = vendeCaja ?? false;
      vendeUnidad = vendeUnidad ?? false;
      if (!vendeCaja && !vendeUnidad) errores.push('Debe venderse por caja, por unidad o por las dos formas.');
    }

    // Unidades por caja
    let unidades = leerNumero(get(celdas, 'unidades'));
    if (Number.isNaN(unidades)) { errores.push('Las unidades por caja no son un número válido.'); unidades = 1; }
    const unidadesIndicadas = unidades !== null;
    if (unidades === null) {
      unidades = 1;
      if (vendeUnidad && !existenteId) errores.push('Si vendes por unidad, indica cuántas unidades trae la caja.');
    } else if (!Number.isInteger(unidades) || unidades < 1) {
      errores.push('Las unidades por caja deben ser un número entero de 1 en adelante.');
    } else if (vendeUnidad && unidades === 1) {
      avisos.push('Vendes por unidad pero la caja trae 1 unidad: revisa el dato.');
    }

    // Márgenes y merma
    const margen = (campo: 'margenCaja' | 'margenUnidad', nombreCol: string): number | null => {
      const v = leerNumero(get(celdas, campo));
      if (v === null) return null;
      if (Number.isNaN(v) || v < 0 || v > 95) { errores.push(`${nombreCol} debe estar entre 0 y 95.`); return null; }
      return v;
    };
    const margenCaja = margen('margenCaja', 'El margen de la caja');
    const margenUnidad = margen('margenUnidad', 'El margen de la unidad');

    let merma = leerNumero(get(celdas, 'merma'));
    const mermaIndicada = merma !== null;
    if (merma === null) merma = 0;
    else if (Number.isNaN(merma) || merma < 0 || merma >= 100) { errores.push('La merma debe estar entre 0 y 99.'); merma = 0; }

    // Stock inicial
    let stock = leerNumero(get(celdas, 'stock'));
    if (Number.isNaN(stock)) { errores.push('El stock inicial no es un número válido.'); stock = null; }
    else if (stock !== null && stock < 0) { errores.push('El stock inicial no puede ser negativo.'); stock = null; }

    if (existenteId) {
      avisos.push('Ya existe: se actualizarán sus datos (lo que dejes vacío no se cambia).');
      if (stock !== null && stock > 0) avisos.push('El stock inicial se ignora porque el artículo ya existe; usa Inventario para sumar stock.');
    }

    filas.push({
      fila: numeroFila,
      nombre,
      costo_compra: costo !== null && !Number.isNaN(costo) ? costo : 0,
      unidades_por_caja: unidades ?? 1,
      merma_pct: merma,
      vende_caja: vendeCaja ?? false,
      vende_por_unidad: vendeUnidad ?? false,
      margen_pct: margenCaja,
      margen_unidad_pct: margenUnidad,
      stock_cajas: stock,
      existenteId,
      indicados: { unidades: unidadesIndicadas, merma: mermaIndicada, formaVenta: formaIndicada },
      errores,
      avisos,
    });
  });

  if (datos.length - 1 > MAX_FILAS) {
    filas.push({
      fila: MAX_FILAS + 2, nombre: '(archivo muy grande)', costo_compra: 0, unidades_por_caja: 1, merma_pct: 0,
      vende_caja: true, vende_por_unidad: false, margen_pct: null, margen_unidad_pct: null, stock_cajas: null,
      existenteId: null, indicados: { unidades: false, merma: false, formaVenta: false }, avisos: [],
      errores: [`El archivo tiene más de ${MAX_FILAS} filas. Divídelo en partes más pequeñas.`],
    });
  }

  return { filas, columnasFaltantes, columnasIgnoradas };
}

/** Stock inicial en unidad base: cajas x unidades (si se desglosa) o cajas (si no). */
export function stockInicialBase(f: FilaImportada): number {
  if (f.stock_cajas === null) return 0;
  return f.stock_cajas * (f.vende_por_unidad ? f.unidades_por_caja : 1);
}

// ---------------------------------------------------------------------
// Plantilla descargable (CSV con ; para que Excel en español la abra bien)
// ---------------------------------------------------------------------
export function plantillaCSV(): string {
  const filas = [
    ENCABEZADOS_PLANTILLA.join(';'),
    'Galletas;120;24;NO;SI;;35;2;10',
    'Aceite 1L;85;12;SI;NO;22;;;5',
  ];
  return '\uFEFF' + filas.join('\r\n') + '\r\n';
}
