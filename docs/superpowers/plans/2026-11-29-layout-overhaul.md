# Two-room layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the side-by-side screen with a 3D-first layout of two rooms (3D room and drawing room). Every tool is kept, and the look is clean and Tinkercad-like.

**Architecture:** A new `room` signal in the store decides which room `Shell` shows. The 3D room wraps the existing `ThreeView` with a tool rail (Move, Sculpt, Paint, Erase) and a part panel built from the existing `partFields`. The drawing room wraps the existing `DrawCanvas` with the drawing rail and a "See in 3D" button. No new dependencies.

**Tech Stack:** Preact + @preact/signals, plain CSS custom properties, three.js, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-layout-overhaul-design.md`

## Global Constraints
- Stack is fixed: no new dependencies, no UI kits or CSS frameworks.
- Touch targets ≥ 48 px. No hover-only features. Pointer Events only.
- All user-facing text in `src/ui/copy.ts`. Keys starting `btn` must start with a verb (`tests/unit/copy.test.ts`). Reading level is checked.
- Undo/Redo always visible bottom-left, in **both** rooms.
- Every grid track that holds scrolling content uses `minmax(0, 1fr)`. The page never scrolls sideways.
- Respect `prefers-reduced-motion` (existing `--fast`/`--slow` tokens go to 0).
- JS under 500 KB gzipped (`npm run size`).
- Icons from `public/icons/` keep their names. Do not redraw them.
- Do not merge to `main`. That needs Nathan's OK.

## Review Focus
1. **Picked part deleted while the drawing room is open** (Undo back past its creation): "See in 3D" must still return to 3D without errors, and the part panel must show the empty state. Test in Task 4.
2. **Opening a saved toy with parts from My toys while in the drawing room:** the app goes to the 3D room. A new empty toy goes to the drawing room. Test in Task 1 (unit) and Task 6 (e2e).
3. **Erase mode then tapping empty space** does nothing and shows no toast. Erasing a mirrored part removes its twin too, like the 2D Erase. Test in Task 2.
4. **iPad portrait (820×1180) and short Chromebook (1280×650):** the part panel must not cover the toy or Undo. In portrait it is a sheet opened by "Edit this part". Test in Task 5.
5. **Twelve parts:** the parts list scrolls inside the panel, and the page width stays equal to the screen width at all five sizes. Test in Task 5.

---

### Task 1: Room state in the store

**Files:**
- Modify: `src/app/state.ts`
- Modify: `tests/e2e/api.d.ts` (add `room: { value: string }`)
- Test: `tests/unit/room.test.ts` (new)

**Interfaces:**
- Produces: `export type Room = '3d' | 'draw'`. `store.room: Signal<Room>`. `ViewName` becomes `'front' | 'side'` (the `'3d'` value is removed; fix every compile error it causes). `store.view` keeps meaning the drawing room's tab.
- Rule: `room` starts as `'draw'` when the initial doc has no parts, else `'3d'`. `load(d)` sets `room` by the same rule.

- [ ] **Step 1: Write the failing test** `tests/unit/room.test.ts`
  - `it('a new empty toy starts in the drawing room')`: `createStore(createDoc()).room.value === 'draw'`
  - `it('a toy with parts starts in the 3D room')`: a doc with one part (build it with `newPart` from `src/core/doc/partOps.ts`) gives `'3d'`
  - `it('loading a toy picks the room by whether it has parts')`: `load(withParts)` gives `'3d'`, then `load(createDoc())` gives `'draw'`
- [ ] **Step 2:** Run `npx vitest run tests/unit/room.test.ts`. Expected: FAIL (`room` undefined).
- [ ] **Step 3:** Add the `room` signal and the rule to `createStore` and `load`, and narrow `ViewName`. Make `npm run typecheck` pass. `Shell.tsx` still compiles if you temporarily treat `showing3d` as `store.room.value === '3d'`.
- [ ] **Step 4:** Run `npx vitest run tests/unit/room.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: "Add a room to the store: drawing for a new toy, 3D once it has parts".

### Task 2: Erase in 3D

**Files:**
- Modify: `src/core/doc/partOps.ts`: add `removePart(d: Doc, id: string): void`, which deletes the part, any part whose `twinOf === id`, and their dabs (the logic now inline in `eraseTool`, `src/views2d/editTools.ts:77`).
- Modify: `src/views2d/editTools.ts` so `eraseTool` uses `removePart`.
- Modify: `src/app/state.ts`: `Mode3d = 'view' | 'sculpt' | 'paint' | 'erase'`.
- Modify: `src/app/edit3d.ts`: in `tap()`, when `mode3d === 'erase'` and a part is hit, `store.commit('Delete a part', d => removePart(d, id))` then `store.toast(copy.toastDeleted, { label: copy.btnUndo, run: store.undo })`. A miss does nothing. `down()` returns false in erase mode so the camera still turns. `gizmoVisible` is false in erase mode.
- Modify: `src/ui/copy.ts`: `modeErase: 'Erase'`, `tipErase: 'Tap a part to remove it.'`
- Test: `tests/unit/partOps.test.ts`, `tests/e2e/edit3d.spec.ts`

- [ ] **Step 1: Failing tests.**
  - Unit `it('removePart takes the part, its mirror twin and their dabs')`
  - e2e `test('Erase mode in 3D removes the tapped part, and Undo brings it back')`
  - e2e `test('Erase mode: tapping empty space removes nothing')`. The 3D-room selectors come in Task 3, so for now set `mode3d` through the test hook: add `mode3d: { value: string }` to `api.d.ts`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/partOps.test.ts` and `npx playwright test tests/e2e/edit3d.spec.ts --project=chromium`. Expected: FAIL.
- [ ] **Step 3:** Implement as listed under Files.
- [ ] **Step 4:** Re-run both. Expected: PASS. `npx vitest run tests/unit/tools.test.ts` still passes.
- [ ] **Step 5:** Commit: "Let Erase work in the 3D view".

### Task 3: Shell with two rooms, and the 3D room

**Files:**
- Modify: `src/ui/Shell.tsx`: split into `Room3d` and `DrawRoom` components in the same file (or `src/ui/rooms/Room3d.tsx` and `src/ui/rooms/DrawRoom.tsx` if Shell grows past ~200 lines). Keep the top bar, `Toasts`, the dialogs and the history group in `Shell`.
- Modify: `src/ui/ThreeView.tsx`: remove the `Segmented` mode bar. The camera buttons (`viewHome`, `viewFront`, `viewSide`, `viewTop`) become a floating group over the canvas at the top right (class `camerabar`). The Sculpt/Paint options stay in a strip shown only in those modes.
- Modify: `src/ui/copy.ts`: `btnAddPart: 'Add a part'`, `btnChangeDrawing: 'Change the drawing'`.
- Test: `tests/e2e/rooms.spec.ts` (new). Update `tests/e2e/edit3d.spec.ts` to use the rail.

**Interfaces:**
- Consumes: `store.room`, `Mode3d` with `'erase'` (Tasks 1 and 2).
- Produces DOM contract, used by later tasks and tests:
  - `.app[data-room="3d"|"draw"]`
  - 3D rail `nav.rail3d` with `IconButton`s, testIds `mode-view`, `mode-sculpt`, `mode-paint`, `mode-erase`, labels `copy.modeMove/modeSculpt/modePaint/modeErase`. Icons: reuse `select`, `reshape`, `colour`/`paint` and `erase` from `public/icons/` (pick existing names; never add art).
  - Buttons testIds `add-part` (sets `tool='draw'`, `selection=[]`, `room='draw'`) and `change-drawing` (disabled unless exactly one non-import part is picked; sets `tool='reshape'`, `room='draw'`).
  - History group testIds `undo`/`redo` are unchanged and rendered in both rooms.
- Only one room is mounted at a time. Unmount `DrawCanvas` in the 3D room. Keep `ThreeView` mounted but hidden in the drawing room (`hidden` attribute), so the WebGL context is not rebuilt on every switch.

- [ ] **Step 1: Failing tests** in `rooms.spec.ts`:
  - `test('a new toy opens in the drawing room')`: `.app` has `data-room="draw"`
  - `test('Add a part opens the drawing room with Draw chosen and nothing picked')`
  - `test('Change the drawing is off until one part is picked, then opens the drawing room with Reshape')`
  - `test('the 3D room shows Move, Sculpt, Paint and Erase, and the camera buttons')`
- [ ] **Step 2:** Run `npx playwright test tests/e2e/rooms.spec.ts --project=chromium`. Expected: FAIL.
- [ ] **Step 3:** Implement. Point `edit3d.spec.ts` at the `mode-*` testIds.
- [ ] **Step 4:** Re-run `rooms.spec.ts` and `edit3d.spec.ts`. Expected: PASS.
- [ ] **Step 5:** Commit: "Split the screen into a 3D room and a drawing room".

### Task 4: The drawing room

**Files:**
- Modify: `src/ui/Shell.tsx` (`DrawRoom`). The rail is the `TOOLS` list **without** `size` and `turn` (Pick, Draw, Shapes, Holes, Tail or arm, Reshape, Eyes, Smile, Crease, Erase). Keep the Front/Side `Segmented`, the shape and hole `Picker`, the tool hint, and a primary `Button label={copy.btnSee3d}` testId `see-3d` at the bottom right that sets `room='3d'` and `tool='select'`.
- Modify: `src/ui/copy.ts`: `hintFirstPart: 'Draw the body first.'`, shown as the hint while the toy has no parts (replacing `emptyToy` there).
- Test: `tests/e2e/rooms.spec.ts`. Update `tests/e2e/drawing.spec.ts` (it relies on `tool-size`/`tool-turn`; move those tests to drive Size and Turn through the part panel or the 3D handles, or delete them only if `inspector.spec.ts`/`edit3d.spec.ts` already cover the same behaviour, and say which in the commit).

**Interfaces:**
- Consumes: `.app[data-room]`, `add-part`, `change-drawing` (Task 3).
- Produces: testId `see-3d`. The drawing-room rail keeps the `tool-<id>` testIds.

- [ ] **Step 1: Failing tests:**
  - `test('drawing a loop then See in 3D lands in the 3D room with one part')`
  - `test('See in 3D with nothing drawn just goes back')`
  - `test('the drawing room has no Size or Turn tool')`
  - `test('the empty toy hint says Draw the body first')`
  - Review Focus 1: `test('undoing the picked part away while drawing, then See in 3D, shows the empty part panel')`
- [ ] **Step 2:** Run `rooms.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Update `drawing.spec.ts`.
- [ ] **Step 4:** Run `npx playwright test tests/e2e/rooms.spec.ts tests/e2e/drawing.spec.ts --project=chromium`. Expected: PASS.
- [ ] **Step 5:** Commit: "Give the drawing room its own tools and a See in 3D button".

### Task 5: The part panel

**Files:**
- Modify: `src/ui/panels/ContextBar.tsx` → rename to `PartPanel.tsx` (export `PartPanel`). It is an `aside.partpanel` at the right of the 3D room containing:
  - the parts list (vertical list of the existing `layer` chips plus the "Pick several" button, scrolling inside the panel), and
  - when something is picked, the name, `ActionButtons`, the group tabs (Shape, Stretch, Turn, Melt, Colour; same filtering for imports) and the chosen group's fields.
  - Empty state: `copy.inspectorEmpty`.
- Modify: `src/ui/Shell.tsx`. In landscape (≥ 700 px wide and wider than tall) the panel is beside the 3D. In portrait or ≤ 699 px, show `Button copy.btnEditPart` (bottom right of the 3D room), which opens the existing `Sheet` with `Inspector`.
- Modify: `src/ui/shell.css`: remove `.contextwrap`/`.contextbar`/`.partsstrip`/`.switch` rules no longer used.
- Test: rewrite `tests/e2e/inspector.spec.ts` against `.partpanel`. Update `tests/e2e/shell.spec.ts`.

- [ ] **Step 1: Failing tests** (inspector.spec.ts / shell.spec.ts):
  - `test('picking a part in 3D shows its settings in the panel, Shape first')`
  - `test('with nothing picked the panel lists the parts and says what to do')`
  - `test('on a portrait iPad the settings open in a sheet from Edit this part')`
  - Review Focus 4 and 5: for each of 1180×820, 820×1180, 1024×768, 1280×650 and 1366×768, `test('<size>: twelve parts keep the page the width of the screen, and the toy and Undo stay uncovered')`. Assert `scrollWidth <= innerWidth`, that the `.three` canvas box doesn't intersect `.partpanel`, and that `undo` is fully in the viewport.
  - Keep the existing tests for the 48 px minimum, the slider making one undo step, Mixed values, and colour/copy/delete, re-targeted.
- [ ] **Step 2:** Run `npx playwright test tests/e2e/inspector.spec.ts tests/e2e/shell.spec.ts --project=chromium`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5:** Commit: "Put the picked part's settings in a panel beside the 3D toy".

### Task 6: Top bar and My toys

**Files:**
- Modify: `src/ui/Shell.tsx` top bar: logo, `h1`, save status, `Help`, `My toys` (`copy.btnMyToys`), `Save to print` (primary). Remove `Save a file`, `Add an STL file`, `See more` and the `moreOpen` sheet.
- Modify: `src/ui/panels/MyToys.tsx`: the actions row becomes New toy, Open a file, Save a file, Add an STL file. Move the hidden STL `<input data-testid="stl-input">` and its `addStlFile` handler here. Opening an STL closes My toys.
- Test: `tests/e2e/shell.spec.ts`, `tests/e2e/importStl.spec.ts`, `tests/e2e/storage.spec.ts`

- [ ] **Step 1: Failing tests:**
  - `test('the top bar has Help, My toys and Save to print on one row at every size')`
  - `test('My toys holds New toy, Open a file, Save a file and Add an STL file')`
  - Review Focus 2: `test('opening a toy with parts from My toys goes to the 3D room, and New toy goes to drawing')`
- [ ] **Step 2:** Run those specs. Expected: FAIL.
- [ ] **Step 3:** Implement. Update `importStl.spec.ts`, which opens My toys before `stl-input`.
- [ ] **Step 4:** Run `npx playwright test tests/e2e/shell.spec.ts tests/e2e/importStl.spec.ts tests/e2e/storage.spec.ts --project=chromium`. Expected: PASS.
- [ ] **Step 5:** Commit: "Keep the top bar short and put file actions in My toys".

### Task 7: The look

**Files:**
- Modify: `src/ui/tokens.css`. Values:
  - `--bg: #f4f6f9`, `--panel: #ffffff`, `--ink: #1b2430`, `--ink-soft: #46515e`
  - `--border: #8a96a3` (≥ 3:1 on white for control edges)
  - `--accent: #2154c9`, `--accent-soft: #e3ebff`
  - `--focus: #1b2430` with a 3px white inner ring (`box-shadow: 0 0 0 3px #fff` plus `outline: 3px solid var(--focus)`) so it is ≥ 3:1 on any background
  - `--radius: 14px`
  - `--shadow: 0 1px 3px rgb(27 36 48 / 12%), 0 4px 12px rgb(27 36 48 / 8%)`
  - Panels: white, floating, `--shadow`, no hard borders between regions.
- Modify: `src/ui/shell.css`. Use one grid per room: top bar, then a row with `rail | stage | panel` as `auto minmax(0,1fr) auto`. Rails and panel float as white cards with `--s3` gaps over the `--bg`. Also fix `.ctx-tab { color: var(--text) }` to `var(--ink)`.
- Modify: `src/render/viewport.ts:69` and `:78`: clear colour `#f4f6f9`. The grid floor gets a light blue Tinkercad-style plate: `GridHelper(BUILD_MM, BUILD_MM / 10, 0x7aa2e3, 0xc8d8f2)` plus a flat `#e9f0fb` plane under it. Render on demand stays as is.
- Test: `tests/e2e/render.spec.ts` keeps passing. Add `test('focus ring and control edges meet 3:1 contrast')` to `shell.spec.ts`, which reads the computed `outline-color` and `border-color` of `.btn` and checks the contrast ratio against `--panel` with a small helper in the spec.

- [ ] **Step 1:** Write the contrast test and run it. Expected: FAIL (`#ff9d00` and `#c3ccd5` on white).
- [ ] **Step 2:** Apply the tokens, the grid and the viewport colours.
- [ ] **Step 3:** Run `npx playwright test --project=chromium`. Expected: all PASS.
- [ ] **Step 4:** Take screenshots of both rooms with 1 part and with 12 parts at 1180×820, 820×1180, 1024×768, 1280×650 and 1366×768 (DPR 2), save them in the scratchpad and look at each. Fix anything cut off, overlapping or cramped before committing.
- [ ] **Step 5:** Commit: "Give the app a light, clean Tinkercad-style look".

### Task 8: First-run guide and docs

**Files:**
- Modify: `src/ui/copy.ts`:
  - `guideStep1Title: 'Draw a shape'`, `guideStep1Text: 'Draw a loop with your finger, or tap Shapes. Then tap See in 3D.'`
  - `guideStep2Title: 'Move it and change it'`, `guideStep2Text: 'Tap a part in 3D. Drag an arrow to move it. Use the panel to change its size or colour.'`
  - Step 3 unchanged.
- Modify: `CLAUDE.md`. The UX rule reads "Undo/Redo is always visible (bottom-left of both rooms)". Add one line under Architecture describing `store.room`.
- Modify: `DEVELOPMENT.md`: a short section on the two rooms (which component, which tools in each).
- Test: `tests/unit/copy.test.ts`, `tests/e2e/firstrun.spec.ts`

- [ ] **Step 1:** Update `firstrun.spec.ts` expectations to the new text. Run it. Expected: FAIL.
- [ ] **Step 2:** Change the copy and docs.
- [ ] **Step 3:** Run `npx vitest run tests/unit/copy.test.ts && npx playwright test tests/e2e/firstrun.spec.ts --project=chromium`. Expected: PASS.
- [ ] **Step 4:** Run the full gate: `npm run lint && npm run typecheck && npm test && npm run build && npm run size && npm run test:e2e`. Expected: all green. If WebKit can't run here, say so plainly.
- [ ] **Step 5:** Commit: "Update the guide and docs for the two rooms". Push the branch and open a PR (not merged). Send Nathan the screenshots from Task 7.
