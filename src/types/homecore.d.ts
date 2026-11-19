/** Tipos globales del shell Electron de HomeCore. */
declare global {
  interface Window {
    launcher?: {
      openApp: (app: string) => void
      goHome:  () => void
      getStats?: () => Promise<unknown>
    }
    __gp?: {
      invoke: (
        cmd:  string,
        args: Record<string, unknown>,
      ) => Promise<{ ok?: unknown; error?: { codigo: string; mensaje: string } }>
    }
  }
}

export {}
