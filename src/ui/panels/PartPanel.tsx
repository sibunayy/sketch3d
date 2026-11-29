import { useState } from 'preact/hooks';
import type { Store } from '../../app/state';
import { copy } from '../copy';
import { Layers } from './Layers';
import { ActionButtons, ColourFields, MeltFields, ShapeFields, StretchFields, TurnFields, usePartEditing } from './partFields';

type Group = 'shape' | 'stretch' | 'turn' | 'melt' | 'colour';

const GROUPS: { id: Group; label: string }[] = [
  { id: 'shape', label: copy.tabShape },
  { id: 'stretch', label: copy.tabStretch },
  { id: 'turn', label: copy.tabTurn },
  { id: 'melt', label: copy.tabMelt },
  { id: 'colour', label: copy.tabColour },
];

/**
 * The panel beside the 3D toy. Pick a part, then choose what to change: only that group's controls show.
 * The list of parts sits underneath and scrolls inside the panel, so a big toy never widens the page.
 */
export function PartPanel({ store }: { store: Store }) {
  const [picked, setGroup] = useState<Group>('shape');
  const e = usePartEditing(store);
  const has = e.parts.length > 0;
  // a shape opened from a file keeps its own form, so it has no Shape or Stretch settings
  const fromFile = has && e.parts.every((p) => p.kind === 'import');
  const groups = fromFile ? GROUPS.filter((g) => g.id !== 'shape' && g.id !== 'stretch') : GROUPS;
  const group = groups.some((g) => g.id === picked) ? picked : groups[0].id;

  return (
    <aside class="partpanel" aria-label={copy.labelContextBar}>
      {has ? (
        <div class="pp-picked">
          <h2 class="pp-name">{e.parts.length === 1 ? e.parts[0].name : copy.panelSeveral.replace('{n}', String(e.parts.length))}</h2>
          <div class="ctx-tabs" role="group" aria-label={copy.labelWhatToChange}>
            {groups.map((g) => (
              <button key={g.id} type="button" class="ctx-tab" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
                {g.label}
              </button>
            ))}
          </div>
          <div class="ctx-options" data-group={group}>
            {group === 'shape' && <ShapeFields e={e} />}
            {group === 'stretch' && <StretchFields e={e} />}
            {group === 'turn' && <TurnFields e={e} heading={false} />}
            {group === 'melt' && <MeltFields e={e} />}
            {group === 'colour' && <ColourFields e={e} />}
          </div>
          <div class="row">
            <ActionButtons e={e} />
          </div>
        </div>
      ) : (
        <p class="hint pp-empty">{store.mode3d.value === 'erase' ? copy.tipErase : copy.inspectorEmpty}</p>
      )}
      <div class="pp-parts">
        <Layers store={store} />
      </div>
    </aside>
  );
}
