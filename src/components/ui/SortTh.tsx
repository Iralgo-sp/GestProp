import React from 'react';
import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';
import type { SortDir } from '@/hooks/useSort';

interface SortThProps {
  label: React.ReactNode;
  sortKey?: string | null;
  current: string | null;
  dir: SortDir;
  onSort: (f: string) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function SortTh({ label, sortKey, current, dir, onSort, className = '', style }: SortThProps) {
  const active = !!sortKey && current === sortKey;
  return (
    <th
      className={`${className}${sortKey ? ' cursor-pointer select-none group/th' : ''}`}
      style={style}
      onClick={sortKey ? () => onSort(sortKey) : undefined}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        {sortKey && (
          active ? (
            dir === 'asc'
              ? <ChevronUp size={11} style={{ color: 'var(--color-accent)' }} className="shrink-0" />
              : <ChevronDown size={11} style={{ color: 'var(--color-accent)' }} className="shrink-0" />
          ) : (
            <ChevronsUpDown size={11} className="opacity-0 group-hover/th:opacity-30 shrink-0 transition-opacity" />
          )
        )}
      </span>
    </th>
  );
}
