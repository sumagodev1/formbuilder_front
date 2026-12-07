import { useRef, useState, type DragEvent } from 'react';

/*
 * Drag and drop to put a list in order, everywhere a list has an order (fields, pages, sections, options, columns,
 * filters, website sections and items, master data). The arrow buttons stay for the keyboard and touch screens.
 *
 *   const drag = useDragSort((from, to) => setItems(moved(items, from, to)));
 *   <li {...drag.row(i)} className={drag.cls(i)}>
 *     <DragGrip {...drag.handle(i)} /> …
 *
 * `handle` is what is picked up: a grip, or the whole row when it has no text box (text inside something draggable
 * cannot be selected with the mouse). `row` is where things are dropped: before or after it, by which half the pointer
 * is over. Several lists of one kind (the fields of each section) share one hook: pass the list number, and use
 * `zone(list, count)` for dropping at the end of a list (or into an empty one).
 */
export interface DragHandleProps {
  draggable: boolean;
  onDragStart: (e: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  'data-drag-handle': '';
}
export interface DropProps {
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  onDragLeave: (e: DragEvent<HTMLElement>) => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
  'data-drag-row': '';
}
export interface DragSort {
  handle: (index: number, list?: number) => DragHandleProps;
  row: (index: number, list?: number) => DropProps;
  zone: (list: number, count: number) => DropProps;
  /* 'drag-source' on the row being moved, 'drop-before' / 'drop-after' where it would land. */
  cls: (index: number, list?: number) => string;
  active: boolean;
}
type Spot = { list: number; index: number };

/* The list without `from`, with it at `to` (an index of the new list). */
export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [x] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, x!);
  return next;
}

/* Where a moved index goes: `i` is the index of any other item before the move, the result its index after. */
export function shifted(i: number, from: number, to: number): number {
  if (i === from) return to;
  if (from < i && i <= to) return i - 1;
  if (to <= i && i < from) return i + 1;
  return i;
}

/* `onMove(from, to, fromList, toList)`: `to` is the item's index once moved (in the same list, counted without it). */
export function useDragSort(onMove: (from: number, to: number, fromList: number, toList: number) => void, enabled = true): DragSort {
  const [drag, setDrag] = useState<Spot | null>(null);
  const [over, setOver] = useState<(Spot & { after: boolean }) | null>(null);
  /* Events can arrive before React has re-rendered with the new state. */
  const dragRef = useRef<Spot | null>(null);
  const reset = () => {
    dragRef.current = null;
    setDrag(null);
    setOver(null);
  };
  const lowerHalf = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return r.height > 0 && e.clientY > r.top + r.height / 2;
  };
  const point = (list: number, index: number, after: boolean) => {
    if (over?.list !== list || over.index !== index || over.after !== after) setOver({ list, index, after });
  };
  const drop = (to: Spot) => {
    const from = dragRef.current;
    reset();
    if (!from) return;
    let index = to.index;
    if (from.list === to.list && from.index < index) index -= 1;
    if (from.list === to.list && from.index === index) return;
    onMove(from.index, index, from.list, to.list);
  };
  return {
    active: drag !== null,
    handle: (index, list = 0) => ({
      draggable: enabled,
      'data-drag-handle': '',
      onDragStart: (e) => {
        if (!enabled) return;
        e.stopPropagation();
        e.dataTransfer?.setData('text/plain', `${list}:${index}`);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        /* Dragging by the grip shows the whole row moving. */
        const row = e.currentTarget.closest('[data-drag-row]');
        if (row && row !== e.currentTarget && e.dataTransfer?.setDragImage) e.dataTransfer.setDragImage(row, 20, 16);
        dragRef.current = { list, index };
        setDrag({ list, index });
      },
      onDragEnd: reset,
    }),
    row: (index, list = 0) => ({
      'data-drag-row': '',
      onDragOver: (e) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        point(list, index, lowerHalf(e));
      },
      onDragLeave: (e) => {
        if (over?.list === list && over.index === index && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
      },
      onDrop: (e) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        drop({ list, index: index + (lowerHalf(e) ? 1 : 0) });
      },
    }),
    zone: (list, count) => ({
      'data-drag-row': '',
      onDragOver: (e) => {
        if (!dragRef.current) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        point(list, count, false);
      },
      onDragLeave: () => undefined,
      onDrop: (e) => {
        if (!dragRef.current) return;
        e.preventDefault();
        drop({ list, index: count });
      },
    }),
    cls: (index, list = 0) => {
      if (drag?.list === list && drag.index === index) return 'drag-source';
      if (over?.list === list && over.index === index) return over.after ? 'drop-after' : 'drop-before';
      return '';
    },
  };
}

/* One element that is a drop target of two lists (a section of the builder: sections move, fields drop into it). Only
   the list being dragged reacts. */
export function bothDrops(a: DropProps, b: DropProps): DropProps {
  return {
    'data-drag-row': '',
    onDragOver: (e) => { a.onDragOver(e); b.onDragOver(e); },
    onDragLeave: (e) => { a.onDragLeave(e); b.onDragLeave(e); },
    onDrop: (e) => { a.onDrop(e); b.onDrop(e); },
  };
}

/* The grip shown where a row can be picked up. */
export function DragGrip(props: Partial<DragHandleProps>) {
  if (props.draggable === false) return null;
  return (
    <span className="drag-handle" title="Drag to reorder" aria-hidden="true" {...props}>
      ⋮⋮
    </span>
  );
}
