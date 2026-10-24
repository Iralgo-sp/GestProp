import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

const ventanasAbiertas = new Set<string>();

export function abrirEnVentana(label: string, ruta: string, titulo: string) {
  if (ventanasAbiertas.has(label)) return;

  const base = window.location.href.split('#')[0];
  const url = `${base}?popout=1#${ruta}`;

  const win = new WebviewWindow(label, {
    url,
    title: `GestProp · ${titulo}`,
    width: 1100,
    height: 720,
    resizable: true,
    center: true,
  });

  win.once('tauri://created', () => {
    ventanasAbiertas.add(label);
    win.once('tauri://destroyed', () => ventanasAbiertas.delete(label));
  });

  win.once('tauri://error', (e) => {
    console.error('Error al abrir ventana emergente:', e);
  });
}
