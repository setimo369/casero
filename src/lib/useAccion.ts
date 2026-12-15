// =====================================================================
// useAccion.ts - Estado de "mensaje + ocupado" y ejecución de una acción con aviso de éxito o error
// Lo usan las pantallas que guardan datos (antes cada una tenía su propia copia).
// =====================================================================
import { useState } from 'react';

export interface Mensaje { ok: boolean; texto: string }

export function useAccion() {
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const [ocupado, setOcupado] = useState(false);

  /** Ejecuta la acción; si devuelve un texto lo muestra como éxito, y si falla muestra el error. */
  async function ejecutar(accion: () => Promise<string>) {
    setOcupado(true);
    setMensaje(null);
    try {
      setMensaje({ ok: true, texto: await accion() });
    } catch (e) {
      setMensaje({ ok: false, texto: e instanceof Error ? e.message : 'Ocurrió un error.' });
    } finally {
      setOcupado(false);
    }
  }

  return { mensaje, setMensaje, ocupado, ejecutar };
}
