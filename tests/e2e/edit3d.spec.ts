import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { placeBall, to3d } from './rooms';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__sketch3d);
});

/** Places a ball with the Shapes tool, goes to the 3D room and waits for its mesh. */
async function ballWithMesh(page: Page) {
  await placeBall(page);
  await to3d(page);
  await page.waitForFunction(() => (window.__sketch3d.latestMesh.value?.mesh.positions.length ?? 0) > 300);
  await page.waitForTimeout(500); // let the finer mesh arrive
}

/** Where the middle of the first part is on the page, in the 3D view. */
async function ballOnScreen(page: Page) {
  return page.evaluate(() => {
    const p = window.__sketch3d.app.doc.value.parts[0];
    const xs = p.outline.map((q) => q[0]);
    const ys = p.outline.map((q) => q[1]);
    const c: [number, number, number] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, p.z];
    return window.__sketch3d.screenOf(c)!;
  });
}

const selected = (page: Page) => page.evaluate(() => window.__sketch3d.app.selection.value.size);

test('tapping a part in 3D selects it and shows the gizmo with Move active', async ({ page }) => {
  await ballWithMesh(page);
  await page.evaluate(() => window.__sketch3d.app.select([]));
  expect(await selected(page)).toBe(0);
  await expect(page.getByTestId('gizmo')).toHaveCount(0);

  const [x, y] = await ballOnScreen(page);
  await page.mouse.click(x, y);
  expect(await selected(page)).toBe(1);
  await expect(page.getByTestId('gizmo')).toHaveAttribute('data-active', 'move');
});

test('tapping empty space in 3D picks nothing', async ({ page }) => {
  await ballWithMesh(page);
  const r = (await page.locator('.three canvas').boundingBox())!;
  await page.mouse.click(r.x + 10, r.y + 10);
  expect(await selected(page)).toBe(0);
});

test('Sculpt mode hides the gizmo', async ({ page }) => {
  await ballWithMesh(page);
  await expect(page.getByTestId('gizmo')).toHaveCount(1); // the new ball is picked, so the handles are on show
  await page.getByTestId('mode-sculpt').click();
  await expect(page.getByTestId('gizmo')).toHaveCount(0);
  await page.getByTestId('mode-view').click();
  await expect(page.getByTestId('gizmo')).toHaveCount(1);
});

test('dragging an arrow moves the part, and the whole drag is one undo step', async ({ page }) => {
  await ballWithMesh(page);
  const before = await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].outline[0][0]);
  const [cx, cy] = await ballOnScreen(page);
  // the red arrow points along +x: grab it near its tip, clear of the turning rings (they cross it at 0.72 of its length)
  const dist = await page.evaluate(() => window.__sketch3d.cameraDistance());
  const size = dist * 0.17;
  // where to grab, and where the same spot would be 12 mm further along: a big 3D view needs a longer drag
  const [p, q] = await page.evaluate(([s]) => {
    const part = window.__sketch3d.app.doc.value.parts[0];
    const xs = part.outline.map((v) => v[0]);
    const ys = part.outline.map((v) => v[1]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2 + s * 0.95;
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;
    return [window.__sketch3d.screenOf([x, y, part.z])!, window.__sketch3d.screenOf([x + 12, y, part.z])!];
  }, [size]);
  expect(Math.hypot(p[0] - cx, p[1] - cy)).toBeGreaterThan(20);

  await page.mouse.move(p[0], p[1]);
  await page.mouse.down();
  await page.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 4 });
  await page.mouse.move(q[0], q[1], { steps: 4 });
  await page.mouse.up();
  const after = await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].outline[0][0]);
  expect(after).toBeGreaterThan(before + 3);

  await page.getByTestId('undo').click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.length)).toBe(1);
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].outline[0][0])).toBeCloseTo(before, 6);
});

test('sculpting adds dabs to the part, in one undo step', async ({ page }) => {
  await ballWithMesh(page);
  await page.getByTestId('mode-sculpt').click();
  const [x, y] = await ballOnScreen(page);
  await page.mouse.move(x - 20, y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.move(x + 20, y, { steps: 5 });
  await page.mouse.up();
  const dabs = await page.evaluate(() => window.__sketch3d.app.doc.value.dabs.length);
  expect(dabs).toBeGreaterThanOrEqual(1);
  await page.getByTestId('undo').click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.dabs.length)).toBe(0);
});

test('painting colours the part under the finger', async ({ page }) => {
  await ballWithMesh(page);
  const first = await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].color);
  await page.getByTestId('mode-paint').click();
  await page.getByLabel('3D view', { exact: true }).getByRole('button', { name: 'Colour 6' }).click();
  const [x, y] = await ballOnScreen(page);
  await page.mouse.click(x, y); // a tap is not taken by painting: drag a little instead
  await page.mouse.move(x - 5, y);
  await page.mouse.down();
  await page.mouse.move(x + 5, y, { steps: 3 });
  await page.mouse.up();
  const after = await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].color);
  expect(after).not.toBe(first);
  expect(after).toBe('#0091ff');
});

test('the Fill button colours the picked part', async ({ page }) => {
  await ballWithMesh(page);
  await page.getByTestId('mode-paint').click();
  await page.getByLabel('3D view', { exact: true }).getByRole('button', { name: 'Colour 4' }).click();
  await page.getByRole('button', { name: 'Fill the part' }).click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].color)).toBe('#46a758');
});

const partCount = (page: Page) => page.evaluate(() => window.__sketch3d.app.doc.value.parts.length);

test('Erase mode in 3D removes the tapped part, and Undo brings it back', async ({ page }) => {
  await ballWithMesh(page);
  await page.getByTestId('mode-erase').click();
  await expect(page.getByTestId('gizmo')).toHaveCount(0);
  const [x, y] = await ballOnScreen(page);
  await page.mouse.click(x, y);
  expect(await partCount(page)).toBe(0);
  await page.getByTestId('undo').click();
  expect(await partCount(page)).toBe(1);
});

test('Erase mode: tapping empty space removes nothing', async ({ page }) => {
  await ballWithMesh(page);
  await page.getByTestId('mode-erase').click();
  const r = (await page.locator('.three canvas').boundingBox())!;
  await page.mouse.click(r.x + 10, r.y + 10);
  expect(await partCount(page)).toBe(1);
  await expect(page.locator('.toast')).toHaveCount(0);
});

test('two quick Erase taps remove the two parts tapped, even before the 3D picture catches up', async ({ page }) => {
  for (const dx of [-210, -70, 70, 210]) await placeBall(page, dx, 0);
  await to3d(page);
  await page.waitForFunction(() => (window.__sketch3d.latestMesh.value?.mesh.positions.length ?? 0) > 1200);
  await page.waitForTimeout(800); // the finer mesh, with all four balls
  await page.getByRole('button', { name: 'Whole toy' }).click(); // all four balls on screen
  await page.getByTestId('mode-erase').click();
  const at = await page.evaluate(() =>
    window.__sketch3d.app.doc.value.parts.map((p) => {
      const xs = p.outline.map((q) => q[0]);
      const ys = p.outline.map((q) => q[1]);
      return window.__sketch3d.screenOf([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, p.z])!;
    }),
  );
  // hold the 3D picture still, as a slow Chromebook would while it makes the new one
  await page.evaluate(() => {
    const m = window.__sketch3d.latestMesh;
    const held = m.value;
    Object.defineProperty(m, 'value', { get: () => held, set: () => {}, configurable: true });
  });
  const r = (await page.locator('.three canvas').boundingBox())!;
  for (const [x, y] of at) expect(x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height).toBe(true);
  await page.mouse.click(at[1][0], at[1][1]);
  await page.mouse.click(at[2][0], at[2][1]);
  const names = await page.evaluate(() => window.__sketch3d.app.doc.value.parts.map((p) => (p as unknown as { name: string }).name));
  expect(names).toEqual(['Circle 1', 'Circle 4']);
});

test('erasing an eye in 3D removes its mirrored twin too, and Undo brings both back', async ({ page }) => {
  await placeBall(page);
  // eyes placed off the middle come as a mirrored pair
  await page.getByTestId('tool-eyes').click();
  const b = (await page.getByTestId('canvas-front').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2 + 25, b.y + b.height / 2 - 20);
  const ids = await page.evaluate(() => window.__sketch3d.app.doc.value.parts.map((p) => [p.id, (p as unknown as { twinOf?: string }).twinOf ?? '']));
  expect(ids).toHaveLength(3);
  const eyeId = ids.find(([id]) => ids.some(([, twin]) => twin === id))?.[0]; // the eye the other one mirrors
  expect(eyeId).toBeTruthy();
  await to3d(page);
  await page.waitForFunction(() => (window.__sketch3d.latestMesh.value?.mesh.positions.length ?? 0) > 300);
  await page.getByRole('button', { name: 'From front', exact: true }).click();
  await page.waitForTimeout(800); // the finer mesh, with the eyes
  await page.getByTestId('mode-erase').click();
  const at = await page.evaluate((id) => {
    const p = window.__sketch3d.app.doc.value.parts.find((q) => q.id === id)!;
    const xs = p.outline.map((q) => q[0]);
    const ys = p.outline.map((q) => q[1]);
    return window.__sketch3d.screenOf([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, p.z + p.depthMm / 2])!;
  }, eyeId);
  await page.mouse.click(at[0], at[1]);
  expect(await partCount(page)).toBe(1); // the eye and its twin are both gone; the ball stays
  await page.getByTestId('undo').click();
  expect(await partCount(page)).toBe(3);
});
