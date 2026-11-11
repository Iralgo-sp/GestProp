import { useEffect, useState, useCallback } from 'react';
import { Plus, PencilLine, Archive, ArchiveRestore, Trash2, Mail, Phone, User, Building, FolderOpen, X, Wifi, Save, Check } from 'lucide-react';
import { open as elegirCarpeta } from '@tauri-apps/plugin-dialog';

import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import { titulares as api, email as apiEmail, type ConfigEmail } from '@/api';
import type { Titular } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { tipoDocumento, validarNif, validarCif } from '@/lib/validaciones';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';
import { cleanNif, formatNif } from '@/lib/utils';


const BLANK: Partial<Omit<Titular,'id'|'codigo'|'creado_en'|'modificado_en'>> = {
  tipo_persona: 'fisica',
  nombre: '',
  pais_residencia: 'ES',
  regimen_iva: 'general',
  deducibilidad_iva: 'total',
  idioma: 'es',
  plazo_pago_dias: 30,
  carpeta_documentos: null,
  smtp_host: null,
  smtp_port: null,
  smtp_usuario: null,
  smtp_password: null,
  smtp_seguridad: null,
  nombre_remitente: null,
  email_remitente: null,
  cuerpo_email: null,
};

export function TitularesPage() {
  const { recargar: recargarSidebar } = useTitular();
  const [items, setItems]       = useState<Titular[]>([]);
  const [loading, setLoading]   = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing]       = useState<Titular | null>(null);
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

  function openNew() {
    setEditing(null);
    setForm(BLANK);
    setErrors({});
    setDialogOpen(true);
  }

  function openEdit(t: Titular) {
    setEditing(t);
    setForm({
      tipo_persona: t.tipo_persona as 'fisica' | 'juridica',
      nombre: t.nombre,
      nif: t.nif ?? undefined,
      nombre_comercial: t.nombre_comercial ?? undefined,
      telefono: t.telefono ?? undefined,
      email: t.email ?? undefined,
      direccion: t.direccion ?? undefined,
      cp: t.cp ?? undefined,
      municipio: t.municipio ?? undefined,
      provincia: t.provincia ?? undefined,
      pais_residencia: t.pais_residencia,
      regimen_iva: t.regimen_iva as 'general'|'simplificado'|'recargo_equivalencia'|'exento'|'otro',
      deducibilidad_iva: t.deducibilidad_iva as 'total'|'no_deducible'|'prorrata'|'pendiente',
      email_facturacion: t.email_facturacion ?? undefined,
      idioma: t.idioma,
      plazo_pago_dias: t.plazo_pago_dias,
      carpeta_documentos: t.carpeta_documentos,
      notas: t.notas ?? undefined,
      smtp_host:        t.smtp_host,
      smtp_port:        t.smtp_port,
      smtp_usuario:     t.smtp_usuario,
      smtp_password:    t.smtp_password,
      smtp_seguridad:   t.smtp_seguridad,
      nombre_remitente: t.nombre_remitente,
      email_remitente:  t.email_remitente,
      cuerpo_email:     t.cuerpo_email,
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
        telefono: form.telefono?.trim() || null,
        email: form.email?.trim() || null,
        direccion: form.direccion?.trim() || null,
        cp: form.cp?.trim() || null,
        municipio: form.municipio?.trim() || null,
        provincia: form.provincia?.trim() || null,
        domicilio_fiscal: null,
        pais_residencia: form.pais_residencia ?? 'ES',
        regimen_iva: form.regimen_iva ?? 'general',
        deducibilidad_iva: form.deducibilidad_iva ?? 'total',
        email_facturacion: form.email_facturacion?.trim() || null,
        logotipo_ruta: null,
        idioma: form.idioma ?? 'es',
        plazo_pago_dias: Number(form.plazo_pago_dias ?? 30),
        carpeta_documentos: form.carpeta_documentos?.trim() || null,
        estado: 'activo' as const,
        notas: form.notas?.trim() || null,
        archivado_en: null,
        smtp_host:        form.smtp_host?.trim() || null,
        smtp_port:        form.smtp_port?.trim() || null,
        smtp_usuario:     form.smtp_usuario?.trim() || null,
        smtp_password:    form.smtp_password || null,
        smtp_seguridad:   form.smtp_seguridad || null,
        nombre_remitente: form.nombre_remitente?.trim() || null,
        email_remitente:  form.email_remitente?.trim() || null,
        cuerpo_email:     form.cuerpo_email?.trim() || null,
      };
      if (editing) await api.actualizar(editing.id, input);
      else         await api.crear(input);
      setDialogOpen(false);
      await load();
      recargarSidebar();
    } catch (err) { console.error(err); }
    finally { setSaving(false); }
  }

  async function handleArchivar(t: Titular) {
    const ok = await confirm(`¿Archivar el titular "${t.nombre}"?`, { title: 'Archivar titular', kind: 'warning' });
    if (!ok) return;
    try { await api.archivar(t.id); await load(); recargarSidebar(); }
    catch (e) { console.error(e); }
  }

  async function handleDesarchivar(t: Titular) {
    const ok = await confirm(`¿Restaurar el titular "${t.nombre}"?`, { title: 'Restaurar titular', kind: 'info' });
    if (!ok) return;
    try { await api.desarchivar(t.id); await load(); recargarSidebar(); }
    catch (e) { console.error(e); }
  }

  async function handleEliminar(t: Titular) {
    const ok = await confirm(`¿Eliminar definitivamente el titular "${t.nombre}"? Esta acción no se puede deshacer.`, { title: 'Eliminar titular', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminar(t.id); await load(); recargarSidebar(); }
    catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se puede eliminar', kind: 'error' });
    }
  }

  const activos    = items.filter(t => t.estado === 'activo');
  const archivados = items.filter(t => t.estado === 'archivado');

  return (
    <>
      <PageHeader
        title="Titulares"
        subtitle={loading ? '' : `${activos.length} activo${activos.length !== 1 ? 's' : ''}`}
        actions={
          <Button size="sm" variant="primary" onClick={openNew}>
            <Plus size={15} /> Nuevo titular
          </Button>
        }
      />

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">Cargando…</div>
        ) : items.length === 0 ? (
          <EmptyState onNew={openNew} />
        ) : (
          <>
            {activos.length > 0 && (
              <TitularList items={activos} onEdit={openEdit} onArchivar={handleArchivar} onEliminar={handleEliminar} />
            )}
            {archivados.length > 0 && (
              <section className="py-4" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
                <h3 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
                  Archivados ({archivados.length})
                </h3>
                <TitularList items={archivados} onEdit={openEdit} onArchivar={() => {}} onDesarchivar={handleDesarchivar} onEliminar={handleEliminar} archived />
              </section>
            )}
          </>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? `Editar ${editing.codigo}` : 'Nuevo titular'}
          description={editing ? editing.nombre : 'Propietario o sociedad que figura en las facturas'}
          className="max-w-xl"
        >
          <TitularForm
            form={form}
            errors={errors}
            editingId={editing?.id ?? null}
            onChange={(k, v) => setForm(f => ({ ...f, [k]: v }))}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button size="sm" variant="secondary">Cancelar</Button>
            </DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear titular'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Lista ─────────────────────────────────────────────────────

function TitularList({
  items: rawItems, onEdit, onArchivar, onDesarchivar, onEliminar, archived = false,
}: {
  items:          Titular[];
  onEdit:         (t: Titular) => void;
  onArchivar:     (t: Titular) => void;
  onDesarchivar?: (t: Titular) => void;
  onEliminar:     (t: Titular) => void;
  archived?:      boolean;
}) {
  const { sorted, sortField, sortDir, onSort } = useSort(rawItems, 'sort:titulares');
  return (
    <table className="w-full text-[16px]">
      <thead className="sticky top-0 z-10 bg-[#0d1117]">
        <tr className="border-b border-[#30363d] text-left">
          <SortTh label="Código"   sortKey="codigo"      current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" style={{ paddingLeft: '32px' }} />
          <SortTh label="Nombre"   sortKey="nombre"      current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
          <SortTh label="NIF"      sortKey="nif"         current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
          <SortTh label="Contacto" sortKey="email"       current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
          <SortTh label="IVA"      sortKey="regimen_iva" current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
          <th className="px-8 py-2.5 w-20"></th>
        </tr>
      </thead>
      <tbody>
        {sorted.map(t => (
          <tr key={t.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
            <td className="px-8 py-3" style={{ paddingLeft: '32px' }}>
              <span className="font-mono text-[15px] text-[#8b949e]">{t.codigo}</span>
            </td>
            <td className="px-8 py-3">
              <div className="flex items-center gap-2">
                {t.tipo_persona === 'juridica'
                  ? <Building size={15} className="text-[#484f58] shrink-0" />
                  : <User size={15} className="text-[#484f58] shrink-0" />
                }
                <div>
                  <p className={`font-medium leading-tight ${archived ? 'text-[#8b949e]' : 'text-[#e6edf3]'}`}>{t.nombre}</p>
                  {t.nombre_comercial && (
                    <p className="text-[14px] text-[#8b949e] mt-0.5">{t.nombre_comercial}</p>
                  )}
                </div>
              </div>
            </td>
            <td className="px-8 py-3">
              <span className="font-mono text-[15px] text-[#8b949e]">{t.nif ? formatNif(t.nif) : '—'}</span>
            </td>
            <td className="px-8 py-3">
              <div className="flex flex-col gap-1">
                {t.email && (
                  <span className="flex items-center gap-1.5 text-[15px] text-[#8b949e]">
                    <Mail size={13} className="opacity-50" />{t.email}
                  </span>
                )}
                {t.telefono && (
                  <span className="flex items-center gap-1.5 text-[15px] text-[#8b949e]">
                    <Phone size={13} className="opacity-50" />{t.telefono}
                  </span>
                )}
                {!t.email && !t.telefono && <span className="text-[#484f58]">—</span>}
              </div>
            </td>
            <td className="px-8 py-3">
              <Badge variant="muted">{t.regimen_iva.replace('_', ' ')}</Badge>
            </td>
            <td className="px-8 py-3">
              <div className="flex items-center gap-1.5 ">
                {archived ? (
                  <>
                    <button onClick={() => onDesarchivar?.(t)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]" title="Restaurar">
                      <ArchiveRestore size={15} />
                    </button>
                    <button onClick={() => onEliminar(t)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Eliminar definitivamente">
                      <Trash2 size={15} />
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => onEdit(t)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]" title="Editar">
                      <PencilLine size={15} />
                    </button>
                    <button onClick={() => onArchivar(t)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Archivar">
                      <Archive size={15} />
                    </button>
                    <button onClick={() => onEliminar(t)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Eliminar definitivamente">
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Formulario ────────────────────────────────────────────────

function TitularForm({
  form, errors, editingId, onChange,
}: {
  form:      typeof BLANK;
  errors:    Record<string,string>;
  editingId: number | null;
  onChange:  (k: string, v: unknown) => void;
}) {
  const [tab, setTab] = useState<'datos' | 'correo'>('datos');

  return (
    <div className="flex flex-col gap-0">
      {/* ── Barra de pestañas ── */}
      <div className="flex gap-6 mb-5 border-b border-[#30363d]">
        {(['datos', 'correo'] as const).map(id => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="pb-2.5 text-[14px] font-medium transition-colors"
            style={{
              color:        tab === id ? 'var(--color-text, #e6edf3)' : '#8b949e',
              borderBottom: tab === id ? '2px solid var(--color-accent, #58a6ff)' : '2px solid transparent',
              background:   'transparent',
            }}
          >
            {id === 'datos' ? 'Datos' : 'Correo'}
          </button>
        ))}
      </div>

      {/* ── Contenedor solapado — el grid mantiene la altura del más alto ── */}
      <div style={{ display: 'grid' }}>

      {/* ── Pestaña Datos ── */}
      <div className="flex flex-col gap-4" style={{ gridArea: '1/1', visibility: tab === 'datos' ? 'visible' : 'hidden' }}>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Tipo de persona" value={form.tipo_persona ?? 'fisica'} onChange={e => onChange('tipo_persona', e.target.value)}>
              <SelectOption value="fisica">Persona física</SelectOption>
              <SelectOption value="juridica">Persona jurídica</SelectOption>
            </Select>
            <Input
              label="NIF / CIF"
              value={formatNif(form.nif ?? '')}
              onChange={e => onChange('nif', cleanNif(e.target.value))}
              error={errors.nif}
              placeholder={form.tipo_persona === 'juridica' ? 'B-00000000' : '00.000.000-A'}
              className="font-mono"
            />
          </div>

          <Input label="Nombre completo / razón social" required value={form.nombre ?? ''} onChange={e => onChange('nombre', e.target.value)} error={errors.nombre} placeholder="Nombre tal como aparece en facturas" />

          <div className="grid grid-cols-2 gap-4">
            <Input label="Teléfono" type="tel" value={form.telefono ?? ''} onChange={e => onChange('telefono', e.target.value)} placeholder="+34 600 000 000" />
            <Input label="Email" type="email" value={form.email ?? ''} onChange={e => onChange('email', e.target.value)} placeholder="contacto@ejemplo.com" />
          </div>

          <Input label="Calle y número" value={form.direccion ?? ''} onChange={e => onChange('direccion', e.target.value)} placeholder="Calle Mayor, 12, 3.º A" />

          <div className="grid grid-cols-3 gap-4">
            <Input label="Código postal" value={form.cp ?? ''} onChange={e => onChange('cp', e.target.value)} placeholder="28001" maxLength={10} />
            <Input label="Municipio" value={form.municipio ?? ''} onChange={e => onChange('municipio', e.target.value)} placeholder="Madrid" />
            <Input label="Provincia" value={form.provincia ?? ''} onChange={e => onChange('provincia', e.target.value)} placeholder="Madrid" />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <Select label="Régimen IVA" value={form.regimen_iva ?? 'general'} onChange={e => onChange('regimen_iva', e.target.value)}>
              <SelectOption value="general">General</SelectOption>
              <SelectOption value="simplificado">Simplificado</SelectOption>
              <SelectOption value="recargo_equivalencia">Recargo equiv.</SelectOption>
              <SelectOption value="exento">Exento</SelectOption>
              <SelectOption value="otro">Otro</SelectOption>
            </Select>
            <Select label="Deducibilidad IVA" value={form.deducibilidad_iva ?? 'total'} onChange={e => onChange('deducibilidad_iva', e.target.value)}>
              <SelectOption value="total">Total</SelectOption>
              <SelectOption value="no_deducible">No deducible</SelectOption>
              <SelectOption value="prorrata">Prorrata</SelectOption>
              <SelectOption value="pendiente">Pendiente</SelectOption>
            </Select>
            <Input label="Plazo de pago (días)" type="number" min="0" max="365" value={form.plazo_pago_dias ?? 30} onChange={e => onChange('plazo_pago_dias', Number(e.target.value))} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[14px] font-medium text-[#8b949e]">Carpeta de facturas</label>
              <div className="flex items-center gap-1">
                {form.carpeta_documentos && (
                  <button
                    type="button"
                    onClick={() => onChange('carpeta_documentos', null)}
                    className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
                    title="Usar la carpeta por defecto"
                  >
                    <X size={14} />
                  </button>
                )}
                <button
                  type="button"
                  title="Elegir carpeta"
                  onClick={async () => {
                    const ruta = await elegirCarpeta({ directory: true, title: 'Elegir carpeta de facturas para este titular' });
                    if (typeof ruta === 'string') onChange('carpeta_documentos', ruta);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded border border-[#30363d] text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
                >
                  <FolderOpen size={14} />
                </button>
              </div>
            </div>
            <Input
              value={form.carpeta_documentos ?? ''}
              readOnly
              placeholder="Por defecto: dentro de los datos de la aplicación"
              className="w-full font-mono text-[13px] cursor-default"
            />
          </div>

          <Textarea label="Notas" value={form.notas ?? ''} onChange={e => onChange('notas', e.target.value)} rows={2} placeholder="Observaciones internas…" />
        </div>

      {/* ── Pestaña Correo ── */}
      <div style={{ gridArea: '1/1', visibility: tab === 'correo' ? 'visible' : 'hidden' }}>
        <CorreoTab form={form} editingId={editingId} onChange={onChange} />
      </div>

      </div> {/* fin grid solapado */}
    </div>
  );
}

// ── Pestaña Correo ────────────────────────────────────────────

function CorreoTab({
  form, editingId, onChange,
}: {
  form:      typeof BLANK;
  editingId: number | null;
  onChange:  (k: string, v: unknown) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState(false);

  async function guardar() {
    if (editingId == null) return;
    setSaving(true);
    try {
      const cfg: ConfigEmail = {
        smtp_host:        form.smtp_host?.trim() ?? '',
        smtp_port:        form.smtp_port?.trim() || '587',
        smtp_usuario:     form.smtp_usuario?.trim() ?? '',
        smtp_password:    form.smtp_password ?? '',
        smtp_seguridad:   form.smtp_seguridad ?? 'starttls',
        nombre_remitente: form.nombre_remitente?.trim() ?? '',
        email_remitente:  form.email_remitente?.trim() ?? '',
        cuerpo_email:     form.cuerpo_email ?? '',
      };
      await apiEmail.guardarConfig(editingId, cfg);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'Error al guardar', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function probar() {
    if (editingId == null) return;
    setTesting(true);
    try {
      const r = await apiEmail.probarConfig(editingId);
      await message(r, { title: 'Prueba de conexión', kind: 'info' });
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'Error de conexión', kind: 'error' });
    } finally { setTesting(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
          Servidor SMTP
        </h2>
        <div className="grid grid-cols-2 gap-4">
          <div style={{ gridColumn: '1 / span 2' }}>
            <Input label="Servidor (host)" value={form.smtp_host ?? ''}
              onChange={e => onChange('smtp_host', e.target.value)}
              placeholder="smtp.gmail.com" />
          </div>
          <Input label="Puerto" type="number" value={form.smtp_port ?? '587'}
            onChange={e => onChange('smtp_port', e.target.value)} />
          <Select label="Seguridad" value={form.smtp_seguridad ?? 'starttls'}
            onChange={e => onChange('smtp_seguridad', e.target.value)}>
            <SelectOption value="starttls">STARTTLS</SelectOption>
            <SelectOption value="tls">TLS</SelectOption>
            <SelectOption value="ninguna">Sin cifrado</SelectOption>
          </Select>
          <Input label="Usuario" value={form.smtp_usuario ?? ''}
            onChange={e => onChange('smtp_usuario', e.target.value)} />
          <Input label="Contraseña" type="password" value={form.smtp_password ?? ''}
            onChange={e => onChange('smtp_password', e.target.value)} />
        </div>
      </section>

      <section>
        <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
          Remitente
        </h2>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Nombre" value={form.nombre_remitente ?? ''}
            onChange={e => onChange('nombre_remitente', e.target.value)}
            placeholder="Propietario SA" />
          <Input label="Email" type="email" value={form.email_remitente ?? ''}
            onChange={e => onChange('email_remitente', e.target.value)}
            placeholder="facturas@ejemplo.com" />
        </div>
      </section>

      <section>
        <h2 className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58] mb-3">
          Mensaje
        </h2>
        <Textarea
          label=""
          value={form.cuerpo_email ?? ''}
          onChange={e => onChange('cuerpo_email', e.target.value)}
          rows={5}
          placeholder={'Estimado/a cliente,\n\nAdjuntamos la factura {numero} en formato PDF.\n\nUn saludo.'}
        />
        <p className="text-[12px] text-[#484f58] mt-1.5">
          Usa <code className="text-[#8b949e]">{'{numero}'}</code> para insertar el número de factura.
          Si se deja vacío se usa el texto por defecto.
        </p>
      </section>

      <div style={{ borderTop: '1px solid #30363d', paddingTop: '16px' }}>
        {editingId != null ? (
          <div className="flex items-center gap-3">
            <Button size="sm" variant="primary" onClick={guardar} disabled={saving || testing}>
              <Save size={13} /> {saving ? 'Guardando…' : 'Guardar'}
            </Button>
            <Button size="sm" variant="secondary" onClick={probar} disabled={saving || testing}>
              <Wifi size={13} /> {testing ? 'Probando…' : 'Probar conexión'}
            </Button>
            {saved && (
              <span className="flex items-center gap-1.5 text-[13px] text-[#3fb950]">
                <Check size={13} /> Guardado
              </span>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-[#484f58]">
            Crea el titular primero para poder guardar y probar la configuración de correo.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────

function EmptyState({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <User size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">Sin titulares todavía</p>
        <p className="text-[15px] text-[#484f58] mt-1">
          Los titulares son los propietarios que aparecen en las facturas
        </p>
      </div>
      <Button size="sm" variant="primary" onClick={onNew}>
        <Plus size={15} /> Nuevo titular
      </Button>
    </div>
  );
}
