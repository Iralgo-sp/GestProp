import { useState, useMemo } from 'react';

export type SortDir = 'asc' | 'desc';
export interface SortState { field: string | null; dir: SortDir; }

function readStorage(key: string): SortState {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as SortState;
  } catch {}
  return { field: null, dir: 'asc' };
}

function writeStorage(key: string, state: SortState) {
  try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
}

export function useSort<T>(data: T[], storageKey?: string) {
  const initial = storageKey ? readStorage(storageKey) : { field: null, dir: 'asc' as SortDir };
  const [field, setField] = useState<string | null>(initial.field);
  const [dir, setDir] = useState<SortDir>(initial.dir);

  function onSort(f: string) {
    let newField = f;
    let newDir: SortDir = 'asc';
    if (field === f) {
      newDir = dir === 'asc' ? 'desc' : 'asc';
    }
    setField(newField);
    setDir(newDir);
    if (storageKey) writeStorage(storageKey, { field: newField, dir: newDir });
  }

  const sorted = useMemo(() => {
    if (!field) return data;
    return [...data].sort((a, b) => {
      const va = (a as any)[field] ?? null;
      const vb = (b as any)[field] ?? null;
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      let cmp: number;
      if (typeof va === 'string' && typeof vb === 'string') {
        cmp = va.localeCompare(vb, 'es', { sensitivity: 'base' });
      } else {
        cmp = va < vb ? -1 : va > vb ? 1 : 0;
      }
      return dir === 'asc' ? cmp : -cmp;
    });
  }, [data, field, dir]);

  return { sorted, sortField: field, sortDir: dir, onSort };
}
