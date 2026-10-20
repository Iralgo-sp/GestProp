import { useEffect, useState } from 'react';
import { Save, Check, Moon, Contrast, Sun } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button }     from '@/components/ui/button';
import { Input }      from '@/components/ui/input';
import { config as api } from '@/api';
import { useTema, TEMA_LABEL, type Tema } from '@/context/ThemeContext';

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
  { key: 'empresa_nombre',    label: 'Nombre de la empresa / propietario',   tipo: 'text',  grupo: 'Identidad' },
  { key: 'empresa_nif',       label: 'NIF / CIF',                            tipo: 'text',  grupo: 'Identidad' },
  { key: 'empresa_email',     label: 'Email de contacto',                    tipo: 'email', grupo: 'Identidad' },
  { key: 'empresa_telefono',  label: 'Teléfono',                             tipo: 'tel',   grupo: 'Identidad' },
  { key: 'empresa_direccion', label: 'Dirección fiscal',                     tipo: 'text',  grupo: 'Identidad' },
  { key: 'empresa_cp',        label: 'Código postal',                        tipo: 'text',  grupo: 'Identidad' },
  { key: 'empresa_municipio', label: 'Municipio',                            tipo: 'text',  grupo: 'Identidad' },
  { key: 'factura_pie',       label: 'Texto en pie de factura',              tipo: 'text',  grupo: 'Facturación' },
  { key: 'factura_vencimiento_dias', label: 'Días de vencimiento por defecto', tipo: 'number', grupo: 'Facturación' },
  { key: 'iban',              label: 'IBAN para cobros',                     tipo: 'text',  grupo: 'Facturación' },
  { key: 'alerta_revision_dias', label: 'Días de antelación — revisiones de renta', tipo: 'number', grupo: 'Alertas' },
  { key: 'alerta_vencimiento_dias', label: 'Días de antelación — contratos por vencer', tipo: 'number', grupo: 'Alertas' },
] as const;

const GRUPOS = ['Identidad', 'Facturación', 'Alertas'] as const;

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
        subtitle="Datos de la empresa y preferencias generales"
        actions={
          <Button size="sm" variant="primary" onClick={saveAll} disabled={saving !== null}>
            <Save size={13} /> {saving === 'all' ? 'Guardando…' : 'Guardar todo'}
          </Button>
        }
      />

      <div className="flex-1 overflow-y-auto px-8 py-5 space-y-8">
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
