// En HomeCore (ventana única Electron) las ventanas emergentes no están disponibles.
// En modo Tauri se usa la implementación real via la importación dinámica del módulo original.

const IS_HOMECORE = import.meta.env.VITE_HOMECORE === '1';

export function abrirEnVentana(label: string, ruta: string, titulo: string) {
  if (IS_HOMECORE) return; // no-op en HomeCore

  import('@tauri-apps/api/webviewWindow').then(({ WebviewWindow }) => {
    const ventanasAbiertas = new Set<string>();
    if (ventanasAbiertas.has(label)) return;
    const base = window.location.href.split('#')[0];
    const url = `${base}?popout=1#${ruta}`;
    const win = new WebviewWindow(label, {
      url, title: `GestProp · ${titulo}`, width: 1100, height: 720, resizable: true, center: true,
    });
    win.once('tauri://created', () => {
      ventanasAbiertas.add(label);
      win.once('tauri://destroyed', () => ventanasAbiertas.delete(label));
    });
    win.once('tauri://error', (e) => console.error('Error al abrir ventana emergente:', e));
  }).catch(() => {});
}
