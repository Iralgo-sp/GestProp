import { useCallback, useEffect, useState } from 'react';
import { Save, Check, Moon, Contrast, Sun, Plus, Star, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button }     from '@/components/ui/button';
import { Input }      from '@/components/ui/input';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  config as api, series as apiSeries, type SerieConfigItem,
  cuentas as apiCuentas, type CuentaBancaria,
} from '@/api';
import { useTema, TEMA_LABEL, type Tema } from '@/context/ThemeContext';
import { useTitular } from '@/context/TitularContext';
import { validarIban } from '@/lib/validaciones';

const TEMA_ICON: Record<Tema, React.ReactNode> = {
  oscuro:     <Moon size={18} strokeWidth={1.8} />,
  intermedio: <Contrast size={18} strokeWidth={1.8} />,
  claro:      <Sun size={18} strokeWidth={1.8} />,
};

const TEMA_NEXT: Record<Tema, Tema> = {
  oscuro: 'intermedio',
  intermedio: 'claro',
  claro: 'oscuro',
};

const CAMPOS = [
  { key: 'factura_pie',       label: 'Texto en pie de factura',              tipo: 'text',  grupo: 'Facturación' },
  { key: 'factura_vencimiento_dias', label: 'Días de vencimiento por defecto', tipo: 'number', grupo: 'Facturación' },
  { key: 'alerta_revision_dias', label: 'Días de antelación — revisiones de renta', tipo: 'number', grupo: 'Alertas' },
  { key: 'alerta_vencimiento_dias', label: 'Días de antelación — contratos por vencer', tipo: 'number', grupo: 'Alertas' },
] as const;

const GRUPOS = ['Facturación', 'Alertas'] as const;

export function ConfiguracionPage() {
  const { tema, siguiente, setTema } = useTema();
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
        actions={
          <Button size="sm" variant="primary" onClick={saveAll} disabled={saving !== null}>
            <Save size={13} /> {saving === 'all' ? 'Guardando…' : 'Guardar todo'}
          </Button>
        }
      />

      <div className="flex-1 overflow-y-auto py-5 space-y-8" style={{ paddingLeft: '48px', paddingRight: '32px' }}>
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

            {/* Apariencia */}
            <section>
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-[#484f58] mb-4">
                Apariencia
              </h2>
              <div className="flex items-center gap-5 max-w-2xl">
                <button
                  onClick={siguiente}
                  className="flex items-center justify-center w-12 h-12 rounded-xl border border-[#484f58] bg-[#0d1117] text-[#8b949e] hover:text-[#58a6ff] hover:border-[#58a6ff] transition-colors"
                  title={`Siguiente tema: ${TEMA_LABEL[TEMA_NEXT[tema]]}`}
                >
                  {TEMA_ICON[tema]}
                </button>
                <div>
                  <p className="text-[14px] font-medium text-[#e6edf3]">
                    Tema: <span className="text-[#58a6ff]">{TEMA_LABEL[tema]}</span>
                  </p>
                  <p className="text-[12px] text-[#8b949e] mt-0.5">
                    Siguiente: {TEMA_LABEL[TEMA_NEXT[tema]]} — pulsa el icono para cambiar
                  </p>
                </div>

                {/* Muestra de los tres temas */}
                <div className="flex gap-2 ml-4">
                  {(['oscuro', 'intermedio', 'claro'] as Tema[]).map(t => (
                    <button
                      key={t}
                      onClick={() => setTema(t)}
                      title={TEMA_LABEL[t]}
                      className={`w-8 h-8 rounded-lg border-2 transition-all ${
                        t === tema ? 'border-[#58a6ff] scale-110' : 'border-[#30363d] opacity-60 hover:opacity-100'
                      }`}
                      style={{
                        background: t === 'oscuro' ? '#0f1117' : t === 'intermedio' ? '#1f2937' : '#e8eaed',
                      }}
                    />
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </>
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
