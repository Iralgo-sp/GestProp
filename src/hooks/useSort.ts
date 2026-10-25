import { useState, useMemo } from 'react';

export type SortDir = 'asc' | 'desc';
export interface SortState { field: string | null; dir: SortDir; }

export function useSort<T>(data: T[]) {
  const [field, setField] = useState<string | null>(null);
  const [dir, setDir] = useState<SortDir>('asc');

  function onSort(f: string) {
    if (field === f) {
      setDir(d => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setField(f);
      setDir('asc');
    }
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
