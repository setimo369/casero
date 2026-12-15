// =====================================================================
// supabase.ts - Conexión de la app con Supabase
// Las claves se leen del archivo .env.local (nunca se suben a internet).
// =====================================================================
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !clave) {
  throw new Error(
    'Faltan las variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el archivo .env.local',
  );
}

export const supabase = createClient(url, clave);
