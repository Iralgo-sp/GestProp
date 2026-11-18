import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2, Plus, Search, Archive, ArchiveRestore, Trash2,
  MapPin, Ruler, Filter, AlertTriangle, CheckCircle2,
} from 'lucide-react';

import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea, MoneyInput } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogFooter, DialogClose,
} from '@/components/ui/dialog';
import { confirm, message } from '@/components/ui/confirm-dialog';
import { inmuebles as api, incidencias as apiInc, proveedores as apiProv, type IncidenciaItem } from '@/api';
import { fDate } from '@/lib/utils';
import { DocumentosBtn } from '@/components/ui/documentos-panel';
import type { Inmueble, InmuebleInput, EstadoOcupacion, TipoInmueble, Proveedor } from '@/types';
import { useTitular } from '@/context/TitularContext';

// ── Badges de estado ──────────────────────────────────────────

const ESTADO_LABEL: Record<EstadoOcupacion, string> = {
  alquilado:     'Alquilado',
  disponible:    'Disponible',
  reservado:     'Reservado',
  no_disponible: 'No disponible',
  archivado:     'Archivado',
};

// Color de fondo de cada tarjeta según ocupación — alquilado en verde,
// vacío en azul, no disponible en rojo; reservado y archivado quedan
// en un tono neutro para no confundirlos con esos tres.
const ESTADO_BG: Record<EstadoOcupacion, string | null> = {
  alquilado:     '#3fb950',
  disponible:    '#58a6ff',
  reservado:     '#d29922',
  no_disponible: '#f85149',
  archivado:     null,
};

function hexAlpha(hex: string, alpha: number) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

const TIPO_LABEL: Record<TipoInmueble, string> = {
  vivienda: 'Vivienda', local: 'Local', oficina: 'Oficina',
  garaje: 'Garaje', trastero: 'Trastero', almacen: 'Almacén',
  terreno: 'Terreno', otro: 'Otro',
};

const TIPO_ORDER: TipoInmueble[] = [
  'vivienda', 'local', 'oficina', 'garaje', 'trastero', 'almacen', 'terreno', 'otro',
];

// ── Valores por defecto del formulario ───────────────────────

const BLANK_FORM: Partial<InmuebleInput> = {
  tipo: 'vivienda',
  uso_fiscal: 'vivienda',
  direccion: '',
};

// ── Página principal ─────────────────────────────────────────

export function InmueblesPage() {
  const { activoId } = useTitular();
  const [activosItems, setActivosItems]       = useState<Inmueble[]>([]);
  const [archivadosItems, setArchivadosItems] = useState<Inmueble[]>([]);
  const [incAbiertas, setIncAbiertas]         = useState<Record<number, number>>({});
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [dialogOpen, setDialogOpen]     = useState(false);
  const [dialogTab, setDialogTab]       = useState<'general' | 'adquisicion'>('general');
  const [editing, setEditing]           = useState<Inmueble | null>(null);
  const [saving, setSaving]             = useState(false);
  const [form, setForm]                 = useState<Partial<InmuebleInput>>(BLANK_FORM);
  const [errors, setErrors]             = useState<Record<string, string>>({});
  const [loadError, setLoadError]       = useState<string | null>(null);
  const [saveError, setSaveError]       = useState<string | null>(null);

  const soloArchivados = filtroEstado === 'archivado';
  const items = soloArchivados ? archivadosItems : activosItems;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [activos, archivados, incs] = await Promise.all([
        api.listar(activoId, false),
        api.listar(activoId, true),
        apiInc.listar(),
      ]);
      setActivosItems(activos);
      setArchivadosItems(archivados);
      const counts: Record<number, number> = {};
      for (const inc of incs) {
        if (inc.estado !== 'resuelta' && inc.estado !== 'cerrada') {
          counts[inc.inmueble_id] = (counts[inc.inmueble_id] ?? 0) + 1;
        }
      }
      setIncAbiertas(counts);
    } catch (e) {
      console.error(e);
      setLoadError(String(e));
    } finally {
      setLoading(false);
    }
  }, [activoId]);

  useEffect(() => { load(); }, [load]);

  // ── Filtrado local ─────────────────────────────────────────
  const filtered = items.filter(i => {
    const q = search.toLowerCase();
    const matchText =
      !q ||
      i.codigo.toLowerCase().includes(q) ||
      (i.nombre ?? '').toLowerCase().includes(q) ||
      i.direccion.toLowerCase().includes(q) ||
      (i.municipio ?? '').toLowerCase().includes(q);
    const matchEstado =
      soloArchivados ||
      filtroEstado === 'todos' ||
      (i.estado_ocupacion ?? 'disponible') === filtroEstado;
    return matchText && matchEstado;
  });

  // ── Orden alfabético y agrupación por tipo ──────────────────
  const ordenados = [...filtered].sort((a, b) =>
    (a.nombre ?? a.codigo).localeCompare(b.nombre ?? b.codigo, 'es'));
  const grupos = TIPO_ORDER
    .map(tipo => ({ tipo, items: ordenados.filter(i => (i.tipo as TipoInmueble) === tipo) }))
    .filter(g => g.items.length > 0);

  // ── Abrir diálogo ──────────────────────────────────────────
  function openNew() {
    setEditing(null);
    setForm(BLANK_FORM);
    setErrors({});
    setSaveError(null);
    setDialogTab('general');
    setDialogOpen(true);
  }

  function openEdit(item: Inmueble) {
    setDialogTab('general');
    setEditing(item);
    setForm({
      nombre: item.nombre ?? undefined,
      tipo: item.tipo as TipoInmueble,
      direccion: item.direccion,
      cp: item.cp ?? undefined,
      municipio: item.municipio ?? undefined,
      provincia: item.provincia ?? undefined,
      comunidad_autonoma: item.comunidad_autonoma ?? undefined,
      ref_catastral: item.ref_catastral ?? undefined,
      ref_registral: item.ref_registral ?? undefined,
      superficie_m2: item.superficie_m2 ?? undefined,
      superficie_util_m2: item.superficie_util_m2 ?? undefined,
      descripcion: item.descripcion ?? undefined,
      uso_fiscal: (item.uso_fiscal as 'vivienda' | 'no_vivienda') ?? 'vivienda',
      historico_ingresos: item.historico_ingresos ?? undefined,
      historico_gastos: item.historico_gastos ?? undefined,
      notas: item.notas ?? undefined,
    });
    setErrors({});
    setSaveError(null);
    setDialogOpen(true);
  }

  // ── Validación ────────────────────────────────────────────
  function validate() {
    const e: Record<string, string> = {};
    if (!form.direccion?.trim()) e.direccion = 'La dirección es obligatoria';
    if (!form.tipo) e.tipo = 'El tipo es obligatorio';
    return e;
  }

  // ── Guardar ───────────────────────────────────────────────
  async function handleSave() {
    const e = validate();
    if (Object.keys(e).length > 0) { setErrors(e); return; }

    setSaving(true);
    setSaveError(null);
    try {
      const input: InmuebleInput = {
        nombre:             form.nombre?.trim() || null,
        tipo:               (form.tipo ?? 'vivienda') as TipoInmueble,
        direccion:          form.direccion!.trim(),
        cp:                 form.cp?.trim() || null,
        municipio:          form.municipio?.trim() || null,
        provincia:          form.provincia?.trim() || null,
        comunidad_autonoma: form.comunidad_autonoma?.trim() || null,
        ref_catastral:      form.ref_catastral?.trim() || null,
        ref_registral:      form.ref_registral?.trim() || null,
        superficie_m2:      form.superficie_m2 ? Number(form.superficie_m2) : null,
        superficie_util_m2: form.superficie_util_m2 ? Number(form.superficie_util_m2) : null,
        descripcion:        form.descripcion?.trim() || null,
        uso_fiscal:         form.uso_fiscal ?? 'vivienda',
        estado_manual:      null,
        motivo_estado:      null,
        fecha_estado:       null,
        historico_ingresos: form.historico_ingresos ?? null,
        historico_gastos:   form.historico_gastos ?? null,
        notas:              form.notas?.trim() || null,
        archivado_en:       null,
      };

      if (editing) {
        await api.actualizar(editing.id, input);
      } else {
        const nuevo = await api.crear(input);
        if (activoId) {
          await api.asignar_titular({
            inmueble_id:        nuevo.id,
            titular_id:         activoId,
            fecha_inicio:       new Date().toISOString().split('T')[0],
            fecha_fin:          null,
            fecha_adquisicion:  null,
            precio_adquisicion: null,
            gastos_adquisicion: null,
            notario:            null,
            promotora:          null,
            notas:              null,
          });
        }
      }

      setDialogOpen(false);
      await load();
    } catch (err) {
      console.error(err);
      setSaveError(String(err));
    } finally {
      setSaving(false);
    }
  }

  // ── Archivar / Desarchivar ────────────────────────────────
  async function handleArchivar(item: Inmueble) {
    const ok = await confirm(`¿Archivar "${item.codigo}"? No se podrá asignar a nuevos contratos.`, { title: 'Archivar inmueble', kind: 'warning' });
    if (!ok) return;
    try {
      await api.archivar(item.id);
      await load();
    } catch (e) {
      console.error(e);
      setLoadError(String(e));
    }
  }

  async function handleDesarchivar(item: Inmueble) {
    const ok = await confirm(`¿Restaurar "${item.codigo}"? Volverá a estar disponible.`, { title: 'Restaurar inmueble', kind: 'info' });
    if (!ok) return;
    try {
      await api.desarchivar(item.id);
      await load();
    } catch (e) {
      console.error(e);
      setLoadError(String(e));
    }
  }

  async function handleEliminar(item: Inmueble) {
    const ok = await confirm(`¿Eliminar definitivamente "${item.codigo}"? Esta acción no se puede deshacer.`, { title: 'Eliminar inmueble', kind: 'warning' });
    if (!ok) return;
    try {
      await api.eliminar(item.id);
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se puede eliminar', kind: 'error' });
    }
  }

  // ── Conteos para filtros ──────────────────────────────────
  const counts = {
    todos:         activosItems.length,
    alquilado:     activosItems.filter(i => i.estado_ocupacion === 'alquilado').length,
    disponible:    activosItems.filter(i => i.estado_ocupacion === 'disponible').length,
    no_disponible: activosItems.filter(i => i.estado_ocupacion === 'no_disponible').length,
  };

  return (
    <>
      <PageHeader
        title="Inmuebles"
        subtitle={loading ? '' : soloArchivados
          ? `${items.length} archivado${items.length !== 1 ? 's' : ''}`
          : `${items.length} inmueble${items.length !== 1 ? 's' : ''}`
        }
        popoutRuta="/inmuebles"
        actions={
          !soloArchivados && (
            <Button size="sm" variant="primary" onClick={openNew}>
              <Plus size={15} /> Nuevo inmueble
            </Button>
          )
        }
      />

      {/* ── Barra de filtros ──────────────────────────────── */}
      <div className="flex items-center gap-3 border-b border-[#30363d] py-2.5" style={{ paddingLeft: '32px', paddingRight: '27px' }}>
        {/* Búsqueda */}
        <div className="flex items-center h-9 w-72 rounded-md border border-[#30363d] bg-[#0d1117] focus-within:border-[#58a6ff]" style={{ paddingLeft: '10px', paddingRight: '10px' }}>
          <Search size={15} className="text-[#484f58] shrink-0" style={{ marginRight: '8px' }} />
          <input
            type="text"
            placeholder="Buscar por código, dirección…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoComplete="off"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#e6edf3] placeholder:text-[#484f58] outline-none"
          />
        </div>

        {/* Filtro estado */}
        <div className="h-5 w-px bg-[#30363d] mx-2 shrink-0" />
        <div className="flex items-center gap-3 text-[15px]">
          <Filter size={14} className="text-[#484f58]" />
          {([
            ['todos', 'Todos'],
            ['alquilado', 'Alquilados'],
            ['disponible', 'Disponibles'],
            ['no_disponible', 'No disponibles'],
          ] as [string, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFiltroEstado(key)}
              className={`px-2.5 py-1 rounded text-[15px] transition-colors ${
                filtroEstado === key
                  ? 'bg-[#1f6feb]/20 text-[#58a6ff]'
                  : 'text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              {label} <span className="text-[13px] opacity-70">({counts[key as keyof typeof counts] ?? 0})</span>
            </button>
          ))}
          <div className="h-5 w-px bg-[#30363d] mx-2 shrink-0" />
          <button
            onClick={() => setFiltroEstado('archivado')}
            className={`px-2.5 py-1 rounded text-[15px] transition-colors ${
              filtroEstado === 'archivado'
                ? 'bg-[#1f6feb]/20 text-[#58a6ff]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            Archivados <span className="text-[13px] opacity-70">({archivadosItems.length})</span>
          </button>
        </div>
      </div>

      {/* ── Lista ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        {loadError && (
          <div className="mx-6 mt-4 rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[15px] text-[#f85149]">
            Error al cargar: {loadError}
          </div>
        )}
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState hasItems={items.length > 0} onNew={openNew} soloArchivados={soloArchivados} />
        ) : (
          <div className="pb-8">
            {grupos.map(g => (
              <div key={g.tipo}>
                <div className="flex items-center gap-2.5" style={{ padding: '20px 27px 10px 32px' }}>
                  <span className="text-[13px] font-semibold uppercase tracking-widest text-[#484f58]">
                    {TIPO_LABEL[g.tipo]}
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
                  {g.items.map(item => (
                    <InmuebleCard
                      key={item.id}
                      item={item}
                      incidenciasAbiertas={incAbiertas[item.id] ?? 0}
                      onOpen={() => openEdit(item)}
                      onArchivar={() => handleArchivar(item)}
                      onDesarchivar={() => handleDesarchivar(item)}
                      onEliminar={() => handleEliminar(item)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Diálogo nuevo/editar ──────────────────────────── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? `Editar ${editing.codigo}` : 'Nuevo inmueble'}
          description={editing ? editing.direccion : 'Introduce los datos del inmueble'}
          className="max-w-3xl"
        >
          <div className="flex gap-5">
            <div className="flex-1 min-w-0">
              <div className="flex gap-5 mb-4 border-b border-[#30363d]">
                {([['general', 'General'], ['adquisicion', 'Adquisición']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setDialogTab(id)}
                    className="px-0.5 pb-2.5 text-[14px] font-medium transition-colors"
                    style={{
                      color:        dialogTab === id ? '#e6edf3' : '#8b949e',
                      borderBottom: dialogTab === id ? '2px solid #58a6ff' : '2px solid transparent',
                      background:   'transparent',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Las dos pestañas están siempre montadas, apiladas en la misma celda
                  de un grid; la inactiva se oculta con visibility (no display),
                  así que sigue ocupando espacio y el alto del grid siempre lo
                  marca la más alta (General) — cambiar de pestaña no encoge ni
                  agranda el diálogo. */}
              <div className="grid">
                <div
                  style={{
                    gridArea: '1 / 1',
                    visibility: dialogTab === 'general' ? 'visible' : 'hidden',
                    pointerEvents: dialogTab === 'general' ? 'auto' : 'none',
                  }}
                >
                  <InmuebleForm
                    form={form}
                    errors={errors}
                    onChange={(k, v) => setForm(f => ({ ...f, [k]: v }))}
                  />
                </div>
                <div
                  style={{
                    gridArea: '1 / 1',
                    visibility: dialogTab === 'adquisicion' ? 'visible' : 'hidden',
                    pointerEvents: dialogTab === 'adquisicion' ? 'auto' : 'none',
                  }}
                >
                  {editing ? (
                    <AdquisicionSection inmuebleId={editing.id} />
                  ) : (
                    <p className="text-[14px] text-[#484f58]">
                      Guarda primero el inmueble para poder añadir sus datos de adquisición.
                    </p>
                  )}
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
                <>
                  <DocumentosBtn entidadTipo="inmueble" entidadId={editing.id} size="lg" />
                  <IncidenciasBtn inmuebleId={editing.id} codigo={editing.codigo} />
                </>
              ) : (
                <p className="text-[13px] text-[#484f58]">
                  Guarda primero el inmueble para anexar documentos o registrar incidencias.
                </p>
              )}
            </div>
          </div>
          {saveError && (
            <div className="rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[15px] text-[#f85149]">
              {saveError}
            </div>
          )}
          <DialogFooter className="border-t-0">
            <DialogClose asChild>
              <Button size="sm" variant="secondary">Cancelar</Button>
            </DialogClose>
            <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear inmueble'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Tarjeta de inmueble ───────────────────────────────────────
// Toda la tarjeta es el botón de "editar"; las acciones secundarias
// (documentos, incidencias, archivar/eliminar) viven en su franja inferior
// y cortan la propagación del clic para no abrir el formulario.

function InmuebleCard({
  item, incidenciasAbiertas, onOpen, onArchivar, onDesarchivar, onEliminar,
}: {
  item:                Inmueble;
  incidenciasAbiertas: number;
  onOpen:              () => void;
  onArchivar:          () => void;
  onDesarchivar:       () => void;
  onEliminar:          () => void;
}) {
  const estado = (item.estado_ocupacion ?? 'disponible') as EstadoOcupacion;
  const archivado = estado === 'archivado';
  const enReparacion = !archivado && incidenciasAbiertas > 0;
  const bg = ESTADO_BG[estado];

  return (
    <div
      role={archivado ? undefined : 'button'}
      tabIndex={archivado ? undefined : 0}
      onClick={archivado ? undefined : onOpen}
      onKeyDown={archivado ? undefined : (e) => { if (e.key === 'Enter') onOpen(); }}
      title={ESTADO_LABEL[estado]}
      className={`group relative flex flex-col gap-3 rounded-lg border transition-colors ${
        archivado
          ? 'opacity-55 border-[#30363d] bg-[#161b22]'
          : 'cursor-pointer hover:brightness-110'
      }`}
      style={{
        padding: '18px 20px 3px',
        backgroundColor: bg ? hexAlpha(bg, 0.16) : '#161b22',
        borderColor:      bg ? hexAlpha(bg, 0.45) : '#30363d',
      }}
    >
      {enReparacion && (
        <div
          className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#d29922] text-[#0d1117] shadow"
          title={`${incidenciasAbiertas} incidencia${incidenciasAbiertas > 1 ? 's' : ''} abierta${incidenciasAbiertas > 1 ? 's' : ''} — en reparación`}
        >
          <AlertTriangle size={13} />
        </div>
      )}

      <div className="min-w-0">
        <p className="font-mono text-[12.5px] text-[#484f58]">{item.codigo}</p>
        <p className="font-semibold text-[16px] text-[#e6edf3] leading-tight truncate">
          {item.nombre ?? item.direccion}
        </p>
      </div>

      {(item.municipio || item.superficie_m2 != null) && (
        <div className="flex items-center justify-between gap-2">
          {item.municipio
            ? <p className="flex items-center gap-1 text-[14px] text-[#8b949e] truncate min-w-0">
                <MapPin size={13} className="opacity-50 shrink-0" />
                <span className="truncate">{item.municipio}</span>
              </p>
            : <span />}
          {item.superficie_m2 != null && (
            <span className="flex items-center gap-1 text-[13.5px] text-[#8b949e] shrink-0">
              <Ruler size={12} className="opacity-50" />{item.superficie_m2} m²
            </span>
          )}
        </div>
      )}

      {/* Franja de acciones — no abre el formulario */}
      <div
        className="mt-auto flex items-center justify-end gap-1"
        style={{ borderTop: `2px solid ${bg ? hexAlpha(bg, 0.45) : '#30363d'}`, paddingTop: '16px' }}
        onClick={e => e.stopPropagation()}
      >
        {archivado ? (
          <>
            <button
              onClick={onDesarchivar}
              className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]"
              title="Restaurar"
            >
              <ArchiveRestore size={19} />
            </button>
            <button
              onClick={onEliminar}
              className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
              title="Eliminar definitivamente"
            >
              <Trash2 size={19} />
            </button>
          </>
        ) : (
          <>
            <button
              onClick={onArchivar}
              className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
              title="Archivar"
            >
              <Archive size={19} />
            </button>
            <button
              onClick={onEliminar}
              className="flex h-8 w-8 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
              title="Eliminar definitivamente"
            >
              <Trash2 size={19} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Formulario ───────────────────────────────────────────────

function InmuebleForm({
  form, errors, onChange,
}: {
  form:    Partial<InmuebleInput>;
  errors:  Record<string, string>;
  onChange: (key: keyof InmuebleInput, value: string | number | null) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {/* Fila 1: Dirección (obligatoria) */}
      <Input
        label="Dirección"
        required
        value={form.direccion ?? ''}
        onChange={e => onChange('direccion', e.target.value)}
        error={errors.direccion}
        placeholder="Calle, número, piso…"
      />

      {/* Fila 2: Nombre + Tipo */}
      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Nombre / ref. interna"
          value={form.nombre ?? ''}
          onChange={e => onChange('nombre', e.target.value)}
          placeholder="Ej: Piso A-3"
        />
        <Select
          label="Tipo"
          required
          value={form.tipo ?? 'vivienda'}
          onChange={e => onChange('tipo', e.target.value)}
          error={errors.tipo}
        >
          <SelectOption value="vivienda">Vivienda</SelectOption>
          <SelectOption value="local">Local comercial</SelectOption>
          <SelectOption value="oficina">Oficina</SelectOption>
          <SelectOption value="garaje">Garaje</SelectOption>
          <SelectOption value="trastero">Trastero</SelectOption>
          <SelectOption value="almacen">Almacén</SelectOption>
          <SelectOption value="terreno">Terreno</SelectOption>
          <SelectOption value="otro">Otro</SelectOption>
        </Select>
      </div>

      {/* Fila 3: CP + Municipio + Provincia */}
      <div className="grid grid-cols-3 gap-4">
        <Input
          label="Código postal"
          value={form.cp ?? ''}
          onChange={e => onChange('cp', e.target.value)}
          placeholder="28001"
          maxLength={10}
        />
        <Input
          label="Municipio"
          value={form.municipio ?? ''}
          onChange={e => onChange('municipio', e.target.value)}
          placeholder="Madrid"
        />
        <Input
          label="Provincia"
          value={form.provincia ?? ''}
          onChange={e => onChange('provincia', e.target.value)}
          placeholder="Madrid"
        />
      </div>

      {/* Fila 4: Superficies + Uso fiscal */}
      <div className="grid grid-cols-3 gap-4">
        <Input
          label="Sup. construida (m²)"
          type="number"
          min="0"
          step="0.01"
          value={form.superficie_m2 ?? ''}
          onChange={e => onChange('superficie_m2', e.target.value ? parseFloat(e.target.value) : null)}
          placeholder="75"
        />
        <Input
          label="Sup. útil (m²)"
          type="number"
          min="0"
          step="0.01"
          value={form.superficie_util_m2 ?? ''}
          onChange={e => onChange('superficie_util_m2', e.target.value ? parseFloat(e.target.value) : null)}
          placeholder="65"
        />
        <Select
          label="Uso fiscal"
          value={form.uso_fiscal ?? 'vivienda'}
          onChange={e => onChange('uso_fiscal', e.target.value)}
        >
          <SelectOption value="vivienda">Vivienda habitual</SelectOption>
          <SelectOption value="no_vivienda">No vivienda</SelectOption>
        </Select>
      </div>

      {/* Fila 5: Ref. catastral + Ref. registral */}
      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Ref. catastral"
          value={form.ref_catastral ?? ''}
          onChange={e => onChange('ref_catastral', e.target.value)}
          placeholder="0000000XX00000000XX"
          className="font-mono text-[15px]"
        />
        <Input
          label="Ref. registral"
          value={form.ref_registral ?? ''}
          onChange={e => onChange('ref_registral', e.target.value)}
        />
      </div>

      {/* Histórico de ingresos y gastos (anteriores a usar la app) */}
      <div className="grid grid-cols-2 gap-4">
        <MoneyInput
          label="Histórico ingresos (€)"
          value={form.historico_ingresos != null ? (form.historico_ingresos / 100).toString() : ''}
          onChange={v => onChange('historico_ingresos', v ? Math.round(parseFloat(v) * 100) : null)}
          hint="Ingresos acumulados antes de llevar el inmueble en la app"
          placeholder="0,00"
        />
        <MoneyInput
          label="Histórico gastos (€)"
          value={form.historico_gastos != null ? (form.historico_gastos / 100).toString() : ''}
          onChange={v => onChange('historico_gastos', v ? Math.round(parseFloat(v) * 100) : null)}
          hint="Gastos acumulados antes de llevar el inmueble en la app"
          placeholder="0,00"
        />
      </div>

      {/* Notas */}
      <Textarea
        label="Notas"
        value={form.notas ?? ''}
        onChange={e => onChange('notas', e.target.value)}
        rows={2}
        placeholder="Observaciones internas…"
      />
    </div>
  );
}

// ── Datos de adquisición (titularidad vigente) ──────────────────
// Base del informe de Ocupación y rentabilidad (Informes); se editan aparte
// porque normalmente se conocen/corrigen después de dar de alta el inmueble.

function AdquisicionSection({ inmuebleId }: { inmuebleId: number }) {
  const [titularidadId, setTitularidadId] = useState<number | null>(null);
  const [fecha, setFecha]         = useState('');
  const [precio, setPrecio]       = useState('');
  const [gastos, setGastos]       = useState('');
  const [notario, setNotario]     = useState('');
  const [promotora, setPromotora] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);

  useEffect(() => {
    let activo = true;
    api.titularidades(inmuebleId).then(lista => {
      if (!activo) return;
      const vigente = lista.find(t => t.fecha_fin === null) ?? lista[0] ?? null;
      setTitularidadId(vigente?.id ?? null);
      setFecha(vigente?.fecha_adquisicion ?? '');
      setPrecio(vigente?.precio_adquisicion != null ? (vigente.precio_adquisicion / 100).toString() : '');
      setGastos(vigente?.gastos_adquisicion != null ? (vigente.gastos_adquisicion / 100).toString() : '');
      setNotario(vigente?.notario ?? '');
      setPromotora(vigente?.promotora ?? '');
    }).finally(() => { if (activo) setLoading(false); });
    return () => { activo = false; };
  }, [inmuebleId]);

  async function guardar() {
    if (!titularidadId) return;
    setSaving(true);
    try {
      await api.actualizarAdquisicion(titularidadId, {
        fechaAdquisicion: fecha || null,
        precioAdquisicion: precio ? Math.round(Number(precio) * 100) : null,
        gastosAdquisicion: gastos ? Math.round(Number(gastos) * 100) : null,
        notario: notario.trim() || null,
        promotora: promotora.trim() || null,
      });
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;
  if (!titularidadId) {
    return (
      <p className="text-[13px] text-[#484f58]">
        Este inmueble no tiene titularidad registrada todavía, así que no se pueden guardar datos de adquisición.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[12px] text-[#484f58]">
        También son la base del informe de Ocupación y rentabilidad (Informes).
      </p>
      <div className="grid grid-cols-3 gap-4">
        <Input label="Fecha de compra" type="date" value={fecha} onChange={e => setFecha(e.target.value)} onBlur={guardar} />
        <MoneyInput label="Precio de compra (€)" value={precio} onChange={setPrecio} onBlur={guardar} placeholder="0,00" />
        <MoneyInput label="Gastos de compra (€)" value={gastos} onChange={setGastos} onBlur={guardar} placeholder="0,00" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Input label="Notario" value={notario} onChange={e => setNotario(e.target.value)} onBlur={guardar} placeholder="Nombre del notario" />
        <Input label="Promotora" value={promotora} onChange={e => setPromotora(e.target.value)} onBlur={guardar} placeholder="Promotora / constructora" />
      </div>
      {saving && <p className="text-[12px] text-[#484f58]">Guardando…</p>}
    </div>
  );
}

// ── Incidencias del inmueble ───────────────────────────────────

const PRIORIDAD_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  baja: 'muted', normal: 'default', alta: 'warn', urgente: 'danger',
};
const ESTADO_INC_VARIANT: Record<string, 'ok'|'warn'|'default'|'muted'|'danger'> = {
  abierta: 'warn', en_curso: 'default', pendiente_tercero: 'warn', resuelta: 'ok', cerrada: 'muted',
};
const ESTADO_INC_LABEL: Record<string, string> = {
  abierta: 'Abierta', en_curso: 'En curso', pendiente_tercero: 'Pendiente de tercero', resuelta: 'Resuelta', cerrada: 'Cerrada',
};

function IncidenciasBtn({ inmuebleId, codigo }: { inmuebleId: number; codigo: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<IncidenciaItem[]>([]);
  const [provList, setProvList] = useState<Proveedor[]>([]);
  const [nuevaOpen, setNuevaOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fecha_apertura: new Date().toISOString().slice(0, 10),
    descripcion: '', prioridad: 'normal', proveedor_id: '', notas: '',
  });

  async function load() {
    setLoading(true);
    try { setItems(await apiInc.listar(inmuebleId)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  function openDialog() { setOpen(true); load(); apiProv.listar().then(setProvList); }

  async function handleCrear() {
    if (!form.descripcion.trim()) return;
    setSaving(true);
    try {
      await apiInc.crear({
        inmueble_id: inmuebleId,
        fecha_apertura: form.fecha_apertura,
        descripcion: form.descripcion.trim(),
        prioridad: form.prioridad,
        proveedor_id: form.proveedor_id ? Number(form.proveedor_id) : null,
        notas: form.notas || null,
      });
      setNuevaOpen(false);
      setForm({ fecha_apertura: new Date().toISOString().slice(0, 10), descripcion: '', prioridad: 'normal', proveedor_id: '', notas: '' });
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo crear', kind: 'error' });
    } finally { setSaving(false); }
  }

  async function handleCambiarEstado(inc: IncidenciaItem, estado: string) {
    try {
      await apiInc.actualizar(inc.id, { estado, fecha_resolucion: estado === 'resuelta' || estado === 'cerrada' ? new Date().toISOString().slice(0, 10) : null });
      await load();
    } catch (e: any) {
      await message(e?.mensaje ?? String(e), { title: 'No se pudo actualizar', kind: 'error' });
    }
  }

  const abiertas = items.filter(i => i.estado !== 'resuelta' && i.estado !== 'cerrada').length;

  return (
    <>
      <button
        onClick={openDialog}
        title="Incidencias"
        className="relative flex flex-col items-center gap-1.5 rounded-md px-3 py-2.5 text-[12.5px] font-medium transition-colors hover:opacity-80"
        style={{ color: abiertas > 0 ? '#d29922' : '#8b949e' }}
      >
        <AlertTriangle size={24} />
        <span>Incidencias{abiertas > 0 ? ` (${abiertas})` : ''}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Incidencias · ${codigo}`} description="Averías, mantenimiento y gestiones con proveedores" className="max-w-xl">
          {loading ? (
            <div className="py-8 text-center text-[15px] text-[#484f58]">Cargando…</div>
          ) : (
            <div className="flex flex-col gap-3">
              {items.length === 0 && !nuevaOpen && (
                <p className="text-[15px] text-[#484f58] py-4 text-center">Sin incidencias registradas</p>
              )}
              {items.map(inc => (
                <div key={inc.id} className="rounded-md border border-[#30363d] px-3 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[15px] text-[#e6edf3]">{inc.descripcion}</p>
                      <p className="text-[14px] text-[#8b949e] mt-0.5">
                        {fDate(inc.fecha_apertura)}
                        {inc.proveedor_nombre && ` · ${inc.proveedor_nombre}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant={PRIORIDAD_VARIANT[inc.prioridad] ?? 'muted'}>{inc.prioridad}</Badge>
                      <Badge variant={ESTADO_INC_VARIANT[inc.estado] ?? 'muted'}>{ESTADO_INC_LABEL[inc.estado] ?? inc.estado}</Badge>
                    </div>
                  </div>
                  {inc.estado !== 'resuelta' && inc.estado !== 'cerrada' && (
                    <div className="flex items-center gap-1.5 mt-2">
                      {inc.estado === 'abierta' && (
                        <Button size="sm" variant="secondary" onClick={() => handleCambiarEstado(inc, 'en_curso')}>En curso</Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => handleCambiarEstado(inc, 'resuelta')}>
                        <CheckCircle2 size={14} /> Resolver
                      </Button>
                    </div>
                  )}
                </div>
              ))}

              {nuevaOpen ? (
                <div className="rounded-md border border-[#30363d] p-3 flex flex-col gap-3">
                  <Input label="Descripción" required value={form.descripcion}
                    onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))}
                    placeholder="Fuga de agua en el baño…" />
                  <div className="grid grid-cols-2 gap-2">
                    <Input label="Fecha de apertura" type="date" value={form.fecha_apertura}
                      onChange={e => setForm(f => ({ ...f, fecha_apertura: e.target.value }))} />
                    <Select label="Prioridad" value={form.prioridad} onChange={e => setForm(f => ({ ...f, prioridad: e.target.value }))}>
                      <SelectOption value="baja">Baja</SelectOption>
                      <SelectOption value="normal">Normal</SelectOption>
                      <SelectOption value="alta">Alta</SelectOption>
                      <SelectOption value="urgente">Urgente</SelectOption>
                    </Select>
                  </div>
                  <Select label="Proveedor (opcional)" value={form.proveedor_id} onChange={e => setForm(f => ({ ...f, proveedor_id: e.target.value }))}>
                    <option value="">— Sin proveedor —</option>
                    {provList.map(p => (
                      <SelectOption key={p.id} value={String(p.id)}>{p.nombre}</SelectOption>
                    ))}
                  </Select>
                  <Textarea label="Notas" value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} rows={2} />
                  <div className="flex items-center justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(false)}>Cancelar</Button>
                    <Button size="sm" variant="primary" onClick={handleCrear} disabled={saving}>
                      {saving ? 'Creando…' : 'Crear incidencia'}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setNuevaOpen(true)} className="self-start">
                  <Plus size={15} /> Nueva incidencia
                </Button>
              )}
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button size="sm" variant="secondary">Cerrar</Button></DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Estados vacíos ────────────────────────────────────────────

function LoadingState() {
  return (
    <div className="flex items-center justify-center py-20 text-[#484f58] text-[16px]">
      Cargando…
    </div>
  );
}

function EmptyState({ hasItems, onNew, soloArchivados }: { hasItems: boolean; onNew: () => void; soloArchivados?: boolean }) {
  if (soloArchivados) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <Archive size={32} className="text-[#484f58]" strokeWidth={1.5} />
        <p className="text-[16px] font-medium text-[#8b949e]">No hay inmuebles archivados</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <Building2 size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[16px] font-medium text-[#8b949e]">
          {hasItems ? 'Sin resultados' : 'Sin inmuebles todavía'}
        </p>
        <p className="text-[15px] text-[#484f58] mt-1">
          {hasItems
            ? 'Prueba a cambiar los filtros de búsqueda'
            : 'Añade tu primer inmueble para empezar'}
        </p>
      </div>
      {!hasItems && (
        <Button size="sm" variant="primary" onClick={onNew}>
          <Plus size={15} /> Nuevo inmueble
        </Button>
      )}
    </div>
  );
}
