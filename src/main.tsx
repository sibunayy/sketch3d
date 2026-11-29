import { render } from 'preact';
import { app } from './app/state';
import { latestMesh, startMesher } from './app/mesher';
import { viewportRef } from './app/viewportRef';
import { startPersistence } from './app/persist';
import { setupOffline } from './app/pwa';
import type { Persistence } from './app/persist';
import { Shell } from './ui/Shell';
import './ui/tokens.css';
import './ui/shell.css';

const root = document.getElementById('app');
if (root) {
  const show = (persistence: Persistence | null, starting = false) => render(<Shell store={app} persistence={persistence} starting={starting} />, root);
  show(null, true); // the top bar shows at once; the rooms wait for the saved toy, so the wrong room never flashes up
  startMesher(app);
  if (import.meta.env.PROD) setupOffline(app); // not in development, where there is no service worker
  let settled = false;
  const ready = (persistence: Persistence | null) => {
    show(persistence);
    if (settled) return;
    settled = true;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__sketch3d = { app, latestMesh, screenOf: (p: [number, number, number]) => viewportRef.current?.screenOf(p) ?? null, cameraDistance: () => viewportRef.current?.camera.distance ?? 0, drawCount: () => viewportRef.current?.draws ?? 0 }; // lets the browser tests look inside, once the app is ready
  };
  // bring back the last toy and start saving
  startPersistence(app).then(ready, () => ready(null));
  // if storage is very slow, show the app anyway after 2 seconds; the toy still appears when it arrives
  setTimeout(() => {
    if (!settled) ready(null);
  }, 2000);
}
