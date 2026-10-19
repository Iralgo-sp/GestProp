import { useEffect, useState, useCallback } from 'react';
import {
  Building2, Plus, Search, PencilLine, Archive, ArchiveRestore,
  MapPin, Ruler, Filter,
} from 'lucide-react';

import { PageHeader }  from '@/components/layout/PageHeader';
import { Button }      from '@/components/ui/button';
import { Badge }       from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogFooter, DialogClose,
} from '@/components/ui/dialog';
import { confirm } from '@tauri-apps/plugin-dialog';
import { inmuebles as api } from '@/api';
import type { Inmueble, InmuebleInput, EstadoOcupacion, TipoInmueble } from '@/types';
import { useTitular } from '@/context/TitularContext';

// ── Badges de estado ──────────────────────────────────────────

const ESTADO_LABEL: Record<EstadoOcupacion, string> = {
  alquilado:     'Alquilado',
  disponible:    'Disponible',
  reservado:     'Reservado',
  no_disponible: 'No disponible',
  archivado:     'Archivado',
};

const ESTADO_VARIANT: Record<EstadoOcupacion, 'ok' | 'warn' | 'default' | 'muted' | 'danger'> = {
  alquilado:     'ok',
  disponible:    'warn',
  reservado:     'default',
  no_disponible: 'muted',
  archivado:     'muted',
};

const TIPO_LABEL: Record<TipoInmueble, string> = {
  vivienda: 'Vivienda', local: 'Local', oficina: 'Oficina',
  garaje: 'Garaje', trastero: 'Trastero', almacen: 'Almacén',
  terreno: 'Terreno', otro: 'Otro',
};

// ── Valores por defecto del formulario ───────────────────────

const BLANK_FORM: Partial<InmuebleInput> = {
  tipo: 'vivienda',
  uso_fiscal: 'vivienda',
  direccion: '',
};

// ── Página principal ─────────────────────────────────────────

export function InmueblesPage() {
  const { activoId } = useTitular();
  const [items, setItems]       = useState<Inmueble[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [dialogOpen, setDialogOpen]     = useState(false);
  const [editing, setEditing]           = useState<Inmueble | null>(null);
  const [saving, setSaving]             = useState(false);
  const [form, setForm]                 = useState<Partial<InmuebleInput>>(BLANK_FORM);
  const [errors, setErrors]             = useState<Record<string, string>>({});
  const [loadError, setLoadError]       = useState<string | null>(null);
  const [saveError, setSaveError]       = useState<string | null>(null);

  const soloArchivados = filtroEstado === 'archivado';

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.listar(activoId, filtroEstado === 'archivado');
      setItems(data);
    } catch (e) {
      console.error(e);
      setLoadError(String(e));
    } finally {
      setLoading(false);
    }
  }, [activoId, filtroEstado]);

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

  // ── Abrir diálogo ──────────────────────────────────────────
  function openNew() {
    setEditing(null);
    setForm(BLANK_FORM);
    setErrors({});
    setSaveError(null);
    setDialogOpen(true);
  }

  function openEdit(item: Inmueble) {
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
      descripcion: item.descripcion ?? undefined,
      uso_fiscal: (item.uso_fiscal as 'vivienda' | 'no_vivienda') ?? 'vivienda',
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
        descripcion:        form.descripcion?.trim() || null,
        uso_fiscal:         form.uso_fiscal ?? 'vivienda',
        estado_manual:      null,
        motivo_estado:      null,
        fecha_estado:       null,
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

  // ── Conteos para filtros ──────────────────────────────────
  const counts = {
    todos:         items.length,
    alquilado:     items.filter(i => i.estado_ocupacion === 'alquilado').length,
    disponible:    items.filter(i => i.estado_ocupacion === 'disponible').length,
    no_disponible: items.filter(i => i.estado_ocupacion === 'no_disponible').length,
  };

  return (
    <>
      <PageHeader
        title="Inmuebles"
        subtitle={loading ? '' : soloArchivados
          ? `${items.length} archivado${items.length !== 1 ? 's' : ''}`
          : `${items.length} inmueble${items.length !== 1 ? 's' : ''}`
        }
        actions={
          !soloArchivados && (
            <Button size="sm" variant="primary" onClick={openNew}>
              <Plus size={13} /> Nuevo inmueble
            </Button>
          )
        }
      />

      {/* ── Barra de filtros ──────────────────────────────── */}
      <div className="flex items-center gap-3 border-b border-[#30363d] px-6 py-2">
        {/* Búsqueda */}
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#484f58] pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar por código, dirección…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="h-8 w-full rounded-md border border-[#30363d] bg-[#0d1117] pl-7 pr-3 text-[13px] text-[#e6edf3] placeholder:text-[#484f58] outline-none focus:border-[#58a6ff]"
          />
        </div>

        {/* Filtro estado */}
        <div className="flex items-center gap-1 text-[13px]">
          <Filter size={12} className="text-[#484f58]" />
          {([
            ['todos', 'Todos'],
            ['alquilado', 'Alquilados'],
            ['disponible', 'Disponibles'],
            ['no_disponible', 'No disponibles'],
          ] as [string, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFiltroEstado(key)}
              className={`px-2 py-0.5 rounded text-[13px] transition-colors ${
                filtroEstado === key
                  ? 'bg-[#1f6feb]/20 text-[#58a6ff]'
                  : 'text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              {label} <span className="text-[11px] opacity-70">({counts[key as keyof typeof counts] ?? 0})</span>
            </button>
          ))}
          <button
            onClick={() => setFiltroEstado('archivado')}
            className={`px-2 py-0.5 rounded text-[13px] transition-colors ${
              filtroEstado === 'archivado'
                ? 'bg-[#1f6feb]/20 text-[#58a6ff]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            Archivados {soloArchivados && <span className="text-[11px] opacity-70">({items.length})</span>}
          </button>
        </div>
      </div>

      {/* ── Lista ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        {loadError && (
          <div className="mx-6 mt-4 rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[13px] text-[#f85149]">
            Error al cargar: {loadError}
          </div>
        )}
        {loading ? (
          <LoadingState />
        ) : filtered.length === 0 ? (
          <EmptyState hasItems={items.length > 0} onNew={openNew} soloArchivados={soloArchivados} />
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-[#30363d] text-left">
                <th className="px-4 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Código</th>
                <th className="px-4 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Dirección</th>
                <th className="px-4 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Tipo</th>
                <th className="px-4 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Municipio</th>
                <th className="px-4 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Sup.</th>
                <th className="px-4 py-2 text-[12px] font-semibold uppercase tracking-widest text-[#484f58]">Estado</th>
                <th className="px-4 py-2 w-20"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <InmuebleRow
                  key={item.id}
                  item={item}
                  onEdit={() => openEdit(item)}
                  onArchivar={() => handleArchivar(item)}
                  onDesarchivar={() => handleDesarchivar(item)}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Diálogo nuevo/editar ──────────────────────────── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={editing ? `Editar ${editing.codigo}` : 'Nuevo inmueble'}
          description={editing ? editing.direccion : 'Introduce los datos del inmueble'}
          className="max-w-xl"
        >
          <InmuebleForm
            form={form}
            errors={errors}
            onChange={(k, v) => setForm(f => ({ ...f, [k]: v }))}
          />
          {saveError && (
            <div className="rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-4 py-3 text-[13px] text-[#f85149]">
              {saveError}
            </div>
          )}
          <DialogFooter>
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

// ── Fila de la tabla ─────────────────────────────────────────

function InmuebleRow({
  item, onEdit, onArchivar, onDesarchivar,
}: {
  item:          Inmueble;
  onEdit:        () => void;
  onArchivar:    () => void;
  onDesarchivar: () => void;
}) {
  const estado = (item.estado_ocupacion ?? 'disponible') as EstadoOcupacion;
  const archivado = estado === 'archivado';

  return (
    <tr className={`group border-b border-[#21262d] hover:bg-[#161b22] transition-colors ${archivado ? 'opacity-60' : ''}`}>
      {/* Código */}
      <td className="px-4 py-3">
        <span className="font-mono text-[13px] text-[#8b949e]">{item.codigo}</span>
      </td>

      {/* Nombre / dirección */}
      <td className="px-4 py-3 max-w-xs">
        {item.nombre && (
          <p className="font-medium text-[#e6edf3] leading-tight truncate">{item.nombre}</p>
        )}
        <p className={`truncate leading-tight ${item.nombre ? 'text-[12px] text-[#8b949e] mt-0.5' : 'text-[#e6edf3]'}`}>
          <MapPin size={10} className="inline mr-0.5 opacity-50" />
          {item.direccion}
        </p>
      </td>

      {/* Tipo */}
      <td className="px-4 py-3">
        <Badge variant="muted">{TIPO_LABEL[item.tipo as TipoInmueble] ?? item.tipo}</Badge>
      </td>

      {/* Municipio */}
      <td className="px-4 py-3 text-[#8b949e]">
        {item.municipio ?? <span className="text-[#484f58]">—</span>}
        {item.municipio && item.provincia && (
          <span className="text-[12px] text-[#484f58]"> ({item.provincia})</span>
        )}
      </td>

      {/* Superficie */}
      <td className="px-4 py-3 text-[#8b949e]">
        {item.superficie_m2
          ? <><Ruler size={11} className="inline mr-0.5 opacity-50" />{item.superficie_m2} m²</>
          : <span className="text-[#484f58]">—</span>
        }
      </td>

      {/* Estado */}
      <td className="px-4 py-3">
        <Badge variant={ESTADO_VARIANT[estado]}>{ESTADO_LABEL[estado]}</Badge>
      </td>

      {/* Acciones */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {archivado ? (
            <button
              onClick={onDesarchivar}
              className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#3fb950]/10 hover:text-[#3fb950]"
              title="Restaurar"
            >
              <ArchiveRestore size={13} />
            </button>
          ) : (
            <>
              <button
                onClick={onEdit}
                className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
                title="Editar"
              >
                <PencilLine size={13} />
              </button>
              <button
                onClick={onArchivar}
                className="flex h-7 w-7 items-center justify-center rounded text-[#8b949e] hover:bg-[#f85149]/10 hover:text-[#f85149]"
                title="Archivar"
              >
                <Archive size={13} />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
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

      {/* Fila 4: Superficie + Uso fiscal */}
      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Superficie (m²)"
          type="number"
          min="0"
          step="0.01"
          value={form.superficie_m2 ?? ''}
          onChange={e => onChange('superficie_m2', e.target.value ? parseFloat(e.target.value) : null)}
          placeholder="75"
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
          className="font-mono text-[13px]"
        />
        <Input
          label="Ref. registral"
          value={form.ref_registral ?? ''}
          onChange={e => onChange('ref_registral', e.target.value)}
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

// ── Estados vacíos ────────────────────────────────────────────

function LoadingState() {
  return (
    <div className="flex items-center justify-center py-20 text-[#484f58] text-[14px]">
      Cargando…
    </div>
  );
}

function EmptyState({ hasItems, onNew, soloArchivados }: { hasItems: boolean; onNew: () => void; soloArchivados?: boolean }) {
  if (soloArchivados) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <Archive size={32} className="text-[#484f58]" strokeWidth={1.5} />
        <p className="text-[15px] font-medium text-[#8b949e]">No hay inmuebles archivados</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <Building2 size={32} className="text-[#484f58]" strokeWidth={1.5} />
      <div className="text-center">
        <p className="text-[15px] font-medium text-[#8b949e]">
          {hasItems ? 'Sin resultados' : 'Sin inmuebles todavía'}
        </p>
        <p className="text-[13px] text-[#484f58] mt-1">
          {hasItems
            ? 'Prueba a cambiar los filtros de búsqueda'
            : 'Añade tu primer inmueble para empezar'}
        </p>
      </div>
      {!hasItems && (
        <Button size="sm" variant="primary" onClick={onNew}>
          <Plus size={13} /> Nuevo inmueble
        </Button>
      )}
    </div>
  );
}
