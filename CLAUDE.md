# GestProp — Contexto para Claude Code

## Stack
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui (Radix)
- **Backend**: Tauri v2 (Rust) + SQLite via rusqlite
- **Icons**: lucide-react
- **Router**: react-router-dom

## Comandos
```bash
npm run tauri dev      # arrancar en desarrollo (SIEMPRE así — no ejecutar el exe directamente)
npm run tauri build    # build de producción
cargo check            # verificar compilación Rust sin arrancar (desde src-tauri/)
```

> **Importante**: cualquier cambio en Rust requiere relanzar `npm run tauri dev` completo. El hot-reload solo recarga el frontend.

## Estructura
```
src/
  api/index.ts          # todas las llamadas invoke() a Tauri
  types/index.ts        # tipos TypeScript completos
  context/
    TitularContext.tsx  # selector global de titular (activoId, activo, titulares, recargar)
  pages/
    Inmuebles.tsx
    Titulares.tsx
    ...
  components/
    layout/Sidebar.tsx  # titular switcher + nav + título de ventana
    ui/                 # componentes shadcn/ui personalizados

src-tauri/
  src/
    lib.rs              # invoke_handler — registrar TODOS los comandos aquí
    commands/
      inmuebles.rs      # listar, crear, actualizar, archivar, titularidades
      titulares.rs
      contratos.rs
      economico.rs
      config.rs
      dashboard.rs
  migrations/           # SQL de esquema (V01__nucleo.sql, etc.)
  capabilities/
    default.json        # permisos Tauri (dialog, fs, shell, window-set-title)
```

## Patrones críticos de Tauri v2

### camelCase en parámetros de comandos
El macro `#[tauri::command]` convierte automáticamente snake_case a camelCase para los
parámetros de nivel superior. En JS hay que enviar camelCase:

```rust
// Rust
pub fn listar_inmuebles(titular_id: Option<i64>, solo_archivados: Option<bool>, ...)
```
```ts
// TypeScript — CORRECTO
invoke('listar_inmuebles', { titularId: x, soloArchivados: y })

// TypeScript — MAL (Rust recibe None)
invoke('listar_inmuebles', { titular_id: x, solo_archivados: y })
```

Los campos de structs anidados en `data` los maneja serde (snake_case tal cual):
```ts
invoke('crear_inmueble', { data: { nombre: '...', uso_fiscal: '...' } })  // snake_case OK
```

### Confirmaciones nativas
No usar `window.confirm` (Tauri lo bloquea). Usar siempre:
```ts
import { confirm } from '@tauri-apps/plugin-dialog';
const ok = await confirm('Mensaje', { title: 'Título', kind: 'warning' });
```
Requiere `"dialog:default"` en `src-tauri/capabilities/default.json`.

### Título de ventana
```ts
import { getCurrentWindow } from '@tauri-apps/api/window';
getCurrentWindow().setTitle('GestProp · Nombre').catch(() => {});
```
Requiere `"core:window:allow-set-title"` en capabilities.

## Multi-titular
- `TitularContext` (src/context/TitularContext.tsx) expone `activoId`, `activo`, `titulares`, `recargar`, `setActivoId`
- El `activoId` se guarda en `localStorage` y se recupera al iniciar
- Todos los listados filtran por `titularId` cuando hay uno activo
- Al crear un inmueble con titular activo, se llama `asignar_titular_inmueble` para crear la fila en `titularidad`
- La tabla `titularidad` tiene un UNIQUE INDEX en `(inmueble_id) WHERE fecha_fin IS NULL` → solo un titular vigente por inmueble

## Diseño UI
- Tema oscuro principal: fondo `#0d1117`, superficie `#161b22`, bordes `#30363d`
- Acento azul: `#58a6ff` (botones primary, links activos)
- Sidebar fija 220px con selector de titular arriba, separador, nav por grupos
- Fuente: `'Aptos', 'Calibri', 'Segoe UI', sans-serif`
- Componentes en `src/components/ui/` (button, badge, input, select, dialog, separator…)

## Base de datos
- SQLite en `%APPDATA%\gestprop\gestprop.db` (producción)
- Migraciones en `src-tauri/migrations/` — se aplican automáticamente al arrancar
- Tabla `titularidad` vincula inmuebles con titulares (con fechas de inicio/fin)
- Importes económicos en céntimos (integer)

## Registro de un nuevo comando Rust
1. Implementar función en `src-tauri/src/commands/<módulo>.rs` con `#[tauri::command]`
2. Añadir a `invoke_handler` en `src-tauri/src/lib.rs`
3. Añadir wrapper en `src/api/index.ts` usando camelCase para parámetros multi-palabra
4. Relanzar `npm run tauri dev`
