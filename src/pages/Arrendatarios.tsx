import { useEffect, useState, useCallback } from 'react';
import { Plus, PencilLine, Archive, Trash2, Mail, Phone, User, Search, ExternalLink } from 'lucide-react';

import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  arrendatarios as api, arrendatariosContabilidad as apiCuentaCliente,
  contabilidad as apiContabilidad, cuentas as apiCuentasBancarias,
  type CuentaContableItem, type CuentaBancaria,
} from '@/api';
import { cleanNif, formatNif, cleanIban, formatIban } from '@/lib/utils';
import { tipoDocumento, validarNif, validarCif, validarIban } from '@/lib/validaciones';
import { DocumentosBtn } from '@/components/ui/documentos-panel';
import { useTitular } from '@/context/TitularContext';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';
import { abrirEnVentana } from '@/lib/popout';
import type { Arrendatario } from '@/types';

const BLANK: Partial<Omit<Arrendatario,'id'|'codigo'|'creado_en'|'modificado_en'>> = {
  tipo_persona: 'fisica',
  nombre: '',
  es_empresario: false,
  pais_residencia: 'ES',
  idioma: 'es',
  forma_pago: 'transferencia',
};

export function ArrendatariosPage() {
  const { activoId, activo } = useTitular();
  const [items, setItems]       = useState<Arrendatario[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tab, setTab]               = useState<'general' | 'contabilidad'>('general');
  const [editing, setEditing]       = useState<Arrendatario | null>(null);
  const [saving, setSaving]         = useState(false);
  const [form, setForm]             = useState<typeof BLANK>(BLANK);
  const [errors, setErrors]         = useState<Record<string,string>>({});

  // ── Cuenta de cliente por defecto (por titular activo) ────────
  const [cuentasPlan, setCuentasPlan] = useState<CuentaContableItem[]>([]);
  const [cuentaClienteId, setCuentaClienteId] = useState<number | null>(null);
  const [cuentaCargando, setCuentaCargando] = useState(false);

  // ── Cuenta bancaria propia (para cobrar por transferencia), por titular activo ──
  const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);
  const [cuentaBancariaId, setCuentaBancariaId] = useState<number | null>(null);
  const [cuentaBancariaCargando, setCuentaBancariaCargando] = useState(false);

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
  const { sorted, sortField, sortDir, onSort } = useSort(filtered);

  function openNew() {
    setEditing(null);
    setForm(BLANK);
    setErrors({});
    setTab('general');
    setCuentaClienteId(null); setCuentasPlan([]);
    setCuentaBancariaId(null); setCuentasBancarias([]);
    setDialogOpen(true);
  }

  async function openEdit(a: Arrendatario) {
    setEditing(a);
    setTab('general');
    if (activoId && activo?.contabilidad_activa) {
      setCuentaCargando(true);
      try {
        const [cuentas, actual] = await Promise.all([
          apiContabilidad.listarPlanCuentas(activoId),
          apiCuentaCliente.obtenerCuenta(a.id, activoId),
        ]);
        setCuentasPlan(cuentas);
        setCuentaClienteId(actual?.cuenta_contable_id ?? null);
      } catch (e) { console.error(e); }
      finally { setCuentaCargando(false); }
    } else {
      setCuentasPlan([]); setCuentaClienteId(null);
    }
    if (activoId) {
      setCuentaBancariaCargando(true);
      try {
        const [bancarias, actual] = await Promise.all([
          apiCuentasBancarias.listar(activoId),
          apiCuentaCliente.obtenerCuentaBancaria(a.id, activoId),
        ]);
        setCuentasBancarias(bancarias);
        setCuentaBancariaId(actual?.cuenta_bancaria_id ?? null);
      } catch (e) { console.error(e); }
      finally { setCuentaBancariaCargando(false); }
    } else {
      setCuentasBancarias([]); setCuentaBancariaId(null);
    }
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
      iban: a.iban ?? undefined,
      iva_defecto: a.iva_defecto ?? undefined,
      retencion_defecto: a.retencion_defecto ?? undefined,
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
    if (form.forma_pago === 'recibo' && form.iban?.trim() && !validarIban(form.iban)) {
      e.iban = 'Este IBAN no es válido — revisa que esté bien escrito.';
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
        iban: form.iban ? cleanIban(form.iban) || null : null,
        iva_defecto: form.iva_defecto ?? null,
        retencion_defecto: form.retencion_defecto ?? null,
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

  async function handleCuentaClienteChange(valor: string) {
    if (!editing || !activoId) return;
    const cuentaId = valor ? Number(valor) : null;
    setCuentaClienteId(cuentaId);
    try { await apiCuentaCliente.guardarCuenta(editing.id, activoId, cuentaId); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' }); }
  }

  async function handleCuentaBancariaChange(valor: string) {
    if (!editing || !activoId) return;
    const cuentaId = valor ? Number(valor) : null;
    setCuentaBancariaId(cuentaId);
    try { await apiCuentaCliente.guardarCuentaBancaria(editing.id, activoId, cuentaId); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' }); }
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
          <table className="w-full text-[16px]">
            <thead>
              <tr className="border-b border-[#30363d] text-left">
                <SortTh label="Código"   sortKey="codigo"       current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" style={{ paddingLeft: '32px' }} />
                <SortTh label="Nombre"   sortKey="nombre"       current={sortField} dir={sortDir} onSort={onSort} className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
                <SortTh label="NIF"      sortKey="nif"          current={sortField} dir={sortDir} onSort={onSort} className="pl-4 pr-6 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
                <SortTh label="Contacto" sortKey="email"        current={sortField} dir={sortDir} onSort={onSort} className="pl-4 pr-6 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]" />
                <SortTh label="Tipo"     sortKey="tipo_persona" current={sortField} dir={sortDir} onSort={onSort} className="pl-4 pr-2 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58] text-center w-28" />
                <th className="pl-4 pr-6 py-2.5 w-36"></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(a => (
                <tr key={a.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                  <td className="px-8 py-3" style={{ paddingLeft: '32px' }}>
                    <span className="font-mono text-[15px] text-[#8b949e]">{a.codigo}</span>
                  </td>
                  <td className="px-8 py-3">
                    <div className="flex items-center gap-2">
                      <User size={15} className="text-[#484f58] shrink-0" />
                      <div>
                        <p className={`font-medium leading-tight ${a.estado==='archivado' ? 'text-[#8b949e]' : 'text-[#e6edf3]'}`}>{a.nombre}</p>
                        {a.nombre_comercial && <p className="text-[14px] text-[#8b949e]">{a.nombre_comercial}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="pl-4 pr-6 py-3">
                    <span className="font-mono text-[15px] text-[#8b949e]">{a.nif ? formatNif(a.nif) : '—'}</span>
                  </td>
                  <td className="pl-4 pr-6 py-3">
                    <div className="flex flex-col gap-1">
                      {a.email && <span className="flex items-center gap-1.5 text-[15px] text-[#8b949e]"><Mail size={13} className="opacity-50" />{a.email}</span>}
                      {a.telefono && <span className="flex items-center gap-1.5 text-[15px] text-[#8b949e]"><Phone size={13} className="opacity-50" />{a.telefono}</span>}
                      {!a.email && !a.telefono && <span className="text-[#484f58]">—</span>}
                    </div>
                  </td>
                  <td className="pl-4 pr-2 py-3 text-center w-28">
                    <div className="flex flex-col items-center gap-1.5">
                      <Badge variant="muted">{a.tipo_persona === 'juridica' ? 'Jurídica' : 'Física'}</Badge>
                      {a.es_empresario && a.tipo_persona === 'fisica' && <Badge variant="default">Empresario</Badge>}
                    </div>
                  </td>
                  <td className="pl-4 pr-6 py-3">
                    <div className="flex items-center gap-1.5">
                      <DocumentosBtn entidadTipo="arrendatario" entidadId={a.id} />
                      {a.estado !== 'archivado' && (
                        <>
                          <button onClick={() => openEdit(a)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]" title="Editar"><PencilLine size={15} /></button>
                          <button onClick={() => handleArchivar(a)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Archivar"><Archive size={15} /></button>
                        </>
                      )}
                      <button onClick={() => handleEliminar(a)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Eliminar definitivamente"><Trash2 size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? `Editar ${editing.codigo}` : 'Nuevo arrendatario'}
          description={editing ? editing.nombre : 'Inquilino o empresa que figura en los contratos'}
          className="max-w-xl"
        >
          <div className="flex gap-6 border-b border-[#30363d] mb-4">
            {([['general', 'General'], ['contabilidad', 'Contabilidad']] as const).map(([id, label]) => (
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
          <div style={{ display: 'grid' }}>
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
              style={{ gridArea: '1 / 1', visibility: tab === 'contabilidad' ? 'visible' : 'hidden', pointerEvents: tab === 'contabilidad' ? 'auto' : 'none' }}
              aria-hidden={tab !== 'contabilidad'}
            >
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

              {form.forma_pago === 'recibo' && (
                <Input label="IBAN del arrendatario" value={formatIban(form.iban)} onChange={e => setForm(f => ({ ...f, iban: cleanIban(e.target.value) }))} placeholder="ES00 0000 0000 0000 0000 0000" className="font-mono" error={errors.iban} />
              )}
              {form.forma_pago === 'transferencia' && (
                !editing ? (
                  <p className="text-[14px] text-[#484f58]">Guarda el arrendatario primero para indicar a cuál de tus cuentas te ingresa.</p>
                ) : !activoId ? (
                  <p className="text-[14px] text-[#484f58]">Selecciona un titular para indicar a cuál de tus cuentas te ingresa este arrendatario.</p>
                ) : (
                  <Select
                    label={`A cuál de tus cuentas te ingresa (${activo?.nombre})`}
                    value={cuentaBancariaId !== null ? String(cuentaBancariaId) : ''}
                    onChange={e => handleCuentaBancariaChange(e.target.value)}
                    disabled={cuentaBancariaCargando}
                  >
                    <SelectOption value="">— Selecciona —</SelectOption>
                    {cuentasBancarias.map(cb => (
                      <SelectOption key={cb.id} value={String(cb.id)}>{cb.alias} — {formatIban(cb.iban)}</SelectOption>
                    ))}
                  </Select>
                )
              )}

              {!editing ? (
                <p className="text-[14px] text-[#484f58]">Guarda el arrendatario primero para poder indicar su cuenta de cliente.</p>
              ) : !activoId ? (
                <p className="text-[14px] text-[#484f58]">Selecciona un titular para configurar su cuenta de cliente con este arrendatario.</p>
              ) : !activo?.contabilidad_activa ? (
                <p className="text-[14px] text-[#484f58]">La contabilidad no está activada para "{activo?.nombre}" — no hace falta indicar cuenta de cliente.</p>
              ) : (
                <Select
                  label={`Cuenta de cliente por defecto (para ${activo.nombre})`}
                  value={cuentaClienteId !== null ? String(cuentaClienteId) : ''}
                  onChange={e => handleCuentaClienteChange(e.target.value)}
                  disabled={cuentaCargando}
                >
                  <SelectOption value="">Sin indicar — se usará la cuenta 430 genérica</SelectOption>
                  {cuentasPlan.filter(c => c.codigo.startsWith('43')).map(c => (
                    <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                  ))}
                </Select>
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
