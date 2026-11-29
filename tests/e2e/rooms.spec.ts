import { expect, test } from '@playwright/test';
import { placeBall, room, to3d } from './rooms';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__sketch3d);
});

const parts = (page: import('@playwright/test').Page) => page.evaluate(() => window.__sketch3d.app.doc.value.parts.length);

test('a new toy opens in the drawing room, with Draw chosen', async ({ page }) => {
  await expect(page.locator('.app')).toHaveAttribute('data-room', 'draw');
  await expect(page.getByTestId('tool-draw')).toHaveAttribute('aria-pressed', 'true');
});

test('the empty toy hint says Draw the body first', async ({ page }) => {
  await expect(page.getByTestId('hint')).toHaveText('Draw the body first.');
});

test('the drawing room has no Size or Turn tool', async ({ page }) => {
  await expect(page.getByTestId('tool-size')).toHaveCount(0);
  await expect(page.getByTestId('tool-turn')).toHaveCount(0);
  for (const id of ['select', 'draw', 'shape:circle', 'hole:circle', 'limb', 'reshape', 'eyes', 'smile', 'crease', 'erase']) {
    await expect(page.getByTestId(`tool-${id}`)).toBeVisible();
  }
});

test('drawing a loop then See in 3D lands in the 3D room with one part', async ({ page }) => {
  const b = (await page.getByTestId('canvas-front').boundingBox())!;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await page.mouse.move(cx + 80, cy);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    await page.mouse.move(cx + 80 * Math.cos(a), cy + 80 * Math.sin(a));
  }
  await page.mouse.up();
  expect(await parts(page)).toBe(1);
  await page.getByTestId('see-3d').click();
  await expect(page.locator('.app')).toHaveAttribute('data-room', '3d');
  await expect(page.locator('.three canvas')).toBeVisible();
  await page.waitForFunction(() => (window.__sketch3d.latestMesh.value?.mesh.positions.length ?? 0) > 300);
});

test('See in 3D with nothing drawn just goes back', async ({ page }) => {
  await page.getByTestId('see-3d').click();
  expect(await room(page)).toBe('3d');
  expect(await parts(page)).toBe(0);
  await expect(page.getByTestId('add-part')).toBeVisible();
});

test('the 3D room shows Move, Sculpt, Paint and Erase, and the camera buttons', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  for (const id of ['view', 'sculpt', 'paint', 'erase']) await expect(page.getByTestId(`mode-${id}`)).toBeVisible();
  for (const name of ['Whole toy', 'From front', 'From side', 'From above']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
});

test('Add a part opens the drawing room with Draw chosen and nothing picked', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  expect(await page.evaluate(() => window.__sketch3d.app.selection.value.size)).toBe(1);
  await page.getByTestId('add-part').click();
  expect(await room(page)).toBe('draw');
  expect(await page.evaluate(() => window.__sketch3d.app.tool.value)).toBe('draw');
  expect(await page.evaluate(() => window.__sketch3d.app.selection.value.size)).toBe(0);
});

test('Change the drawing is off until one part is picked, then opens the drawing room with Reshape', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  await page.evaluate(() => window.__sketch3d.app.select([]));
  await expect(page.getByTestId('change-drawing')).toBeDisabled();
  const id = await page.evaluate(() => window.__sketch3d.app.doc.value.parts[0].id);
  await page.evaluate((i) => window.__sketch3d.app.select([i]), id);
  await expect(page.getByTestId('change-drawing')).toBeEnabled();
  await page.getByTestId('change-drawing').click();
  expect(await room(page)).toBe('draw');
  expect(await page.evaluate(() => window.__sketch3d.app.tool.value)).toBe('reshape');
  expect(await page.evaluate(() => [...window.__sketch3d.app.selection.value])).toEqual([id]);
});

test('undoing the picked part away while drawing, then See in 3D, shows the empty part panel', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  await page.getByTestId('change-drawing').click();
  await page.getByTestId('undo').click(); // takes the ball away
  expect(await parts(page)).toBe(0);
  await page.getByTestId('see-3d').click();
  expect(await room(page)).toBe('3d');
  await expect(page.locator('.partpanel').getByText('Tap a part to change it.')).toBeVisible();
  await expect(page.getByTestId('change-drawing')).toBeDisabled();
});

test('Erase switches back to Move after drawing, so tapping the new part picks it instead of removing it', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  await page.getByTestId('mode-erase').click();
  await page.getByTestId('add-part').click();
  await placeBall(page, 120, 0);
  await to3d(page);
  expect(await page.evaluate(() => window.__sketch3d.app.mode3d.value)).toBe('view');
});

test('opening a toy also switches Erase back to Move', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  await page.getByTestId('mode-erase').click();
  await page.getByRole('button', { name: 'My toys' }).click();
  await page.getByRole('dialog', { name: 'My toys' }).getByRole('button', { name: 'Make a new toy' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-room', 'draw'); // the new toy has loaded
  await expect.poll(() => page.evaluate(() => window.__sketch3d.app.mode3d.value)).toBe('view');
});

test('on a portrait iPad the settings sheet closes when the room changes, and does not come back by itself', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await placeBall(page);
  await to3d(page);
  await page.getByTestId('edit-part').click();
  await expect(page.locator('.sheet')).toBeVisible();
  await page.getByRole('button', { name: 'My toys' }).click();
  await page.getByRole('dialog', { name: 'My toys' }).getByRole('button', { name: 'Make a new toy' }).click(); // opens the drawing room
  await expect(page.locator('.app')).toHaveAttribute('data-room', 'draw');
  await page.getByTestId('see-3d').click();
  await expect(page.locator('.sheet')).toHaveCount(0);
});

test('with a keyboard, changing room puts focus on the new room\'s main button', async ({ page }) => {
  await placeBall(page);
  await to3d(page);
  await page.getByTestId('add-part').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.app')).toHaveAttribute('data-room', 'draw');
  await expect(page.getByTestId('see-3d')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.app')).toHaveAttribute('data-room', '3d');
  await expect(page.getByTestId('add-part')).toBeFocused();
});

test('the 3D view does not redraw while the drawing room covers it, and catches up on See in 3D', async ({ page }) => {
  await page.waitForTimeout(500); // let the empty 3D view settle
  const before = await page.evaluate(() => window.__sketch3d.drawCount());
  for (const dx of [-120, 0, 120]) await placeBall(page, dx, 0);
  await page.waitForTimeout(1200); // time for the meshes to come back
  expect(await page.evaluate(() => window.__sketch3d.drawCount())).toBe(before);
  await page.getByTestId('see-3d').click();
  await expect.poll(() => page.evaluate(() => window.__sketch3d.drawCount())).toBeGreaterThan(before);
  await page.waitForFunction(() => (window.__sketch3d.latestMesh.value?.mesh.positions.length ?? 0) > 300);
});
