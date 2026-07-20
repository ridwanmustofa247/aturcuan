'use client';

import type { CSSProperties } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

type SortDir = 'asc' | 'desc';

interface SortableThProps<T extends string> {
  label: string;
  column: T;
  activeColumn: T;
  direction: SortDir;
  onSort: (column: T) => void;
  align?: 'left' | 'right' | 'center';
  style?: CSSProperties;
}

export default function SortableTh<T extends string>({
  label,
  column,
  activeColumn,
  direction,
  onSort,
  align = 'left',
  style,
}: SortableThProps<T>) {
  const active = activeColumn === column;
  const Icon = !active ? ArrowUpDown : direction === 'asc' ? ArrowUp : ArrowDown;

  return (
    <th
      className={`sortable-th${active ? ' is-active' : ''}`}
      style={{ textAlign: align, ...style }}
      aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        className="sortable-th-btn"
        onClick={() => onSort(column)}
        style={{ justifyContent: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start' }}
      >
        <span>{label}</span>
        <Icon size={13} className="sortable-th-icon" aria-hidden />
      </button>
    </th>
  );
}

export function toggleSort<T extends string>(
  currentColumn: T,
  currentDir: SortDir,
  nextColumn: T,
  defaultDir: SortDir = 'asc'
): { column: T; direction: SortDir } {
  if (currentColumn === nextColumn) {
    return { column: nextColumn, direction: currentDir === 'asc' ? 'desc' : 'asc' };
  }
  return { column: nextColumn, direction: defaultDir };
}
