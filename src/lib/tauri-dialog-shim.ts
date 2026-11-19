/** Shim de @tauri-apps/plugin-dialog para HomeCore. */

export interface OpenDialogOptions {
  multiple?:  boolean
  filters?:   Array<{ name: string; extensions: string[] }>
  title?:     string
  directory?: boolean
  defaultPath?: string
}

// En HomeCore los documentos adjuntos no están disponibles todavía.
// Devuelve null como si el usuario hubiera cancelado.
export async function open(_opts?: OpenDialogOptions): Promise<string | string[] | null> {
  return null
}

export async function save(_opts?: unknown): Promise<string | null> {
  return null
}
