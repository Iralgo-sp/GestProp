import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [tailwindcss(), react()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@tauri-apps/api/core':         path.resolve(__dirname, 'src/lib/electron-bridge.ts'),
      '@tauri-apps/api/window':       path.resolve(__dirname, 'src/lib/tauri-window-shim.ts'),
      '@tauri-apps/api/webviewWindow':path.resolve(__dirname, 'src/lib/tauri-window-shim.ts'),
      '@tauri-apps/plugin-dialog':    path.resolve(__dirname, 'src/lib/tauri-dialog-shim.ts'),
    },
  },
  define: {
    'import.meta.env.VITE_HOMECORE': '"1"',
  },
  build: {
    outDir: '../HomeCore/gestprop/dist',
    emptyOutDir: true,
  },
});
