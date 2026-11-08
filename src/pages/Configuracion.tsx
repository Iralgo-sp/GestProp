import { useCallback, useEffect, useState } from 'react';
import { Save, Check, Plus, Star, Trash2, Download, Upload, RefreshCw, PencilLine, Wifi } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button }     from '@/components/ui/button';
import { Input }      from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { confirm, message } from '@/components/ui/confirm-dialog';
import { save as saveDialog, open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  config as api, series as apiSeries, type SerieConfigItem,
  cuentas as apiCuentas, type CuentaBancaria,
  backup as apiBackup, type TitularBackupInfo, type BackupManifest, type ExportResult,
  email as apiEmail, type ConfigEmail,
} from '@/api';
import { useTitular } from '@/context/TitularContext';
import { validarIban } from '@/lib/validaciones';
import { fDate, formatIban } from '@/lib/utils';
import { useTema, TEMA_LABEL, TEMA_MUESTRAS, type Tema } from '@/context/ThemeContext';

const CAMPOS = [
  { key: 'factura_pie',       label: 'Texto en pie de factura',              tipo: 'text',  grupo: 'Facturación' },
  { key: 'factura_vencimiento_dias', label: 'Días de vencimiento por defecto', tipo: 'number', grupo: 'Facturación' },
  { key: 'dias_aviso_revision_renta',         label: 'Días de antelación — revisiones de renta',     tipo: 'number', grupo: 'Alertas' },
  { key: 'dias_aviso_vencimiento_contrato',   label: 'Días de antelación — contratos por vencer',    tipo: 'number', grupo: 'Alertas' },
] as const;

export function ConfiguracionPage() {
  const [tab, setTab]       = useState<'general' | 'apariencia' | 'backup' | 'correo'>('general');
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
            <Save size={15} /> {saving === 'all' ? 'Guardando…' : 'Guardar todo'}
          </Button>
        ) : undefined}
      />

      <div className="flex-1 overflow-y-auto" style={{ paddingLeft: '48px', paddingRight: '48px' }}>
        {/* ── Barra de pestañas ─────────────────────────── */}
        <div className="flex gap-8 pt-5 pb-0 mb-8 border-b border-[#30363d]">
          {([['general', 'General'], ['correo', 'Correo'], ['apariencia', 'Apariencia'], ['backup', 'Backup']] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="px-1 pb-3 text-[16px] font-medium transition-colors"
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
          <div className="pb-8">
            {loading ? (
              <div className="flex items-center justify-center py-16 text-[#484f58] text-[16px]">Cargando…</div>
            ) : (
              <>
                {/* Zona 1: facturación, series y alertas — tres partes distintas
                    dentro del mismo bloque. Zona 2, aparte: cuentas bancarias. */}
                <div className="grid gap-10" style={{ gridTemplateColumns: '1fr 460px' }}>
                  <div className="rounded-xl border border-[#30363d] bg-[#161b22]" style={{ padding: '24px', marginRight: '24px' }}>
                    <section>
                      <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
                        Facturación
                      </h2>
                      <div className="grid grid-cols-2 gap-4">
                        {CAMPOS.filter(c => c.grupo === 'Facturación').map(campo => (
                          <div key={campo.key} className="flex items-end gap-2">
                            <div className="flex-1">
                              <Input
                                label={campo.label}
                                type={campo.tipo}
                                value={vals[campo.key] ?? ''}
                                onChange={e => setVals(v => ({ ...v, [campo.key]: e.target.value }))}
                                onBlur={() => saveField(campo.key)}
                              />
                            </div>
                            {saved.has(campo.key) && (
                              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#3fb950]/15 text-[#3fb950]">
                                <Check size={15} />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>

                    <div style={{ marginTop: '40px' }}>
                      <SeriesSection />
                    </div>

                    <section style={{ marginTop: '40px' }}>
                      <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
                        Alertas
                      </h2>
                      <div className="grid grid-cols-2 gap-4">
                        {CAMPOS.filter(c => c.grupo === 'Alertas').map(campo => (
                          <div key={campo.key} className="flex items-end gap-2">
                            <div className="flex-1">
                              <Input
                                label={campo.label}
                                type={campo.tipo}
                                value={vals[campo.key] ?? ''}
                                onChange={e => setVals(v => ({ ...v, [campo.key]: e.target.value }))}
                                onBlur={() => saveField(campo.key)}
                              />
                            </div>
                            {saved.has(campo.key) && (
                              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#3fb950]/15 text-[#3fb950]">
                                <Check size={15} />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>

                  <div className="rounded-xl border border-[#30363d] bg-[#161b22]" style={{ padding: '24px' }}>
                    <CuentasSection />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Pestaña Correo ───────────────────────────── */}
        {tab === 'correo' && (
          <div className="pb-8">
            <CorreoSection />
          </div>
        )}

        {/* ── Pestaña Apariencia ───────────────────────── */}
        {tab === 'apariencia' && (
          <div className="pb-8">
            <AparienciaSection />
          </div>
        )}

        {/* ── Pestaña Backup ──────────────────────────── */}
        {tab === 'backup' && (
          <div className="pb-8">
            <BackupSection />
          </div>
        )}
      </div>
    </>
  );
}

// ── Apariencia — selector de tema ─────────────────────────────────

const TODOS_TEMAS: Tema[] = [
  'oscuro', 'claro', 'azul', 'neutro', 'engie', 'bistro',
  'desert', 'forest', 'cosmos', 'cadet', 'rosa',
];

// ── Correo ────────────────────────────────────────────────────

const CFG_BLANK: ConfigEmail = {
  smtp_host: '', smtp_port: '587', smtp_usuario: '', smtp_password: '',
  smtp_seguridad: 'starttls', nombre_remitente: '', email_remitente: '',
};

function CorreoSection() {
  const [cfg, setCfg]       = useState<ConfigEmail>(CFG_BLANK);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [saved, setSaved]     = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    apiEmail.obtenerConfig()
      .then(c => setCfg({ ...CFG_BLANK, ...c }))
      .finally(() => setLoading(false));
  }, []);

  async function guardar() {
    setSaving(true);
    try {
      await apiEmail.guardarConfig(cfg);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'Error al guardar', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function probar() {
    setTesting(true);
    try {
      const r = await apiEmail.probarConfig();
      await message(r, { title: 'Prueba de conexión', kind: 'info' });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'Error de conexión', kind: 'error' });
    } finally { setTesting(false); }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-16 text-[#484f58] text-[16px]">Cargando…</div>;
  }

  return (
    <div style={{ maxWidth: '600px' }}>
      <div className="rounded-xl border border-[#30363d] bg-[#161b22]" style={{ padding: '24px' }}>
        <section>
          <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
            Servidor SMTP
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div style={{ gridColumn: '1 / span 2' }}>
              <Input label="Servidor (host)" value={cfg.smtp_host}
                onChange={e => setCfg(c => ({ ...c, smtp_host: e.target.value }))} />
            </div>
            <Input label="Puerto" type="number" value={cfg.smtp_port}
              onChange={e => setCfg(c => ({ ...c, smtp_port: e.target.value }))} />
            <Select label="Seguridad" value={cfg.smtp_seguridad}
              onChange={e => setCfg(c => ({ ...c, smtp_seguridad: e.target.value }))}>
              <SelectOption value="starttls">STARTTLS</SelectOption>
              <SelectOption value="tls">TLS</SelectOption>
              <SelectOption value="ninguna">Sin cifrado</SelectOption>
            </Select>
            <Input label="Usuario" value={cfg.smtp_usuario}
              onChange={e => setCfg(c => ({ ...c, smtp_usuario: e.target.value }))} />
            <Input label="Contraseña" type="password" value={cfg.smtp_password}
              onChange={e => setCfg(c => ({ ...c, smtp_password: e.target.value }))} />
          </div>
        </section>

        <section style={{ marginTop: '32px' }}>
          <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
            Remitente
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Nombre del remitente" value={cfg.nombre_remitente}
              onChange={e => setCfg(c => ({ ...c, nombre_remitente: e.target.value }))} />
            <Input label="Email del remitente" type="email" value={cfg.email_remitente}
              onChange={e => setCfg(c => ({ ...c, email_remitente: e.target.value }))} />
          </div>
        </section>

        <div style={{ borderTop: '1px solid #30363d', marginTop: '32px' }} />

        <div className="flex items-center gap-3" style={{ marginTop: '24px' }}>
          <Button size="sm" variant="primary" onClick={guardar} disabled={saving || testing}>
            <Save size={15} /> {saving ? 'Guardando…' : 'Guardar'}
          </Button>
          <Button size="sm" variant="secondary" onClick={probar} disabled={saving || testing}>
            <Wifi size={15} /> {testing ? 'Probando…' : 'Probar conexión'}
          </Button>
          {saved && (
            <span className="flex items-center gap-1.5 text-[14px] text-[#3fb950]">
              <Check size={14} /> Guardado
            </span>
          )}
        </div>
      </div>

      <p className="mt-4 text-[13px] text-[#484f58]">
        Las facturas se envían al email de facturación del arrendatario (o al email general si no tiene uno específico).
      </p>
    </div>
  );
}

// ── Apariencia ────────────────────────────────────────────────

function AparienciaSection() {
  const { tema, setTema } = useTema();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-1">
          Tema de color
        </h2>
        <p className="text-[14px] text-[#8b949e] mb-6">
          Tema activo: <span className="text-[#e6edf3] font-medium">{TEMA_LABEL[tema]}</span>
        </p>

        <div className="flex flex-wrap gap-3" style={{ maxWidth: '920px' }}>
          {TODOS_TEMAS.map(id => {
            const [bg, accent, ok, danger] = TEMA_MUESTRAS[id];
            const activo = id === tema;
            return (
              <button
                key={id}
                onClick={() => setTema(id)}
                className="flex flex-col items-center rounded-xl transition-all"
                style={{
                  gap: '8px',
                  padding: '10px 14px 9px',
                  minWidth: '84px',
                  background: activo ? 'var(--color-accent-bg)' : 'var(--color-surface2)',
                  border: activo ? '2px solid var(--color-accent)' : '2px solid var(--color-border)',
                  boxShadow: activo ? '0 0 0 3px var(--color-accent-bg)' : 'none',
                  cursor: 'pointer',
                }}
              >
                <div
                  className="grid grid-cols-2 gap-[3px]"
                  style={{ width: '40px', height: '40px' }}
                >
                  <div className="rounded-sm" style={{ background: bg, border: '1px solid rgba(0,0,0,0.15)' }} />
                  <div className="rounded-sm" style={{ background: accent }} />
                  <div className="rounded-sm" style={{ background: ok }} />
                  <div className="rounded-sm" style={{ background: danger }} />
                </div>
                <p
                  className="text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color: activo ? 'var(--color-text)' : 'var(--color-muted)', letterSpacing: '0.03em' }}
                >
                  {TEMA_LABEL[id]}
                </p>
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
  const [editingId, setEditingId] = useState<number | null>(null);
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
    setEditingId(null);
    setForm({ alias: '', iban: '', es_predeterminada: items.length === 0, notas: '' });
    setIbanError(null);
    setNuevaOpen(true);
  }

  function openEdit(c: CuentaBancaria) {
    setEditingId(c.id);
    setForm({
      alias: c.alias, iban: c.iban, es_predeterminada: c.es_predeterminada, notas: c.notas ?? '',
    });
    setIbanError(null);
    setNuevaOpen(true);
  }

  async function handleGuardar() {
    if (!activoId || !form.alias.trim() || !form.iban.trim()) return;
    if (!validarIban(form.iban)) { setIbanError('Este IBAN no es válido — revisa que esté bien escrito.'); return; }
    setIbanError(null);
    setSaving(true);
    try {
      const data = {
        titular_id: activoId, alias: form.alias.trim(), iban: form.iban.trim().toUpperCase().replace(/\s+/g, ''),
        es_predeterminada: form.es_predeterminada, notas: form.notas || null,
      };
      if (editingId !== null) await apiCuentas.actualizar(editingId, data);
      else                    await apiCuentas.crear(data);
      setNuevaOpen(false);
      setEditingId(null);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: editingId !== null ? 'No se pudo guardar' : 'No se pudo crear', kind: 'error' });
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
      await apiCuentas.actualizar(c.id, {
        titular_id: c.titular_id, alias: c.alias, iban: c.iban, es_predeterminada: true, notas: c.notas,
      });
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo actualizar', kind: 'error' });
    }
  }

  return (
    <section>
      <div className="flex items-center justify-between max-w-5xl" style={{ marginBottom: '28px' }}>
        <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">Cuentas bancarias</h2>
        {activoId && (
          <Button size="sm" variant="secondary" onClick={openNew} style={{ padding: '5px 10px', fontSize: '13px' }}>
            <Plus size={13} /> Nueva cuenta
          </Button>
        )}
      </div>
      {!activoId ? (
        <p className="text-[15px] text-[#484f58] max-w-5xl">Selecciona un titular en la barra lateral para gestionar sus cuentas.</p>
      ) : loading ? (
        <p className="text-[15px] text-[#484f58] max-w-5xl">Cargando…</p>
      ) : (
        <div className="flex flex-col gap-2 max-w-5xl">
          {items.length === 0 && !nuevaOpen && (
            <p className="text-[15px] text-[#484f58]">Sin cuentas todavía.</p>
          )}
          {items.map(c => (
            <div key={c.id} className="flex items-center gap-3 rounded-md border border-[#30363d] py-3" style={{ paddingLeft: '12px', paddingRight: '12px' }}>
              <button
                onClick={() => handlePredeterminada(c)}
                title={c.es_predeterminada ? 'Cuenta predeterminada' : 'Marcar como predeterminada'}
                className={`flex h-8 w-8 items-center justify-center rounded shrink-0 ${c.es_predeterminada ? 'text-[#d29922]' : 'text-[#484f58] hover:text-[#d29922]'}`}
              >
                <Star size={16} fill={c.es_predeterminada ? 'currentColor' : 'none'} />
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-medium text-[#e6edf3] truncate">{c.alias}</p>
                <p className="text-[14px] font-mono text-[#8b949e] truncate">{formatIban(c.iban)}</p>
              </div>
              <button onClick={() => openEdit(c)} title="Editar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3] shrink-0">
                <PencilLine size={15} />
              </button>
              <button onClick={() => handleEliminar(c)} title="Eliminar" className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149] shrink-0">
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {nuevaOpen && (
            <div className="rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[14px] font-medium text-[#8b949e]">Alias</label>
                  <input
                    value={form.alias}
                    onChange={e => setForm(f => ({ ...f, alias: e.target.value }))}
                    placeholder="Cuenta principal"
                    className="h-8 rounded-md border border-[#30363d] bg-[#0d1117] text-[15px] text-[#e6edf3] outline-none focus:border-[#58a6ff] focus:ring-1 focus:ring-[#58a6ff]/30"
                    style={{ paddingLeft: '10px', paddingRight: '10px' }}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[14px] font-medium text-[#8b949e]">IBAN</label>
                  <input
                    value={form.iban}
                    onChange={e => { setForm(f => ({ ...f, iban: e.target.value })); setIbanError(null); }}
                    placeholder="ES00 0000 0000 0000 0000 0000"
                    className={`h-8 rounded-md border bg-[#0d1117] text-[15px] font-mono text-[#e6edf3] outline-none focus:ring-1 ${
                      ibanError ? 'border-[#f85149] focus:border-[#f85149] focus:ring-[#f85149]/30' : 'border-[#30363d] focus:border-[#58a6ff] focus:ring-[#58a6ff]/30'
                    }`}
                    style={{ paddingLeft: '10px', paddingRight: '10px' }}
                  />
                  {ibanError && <p className="text-[14px] text-[#f85149]">{ibanError}</p>}
                </div>
              </div>
              <label className="flex items-center gap-2 text-[14px] text-[#8b949e]">
                <input
                  type="checkbox"
                  checked={form.es_predeterminada}
                  onChange={e => setForm(f => ({ ...f, es_predeterminada: e.target.checked }))}
                  className="accent-[#58a6ff]"
                />
                Usar como cuenta predeterminada
              </label>
              <div className="flex items-center justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => { setNuevaOpen(false); setEditingId(null); }}>Cancelar</Button>
                <Button size="sm" variant="primary" onClick={handleGuardar} disabled={saving}>
                  {saving ? 'Guardando…' : editingId !== null ? 'Guardar cambios' : 'Crear cuenta'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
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
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' });
      load(); // revertir a los valores guardados realmente
    }
  }

  const anioActual = new Date().getFullYear();

  return (
    <section>
      <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
        Series de facturación
      </h2>
      {!activoId ? (
        <p className="text-[15px] text-[#484f58] max-w-2xl">Selecciona un titular en la barra lateral para configurar sus series.</p>
      ) : loading ? (
        <p className="text-[15px] text-[#484f58] max-w-2xl">Cargando…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            {items.map(item => {
              const key = `${item.documento}-${item.tipo}`;
              return (
                <div key={key} className="rounded-xl border-2 border-[#484f58] bg-[#161b22] shadow-md flex flex-col gap-4" style={{ padding: '24px' }}>
                  <p className="text-[16px] font-semibold text-[#e6edf3]">
                    {DOC_LABEL[item.documento] ?? item.documento} · {TIPO_LABEL[item.tipo] ?? item.tipo}
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <Input
                      label="Prefijo (antes del año)"
                      value={item.prefijo}
                      onChange={e => handleChange(item.documento, item.tipo, 'prefijo', e.target.value)}
                      onBlur={() => handleSave(item)}
                      placeholder="F"
                    />
                    <Input
                      label="Numeración de inicio"
                      type="number" min="1"
                      value={item.numero_inicial}
                      onChange={e => handleChange(item.documento, item.tipo, 'numero_inicial', e.target.value)}
                      onBlur={() => handleSave(item)}
                    />
                  </div>
                  <p className="text-[14px] text-[#8b949e]">
                    Próxima: {item.prefijo}{anioActual}-{String(item.numero_inicial).padStart(4, '0')}
                  </p>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[14px] text-[#484f58] max-w-2xl">
            El prefijo y la numeración de inicio solo se pueden cambiar mientras no se haya emitido ninguna
            factura de ese tipo este ejercicio; en cuanto se emite la primera, quedan bloqueados hasta el año
            siguiente para no romper la numeración ya emitida.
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
      const res: ExportResult = await apiBackup.exportar(Array.from(selExp), ruta);
      const docMsg = res.archivos_exportados > 0
        ? `\n${res.archivos_exportados} documento${res.archivos_exportados !== 1 ? 's' : ''} adjunto${res.archivos_exportados !== 1 ? 's' : ''} incluido${res.archivos_exportados !== 1 ? 's' : ''}.`
        : '';
      await message(`Backup guardado correctamente en:\n${ruta}${docMsg}`, { title: 'Exportación completada', kind: 'info' });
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
      <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
        Backup y restauración
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl">
        {/* Exportar */}
        <div className="rounded-xl border-2 border-[#484f58] bg-[#161b22] shadow-md" style={{ padding: '24px' }}>
          <div className="flex items-center gap-2 mb-4">
            <Download size={16} className="text-[#58a6ff]" />
            <h3 className="text-[16px] font-semibold text-[#e6edf3]">Exportar backup</h3>
          </div>
          <p className="text-[14px] text-[#8b949e] mb-4">
            Selecciona los titulares cuya información quieres exportar. Se creará un archivo ZIP con los datos y documentos.
          </p>

          {/* Lista de titulares */}
          <div className="space-y-2 mb-5">
            <label className="flex items-center gap-2 cursor-pointer text-[14px] text-[#8b949e]">
              <input
                type="checkbox"
                checked={selExp.size === titulares.length && titulares.length > 0}
                onChange={toggleTodosExp}
                className="accent-[#58a6ff]"
              />
              Todos
            </label>
            {titulares.map(t => (
              <label key={t.id} className="flex items-center gap-2 cursor-pointer text-[14px] text-[#e6edf3]">
                <input
                  type="checkbox"
                  checked={selExp.has(t.id)}
                  onChange={() => toggleExp(t.id)}
                  className="accent-[#58a6ff]"
                />
                <span className="font-medium">{t.nombre}</span>
                <span className="text-[#484f58]">{t.codigo}</span>
              </label>
            ))}
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={exportar}
            disabled={selExp.size === 0 || exportando}
          >
            {exportando ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
            {exportando ? 'Exportando…' : `Exportar${selExp.size > 0 ? ` (${selExp.size})` : ''}`}
          </Button>
        </div>

        {/* Importar */}
        <div className="rounded-xl border-2 border-[#484f58] bg-[#161b22] shadow-md" style={{ padding: '24px' }}>
          <div className="flex items-center gap-2 mb-4">
            <Upload size={16} className="text-[#3fb950]" />
            <h3 className="text-[16px] font-semibold text-[#e6edf3]">Importar backup</h3>
          </div>
          <p className="text-[14px] text-[#8b949e] mb-4">
            Selecciona un archivo de backup para ver los titulares que contiene e importar los que elijas.
          </p>

          <Button variant="secondary" size="sm" onClick={elegirZip} className="mb-4">
            <Upload size={14} /> Abrir archivo de backup…
          </Button>

          {manifest && (
            <>
              <p className="text-[14px] text-[#8b949e] mb-3">
                Backup del {fDate(manifest.fecha_exportacion)}
                {' · '}{manifest.titulares_incluidos.length} titular{manifest.titulares_incluidos.length !== 1 ? 'es' : ''}
                {manifest.archivos_count > 0 && (
                  <> · {manifest.archivos_count} doc{manifest.archivos_count !== 1 ? 's' : ''} adjunto{manifest.archivos_count !== 1 ? 's' : ''}</>
                )}
              </p>
              <div className="space-y-2 mb-5">
                <label className="flex items-center gap-2 cursor-pointer text-[14px] text-[#8b949e]">
                  <input
                    type="checkbox"
                    checked={selImp.size === manifest.titulares_incluidos.length}
                    onChange={toggleTodosImp}
                    className="accent-[#58a6ff]"
                  />
                  Todos
                </label>
                {manifest.titulares_incluidos.map(t => (
                  <label key={t.id} className="flex items-center gap-2 cursor-pointer text-[14px] text-[#e6edf3]">
                    <input
                      type="checkbox"
                      checked={selImp.has(t.id)}
                      onChange={() => toggleImp(t.id)}
                      className="accent-[#58a6ff]"
                    />
                    <span className="font-medium">{t.nombre}</span>
                    <span className="text-[#484f58]">{t.codigo}</span>
                  </label>
                ))}
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={importar}
                disabled={selImp.size === 0 || importando}
              >
                {importando ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
                {importando ? 'Importando…' : `Importar${selImp.size > 0 ? ` (${selImp.size})` : ''}`}
              </Button>
            </>
          )}

          {importResult && (
            <p className="mt-3 text-[14px] whitespace-pre-wrap text-[#3fb950]">{importResult}</p>
          )}
        </div>
      </div>

      {errorMsg && (
        <p className="mt-4 text-[14px] text-[#f85149]">{errorMsg}</p>
      )}
    </section>
  );
}
