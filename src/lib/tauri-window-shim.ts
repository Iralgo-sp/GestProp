/** Shim de @tauri-apps/api/window para HomeCore. */
export function getCurrentWindow() {
  return {
    setTitle: (_title: string) => Promise.resolve(),
  }
}
