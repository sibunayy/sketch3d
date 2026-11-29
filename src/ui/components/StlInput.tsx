import type { Store } from '../../app/state';
import { addStlFile } from '../../app/importStl';

/** The hidden file picker for STL files. Tapping a button "clicks" it, still inside the tap, so the browser allows it. */
export function StlInput({ store, inputRef, onPicked }: { store: Store; inputRef: { current: HTMLInputElement | null }; onPicked?: () => void }) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept=".stl,model/stl,application/sla,application/vnd.ms-pki.stl,application/octet-stream"
      hidden
      data-testid="stl-input"
      onChange={(e) => {
        const input = e.currentTarget;
        const file = input.files?.[0];
        input.value = '';
        if (file) {
          store.room.value = '3d';
          void addStlFile(store, file);
          onPicked?.();
        }
      }}
    />
  );
}
