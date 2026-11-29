import { useEffect, useRef, useState } from 'preact/hooks';
import { watchScrollFade } from './scrollFade';
import type { Mode3d, Store, ViewName } from '../app/state';
import { Segmented } from './components/Segmented';
import { Button } from './components/Button';
import { IconButton } from './components/IconButton';
import { Sheet } from './components/Sheet';
import { Toasts } from './components/Toast';
import { PartPanel } from './panels/PartPanel';
import { Inspector } from './panels/Inspector';
import { MyToys } from './panels/MyToys';
import { PrintSheet } from './panels/PrintSheet';
import { FirstRun, shouldShowGuide } from './panels/FirstRun';
import type { Persistence } from '../app/persist';
import { copy } from './copy';
import { StlInput } from './components/StlInput';
import { DrawCanvas } from './DrawCanvas';
import { ThreeView } from './ThreeView';
import { SHAPE_NAMES, createTool } from '../views2d/tools';

/** The drawing room's tools. Size and Turn live in the 3D room (the part panel and the handles), so each has one home. */
const TOOLS: { id: string; icon: string; label: string }[] = [
  { id: 'select', icon: 'select', label: copy.toolSelect },
  { id: 'draw', icon: 'draw', label: copy.toolDraw },
  { id: 'shape:circle', icon: 'circle', label: copy.toolShapes },
  { id: 'hole:circle', icon: 'holeC', label: copy.toolHoles },
  { id: 'limb', icon: 'limb', label: copy.toolLimb },
  { id: 'reshape', icon: 'reshape', label: copy.toolReshape },
  { id: 'eyes', icon: 'eyes', label: copy.toolEyes },
  { id: 'smile', icon: 'smile', label: copy.toolSmile },
  { id: 'crease', icon: 'crease', label: copy.toolCrease },
  { id: 'erase', icon: 'erase', label: copy.toolErase },
];

/** The 3D room's tools. */
const MODES: { id: Mode3d; icon: string; label: string }[] = [
  { id: 'view', icon: 'select', label: copy.modeMove },
  { id: 'sculpt', icon: 'reshape', label: copy.modeSculpt },
  { id: 'paint', icon: 'colour', label: copy.modePaint },
  { id: 'erase', icon: 'erase', label: copy.modeErase },
];

/** Shapes and holes are families of tools: the button stays on for any of them. */
function isOn(current: string, id: string): boolean {
  if (id.startsWith('shape:')) return current.startsWith('shape:');
  if (id.startsWith('hole:')) return current.startsWith('hole:');
  return current === id;
}

/** The little row of shapes (or holes) to choose from. */
function Picker({ store }: { store: Store }) {
  const tool = store.tool.value;
  if (tool.startsWith('shape:')) {
    return (
      <div class="picker" role="group" aria-label={copy.toolShapes}>
        {SHAPE_NAMES.map((n) => (
          <IconButton key={n} icon={n} label={n[0].toUpperCase() + n.slice(1)} on={tool === 'shape:' + n} onClick={() => (store.tool.value = 'shape:' + n)} />
        ))}
      </div>
    );
  }
  if (tool.startsWith('hole:')) {
    return (
      <div class="picker" role="group" aria-label={copy.toolHoles}>
        <IconButton icon="holeC" label={copy.holeRound} on={tool === 'hole:circle'} onClick={() => (store.tool.value = 'hole:circle')} />
        <IconButton icon="holeB" label={copy.holeSlot} on={tool === 'hole:box'} onClick={() => (store.tool.value = 'hole:box')} />
      </div>
    );
  }
  return <div class="picker" />; // kept even when empty, so nothing around it moves
}

/**
 * The whole screen: a short top bar and two rooms. The 3D room (home) shows the toy, big, with its tools and the
 * picked part's settings. The drawing room opens over it to draw or change a part's flat shape.
 * While `starting`, the saved toy is still loading, so the rooms stay hidden: a returning child never sees the
 * empty drawing board flash up before their toy.
 */
export function Shell({ store, persistence, starting = false }: { store: Store; persistence: Persistence | null; starting?: boolean }) {
  const room = store.room.value;
  const stlInput = useRef<HTMLInputElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => watchScrollFade(), []);
  useEffect(() => setSheetOpen(false), [room]); // the sheet belongs to the moment it was opened, not to the next visit
  // when the room changes, the button that had focus is gone or hidden: give focus to the new room's main button,
  // so keyboard and screen-reader users are not dropped at the top of the page
  const firstRoom = useRef(true);
  useEffect(() => {
    if (firstRoom.current) {
      firstRoom.current = false;
      return;
    }
    const active = document.activeElement;
    const lost = !active || active === document.body || !active.isConnected || !!active.closest('[inert]');
    if (lost) document.querySelector<HTMLElement>(room === 'draw' ? '[data-testid="see-3d"]' : '[data-testid="add-part"]')?.focus();
  }, [room]);
  const [toysOpen, setToysOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(shouldShowGuide);
  const status = persistence?.status.value ?? 'saving';

  return (
    <div class="app" data-room={room} data-starting={starting || undefined}>
      <header class="topbar">
        <img src={`${import.meta.env.BASE_URL}icons/logo.webp`} alt="" width={40} height={40} />
        <h1>{copy.appName}</h1>
        <span class="savestatus" data-status={status} role="status" data-testid="savestatus">
          {status === 'saved' ? copy.saved : status === 'saving' ? copy.saving : copy.notSaved}
        </span>
        <span class="spacer" />
        <Button label={copy.btnHelp} onClick={() => setGuideOpen(true)} />
        {persistence ? (
          <Button label={copy.btnMyToys} icon="views" onClick={() => setToysOpen(true)} testId="mytoys" />
        ) : (
          <Button label={copy.btnAddStl} onClick={() => stlInput.current?.click()} />
        )}
        <Button label={copy.btnSaveToPrint} icon="savebig" variant="primary" onClick={() => setPrintOpen(true)} />
        {!persistence && <StlInput store={store} inputRef={stlInput} />}
      </header>

      <Room3d store={store} hidden={room !== '3d'} onEditPart={() => setSheetOpen(true)} />
      {room === 'draw' && <DrawRoom store={store} />}

      <div class="history" role="group" aria-label={copy.labelHistory}>
        <IconButton icon="undo" label={copy.btnUndo} disabled={!store.canUndo.value} onClick={store.undo} testId="undo" />
        <IconButton icon="redo" label={copy.btnRedo} disabled={!store.canRedo.value} onClick={store.redo} testId="redo" />
      </div>

      <Sheet open={sheetOpen && room === '3d'} onClose={() => setSheetOpen(false)}>
        <Inspector store={store} />
      </Sheet>

      {printOpen && <PrintSheet store={store} onClose={() => setPrintOpen(false)} />}
      {toysOpen && persistence && <MyToys store={store} persistence={persistence} onClose={() => setToysOpen(false)} />}

      {guideOpen && <FirstRun onClose={() => setGuideOpen(false)} />}

      <Toasts store={store} />
    </div>
  );
}

/** Home: the toy in 3D, its tools on the left, and the picked part's settings on the right. */
function Room3d({ store, hidden, onEditPart }: { store: Store; hidden: boolean; onEditPart: () => void }) {
  const mode = store.mode3d.value;
  const doc = store.doc.value;
  const picked = [...store.selection.value];
  const one = picked.length === 1 ? doc.parts.find((p) => p.id === picked[0]) : undefined;
  const canChangeDrawing = !!one && one.kind !== 'import';
  return (
    <div class="room room-3d" inert={hidden} aria-hidden={hidden}>
      <nav class="rail" aria-label={copy.labelModes}>
        {MODES.map((m) => (
          <IconButton key={m.id} icon={m.icon} label={m.label} on={mode === m.id} onClick={() => (store.mode3d.value = m.id)} testId={`mode-${m.id}`} />
        ))}
      </nav>
      <main class="stage pane-3d" aria-label="3D view">
        <ThreeView store={store}>
          {/* where the side panel is hidden (portrait and smaller screens), the settings open from here */}
          <span class="editpart">
            <Button label={copy.btnEditPart} onClick={onEditPart} testId="edit-part" />
          </span>
        </ThreeView>
        <div class="roombar">
          <span class="spacer" />
          <Button
            label={copy.btnChangeDrawing}
            disabled={!canChangeDrawing}
            testId="change-drawing"
            onClick={() => {
              store.tool.value = 'reshape';
              store.room.value = 'draw';
            }}
          />
          <Button
            label={copy.btnAddPart}
            variant="primary"
            testId="add-part"
            onClick={() => {
              store.select([]);
              store.tool.value = 'draw';
              store.room.value = 'draw';
            }}
          />
        </div>
      </main>
      <PartPanel store={store} />
    </div>
  );
}

/** The drawing board, over the 3D room: draw or change a part's flat shape, then go back to see it in 3D. */
function DrawRoom({ store }: { store: Store }) {
  const view = store.view.value;
  const empty = store.doc.value.parts.length === 0;
  return (
    <div class="room room-draw" data-testid="draw-room">
      <nav class="rail" aria-label={copy.labelTools}>
        {TOOLS.map((t) => (
          <IconButton key={t.id} icon={t.icon} label={t.label} on={isOn(store.tool.value, t.id)} onClick={() => (store.tool.value = t.id)} testId={`tool-${t.id}`} />
        ))}
      </nav>
      <main class="stage pane-draw" aria-label="Drawing view">
        <div class="pane-bar">
          <Segmented<ViewName>
            label={copy.labelViews}
            value={view}
            options={[
              { value: 'front', label: copy.tabFront },
              { value: 'side', label: copy.tabSide },
            ]}
            onChange={(v) => (store.view.value = v)}
          />
          <Picker store={store} />
        </div>
        <div class="draw-area">
          <DrawCanvas store={store} view={view} key={view} />
        </div>
        <div class="roombar">
          <p class="toolhint" data-testid="hint">
            {empty && (store.tool.value === 'select' || store.tool.value === 'draw') ? copy.hintFirstPart : hintFor(store.tool.value, store)}
          </p>
          <Button
            label={copy.btnSee3d}
            variant="primary"
            testId="see-3d"
            onClick={() => {
              store.tool.value = 'select';
              store.mode3d.value = 'view'; // back to Move, so a tap on the new part picks it (Erase would remove it)
              store.room.value = '3d';
            }}
          />
        </div>
      </main>
    </div>
  );
}

/** The short help line for the chosen tool. */
function hintFor(tool: string, store: Store): string {
  return createTool(tool, store, () => {}).hint;
}
