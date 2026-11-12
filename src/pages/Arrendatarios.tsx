import { useEffect, useState, useCallback } from 'react';
import { Plus, Archive, Trash2, Mail, Phone, User, Building2, Search, ExternalLink } from 'lucide-react';

import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import { arrendatarios as api } from '@/api';
import { cleanNif, formatNif } from '@/lib/utils';
import { tipoDocumento, validarNif, validarCif } from '@/lib/validaciones';
import { DocumentosBtn } from '@/components/ui/documentos-panel';
import { abrirEnVentana } from '@/lib/popout';
import type { Arrendatario } from '@/types';

const PERSONA_ORDER: Array<'fisica' | 'juridica'> = ['fisica', 'juridica'];
const PERSONA_LABEL: Record<'fisica' | 'juridica', string> = {
  fisica: 'Personas físicas',
  juridica: 'Personas jurídicas',
};

const BLANK: Partial<Omit<Arrendatario,'id'|'codigo'|'creado_en'|'modificado_en'>> = {
  tipo_persona: 'fisica',
  nombre: '',
  es_empresario: false,
  recibe_factura: true,
  pais_residencia: 'ES',
  idioma: 'es',
  forma_pago: 'transferencia',
};

export function ArrendatariosPage() {
  const [items, setItems]       = useState<Arrendatario[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tab, setTab]               = useState<'general' | 'facturacion'>('general');
  const [editing, setEditing]       = useState<Arrendatario | null>(null);
  const [saving, setSaving]         = useState(false);
  const [form, setForm]             = useState<typeof BLANK>(BLANK);
  const [errors, setErrors]         = useState<Record<string,string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await api.listar()); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    return !q ||
      i.nombre.toLowerCase().includes(q) ||
      i.codigo.toLowerCase().includes(q) ||
      (i.nif ?? '').toLowerCase().includes(q) ||
      (i.email ?? '').toLowerCase().includes(q);
  });
  const ordenados = [...filtered].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const grupos = PERSONA_ORDER
    .map(tipo => ({ tipo, items: ordenados.filter(a => a.tipo_persona === tipo) }))
    .filter(g => g.items.length > 0);

  function openNew() {
    setEditing(null);
    setForm(BLANK);
    setErrors({});
    setTab('general');
    setDialogOpen(true);
  }

  async function openEdit(a: Arrendatario) {
    setEditing(a);
    setTab('general');
    setForm({
      tipo_persona: a.tipo_persona as 'fisica'|'juridica',
      nombre: a.nombre,
      nif: a.nif ?? undefined,
      nombre_comercial: a.nombre_comercial ?? undefined,
      es_empresario: a.es_empresario,
      telefono: a.telefono ?? undefined,
      email: a.email ?? undefined,
      direccion: a.direccion ?? undefined,
      cp: a.cp ?? undefined,
      municipio: a.municipio ?? undefined,
      provincia: a.provincia ?? undefined,
      pais_residencia: a.pais_residencia,
      idioma: a.idioma,
      email_facturacion: a.email_facturacion ?? undefined,
      forma_pago: a.forma_pago,
      iva_defecto: a.iva_defecto ?? undefined,
      retencion_defecto: a.retencion_defecto ?? undefined,
      recibe_factura: a.recibe_factura,
      notas: a.notas ?? undefined,
    });
    setErrors({});
    setDialogOpen(true);
  }

  function validate() {
    const e: Record<string,string> = {};
    if (!form.nombre?.trim()) e.nombre = 'El nombre es obligatorio';
    const nif = cleanNif(form.nif ?? '');
    if (nif) {
      const tipo = tipoDocumento(nif);
      if (tipo === 'desconocido') {
        e.nif = 'Formato de NIF/NIE/CIF no reconocido';
      } else if (tipo === 'nif' && form.tipo_persona === 'juridica') {
        e.nif = 'Una empresa debe identificarse con CIF, no con NIF/NIE';
      } else if (tipo === 'cif' && form.tipo_persona === 'fisica') {
        e.nif = 'Una persona física debe identificarse con NIF/NIE, no con CIF';
      } else if (tipo === 'nif' && !validarNif(nif)) {
        e.nif = 'NIF/NIE inválido: la letra de control no coincide';
      } else if (tipo === 'cif' && !validarCif(nif)) {
        e.nif = 'CIF inválido: el carácter de control no coincide';
      }
    }
    return e;
  }

  async function handleSave() {
    const e = validate();
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const input = {
        tipo_persona: form.tipo_persona ?? 'fisica',
        nombre: form.nombre!.trim(),
        nif: cleanNif(form.nif ?? '') || null,
        nombre_comercial: form.nombre_comercial?.trim() || null,
        es_empresario: form.es_empresario ?? false,
        telefono: form.telefono?.trim() || null,
        email: form.email?.trim() || null,
        direccion: form.direccion?.trim() || null,
        cp: form.cp?.trim() || null,
        municipio: form.municipio?.trim() || null,
        provincia: form.provincia?.trim() || null,
        domicilio_fiscal: null,
        pais_residencia: form.pais_residencia ?? 'ES',
        idioma: form.idioma ?? 'es',
        email_facturacion: form.email_facturacion?.trim() || null,
        forma_pago: form.forma_pago ?? 'transferencia',
        iban: null,
        iva_defecto: form.iva_defecto ?? null,
        retencion_defecto: form.retencion_defecto ?? null,
        recibe_factura: form.recibe_factura ?? true,
        estado: 'activo' as const,
        notas: form.notas?.trim() || null,
        archivado_en: null,
      };
      if (editing) await api.actualizar(editing.id, input);
      else         await api.crear(input);
      setDialogOpen(false);
      await load();
    } catch (err) { console.error(err); }
    finally { setSaving(false); }
  }

  async function handleArchivar(a: Arrendatario) {
    const ok = await confirm(`¿Archivar al arrendatario "${a.nombre}"?`, { title: 'Archivar arrendatario', kind: 'warning' });
    if (!ok) return;
    try { await api.archivar(a.id); await load(); }
    catch (e) { console.error(e); }
  }

  async function handleEliminar(a: Arrendatario) {
    const ok = await confirm(`¿Eliminar definitivamente a "${a.nombre}"? Esta acción no se puede deshacer.`, { title: 'Eliminar arrendatario', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminar(a.id); await load(); }
    catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se puede eliminar', kind: 'error' });
    }
  }

  return (
    <>
      <PageHeader
        title="Arrendatarios"
        subtitle={loading ? '' : `${items.filter(i=>i.estado==='activo').length} activos`}
        actions={
          <>
            <button
              onClick={() => abrirEnVentana('arrendatarios-popout', '/arrendatarios', 'Arrendatarios')}
              title="Abrir en ventana separada"
              className="flex items-center justify-center w-7 h-7 rounded text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#30363d] transition-colors"
            >
              <ExternalLink size={15} />
            </button>
            <Button size="sm" variant="primary" onClick={openNew}>
              <Plus size={15} /> Nuevo arrendatario
            </Button>
          </>
        }
      />

      {/* Search bar */}
      <div className="border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input
            type="text"
            placeholder="Buscar por nombre, NIF…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
        ) : filtered.length === 0 ? (
          <EmptyState hasItems={items.length > 0} onNew={openNew} />
        ) : (
          <div className="pb-8">
            {grupos.map(g => (
              <div key={g.tipo}>
                <div className="flex items-center gap-2.5" style={{ padding: '20px 27px 10px 32px' }}>
                  <span className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">
                    {PERSONA_LABEL[g.tipo]}
                  </span>
                  <span className="text-[13px] text-[#484f58]">({g.items.length})</span>
                  <div className="h-px flex-1 bg-[#21262d]" />
                </div>
                <div
                  className="grid gap-3"
                  style={{
                    paddingLeft: '32px', paddingRight: '27px',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                  }}
                >
                  {g.items.map(a => (
                    <ArrendatarioCard
                      key={a.id}
                      item={a}
                      onOpen={() => openEdit(a)}
                      onArchivar={() => handleArchivar(a)}
                      onEliminar={() => handleEliminar(a)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? `Editar ${editing.codigo}` : 'Nuevo arrendatario'}
          description={editing ? editing.nombre : 'Inquilino o empresa que figura en los contratos'}
          className="max-w-2xl"
        >
          <div className="flex gap-5">
            <div className="flex-1 min-w-0">
          <div className="flex gap-6 border-b border-[#30363d] mb-0">
            {([['general', 'General'], ['facturacion', 'Facturación']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="pb-2.5 text-[15px] font-medium transition-colors"
                style={{
                  color: tab === id ? '#e6edf3' : '#8b949e',
                  borderBottom: tab === id ? '2px solid #58a6ff' : '2px solid transparent',
                  background: 'transparent',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Los dos paneles ocupan la misma celda de grid (uno oculto con
              visibility, no con display) para que el alto del diálogo lo
              fije siempre el panel más alto (General) y no salte al
              cambiar de pestaña. */}
          <div style={{ display: 'grid', paddingTop: '24px' }}>
            <div
              className="flex flex-col gap-4"
              style={{ gridArea: '1 / 1', visibility: tab === 'general' ? 'visible' : 'hidden', pointerEvents: tab === 'general' ? 'auto' : 'none' }}
              aria-hidden={tab !== 'general'}
            >
              <div className="grid grid-cols-2 gap-4">
                <Select label="Tipo de persona" value={form.tipo_persona ?? 'fisica'} onChange={e => setForm(f=>({...f,tipo_persona:e.target.value as 'fisica'|'juridica'}))}>
                  <SelectOption value="fisica">Persona física</SelectOption>
                  <SelectOption value="juridica">Persona jurídica</SelectOption>
                </Select>
                <Input label="NIF / NIE / CIF" value={formatNif(form.nif ?? '')} onChange={e => setForm(f=>({...f,nif:cleanNif(e.target.value)}))} placeholder="00.000.000-A" className="font-mono" error={errors.nif} />
              </div>
              <Input label="Nombre completo" required value={form.nombre ?? ''} onChange={e => setForm(f=>({...f,nombre:e.target.value}))} error={errors.nombre} placeholder="Nombre del arrendatario" />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Teléfono" type="tel" value={form.telefono ?? ''} onChange={e => setForm(f=>({...f,telefono:e.target.value}))} placeholder="+34 600 000 000" />
                <Input label="Email" type="email" value={form.email ?? ''} onChange={e => setForm(f=>({...f,email:e.target.value}))} placeholder="email@ejemplo.com" />
              </div>
              <Input label="Dirección" value={form.direccion ?? ''} onChange={e => setForm(f=>({...f,direccion:e.target.value}))} placeholder="Dirección de correspondencia" />
              <div className="grid grid-cols-3 gap-4">
                <Input label="Código postal" value={form.cp ?? ''} onChange={e => setForm(f=>({...f,cp:e.target.value}))} placeholder="28001" maxLength={10} />
                <Input label="Municipio" value={form.municipio ?? ''} onChange={e => setForm(f=>({...f,municipio:e.target.value}))} placeholder="Madrid" />
                <Input label="Provincia" value={form.provincia ?? ''} onChange={e => setForm(f=>({...f,provincia:e.target.value}))} placeholder="Madrid" />
              </div>
              <div className="flex items-center gap-2 py-1.5">
                <input
                  type="checkbox"
                  id="es_empresario"
                  checked={form.es_empresario ?? false}
                  onChange={e => setForm(f=>({...f,es_empresario:e.target.checked}))}
                  className="w-4 h-4 accent-[#58a6ff]"
                />
                <label htmlFor="es_empresario" className="text-[16px] text-[#e6edf3] cursor-pointer select-none">
                  Es empresario / profesional (afecta a la aplicación de IVA)
                </label>
              </div>
              <Textarea label="Notas" value={form.notas ?? ''} onChange={e => setForm(f=>({...f,notas:e.target.value}))} rows={2} placeholder="Observaciones…" />
            </div>

            <div
              className="flex flex-col gap-4"
              style={{ gridArea: '1 / 1', visibility: tab === 'facturacion' ? 'visible' : 'hidden', pointerEvents: tab === 'facturacion' ? 'auto' : 'none' }}
              aria-hidden={tab !== 'facturacion'}
            >
              <div className="flex items-start gap-2 py-1.5">
                <input
                  type="checkbox"
                  id="recibe_factura"
                  checked={form.recibe_factura ?? true}
                  onChange={e => setForm(f => ({ ...f, recibe_factura: e.target.checked }))}
                  className="w-4 h-4 mt-0.5 accent-[#58a6ff]"
                />
                <div className="flex flex-col">
                  <label htmlFor="recibe_factura" className="text-[16px] text-[#e6edf3] cursor-pointer select-none leading-tight">
                    Recibe factura
                  </label>
                  <span className="text-[13px] text-[#8b949e]">Desmarcar para arrendatarios particulares sin facturación</span>
                </div>
              </div>

              <Select label="Forma de pago" value={form.forma_pago ?? 'transferencia'} onChange={e => setForm(f => ({ ...f, forma_pago: e.target.value }))}>
                <SelectOption value="recibo">Recibo</SelectOption>
                <SelectOption value="transferencia">Transferencia</SelectOption>
                <SelectOption value="pagare">Pagaré</SelectOption>
                <SelectOption value="efectivo">Efectivo</SelectOption>
              </Select>

              <Select
                label="IVA por defecto al crear un contrato con él"
                value={form.iva_defecto != null ? String(form.iva_defecto) : ''}
                onChange={e => setForm(f => ({ ...f, iva_defecto: e.target.value === '' ? null : Number(e.target.value) }))}
              >
                <SelectOption value="">Sin indicar</SelectOption>
                <SelectOption value="2100">21 % — General</SelectOption>
                <SelectOption value="1000">10 % — Reducido</SelectOption>
                <SelectOption value="400">4 % — Superreducido</SelectOption>
                <SelectOption value="0">0 % — Exento</SelectOption>
              </Select>

              <Input
                label="Retención IRPF por defecto (%) al crear un contrato con él"
                type="number" min="0" max="100" step="0.01"
                value={form.retencion_defecto != null ? String(form.retencion_defecto / 100) : ''}
                onChange={e => {
                  const v = e.target.value;
                  setForm(f => ({ ...f, retencion_defecto: v === '' ? null : Math.round(parseFloat(v) * 100) }));
                }}
                placeholder="19"
              />

            </div>
          </div>
            </div>

            {/* Panel vertical de acciones — separado del formulario por una
                línea con relieve (sombra interior clara + oscura). */}
            <div
              className="flex w-40 shrink-0 flex-col gap-3 pl-5"
              style={{
                borderLeft: '1px solid #30363d',
                boxShadow: 'inset 2px 0 2px -1px rgba(0,0,0,0.5), inset 1px 0 0 rgba(255,255,255,0.04)',
                paddingTop: '28px',
              }}
            >
              <span className="block w-full text-center text-[11px] font-semibold uppercase tracking-widest text-[#484f58]">
                Acciones
              </span>
              {editing ? (
                <DocumentosBtn entidadTipo="arrendatario" entidadId={editing.id} size="lg" />
              ) : (
                <p className="text-[13px] text-[#484f58]">
                  Guarda primero el arrendatario para poder anexar documentos.
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button size="sm" variant="secondary">Cancelar</Button>
            </DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear arrendatario'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Tarjeta de arrendatario ─────────────────────────────────────
// Toda la tarjeta es el botón de "editar"; documentos vive en el panel
// lateral del formulario. Archivar/eliminar quedan en la franja inferior,
// que corta la propagación del clic para no abrir el formulario.

function ArrendatarioCard({
  item, onOpen, onArchivar, onEliminar,
}: {
  item:       Arrendatario;
  onOpen:     () => void;
  onArchivar: () => void;
  onEliminar: () => void;
}) {
  const archivado = item.estado === 'archivado';
  const Icon = item.tipo_persona === 'juridica' ? Building2 : User;

  return (
    <div
      role={archivado ? undefined : 'button'}
      tabIndex={archivado ? undefined : 0}
      onClick={archivado ? undefined : onOpen}
      onKeyDown={archivado ? undefined : (e) => { if (e.key === 'Enter') onOpen(); }}
      title={archivado ? 'Archivado' : 'Activo'}
      className={`group relative flex flex-col gap-3 rounded-lg border bg-[#161b22] transition-colors ${
        archivado ? 'opacity-55 border-[#30363d]' : 'cursor-pointer border-[#30363d] hover:border-[#58a6ff]/60 hover:bg-[#1c2128]'
      }`}
      style={{ padding: '18px 20px' }}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon size={16} className="mt-0.5 shrink-0 text-[#484f58]" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12.5px] text-[#484f58]">{item.codigo}</p>
          <p className="font-semibold text-[16px] text-[#e6edf3] leading-tight truncate">{item.nombre}</p>
          {item.nombre_comercial && (
            <p className="text-[13.5px] text-[#8b949e] truncate">{item.nombre_comercial}</p>
          )}
        </div>
        {item.es_empresario && item.tipo_persona === 'fisica' && (
          <Badge variant="default" className="shrink-0">Empresario</Badge>
        )}
      </div>

      {item.nif && (
        <p className="font-mono text-[14px] text-[#8b949e]">{formatNif(item.nif)}</p>
      )}

      {(item.email || item.telefono) && (
        <div className="flex flex-col gap-1">
          {item.email && (
            <span className="flex items-center gap-1.5 text-[14px] text-[#8b949e] truncate">
              <Mail size={13} className="opacity-50 shrink-0" />{item.email}
            </span>
          )}
          {item.telefono && (
            <span className="flex items-center gap-1.5 text-[14px] text-[#8b949e] truncate">
              <Phone size={13} className="opacity-50 shrink-0" />{item.telefono}
            </span>
          )}
        </div>
      )}

      {/* Franja de acciones — no abre el formulario */}
      <div
        className="mt-auto flex items-center justify-end gap-1 border-t border-[#21262d] pt-2.5"
        onClick={e => e.stopPropagation()}
      >
        {!archivado && (
          <button
            onClick={onArchivar}
            className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
            title="Archivar"
          >
            <Archive size={15} />
          </button>
        )}
        <button
          onClick={onEliminar}
          className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
          title="Eliminar definitivamente"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}

function EmptyState({ hasItems, onNew }: { hasItems: boolean; onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <User size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin arrendatarios todavía'}</p>
        <p className="text-[15px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Añade los inquilinos de tus contratos'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={15} /> Nuevo arrendatario</Button>}
    </div>
  );
}
