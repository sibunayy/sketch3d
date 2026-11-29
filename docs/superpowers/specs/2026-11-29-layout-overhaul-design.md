# Sketch3D layout overhaul: "3D first, two rooms"

## Context
On an iPad the app feels cramped, and overall it "looks wrong". Today one screen holds everything: a top bar with 5 buttons, a rail of 12 drawing tools, the drawing and 3D views at half width each, and a part-settings bar along the bottom. Nathan wants it to feel like Tinkercad, where the 3D toy is the main space. Every tool stays. The only change is where things live and how a child moves between them.

## What Nathan decided
- **3D first.** The 3D toy fills the screen.
- **Two clear rooms.**
  - **3D room (home):** Move, Sculpt, Paint and Erase. Big buttons **Add a part** and **Change the drawing** (the second works on the picked part). Camera buttons (Whole toy, From front, From side, From above) and the size badge stay.
  - **Drawing room:** opens over the 3D. It has Pick, Draw, Shapes, Holes, Tail or arm, Reshape, Eyes, Smile and Crease, plus Front/Side tabs and a big **Done**. Done goes back to 3D, where the toy shows the result.
- **Size and Turn live only in the 3D room.** Picking a part shows a calm side panel with Shape, Stretch (Size), Turn, Melt and Colour, using the existing `partFields`, alongside the 3D handles. They come out of the drawing rail, so each job has one home.
- **A new toy opens in the drawing room**, with one line: "Draw the body first."
- **Look:** like Tinkercad. Light, clean white panels on a soft background, a grid floor in 3D, flat friendly buttons, and colour coming from the parts.
- **Approach: replace in place on this branch.** No feature flag. Nathan sees it through screenshots at every required size before merging, and merging stays his OK.

## My calls (Nathan can correct)
- One layout for every screen: Chromebook 1366×768, iPad landscape and iPad portrait. In portrait or on short screens, the part panel becomes the existing bottom `Sheet` instead of a side panel.
- The drawing room shows the other parts faintly behind the drawing, as the Front view already does, so a child can place an arm on the body.
- Top bar: logo, name, save status, Help, **My toys** and **Save to print**. My toys (the existing `MyToys` dialog) gains New toy, Open a file, Save a file and Add an STL file. This ends the "Save a file" vs "Save to print" mix-up.
- Colour (whole part) goes in the part panel. Paint (the brush) stays a 3D tool.
- Undo/Redo stays bottom-left in **both** rooms. CLAUDE.md's wording gets updated to match.
- "Change the drawing" is disabled until a part is picked. Done with nothing drawn just goes back. Pick stays in the drawing room so a child can choose which part to reshape.
- The Parts strip moves into the part panel as a list, replacing the long sideways row that caused the iPad overflow.
- Rewrite the first-run guide for the two rooms. All new words go in `copy.ts` and pass the reading-level test.

## Approaches considered
1. **New layout behind `?new`.** This was safest for students. Nathan did not pick it.
2. **Replace in place on a branch.** **Chosen.** The code stays simpler, and screenshots stand in for trying it on a device before merging.
3. Keep side by side and only restyle. Dropped, because it doesn't fix the cramped iPad.

## How it gets built (files)
- `src/app/state.ts`: add a `room` signal (`'3d' | 'draw'`). `view` keeps `'front' | 'side'` for the drawing room. Add an Erase mode to `Mode3d`, or a 3D erase action.
- `src/ui/Shell.tsx`: rewrite into `Room3d` and `DrawRoom`. Reuse `DrawCanvas`, `ThreeView`, `IconButton`, `Segmented`, `Sheet`, `Toasts` and `createTool`. Remove the Size and Turn entries from the drawing TOOLS list, but keep the tool code (Turn uses `toastFrontOnly`).
- `src/ui/ThreeView.tsx`: the mode bar becomes a left tool rail (Move/Sculpt/Paint/Erase). Camera buttons go into a small floating group.
- `src/ui/panels/ContextBar.tsx` → a part side panel with the parts list. `Inspector.tsx` stays for the portrait sheet.
- `src/ui/panels/MyToys.tsx`: add the file actions.
- `src/ui/panels/FirstRun.tsx` and `src/ui/copy.ts`: new copy.
- `src/ui/shell.css` and `src/ui/tokens.css`: new grid for the two rooms and the Tinkercad-style tokens, keeping `minmax(0,1fr)` everywhere.
- `src/render/viewport.ts`: light background and grid floor, if not already present.
- e2e specs (`shell`, `drawing`, `edit3d`, `inspector`, `firstrun`, `print`, `storage`, `importStl`): update selectors and flows. Add tests for: new toy opens the drawing room; Done returns to 3D with one more part; Change the drawing opens the room with the part picked; the page never scrolls sideways.
- The design doc gets committed to `docs/superpowers/specs/2026-11-29-layout-overhaul-design.md`.

Work test-first, in small commits: room state, then the shell skeleton, then the 3D room, then the drawing room, then the part panel, then the top bar and My toys, then the look, then the first-run guide.

## Verification
- `npm run lint && npm run typecheck && npm test && npm run build && npm run size && npm run test:e2e`
- Screenshots of both rooms (with 1 part and with 12 parts) at 1180×820, 820×1180, 1024×768, 1280×650 and 1366×768, sent to Nathan.
- Check that `scrollWidth <= innerWidth` at every size, and that no new hover-only controls or targets under 48 px appear.
- Real iPad check by Nathan before he OKs the merge.
