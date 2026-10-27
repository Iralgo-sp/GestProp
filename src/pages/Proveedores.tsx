import { useEffect, useState, useCallback } from 'react';
import { Plus, PencilLine, Archive, Trash2, Mail, Phone, Search, Truck, ExternalLink } from 'lucide-react';
import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import {
  proveedores as api, contabilidad as apiContabilidad, cuentas as apiCuentasBancarias,
  type CuentaContableItem, type CuentaBancaria,
} from '@/api';
import type { Proveedor, ProveedorInput } from '@/types';
import { useTitular } from '@/context/TitularContext';
import { validarIban, tipoDocumento, validarNif, validarCif } from '@/lib/validaciones';
import { abrirEnVentana } from '@/lib/popout';
import { cleanNif, formatNif, cleanIban, formatIban } from '@/lib/utils';
import { useSort } from '@/hooks/useSort';
import { SortTh } from '@/components/ui/SortTh';

const BLANK: Partial<ProveedorInput> = {
  tipo: 'empresa',
  pais_residencia: 'ES',
  plazo_pago_dias: 30,
  forma_pago: 'transferencia',
  tipo_contable: 'acreedor',
};

export function ProveedoresPage() {
  const { activoId, activo } = useTitular();
  const [items, setItems]   = useState<Proveedor[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tab, setTab]               = useState<'general' | 'contabilidad'>('general');
  const [editing, setEditing]       = useState<Proveedor | null>(null);
  const [saving, setSaving]         = useState(false);
  const [form, setForm]             = useState<Partial<ProveedorInput>>(BLANK);
  const [errors, setErrors]         = useState<Record<string, string>>({});

  // ── Cuentas por defecto (gasto y acreedor), por titular activo ──
  const [cuentasPlan, setCuentasPlan] = useState<CuentaContableItem[]>([]);
  const [cuentaGastoId, setCuentaGastoId] = useState<number | null>(null);
  const [cuentaAcreedorId, setCuentaAcreedorId] = useState<number | null>(null);
  const [cuentasCargando, setCuentasCargando] = useState(false);

  // ── Cuenta bancaria propia (para pagar por recibo), por titular activo ──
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
    return !q || i.nombre.toLowerCase().includes(q) || i.codigo.toLowerCase().includes(q) ||
      (i.nif ?? '').toLowerCase().includes(q) || (i.nombre_comercial ?? '').toLowerCase().includes(q);
  });
  const { sorted, sortField, sortDir, onSort } = useSort(filtered);

  function openNew() {
    setEditing(null); setForm(BLANK); setErrors({}); setTab('general');
    setCuentaGastoId(null); setCuentaAcreedorId(null); setCuentasPlan([]);
    setCuentaBancariaId(null); setCuentasBancarias([]);
    setDialogOpen(true);
  }

  async function openEdit(p: Proveedor) {
    setEditing(p);
    setTab('general');
    if (activoId && activo?.contabilidad_activa) {
      setCuentasCargando(true);
      try {
        const [cuentas, gasto, acreedor] = await Promise.all([
          apiContabilidad.listarPlanCuentas(activoId),
          api.obtenerCuenta(p.id, activoId, 'gasto'),
          api.obtenerCuenta(p.id, activoId, 'acreedor'),
        ]);
        setCuentasPlan(cuentas);
        setCuentaGastoId(gasto?.cuenta_contable_id ?? null);
        setCuentaAcreedorId(acreedor?.cuenta_contable_id ?? null);
      } catch (e) { console.error(e); }
      finally { setCuentasCargando(false); }
    } else {
      setCuentasPlan([]); setCuentaGastoId(null); setCuentaAcreedorId(null);
    }
    if (activoId) {
      setCuentaBancariaCargando(true);
      try {
        const [bancarias, actual] = await Promise.all([
          apiCuentasBancarias.listar(activoId),
          api.obtenerCuentaBancaria(p.id, activoId),
        ]);
        setCuentasBancarias(bancarias);
        setCuentaBancariaId(actual?.cuenta_bancaria_id ?? null);
      } catch (e) { console.error(e); }
      finally { setCuentaBancariaCargando(false); }
    } else {
      setCuentasBancarias([]); setCuentaBancariaId(null);
    }
    setForm({
      tipo: p.tipo as ProveedorInput['tipo'],
      nombre: p.nombre,
      nif: p.nif ?? undefined,
      nombre_comercial: p.nombre_comercial ?? undefined,
      telefono: p.telefono ?? undefined,
      email: p.email ?? undefined,
      direccion: p.direccion ?? undefined,
      cp: p.cp ?? undefined,
      municipio: p.municipio ?? undefined,
      provincia: p.provincia ?? undefined,
      pais_residencia: p.pais_residencia,
      plazo_pago_dias: p.plazo_pago_dias,
      forma_pago: p.forma_pago,
      iban: p.iban ?? undefined,
      iva_defecto: p.iva_defecto ?? undefined,
      notas: p.notas ?? undefined,
      tipo_contable: p.tipo_contable ?? 'acreedor',
    });
    setErrors({}); setDialogOpen(true);
  }

  async function handleSave() {
    const e: Record<string, string> = {};
    if (!form.nombre?.trim()) e.nombre = 'El nombre es obligatorio';
    const nif = cleanNif(form.nif ?? '');
    if (nif) {
      const tipo = tipoDocumento(nif);
      if (tipo === 'desconocido') {
        e.nif = 'Formato de NIF/NIE/CIF no reconocido';
      } else if (tipo === 'nif' && !validarNif(nif)) {
        e.nif = 'NIF/NIE inválido: la letra de control no coincide';
      } else if (tipo === 'cif' && !validarCif(nif)) {
        e.nif = 'CIF inválido: el carácter de control no coincide';
      }
    }
    if (form.iban?.trim() && !validarIban(form.iban)) e.iban = 'Este IBAN no es válido — revisa que esté bien escrito.';
    if (Object.keys(e).length > 0) { setErrors(e); return; }
    setSaving(true);
    try {
      const input: ProveedorInput = {
        tipo:             (form.tipo ?? 'empresa') as ProveedorInput['tipo'],
        nombre:           form.nombre!.trim(),
        nif:              cleanNif(form.nif ?? '') || null,
        nombre_comercial: form.nombre_comercial?.trim() || null,
        telefono:         form.telefono?.trim() || null,
        email:            form.email?.trim() || null,
        direccion:        form.direccion?.trim() || null,
        cp:               form.cp?.trim() || null,
        municipio:        form.municipio?.trim() || null,
        provincia:        form.provincia?.trim() || null,
        domicilio_fiscal: null,
        pais_residencia:  form.pais_residencia ?? 'ES',
        categorias:       null,
        plazo_pago_dias:  Number(form.plazo_pago_dias ?? 30),
        forma_pago:       form.forma_pago ?? 'transferencia',
        iban:             form.iban ? cleanIban(form.iban) || null : null,
        iva_defecto:      form.iva_defecto ?? null,
        estado:           'activo',
        notas:            form.notas?.trim() || null,
        archivado_en:     null,
        tipo_contable:    form.tipo_contable ?? 'acreedor',
      };
      if (editing) await api.actualizar(editing.id, input);
      else         await api.crear(input);
      setDialogOpen(false); await load();
    } catch (err: any) {
      await message(err?.mensaje ?? String(err), { title: 'Error al guardar', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleCuentaChange(rol: 'gasto' | 'acreedor', valor: string) {
    if (!editing || !activoId) return;
    const cuentaId = valor ? Number(valor) : null;
    if (rol === 'gasto') setCuentaGastoId(cuentaId); else setCuentaAcreedorId(cuentaId);
    try { await api.guardarCuenta(editing.id, activoId, rol, cuentaId); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' }); }
  }

  async function handleCuentaBancariaChange(valor: string) {
    if (!editing || !activoId) return;
    const cuentaId = valor ? Number(valor) : null;
    setCuentaBancariaId(cuentaId);
    try { await api.guardarCuentaBancaria(editing.id, activoId, cuentaId); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo guardar', kind: 'error' }); }
  }

  async function handleArchivar(p: Proveedor) {
    const ok = await confirm(`¿Archivar el proveedor "${p.nombre}"?`, { title: 'Archivar proveedor', kind: 'warning' });
    if (!ok) return;
    try { await api.archivar(p.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se pudo archivar', kind: 'error' }); }
  }

  async function handleEliminar(p: Proveedor) {
    const ok = await confirm(`¿Eliminar definitivamente a "${p.nombre}"? Esta acción no se puede deshacer.`, { title: 'Eliminar proveedor', kind: 'warning' });
    if (!ok) return;
    try { await api.eliminar(p.id); await load(); }
    catch (e: any) { await message(e?.mensaje ?? String(e), { title: 'No se puede eliminar', kind: 'error' }); }
  }

  return (
    <>
      <PageHeader
        title="Proveedores"
        subtitle={loading ? '' : `${items.length} proveedor${items.length !== 1 ? 'es' : ''}`}
        actions={
          <>
            <button
              onClick={() => abrirEnVentana('proveedores-popout', '/proveedores', 'Proveedores')}
              title="Abrir en ventana separada"
              className="flex items-center justify-center w-7 h-7 rounded text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#30363d] transition-colors"
            >
              <ExternalLink size={15} />
            </button>
            <Button size="sm" variant="primary" onClick={openNew}><Plus size={15} /> Nuevo proveedor</Button>
          </>
        }
      />

      <div className="border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input type="text" placeholder="Buscar por nombre, NIF…" value={search} onChange={e => setSearch(e.target.value)} autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none" />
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
                {(['Código','Nombre','NIF','Contacto','IBAN','Plazo',''] as const).map((h, i) => {
                  const keys = ['codigo','nombre','nif',null,'iban','plazo_pago_dias',null];
                  return <SortTh key={h||'actions'} label={h} sortKey={keys[i]} current={sortField} dir={sortDir} onSort={onSort}
                    className="px-8 py-2.5 text-[14px] font-semibold uppercase tracking-widest text-[#484f58]"
                    style={i === 0 ? { paddingLeft: '32px' } : undefined}
                  />;
                })}
              </tr>
            </thead>
            <tbody>
              {sorted.map(p => (
                <tr key={p.id} className="group border-b border-[#21262d] hover:bg-[#161b22] transition-colors">
                  <td className="px-8 py-3" style={{ paddingLeft: '32px' }}><span className="font-mono text-[15px] text-[#8b949e]">{p.codigo}</span></td>
                  <td className="px-8 py-3">
                    <p className="font-medium text-[#e6edf3] leading-tight">{p.nombre}</p>
                    {p.nombre_comercial && <p className="text-[14px] text-[#8b949e]">{p.nombre_comercial}</p>}
                  </td>
                  <td className="px-8 py-3"><span className="font-mono text-[15px] text-[#8b949e]">{p.nif ? formatNif(p.nif) : '—'}</span></td>
                  <td className="px-8 py-3">
                    <div className="flex flex-col gap-1">
                      {p.email && <span className="flex items-center gap-1.5 text-[15px] text-[#8b949e]"><Mail size={13} className="opacity-50" />{p.email}</span>}
                      {p.telefono && <span className="flex items-center gap-1.5 text-[15px] text-[#8b949e]"><Phone size={13} className="opacity-50" />{p.telefono}</span>}
                      {!p.email && !p.telefono && <span className="text-[#484f58]">—</span>}
                    </div>
                  </td>
                  <td className="px-8 py-3"><span className="font-mono text-[14px] text-[#8b949e]">{p.iban ? formatIban(p.iban) : '—'}</span></td>
                  <td className="px-8 py-3 text-[#8b949e]">{p.plazo_pago_dias}d</td>
                  <td className="px-8 py-3">
                    <div className="flex items-center gap-1.5 ">
                      <button onClick={() => openEdit(p)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"><PencilLine size={15} /></button>
                      <button onClick={() => handleArchivar(p)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Archivar"><Archive size={15} /></button>
                      <button onClick={() => handleEliminar(p)} className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]" title="Eliminar definitivamente"><Trash2 size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent title={editing ? `Editar ${editing.codigo}` : 'Nuevo proveedor'} description="Empresa o profesional que emite facturas al propietario" className="max-w-xl">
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
                <Select label="Tipo" value={form.tipo ?? 'empresa'} onChange={e => setForm(f => ({ ...f, tipo: e.target.value as ProveedorInput['tipo'] }))}>
                  <SelectOption value="empresa">Empresa</SelectOption>
                  <SelectOption value="profesional">Profesional autónomo</SelectOption>
                  <SelectOption value="particular">Particular</SelectOption>
                  <SelectOption value="otro">Otro</SelectOption>
                </Select>
                <Input label="NIF / CIF" value={formatNif(form.nif ?? '')} onChange={e => setForm(f => ({ ...f, nif: cleanNif(e.target.value) }))} placeholder="00.000.000-A" className="font-mono" error={errors.nif} />
              </div>
              <Input label="Nombre / razón social" required value={form.nombre ?? ''} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} error={errors.nombre} />
              <Input label="Nombre comercial" value={form.nombre_comercial ?? ''} onChange={e => setForm(f => ({ ...f, nombre_comercial: e.target.value }))} />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Teléfono" type="tel" value={form.telefono ?? ''} onChange={e => setForm(f => ({ ...f, telefono: e.target.value }))} />
                <Input label="Email" type="email" value={form.email ?? ''} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <Input label="Dirección" value={form.direccion ?? ''} onChange={e => setForm(f => ({ ...f, direccion: e.target.value }))} />
              <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 2fr 2fr' }}>
                <Input label="C.P." value={form.cp ?? ''} onChange={e => setForm(f => ({ ...f, cp: e.target.value }))} placeholder="00000" />
                <Input label="Municipio" value={form.municipio ?? ''} onChange={e => setForm(f => ({ ...f, municipio: e.target.value }))} />
                <Input label="Provincia" value={form.provincia ?? ''} onChange={e => setForm(f => ({ ...f, provincia: e.target.value }))} />
              </div>
              <Textarea label="Notas" value={form.notas ?? ''} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
            </div>

            <div
              className="flex flex-col gap-4"
              style={{ gridArea: '1 / 1', visibility: tab === 'contabilidad' ? 'visible' : 'hidden', pointerEvents: tab === 'contabilidad' ? 'auto' : 'none' }}
              aria-hidden={tab !== 'contabilidad'}
            >
              <Select
                label="Tipo contable"
                value={form.tipo_contable ?? 'acreedor'}
                onChange={e => setForm(f => ({ ...f, tipo_contable: e.target.value }))}
              >
                <SelectOption value="acreedor">Acreedor (410)</SelectOption>
                <SelectOption value="proveedor">Proveedor (400)</SelectOption>
              </Select>

              <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 180px' }}>
                <Select label="Forma de pago" value={form.forma_pago ?? 'transferencia'} onChange={e => setForm(f => ({ ...f, forma_pago: e.target.value }))}>
                  <SelectOption value="recibo">Recibo</SelectOption>
                  <SelectOption value="transferencia">Transferencia</SelectOption>
                  <SelectOption value="pagare">Pagaré</SelectOption>
                  <SelectOption value="efectivo">Efectivo</SelectOption>
                </Select>
                <Input label="Plazo de pago (días)" type="number" min="0" value={form.plazo_pago_dias ?? 30} onChange={e => setForm(f => ({ ...f, plazo_pago_dias: Number(e.target.value) }))} />
              </div>

              <Select
                label="IVA por defecto de sus facturas"
                value={form.iva_defecto != null ? String(form.iva_defecto) : ''}
                onChange={e => setForm(f => ({ ...f, iva_defecto: e.target.value === '' ? null : Number(e.target.value) }))}
              >
                <SelectOption value="">Sin indicar</SelectOption>
                <SelectOption value="2100">21 % — General</SelectOption>
                <SelectOption value="1000">10 % — Reducido</SelectOption>
                <SelectOption value="400">4 % — Superreducido</SelectOption>
                <SelectOption value="0">0 % — Exento</SelectOption>
              </Select>

              {(form.forma_pago === 'transferencia' || form.forma_pago === 'pagare') && (
                <Input label="IBAN del proveedor" value={formatIban(form.iban)} onChange={e => setForm(f => ({ ...f, iban: cleanIban(e.target.value) }))} placeholder="ES00 0000 0000 0000 0000 0000" className="font-mono" error={errors.iban} />
              )}
              {form.forma_pago === 'recibo' && (
                !editing ? (
                  <p className="text-[14px] text-[#484f58]">Guarda el proveedor primero para indicar de cuál de tus cuentas te cobra.</p>
                ) : !activoId ? (
                  <p className="text-[14px] text-[#484f58]">Selecciona un titular para indicar de cuál de tus cuentas te cobra este proveedor.</p>
                ) : (
                  <Select
                    label={`De cuál de tus cuentas te cobra (${activo?.nombre})`}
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
                <p className="text-[14px] text-[#484f58]">Guarda el proveedor primero para poder indicar sus cuentas contables.</p>
              ) : !activoId ? (
                <p className="text-[14px] text-[#484f58]">Selecciona un titular para configurar sus cuentas contables con este proveedor.</p>
              ) : !activo?.contabilidad_activa ? (
                <p className="text-[14px] text-[#484f58]">La contabilidad no está activada para "{activo?.nombre}" — no hace falta indicar cuentas contables.</p>
              ) : (
                <>
                  <Select
                    label={`Cuenta de gasto por defecto (para ${activo.nombre})`}
                    value={cuentaGastoId !== null ? String(cuentaGastoId) : ''}
                    onChange={e => handleCuentaChange('gasto', e.target.value)}
                    disabled={cuentasCargando}
                  >
                    <SelectOption value="">Sin indicar — sus facturas se registrarán sin contabilizar</SelectOption>
                    {cuentasPlan.filter(c => c.codigo.startsWith('6')).map(c => (
                      <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                    ))}
                  </Select>
                  <Select
                    label={`Cuenta de proveedor/acreedor (para ${activo.nombre})`}
                    value={cuentaAcreedorId !== null ? String(cuentaAcreedorId) : ''}
                    onChange={e => handleCuentaChange('acreedor', e.target.value)}
                    disabled={cuentasCargando}
                  >
                    <SelectOption value="">Sin indicar — se usará la cuenta 410 genérica</SelectOption>
                    {cuentasPlan.filter(c => c.codigo.startsWith('40') || c.codigo.startsWith('41')).map(c => (
                      <SelectOption key={c.id} value={String(c.id)}>{c.codigo} — {c.nombre}</SelectOption>
                    ))}
                  </Select>
                </>
              )}
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cancelar</Button></DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear proveedor'}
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
      <Truck size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">{hasItems ? 'Sin resultados' : 'Sin proveedores todavía'}</p>
        <p className="text-[15px] text-[#484f58] mt-1">{hasItems ? 'Prueba a cambiar la búsqueda' : 'Añade los proveedores que emiten facturas'}</p>
      </div>
      {!hasItems && <Button size="sm" variant="primary" onClick={onNew}><Plus size={15} /> Nuevo proveedor</Button>}
    </div>
  );
}
