'use client';

import { useState, type ReactNode, type DragEvent } from 'react';
import { GripVertical } from 'lucide-react';

type SortableItem = { id: string };

type SortableListProps<T extends SortableItem> = {
  items: T[];
  onReorder: (next: T[]) => void;
  renderItem: (item: T, index: number) => ReactNode;
  className?: string;
  style?: React.CSSProperties;
  itemStyle?: React.CSSProperties;
  disabled?: boolean;
};

export default function SortableList<T extends SortableItem>({
  items,
  onReorder,
  renderItem,
  className,
  style,
  itemStyle,
  disabled = false,
}: SortableListProps<T>) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const handleDragStart = (index: number) => (e: DragEvent) => {
    if (disabled) return;
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (index: number) => (e: DragEvent) => {
    if (disabled || dragIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (overIndex !== index) setOverIndex(index);
  };

  const handleDrop = (index: number) => (e: DragEvent) => {
    e.preventDefault();
    if (disabled || dragIndex === null || dragIndex === index) {
      setDragIndex(null);
      setOverIndex(null);
      return;
    }
    const next = [...items];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(index, 0, moved);
    onReorder(next);
    setDragIndex(null);
    setOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setOverIndex(null);
  };

  return (
    <div className={className} style={style}>
      {items.map((item, index) => {
        const isDragging = dragIndex === index;
        const isOver = overIndex === index && dragIndex !== null && dragIndex !== index;
        return (
          <div
            key={item.id}
            onDragOver={handleDragOver(index)}
            onDrop={handleDrop(index)}
            style={{
              ...itemStyle,
              opacity: isDragging ? 0.45 : 1,
              outline: isOver ? '2px dashed var(--emerald)' : undefined,
              outlineOffset: isOver ? '2px' : undefined,
              position: 'relative',
            }}
          >
            {!disabled && (
              <button
                type="button"
                aria-label="Geser urutan"
                draggable
                onDragStart={handleDragStart(index)}
                onDragEnd={handleDragEnd}
                className="btn-ghost"
                style={{
                  position: 'absolute',
                  left: '4px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  cursor: 'grab',
                  zIndex: 2,
                  padding: '4px',
                }}
              >
                <GripVertical size={16} />
              </button>
            )}
            <div style={{ paddingLeft: disabled ? 0 : '26px' }}>{renderItem(item, index)}</div>
          </div>
        );
      })}
    </div>
  );
}
