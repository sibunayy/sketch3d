import { computed, signal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import { History } from '../core/doc/history';
import { DocError, createDoc, validateDoc } from '../core/doc/schema';
import type { Doc } from '../core/doc/types';
import type { DabType } from '../core/doc/types';
import type { SculptSize, SculptStrength } from '../core/doc/sculpt';
import { copy } from '../ui/copy';

/** Which tab the drawing room shows. */
export type ViewName = 'front' | 'side';
/** Which room is on screen: the 3D toy (home) or the drawing board. */
export type Room = '3d' | 'draw';
/** A toy with nothing in it starts on the drawing board; one with parts starts in 3D. */
const roomFor = (d: Doc): Room => (d.parts.length === 0 ? 'draw' : '3d');
/** What the 3D view is for right now: looking and moving parts, sculpting, painting, or removing parts. */
export type Mode3d = 'view' | 'sculpt' | 'paint' | 'erase';
export interface Toast {
  id: number;
  message: string;
  /** Optional button, such as "Undo". */
  action?: { label: string; run: () => void };
}

const MAX_TOASTS = 3;
const MAX_STEPS = 100;

/**
 * Everything the screens show, in one place. Screens read the signals; changes go through
 * `commit`, which checks them, keeps undo history, and tells the mesher.
 */
export function createStore(initial: Doc = createDoc()) {
  const doc = signal<Doc>(initial);
  const selection = signal<ReadonlySet<string>>(new Set());
  const tool = signal<string>(initial.parts.length === 0 ? 'draw' : 'select'); // an empty toy is ready to draw
  const view = signal<ViewName>('front');
  const room = signal<Room>(roomFor(initial));
  const toasts = signal<Toast[]>([]);
  /** The Multi button: while on, tapping parts adds them to the selection. */
  const multi = signal(false);
  const mode3d = signal<Mode3d>('view');
  const sculptTool = signal<DabType>('pull');
  const sculptSize = signal<SculptSize>('m');
  const sculptStrength = signal<SculptStrength>('gentle');
  const paintColour = signal('#e5484d');

  let history = new History(initial, MAX_STEPS);
  // The selection to go back to for each history step, kept in step with History.
  let selections: string[][] = [[]];
  let index = 0;
  const version = signal(0); // bumps on every history move so canUndo / canRedo update
  const canUndo = computed(() => (version.value, history.canUndo));
  const canRedo = computed(() => (version.value, history.canRedo));

  const listeners: ((d: Doc) => void)[] = [];
  const changed = () => {
    version.value++;
    for (const cb of listeners.slice()) cb(doc.value);
  };

  let toastId = 1;
  const toast = (message: string, action?: Toast['action']): number => {
    const id = toastId++;
    toasts.value = [...toasts.value, { id, message, action }].slice(-MAX_TOASTS);
    return id;
  };
  const dismissToast = (id: number) => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  };

  const prune = (ids: Iterable<string>, d: Doc): Set<string> => {
    const have = new Set(d.parts.map((p) => p.id));
    return new Set([...ids].filter((id) => have.has(id)));
  };

  const select = (ids: string[], additive = false) => {
    const next = additive ? new Set(selection.value) : new Set<string>();
    const have = new Set(doc.value.parts.map((p) => p.id));
    for (const id of ids) {
      if (!have.has(id)) continue;
      if (additive && next.has(id)) next.delete(id);
      else next.add(id);
    }
    selection.value = next;
  };

  /**
   * Makes a change as one undo step. `mutate` edits a copy. If the result is not a good toy, or `mutate`
   * throws, nothing changes and the child sees a friendly message. Returns whether the change was made.
   */
  const commit = (label: string, mutate: (draft: Doc) => void): boolean => {
    let next: Doc;
    try {
      const draft = structuredClone(doc.value);
      mutate(draft);
      next = validateDoc(draft);
    } catch (e) {
      toast(e instanceof DocError ? e.message : copy.changeFailed);
      return false;
    }
    previewBase = null;
    record(label, next);
    return true;
  };

  /** Adds an already-checked toy as a new undo step. */
  const record = (label: string, next: Doc) => {
    selections[index] = [...selection.value]; // remember what was selected before this change
    history.push(next, label);
    selections = selections.slice(0, index + 1);
    selections.push([...prune(selection.value, next)]);
    if (selections.length > MAX_STEPS) selections.shift();
    index = selections.length - 1;
    doc.value = next;
    selection.value = prune(selection.value, next);
    changed();
  };

  // --- previews: change the toy while dragging, with no undo steps, then keep or drop the result ---
  let previewBase: Doc | null = null;

  /** Shows a change that is not final yet. Each call starts again from the toy as it was before the first one. */
  const preview = (mutate: (draft: Doc) => void): boolean => {
    try {
      const base = previewBase ?? doc.value;
      const draft = structuredClone(base);
      mutate(draft);
      const next = validateDoc(draft);
      previewBase = base;
      doc.value = next;
      for (const cb of listeners.slice()) cb(next);
      return true;
    } catch {
      return false; // keep the last good preview; the drag carries on
    }
  };

  /** Makes everything previewed so far one undo step. */
  const commitPreview = (label: string): boolean => {
    if (!previewBase) return false;
    const next = doc.value;
    previewBase = null;
    record(label, next);
    return true;
  };

  /** Drops the preview and puts the toy back. */
  const cancelPreview = () => {
    if (!previewBase) return;
    doc.value = previewBase;
    previewBase = null;
    for (const cb of listeners.slice()) cb(doc.value);
  };

  const undo = () => {
    previewBase = null;
    const prev = history.undo();
    if (!prev) return;
    selections[index] = [...selection.value];
    index--;
    doc.value = prev;
    selection.value = prune(selections[index], prev);
    changed();
  };

  const redo = () => {
    previewBase = null;
    const next = history.redo();
    if (!next) return;
    selections[index] = [...selection.value];
    index++;
    doc.value = next;
    selection.value = prune(selections[index], next);
    changed();
  };

  /** Starts again from a loaded toy. Clears history. */
  const load = (d: Doc) => {
    previewBase = null;
    const clean = validateDoc(d);
    doc.value = clean;
    selection.value = new Set();
    room.value = roomFor(clean);
    tool.value = clean.parts.length === 0 ? 'draw' : 'select';
    mode3d.value = 'view';
    history = new History(clean, MAX_STEPS);
    selections = [[]];
    index = 0;
    changed();
  };

  return {
    doc,
    selection,
    tool,
    view,
    room,
    toasts,
    multi,
    mode3d,
    sculptTool,
    sculptSize,
    sculptStrength,
    paintColour,
    canUndo: canUndo as ReadonlySignal<boolean>,
    canRedo: canRedo as ReadonlySignal<boolean>,
    get history() {
      return history;
    },
    commit,
    preview,
    commitPreview,
    cancelPreview,
    undo,
    redo,
    select,
    load,
    toast,
    dismissToast,
    /** Called with the new document after every change, undo, redo and load. */
    onDocChange(cb: (d: Doc) => void) {
      listeners.push(cb);
    },
  };
}

export type Store = ReturnType<typeof createStore>;

/** The one store the running app uses. */
export const app: Store = createStore();
