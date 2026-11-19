/**
 * Shim de @tauri-apps/api/core para cuando GestProp se ejecuta
 * dentro del shell Electron de HomeCore.
 * Se activa via alias de Vite en vite.config.homecore.ts.
 */

declare global {
  interface Window {
    __gp: {
      invoke: (
        cmd: string,
        args: Record<string, unknown>,
      ) => Promise<{ ok?: unknown; error?: { codigo: string; mensaje: string } }>
    }
  }
}

export async function invoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!window.__gp?.invoke) {
    throw new Error(`[HomeCore] GestProp bridge no disponible (cmd: ${cmd})`)
  }

  // Aplana el envoltorio { data: {...} } que usa el API layer de Tauri.
  // La capa Tauri envía p.ej. { data: { nombre, nif } }; el backend Node.js
  // espera el objeto aplanado directamente.
  let flat: Record<string, unknown> = { ...(args ?? {}) }
  if (
    'data' in flat &&
    flat.data !== null &&
    typeof flat.data === 'object' &&
    !Array.isArray(flat.data)
  ) {
    flat = { ...flat, ...(flat.data as Record<string, unknown>) }
    delete flat.data
  }

  const r = await window.__gp.invoke(cmd, flat)
  if (r?.error) {
    const err = new Error(r.error.mensaje ?? r.error.codigo)
    ;(err as any).codigo = r.error.codigo
    throw err
  }
  return r?.ok as T
}
