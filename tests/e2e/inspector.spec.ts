import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { placeBall, to3d } from './rooms';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__sketch3d);
});

/** A ball, then back to the 3D room, where its settings are. */
async function ballIn3d(page: Page, dx = 0, dy = 0) {
  await placeBall(page, dx, dy);
  await to3d(page);
}

const depths = (page: Page) => page.evaluate(() => window.__sketch3d.app.doc.value.parts.map((p) => p.depthMm));

/** The 3D mesh's size front to back, once the mesher has caught up. */
async function meshDepth(page: Page, atLeast = 0) {
  return page.evaluate(async (min) => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let best = 0;
    for (let i = 0; i < 40; i++) {
      const p = window.__sketch3d.latestMesh.value?.mesh.positions;
      if (p && p.length) {
        let lo = Infinity, hi = -Infinity;
        for (let k = 2; k < p.length; k += 3) {
          lo = Math.min(lo, p[k]);
          hi = Math.max(hi, p[k]);
        }
        best = hi - lo;
        if (best >= min) break;
      }
      await wait(60);
    }
    return best;
  }, atLeast);
}

test('a new circle is a sphere and the thickness slider reads its diameter', async ({ page }) => {
  await ballIn3d(page);
  const slider = page.locator('.partpanel').getByLabel('How thick?');
  await expect(slider).toHaveValue('28');
  await expect(page.locator('.partpanel').locator('label', { hasText: 'How thick?' }).locator('strong')).toHaveText('28 mm');
  expect((await meshDepth(page, 20))).toBeGreaterThan(24); // about 28 mm front to back, like its width
});

test('dragging the thickness slider updates the 3D mesh live and makes one undo step on release', async ({ page }) => {
  await ballIn3d(page);
  const slider = page.locator('.partpanel').getByLabel('How thick?');
  const box = (await slider.boundingBox())!;
  const at = (v: number) => box.x + 24 + ((v - 2) / 78) * (box.width - 48);
  const y = box.y + box.height / 2;

  await page.mouse.move(at(28), y);
  await page.mouse.down();
  await page.mouse.move(at(50), y, { steps: 6 });
  // still holding: the toy already shows the new thickness, in both the data and the 3D picture
  const during = (await depths(page))[0];
  expect(during).toBeGreaterThan(40);
  expect(await meshDepth(page, 40)).toBeGreaterThan(40);
  await page.mouse.up();

  const after = (await depths(page))[0];
  expect(after).toBeGreaterThan(40);
  await page.getByTestId('undo').click(); // one click takes the whole drag back
  expect((await depths(page))[0]).toBe(28);
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.length)).toBe(1);
});

test('with several parts picked, a change applies to all of them in one step, and different values read Mixed', async ({ page }) => {
  await placeBall(page, -60, 0);
  await placeBall(page, 60, 0);
  await to3d(page);
  // make them differ
  await page.evaluate(() => {
    // the second ball is already the picked one; thicken it a little through the real controls instead of the data
  });
  await page.locator('.partpanel').getByLabel('How thick?').fill('50');
  expect(await depths(page)).toEqual([28, 50]);

  await page.getByRole('button', { name: 'Pick several' }).click();
  await page.getByRole('button', { name: 'Circle 1' }).click();
  expect(await page.evaluate(() => window.__sketch3d.app.selection.value.size)).toBe(2);
  await expect(page.locator('.partpanel').locator('label', { hasText: 'How thick?' }).locator('strong')).toHaveText('Mixed');

  await page.getByRole('button', { name: 'Square' }).click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.map((p) => p.round))).toEqual([0.04, 0.04]);
  await page.getByTestId('undo').click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.map((p) => p.round))).toEqual([1, 1]);
});

test('tapping nothing hides the settings and shows the parts list', async ({ page }) => {
  await ballIn3d(page);
  await expect(page.locator('.partpanel').getByLabel('How thick?')).toBeVisible();
  const r = (await page.locator('.three canvas').boundingBox())!;
  await page.mouse.click(r.x + 10, r.y + r.height / 2);
  await expect(page.locator('.partpanel').getByLabel('How thick?')).toBeHidden();
  await expect(page.getByText('Tap a part to change it.')).toBeVisible();
});

test('colour, copy and delete work, and delete can be undone', async ({ page }) => {
  await ballIn3d(page);
  await page.locator('.partpanel').getByRole('button', { name: 'Colour', exact: true }).click(); // the panel's Colour tab
  await page.getByRole('button', { name: 'Colour 6' }).click();
  await page.getByRole('button', { name: 'Make a copy' }).click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.length)).toBe(2);
  await page.getByRole('button', { name: 'Delete' }).click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.length)).toBe(1);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  expect(await page.evaluate(() => window.__sketch3d.app.doc.value.parts.length)).toBe(2);
});

test('on a portrait iPad the settings open in a sheet from Edit this part', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await ballIn3d(page);
  await page.getByRole('button', { name: 'Edit this part' }).click();
  const slider = page.locator('.sheet').getByLabel('How thick?');
  await expect(slider).toBeVisible();
  const box = (await slider.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(1180);
});

test('picking a part in 3D shows its settings in the panel beside the toy, Shape first, one group at a time', async ({ page }) => {
  await ballIn3d(page);
  const bar = page.locator('.partpanel');
  const toy = (await page.locator('.three').boundingBox())!;
  const panel = (await bar.boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(toy.x + toy.width - 1); // beside the toy, on the right

  await expect(bar.getByLabel('How thick?')).toBeVisible();
  await expect(bar.getByLabel('Spin like a wheel')).toHaveCount(0);
  await bar.getByRole('button', { name: 'Turn', exact: true }).click();
  await expect(bar.getByLabel('Spin like a wheel')).toBeVisible();
  await expect(bar.getByLabel('Turn left or right')).toBeVisible();
  await expect(bar.getByLabel('Nod up or down')).toBeVisible();
  await bar.getByRole('button', { name: 'Stretch' }).click();
  await expect(bar.getByLabel('Squash and stretch')).toBeVisible();
  await bar.getByRole('button', { name: 'Melt' }).click();
  await expect(bar.getByRole('button', { name: 'A little' })).toBeVisible();
});

test('with nothing picked the panel lists the parts and says what to do', async ({ page }) => {
  await ballIn3d(page);
  await page.evaluate(() => window.__sketch3d.app.select([]));
  const bar = page.locator('.partpanel');
  await expect(bar.getByText('Tap a part to change it.')).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Shape', exact: true })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: 'Circle 1' })).toBeVisible();
});

test('the toy keeps its size whichever group is open', async ({ page }) => {
  await ballIn3d(page);
  const bar = page.locator('.partpanel');
  const widths: number[] = [];
  for (const name of ['Shape', 'Stretch', 'Turn', 'Melt', 'Colour']) {
    await bar.getByRole('button', { name, exact: true }).click();
    widths.push((await page.locator('.three').boundingBox())!.width);
  }
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
});

test('on a portrait iPad, Undo stays visible and tappable while the settings sheet is open', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await ballIn3d(page);
  await page.getByTestId('edit-part').click();
  await expect(page.locator('.sheet')).toBeVisible();
  const undo = page.getByTestId('undo');
  await expect(undo).toBeVisible();
  const b = (await undo.boundingBox())!;
  const onTop = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="undo"]'), [b.x + b.width / 2, b.y + b.height / 2]);
  expect(onTop).toBe(true);
  // and nothing in the sheet hides under it
  // buttons as far as they show inside the sheet (it scrolls)
  const sheetButtons = await page.locator('.sheet button').evaluateAll((els) => {
    const s = els[0].closest('.sheet')!.getBoundingClientRect();
    return els.map((e) => e.getBoundingClientRect()).map((r) => [Math.max(r.left, s.left), Math.max(r.top, s.top), Math.min(r.right, s.right), Math.min(r.bottom, s.bottom)]);
  });
  for (const [l, t, r, bt] of sheetButtons) {
    const overlap = Math.min(r, b.x + b.width) - Math.max(l, b.x) > 0 && Math.min(bt, b.y + b.height) - Math.max(t, b.y) > 0;
    expect(overlap).toBe(false);
  }
});

for (const vp of [{ width: 820, height: 1180 }, { width: 834, height: 1194 }]) {
  test(`${vp.width}x${vp.height}: with the settings sheet open, Undo, Change the drawing and Add a part stay uncovered, and the bar is one row`, async ({ page }) => {
    await page.setViewportSize(vp);
    // a wide font, like the ones some machines fall back to, so the bar must fit with room to spare
    await page.addStyleTag({ content: "* { font-family: 'DejaVu Sans', sans-serif !important; }" });
    await ballIn3d(page);
    await expect(page.getByTestId('edit-part')).toBeVisible();
    const bar = (await page.locator('.room-3d .roombar').boundingBox())!;
    expect(bar.height).toBeLessThan(2 * 48); // one row of buttons, not two
    await page.getByTestId('edit-part').click();
    await expect(page.locator('.sheet')).toBeVisible();
    for (const id of ['undo', 'change-drawing', 'add-part']) {
      const el = page.getByTestId(id);
      const b = (await el.boundingBox())!;
      const onTop = await page.evaluate(
        ([x, y, i]) => !!document.elementFromPoint(x as number, y as number)?.closest(`[data-testid="${i}"]`),
        [b.x + b.width / 2, b.y + b.height / 2, id] as const,
      );
      expect(onTop, `${id} is covered`).toBe(true);
    }
  });
}

test('in Erase mode, the empty panel says a tap removes a part', async ({ page }) => {
  await ballIn3d(page);
  await page.evaluate(() => window.__sketch3d.app.select([]));
  await page.getByTestId('mode-erase').click();
  await expect(page.locator('.partpanel').getByText('Tap a part to remove it.')).toBeVisible();
  await expect(page.locator('.partpanel').getByText('Tap a part to change it.')).toHaveCount(0);
});
