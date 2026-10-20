import { useCallback, useEffect, useState } from 'react';
import { Save, Check, Plus, Star, Trash2, Download, Upload, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button }     from '@/components/ui/button';
import { Input }      from '@/components/ui/input';
import { confirm, message } from '@/components/ui/confirm-dialog';
import { save as saveDialog, open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  config as api, series as apiSeries, type SerieConfigItem,
  cuentas as apiCuentas, type CuentaBancaria,
  backup as apiBackup, type TitularBackupInfo, type BackupManifest,
} from '@/api';
import {
  useTema, PALETA_LABEL, PALETA_MUESTRAS, rotarMuestras, type PaletaId,
} from '@/context/ThemeContext';
import { useTitular } from '@/context/TitularContext';
import { validarIban } from '@/lib/validaciones';

const CAMPOS = [
  { key: 'factura_pie',       label: 'Texto en pie de factura',              tipo: 'text',  grupo: 'Facturación' },
  { key: 'factura_vencimiento_dias', label: 'Días de vencimiento por defecto', tipo: 'number', grupo: 'Facturación' },
  { key: 'alerta_revision_dias', label: 'Días de antelación — revisiones de renta', tipo: 'number', grupo: 'Alertas' },
  { key: 'alerta_vencimiento_dias', label: 'Días de antelación — contratos por vencer', tipo: 'number', grupo: 'Alertas' },
] as const;

const GRUPOS = ['Facturación', 'Alertas'] as const;

export function ConfiguracionPage() {
  const { tema } = useTema();
  const [tab, setTab]       = useState<'general' | 'apariencia'>('general');
  const [vals, setVals]     = useState<Record<string, string>>({});
  const [loading, setLoading]  = useState(true);
  const [saving, setSaving]    = useState<string | null>(null);
  const [saved, setSaved]      = useState<Set<string>>(new Set());

  useEffect(() => {
    api.listar().then(items => {
      const m: Record<string, string> = {};
      items.forEach(i => { m[i.clave] = i.valor; });
      setVals(m);
    }).finally(() => setLoading(false));
  }, []);

  async function saveField(key: string) {
    setSaving(key);
    try {
      await api.guardar(key, vals[key] ?? '');
      setSaved(prev => new Set([...prev, key]));
      setTimeout(() => setSaved(prev => { const s = new Set(prev); s.delete(key); return s; }), 2000);
    } catch (e) { console.error(e); }
    finally { setSaving(null); }
  }

  async function saveAll() {
    setSaving('all');
    try {
      for (const campo of CAMPOS) {
        await api.guardar(campo.key, vals[campo.key] ?? '');
      }
      setSaved(new Set(CAMPOS.map(c => c.key)));
      setTimeout(() => setSaved(new Set()), 2500);
    } finally { setSaving(null); }
  }

  return (
    <>
      <PageHeader
        title="Configuración"
        subtitle="Facturación, series, cuentas bancarias y preferencias generales"
        actions={tab === 'general' ? (
          <Button size="sm" variant="primary" onClick={saveAll} disabled={saving !== null}>
            <Save size={13} /> {saving === 'all' ? 'Guardando…' : 'Guardar todo'}
          </Button>
        ) : undefined}
      />

      <div className="flex-1 overflow-y-auto" style={{ paddingLeft: '48px', paddingRight: '32px' }}>
        {/* ── Barra de pestañas ─────────────────────────── */}
        <div className="flex gap-8 pt-5 pb-0 mb-8 border-b border-[#30363d]">
          {([['general', 'General'], ['apariencia', 'Apariencia']] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="px-1 pb-3 text-[14px] font-medium transition-colors"
              style={{
                color:        tab === id ? '#e6edf3' : '#8b949e',
                borderBottom: tab === id ? '2px solid #58a6ff' : '2px solid transparent',
                background:   'transparent',
                letterSpacing: '0.01em',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── Pestaña General ──────────────────────────── */}
        {tab === 'general' && (
          <div className="space-y-8 pb-8">
            {loading ? (
              <div className="flex items-center justify-center py-16 text-[#484f58] text-[14px]">Cargando…</div>
            ) : (
              <>
                {GRUPOS.map(grupo => (
                  <section key={grupo}>
                    <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
                      {grupo}
                    </h2>
                    <div className="grid grid-cols-2 gap-4 max-w-2xl">
                      {CAMPOS.filter(c => c.grupo === grupo).map(campo => (
                        <div key={campo.key} className="flex flex-col gap-1">
                          <label className="text-[12px] font-medium text-[#8b949e]">{campo.label}</label>
                          <div className="flex gap-2">
                            <input
                              type={campo.tipo}
                              value={vals[campo.key] ?? ''}
                              onChange={e => setVals(v => ({ ...v, [campo.key]: e.target.value }))}
                              onBlur={() => saveField(campo.key)}
                              className="h-8 flex-1 rounded-md border border-[#30363d] bg-[#0d1117] px-3 text-[14px] text-[#e6edf3] placeholder:text-[#484f58] outline-none focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30"
                            />
                            {saved.has(campo.key) && (
                              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#3fb950]/15 text-[#3fb950]">
                                <Check size={13} />
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 h-px bg-[#30363d] max-w-2xl" />
                  </section>
                ))}

                <CuentasSection />

                <div style={{ marginTop: '24px' }}>
                  <SeriesSection />
                </div>

                <div style={{ marginTop: '24px' }}>
                  <BackupSection />
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Pestaña Apariencia ───────────────────────── */}
        {tab === 'apariencia' && (
          <div className="pb-8">
            <AparienciaSection temaCurrent={tema} />
          </div>
        )}
      </div>
    </>
  );
}

// ── Apariencia — selector de paleta ──────────────────────────────

const TODAS_PALETAS: PaletaId[] = [
  'oscuro', 'intermedio', 'claro',
  'fiery-ocean', 'olive-garden', 'earthy-green',
  'autum-harvest', 'leafy-green', 'soft-lavender',
  'antique-rose', 'ocean-breeze', 'deep-sea',
];

function AparienciaSection({ temaCurrent }: { temaCurrent: PaletaId }) {
  const { setTema, rotaciones, rotar } = useTema();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58] mb-1">
          Paleta de color
        </h2>
        <p className="text-[12px] text-[#8b949e] mb-4">
          Paleta activa: <span className="text-[#e6edf3] font-medium">{PALETA_LABEL[temaCurrent]}</span>
          {(rotaciones[temaCurrent] ?? 0) > 0 && (
            <span className="ml-2 text-[#58a6ff]">· variante {(rotaciones[temaCurrent] ?? 0) + 1}/5</span>
          )}
        </p>
        <p className="text-[11px] text-[#484f58] mb-5">
          Clic para activar · doble clic para rotar los colores de la paleta
        </p>

        <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', maxWidth: '920px' }}>
          {TODAS_PALETAS.map(id => {
            const offset       = rotaciones[id] ?? 0;
            const muestrasVis  = rotarMuestras(PALETA_MUESTRAS[id], offset);
            const activa       = id === temaCurrent;
            return (
              <button
                key={id}
                onClick={() => setTema(id)}
                onDoubleClick={e => { e.preventDefault(); rotar(id); }}
                className="rounded-xl p-4 text-left transition-all"
                style={{
                  background:  activa ? 'rgba(88,166,255,0.08)' : '#161b22',
                  border:      activa ? '2px solid #58a6ff' : '2px solid #30363d',
                  cursor:      'pointer',
                }}
              >
                {/* Bloques de color uniformes con borde */}
                <div className="flex gap-2 mb-3">
                  {muestrasVis.map((color, i) => (
                    <div
                      key={i}
                      className="rounded-md"
                      style={{
                        flex: '1 1 0',
                        height: '38px',
                        background: color,
                        border: '1px solid rgba(255,255,255,0.12)',
                        minWidth: 0,
                      }}
                    />
                  ))}
                </div>
                {/* Nombre + indicador de variante */}
                <div className="flex items-baseline justify-between gap-1">
                  <p className="text-[13px] font-semibold truncate" style={{ color: activa ? '#58a6ff' : '#e6edf3' }}>
                    {PALETA_LABEL[id]}
                  </p>
                  {offset > 0 && (
                    <span className="text-[10px] shrink-0" style={{ color: activa ? '#58a6ff' : '#8b949e' }}>
                      ↻{offset + 1}
                    </span>
                  )}
                </div>
                {activa && (
                  <p className="text-[11px] mt-1" style={{ color: '#58a6ff' }}>✓ Activa</p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Cuentas bancarias ────────────────────────────────────────────

function CuentasSection() {
  const { activoId } = useTitular();
  const [items, setItems] = useState<CuentaBancaria[]>([]);
  const [loading, setLoading] = useState(true);
  const [nuevaOpen, setNuevaOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ alias: '', iban: '', es_predeterminada: false, notas: '' });
  const [ibanError, setIbanError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!activoId) { setItems([]); setLoading(false); return; }
    setLoading(true);
    apiCuentas.listar(activoId).then(setItems).finally(() => setLoading(false));
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  function openNew() {
    setForm({ alias: '', iban: '', es_predeterminada: items.length === 0, notas: '' });
    setIbanError(null);
    setNuevaOpen(true);
  }

  async function handleCrear() {
    if (!activoId || !form.alias.trim() || !form.iban.trim()) return;
    if (!validarIban(form.iban)) { setIbanError('Este IBAN no es válido — revisa que esté bien escrito.'); return; }
    setIbanError(null);
    setSaving(true);
    try {
      await apiCuentas.crear({
        titular_id: activoId, alias: form.alias.trim(), iban: form.iban.trim().toUpperCase().replace(/\s+/g, ''),
        es_predeterminada: form.es_predeterminada, notas: form.notas || null,
      });
      setNuevaOpen(false);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo crear', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleEliminar(c: CuentaBancaria) {
    const ok = await confirm(`¿Eliminar la cuenta "${c.alias}"?`, { title: 'Eliminar cuenta', kind: 'warning' });
    if (!ok) return;
    try { await apiCuentas.eliminar(c.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo eliminar', kind: 'error' }); }
  }

  async function handlePredeterminada(c: CuentaBancaria) {
    try {
      await apiCuentas.actualizar(c.id, { titular_id: c.titular_id, alias: c.alias, iban: c.iban, es_predeterminada: true, notas: c.notas });
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo actualizar', kind: 'error' });
    }
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-4 max-w-5xl">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58]">Cuentas bancarias</h2>
        {activoId && (
          <Button size="sm" variant="secondary" onClick={openNew}><Plus size={13} /> Nueva cuenta</Button>
        )}
      </div>
      {!activoId ? (
        <p className="text-[13px] text-[#484f58] max-w-5xl">Selecciona un titular en la barra lateral para gestionar sus cuentas.</p>
      ) : loading ? (
        <p className="text-[13px] text-[#484f58] max-w-5xl">Cargando…</p>
      ) : (
        <div className="flex flex-col gap-2 max-w-5xl">
          {items.length === 0 && !nuevaOpen && (
            <p className="text-[13px] text-[#484f58]">Sin cuentas todavía.</p>
          )}
          {items.map(c => (
            <div key={c.id} className="flex items-center gap-3 rounded-md border border-[#30363d] px-3 py-2.5">
              <button
                onClick={() => handlePredeterminada(c)}
                title={c.es_predeterminada ? 'Cuenta predeterminada' : 'Marcar como predeterminada'}
                className={`flex h-7 w-7 items-center justify-center rounded ${c.es_predeterminada ? 'text-[#d29922]' : 'text-[#484f58] hover:text-[#d29922]'}`}
              >
                <Star size={14} fill={c.es_predeterminada ? 'currentColor' : 'none'} />
              </button>
              <div className="flex-1">
                <p className="text-[13px] font-medium text-[#e6edf3]">{c.alias}</p>
                <p className="text-[12px] font-mono text-[#8b949e]">{c.iban}</p>
              </div>
              <button onClick={() => handleEliminar(c)} title="Eliminar" className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {nuevaOpen && (
            <div className="rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[12px] font-medium text-[#8b949e]">Alias</label>
                  <input
                    value={form.alias}
                    onChange={e => setForm(f => ({ ...f, alias: e.target.value }))}
                    placeholder="Cuenta principal"
                    className="h-8 rounded-md border border-[#30363d] bg-[#0d1117] px-3 text-[13px] text-[#e6edf3] outline-none focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[12px] font-medium text-[#8b949e]">IBAN</label>
                  <input
                    value={form.iban}
                    onChange={e => { setForm(f => ({ ...f, iban: e.target.value })); setIbanError(null); }}
                    placeholder="ES00 0000 0000 0000 0000 0000"
                    className={`h-8 rounded-md border bg-[#0d1117] px-3 text-[13px] font-mono text-[#e6edf3] outline-none focus:ring-1 ${
                      ibanError ? 'border-[#f85149] focus:border-[#f85149] focus:ring-[#f85149]/30' : 'border-[#30363d] focus:border-[#58a6ff] focus:ring-[#58a6ff]/30'
                    }`}
                  />
                  {ibanError && <p className="text-[12px] text-[#f85149]">{ibanError}</p>}
                </div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#8b949e]">
                <input
                  type="checkbox"
                  checked={form.es_predeterminada}
                  onChange={e => setForm(f => ({ ...f, es_predeterminada: e.target.checked }))}
                  className="accent-[#58a6ff]"
                />
                Usar como cuenta predeterminada
              </label>
              <div className="flex items-center justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(false)}>Cancelar</Button>
                <Button size="sm" variant="primary" onClick={handleCrear} disabled={saving}>
                  {saving ? 'Creando…' : 'Crear cuenta'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-[12px] text-[#484f58] max-w-5xl">
        Cada contrato puede fijar su propia cuenta de cobro (al editarlo, en Contratos); si no se indica ninguna, se usa la predeterminada del titular.
      </p>
      <div className="mt-6 h-px bg-[#30363d] max-w-5xl" />
    </section>
  );
}

// ── Series de facturación ──────────────────────────────────────

const DOC_LABEL: Record<string, string> = {
  factura: 'Factura (locales/negocios, con IVA)',
  recibo:  'Recibo (vivienda, exenta de IVA)',
};
const TIPO_LABEL: Record<string, string> = {
  ordinaria:     'Ordinaria',
  rectificativa: 'Rectificativa',
};

function SeriesSection() {
  const { activoId } = useTitular();
  const [items, setItems] = useState<SerieConfigItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    if (!activoId) { setItems([]); setLoading(false); return; }
    setLoading(true);
    apiSeries.listar(activoId).then(setItems).finally(() => setLoading(false));
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  function handleChange(documento: string, tipo: string, campo: 'prefijo' | 'numero_inicial', valor: string) {
    setItems(prev => prev.map(it => (it.documento === documento && it.tipo === tipo)
      ? { ...it, [campo]: campo === 'numero_inicial' ? Number(valor) || 1 : valor }
      : it));
  }

  async function handleSave(item: SerieConfigItem) {
    if (!activoId) return;
    try {
      await apiSeries.guardar({
        titular_id: activoId, documento: item.documento, tipo: item.tipo,
        prefijo: item.prefijo, numero_inicial: item.numero_inicial,
      });
    } catch (e) { console.error(e); }
  }

  const anioActual = new Date().getFullYear();

  return (
    <section>
      <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
        Series de facturación
      </h2>
      {!activoId ? (
        <p className="text-[13px] text-[#484f58] max-w-2xl">Selecciona un titular en la barra lateral para configurar sus series.</p>
      ) : loading ? (
        <p className="text-[13px] text-[#484f58] max-w-2xl">Cargando…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 max-w-5xl">
            {items.map(item => {
              const key = `${item.documento}-${item.tipo}`;
              return (
                <div key={key} className="rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
                  <p className="text-[13px] font-medium text-[#e6edf3]">
                    {DOC_LABEL[item.documento] ?? item.documento} · {TIPO_LABEL[item.tipo] ?? item.tipo}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[12px] font-medium text-[#8b949e]">Prefijo (antes del año)</label>
                      <input
                        value={item.prefijo}
                        onChange={e => handleChange(item.documento, item.tipo, 'prefijo', e.target.value)}
                        onBlur={() => handleSave(item)}
                        placeholder="F"
                        className="h-8 rounded-md border border-[#30363d] bg-[#0d1117] px-3 text-[13px] text-[#e6edf3] outline-none focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[12px] font-medium text-[#8b949e]">Numeración de inicio</label>
                      <input
                        type="number" min="1"
                        value={item.numero_inicial}
                        onChange={e => handleChange(item.documento, item.tipo, 'numero_inicial', e.target.value)}
                        onBlur={() => handleSave(item)}
                        className="h-8 rounded-md border border-[#30363d] bg-[#0d1117] px-3 text-[13px] text-[#e6edf3] outline-none focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30"
                      />
                    </div>
                  </div>
                  <p className="text-[12px] text-[#484f58]">
                    Próxima: {item.prefijo}{anioActual}-{String(item.numero_inicial).padStart(4, '0')}
                  </p>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] text-[#484f58] max-w-2xl">
            La numeración de inicio solo se aplica al primer número del año; si ya se ha emitido alguna factura
            de ese tipo este ejercicio, el cambio se aplicará a partir del año siguiente.
          </p>
        </>
      )}
    </section>
  );
}

// ── Backup / Restore ────────────────────────────────────────────

function BackupSection() {
  // ── Exportar ──
  const [titulares, setTitulares]       = useState<TitularBackupInfo[]>([]);
  const [selExp, setSelExp]             = useState<Set<number>>(new Set());
  const [exportando, setExportando]     = useState(false);

  // ── Importar ──
  const [manifest, setManifest]         = useState<BackupManifest | null>(null);
  const [rutaZip, setRutaZip]           = useState('');
  const [selImp, setSelImp]             = useState<Set<number>>(new Set());
  const [importando, setImportando]     = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg]         = useState<string | null>(null);

  useEffect(() => {
    apiBackup.listar_titulares().then(setTitulares).catch(() => {});
  }, []);

  function toggleExp(id: number) {
    setSelExp(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }
  function toggleTodosExp() {
    setSelExp(selExp.size === titulares.length ? new Set() : new Set(titulares.map(t => t.id)));
  }

  async function exportar() {
    if (selExp.size === 0) return;
    setErrorMsg(null);
    const ruta = await saveDialog({
      title: 'Guardar backup',
      filters: [{ name: 'Backup GestProp', extensions: ['zip'] }],
      defaultPath: `gestprop_backup_${new Date().toISOString().slice(0,10)}.zip`,
    });
    if (!ruta) return;
    setExportando(true);
    try {
      await apiBackup.exportar(Array.from(selExp), ruta);
      await message(`Backup guardado correctamente en:\n${ruta}`, { title: 'Exportación completada', kind: 'info' });
    } catch (e: any) {
      setErrorMsg(e?.mensaje ?? String(e));
    } finally {
      setExportando(false);
    }
  }

  async function elegirZip() {
    setErrorMsg(null);
    setManifest(null);
    setImportResult(null);
    const selected = await openDialog({
      title: 'Abrir backup',
      filters: [{ name: 'Backup GestProp', extensions: ['zip'] }],
      multiple: false,
    });
    if (!selected) return;
    const ruta = typeof selected === 'string' ? selected : String(selected);
    setRutaZip(ruta);
    try {
      const m = await apiBackup.leer_manifest(ruta);
      setManifest(m);
      setSelImp(new Set(m.titulares_incluidos.map(t => t.id)));
    } catch (e: any) {
      setErrorMsg(e?.mensaje ?? String(e));
    }
  }

  function toggleImp(id: number) {
    setSelImp(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }
  function toggleTodosImp() {
    if (!manifest) return;
    setSelImp(selImp.size === manifest.titulares_incluidos.length
      ? new Set()
      : new Set(manifest.titulares_incluidos.map(t => t.id)));
  }

  async function importar() {
    if (!rutaZip || selImp.size === 0) return;
    const ok = await confirm(
      `Se importarán ${selImp.size} titular${selImp.size > 1 ? 'es' : ''}.\n` +
      'Los datos existentes de esos titulares serán reemplazados. ¿Continuar?',
      { title: 'Confirmar importación', kind: 'warning' },
    );
    if (!ok) return;
    setImportando(true);
    setErrorMsg(null);
    setImportResult(null);
    try {
      const res = await apiBackup.importar(rutaZip, Array.from(selImp));
      const msg = `Importados ${res.titulares_importados} titular${res.titulares_importados !== 1 ? 'es' : ''}.${
        res.advertencias.length > 0 ? `\n\nAdvertencias:\n${res.advertencias.join('\n')}` : ''
      }`;
      setImportResult(msg);
      // Recargar lista de titulares
      apiBackup.listar_titulares().then(setTitulares).catch(() => {});
    } catch (e: any) {
      setErrorMsg(e?.mensaje ?? String(e));
    } finally {
      setImportando(false);
    }
  }

  return (
    <section>
      <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
        Backup y restauración
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl">
        {/* Exportar */}
        <div className="rounded-lg p-4" style={{ background: '#0d1117', border: '1px solid #30363d' }}>
          <div className="flex items-center gap-2 mb-3">
            <Download size={15} style={{ color: '#58a6ff' }} />
            <h3 className="text-[13px] font-semibold" style={{ color: '#e6edf3' }}>Exportar backup</h3>
          </div>
          <p className="text-[11px] mb-3" style={{ color: '#8b949e' }}>
            Selecciona los titulares cuya información quieres exportar. Se creará un archivo ZIP con los datos y documentos.
          </p>

          {/* Lista de titulares */}
          <div className="space-y-1 mb-3">
            <label className="flex items-center gap-2 cursor-pointer text-[12px]" style={{ color: '#8b949e' }}>
              <input
                type="checkbox"
                checked={selExp.size === titulares.length && titulares.length > 0}
                onChange={toggleTodosExp}
                className="accent-[#58a6ff]"
              />
              Todos
            </label>
            {titulares.map(t => (
              <label key={t.id} className="flex items-center gap-2 cursor-pointer text-[12px]" style={{ color: '#e6edf3' }}>
                <input
                  type="checkbox"
                  checked={selExp.has(t.id)}
                  onChange={() => toggleExp(t.id)}
                  className="accent-[#58a6ff]"
                />
                <span className="font-medium">{t.nombre}</span>
                <span style={{ color: '#484f58' }}>{t.codigo}</span>
              </label>
            ))}
          </div>

          <button
            onClick={exportar}
            disabled={selExp.size === 0 || exportando}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded"
            style={{
              background: selExp.size === 0 || exportando ? '#21262d' : '#1f6feb',
              border: '1px solid transparent',
              color: selExp.size === 0 || exportando ? '#8b949e' : '#fff',
            }}
          >
            {exportando ? <RefreshCw size={12} className="animate-spin" /> : <Download size={12} />}
            {exportando ? 'Exportando…' : `Exportar${selExp.size > 0 ? ` (${selExp.size})` : ''}`}
          </button>
        </div>

        {/* Importar */}
        <div className="rounded-lg p-4" style={{ background: '#0d1117', border: '1px solid #30363d' }}>
          <div className="flex items-center gap-2 mb-3">
            <Upload size={15} style={{ color: '#3fb950' }} />
            <h3 className="text-[13px] font-semibold" style={{ color: '#e6edf3' }}>Importar backup</h3>
          </div>
          <p className="text-[11px] mb-3" style={{ color: '#8b949e' }}>
            Selecciona un archivo de backup para ver los titulares que contiene e importar los que elijas.
          </p>

          <button
            onClick={elegirZip}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded mb-3"
            style={{ background: '#21262d', border: '1px solid #30363d', color: '#e6edf3' }}
          >
            <Upload size={12} /> Abrir archivo de backup…
          </button>

          {manifest && (
            <>
              <p className="text-[11px] mb-2" style={{ color: '#8b949e' }}>
                Backup del {manifest.fecha_exportacion.slice(0, 10)} · {manifest.titulares_incluidos.length} titular{manifest.titulares_incluidos.length !== 1 ? 'es' : ''}
              </p>
              <div className="space-y-1 mb-3">
                <label className="flex items-center gap-2 cursor-pointer text-[12px]" style={{ color: '#8b949e' }}>
                  <input
                    type="checkbox"
                    checked={selImp.size === manifest.titulares_incluidos.length}
                    onChange={toggleTodosImp}
                    className="accent-[#58a6ff]"
                  />
                  Todos
                </label>
                {manifest.titulares_incluidos.map(t => (
                  <label key={t.id} className="flex items-center gap-2 cursor-pointer text-[12px]" style={{ color: '#e6edf3' }}>
                    <input
                      type="checkbox"
                      checked={selImp.has(t.id)}
                      onChange={() => toggleImp(t.id)}
                      className="accent-[#58a6ff]"
                    />
                    <span className="font-medium">{t.nombre}</span>
                    <span style={{ color: '#484f58' }}>{t.codigo}</span>
                  </label>
                ))}
              </div>
              <button
                onClick={importar}
                disabled={selImp.size === 0 || importando}
                className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded"
                style={{
                  background: selImp.size === 0 || importando ? '#21262d' : '#238636',
                  border: '1px solid transparent',
                  color: selImp.size === 0 || importando ? '#8b949e' : '#fff',
                }}
              >
                {importando ? <RefreshCw size={12} className="animate-spin" /> : <Upload size={12} />}
                {importando ? 'Importando…' : `Importar${selImp.size > 0 ? ` (${selImp.size})` : ''}`}
              </button>
            </>
          )}

          {importResult && (
            <p className="mt-2 text-[11px] whitespace-pre-wrap" style={{ color: '#3fb950' }}>{importResult}</p>
          )}
        </div>
      </div>

      {errorMsg && (
        <p className="mt-3 text-[12px]" style={{ color: '#f85149' }}>{errorMsg}</p>
      )}
    </section>
  );
}
