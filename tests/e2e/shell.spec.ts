import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { placeBall, to3d } from './rooms';

const VIEWPORTS = [
  { width: 1180, height: 820 },
  { width: 820, height: 1180 },
  { width: 1024, height: 768 },
  { width: 1280, height: 650 },
  { width: 1366, height: 768 },
];

/** Opens the app in the room asked for: the drawing room (a new toy) or the 3D room (with one ball). */
async function openIn(page: Page, room: 'draw' | '3d') {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__sketch3d);
  if (room === '3d') {
    await placeBall(page);
    await to3d(page);
  }
}

for (const vp of VIEWPORTS) {
  for (const room of ['draw', '3d'] as const) {
    test.describe(`${vp.width}x${vp.height}, ${room} room`, () => {
      test.use({ viewport: vp });

      test('Undo and Redo are visible, at least 48x48 px, and fully on screen', async ({ page }) => {
        await openIn(page, room);
        for (const id of ['undo', 'redo']) {
          const button = page.getByTestId(id);
          await expect(button).toBeVisible();
          const box = (await button.boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(48);
          expect(box.height).toBeGreaterThanOrEqual(48);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
          expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
        }
      });

      test('every button on the screen is at least 48 px in its smaller side, and none sits on another', async ({ page }) => {
        await openIn(page, room);
        const found = await page.evaluate(() => {
          const shown = [...document.querySelectorAll('button, input[type="range"]')].filter(
            (el) => (el as HTMLElement).offsetParent !== null && !el.closest('[inert]'),
          );
          const boxes = shown.map((el) => {
            const r = el.getBoundingClientRect();
            return { text: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30), r };
          });
          const small = boxes.filter((b) => Math.min(b.r.width, b.r.height) < 47.5).map((b) => b.text);
          const overlaps: string[] = [];
          for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i].r, b = boxes[j].r;
              const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (x > 2 && y > 2) overlaps.push(`${boxes[i].text} / ${boxes[j].text}`);
            }
          return { small, overlaps };
        });
        expect(found.small).toEqual([]);
        expect(found.overlaps).toEqual([]);
      });

      test('the page does not scroll sideways or get cut off', async ({ page }) => {
        await openIn(page, room);
        const overflow = await page.evaluate(() => ({
          x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
        }));
        expect(overflow.x).toBeLessThanOrEqual(0);
        expect(overflow.y).toBeLessThanOrEqual(0);
      });
    });
  }

  test(`${vp.width}x${vp.height}: each room gives its view most of the screen`, async ({ page }) => {
    await page.setViewportSize(vp);
    await openIn(page, 'draw');
    const draw = (await page.locator('.draw-canvas').boundingBox())!;
    expect(draw.width * draw.height).toBeGreaterThan(0.4 * vp.width * vp.height);
    await placeBall(page);
    await to3d(page);
    const three = (await page.locator('.three canvas').boundingBox())!;
    expect(Math.min(three.width, three.height)).toBeGreaterThanOrEqual(400);
    // the part settings are one tap away: beside the toy, or behind Edit this part
    const wide = vp.width >= 1000 && vp.width > vp.height;
    await expect(wide ? page.locator('.partpanel') : page.getByTestId('edit-part')).toBeVisible();
  });
}

test.describe('top bar', () => {
  for (const vp of [{ width: 1024, height: 768 }, { width: 820, height: 1180 }]) {
    test(`${vp.width}x${vp.height}: one row with Help, My toys and Save to print, and the file buttons are in My toys`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto('/');
      const bar = page.locator('.topbar');
      expect((await bar.boundingBox())!.height).toBeLessThan(90); // one row, not two
      await expect(bar.getByRole('button', { name: 'Help' })).toBeVisible();
      await expect(bar.getByRole('button', { name: 'My toys' })).toBeVisible();
      await expect(bar.getByRole('button', { name: 'Save to print' })).toBeVisible();
      await expect(bar.getByRole('button', { name: 'Save a file' })).toHaveCount(0);
      await expect(bar.getByRole('button', { name: 'Add an STL file' })).toHaveCount(0);

      await bar.getByRole('button', { name: 'My toys' }).click();
      const dialog = page.getByRole('dialog', { name: 'My toys' });
      for (const name of ['Make a new toy', 'Open a file', 'Save a file', 'Add an STL file']) await expect(dialog.getByRole('button', { name })).toBeVisible();
    });
  }
});

test('a row of buttons that scrolls sideways fades at the edge that has more, and a row that fits does not', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/');
  await page.getByTestId('tool-shape:circle').click();
  const row = page.locator('.pane-draw .picker');
  await expect(row).toHaveAttribute('data-fade-end', 'true'); // the shapes do not all fit
  await expect(row).toHaveAttribute('data-fade-start', 'false');
  await row.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect(row).toHaveAttribute('data-fade-end', 'false');
  await expect(row).toHaveAttribute('data-fade-start', 'true');

  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(row).toHaveAttribute('data-fade-end', 'false'); // wide enough now
});

test('the shape group in the part panel shows all its choices, none cut off', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openIn(page, '3d');
  const group = page.getByRole('group', { name: 'How round?' });
  await expect(group).toBeVisible();
  const clipped = await group.evaluate((el) => [...el.querySelectorAll('button')].filter((x) => x.scrollWidth > x.clientWidth + 1).length);
  expect(clipped).toBe(0);
  const box = (await group.boundingBox())!;
  const widest = await group.evaluate((el) => [...el.querySelectorAll('button')].reduce((n, x) => n + x.scrollWidth, 0));
  expect(box.width).toBeGreaterThanOrEqual(widest);
});

test('on a phone the tools run along the top, so the view keeps the whole width', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await openIn(page, 'draw');
  const rail = (await page.locator('.room-draw .rail').boundingBox())!;
  const draw = (await page.locator('.draw-canvas').boundingBox())!;
  expect(rail.y + rail.height).toBeLessThanOrEqual(draw.y);
  expect(draw.width).toBeGreaterThan(380);
  await page.getByTestId('see-3d').click();
  await expect(page.getByTestId('undo')).toBeVisible();
});

test('Undo and Redo start switched off on a new toy', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('undo')).toBeDisabled();
  await expect(page.getByTestId('redo')).toBeDisabled();
});

// Many parts must never make the page wider than the screen, and the toy and Undo stay uncovered.
for (const vp of VIEWPORTS) {
  test(`${vp.width}x${vp.height}: twelve parts keep the page the width of the screen, and the toy and Undo stay uncovered`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto('/');
    await page.getByTestId('tool-shape:circle').click();
    const box = (await page.locator('.draw-canvas').boundingBox())!;
    for (let i = 1; i <= 12; i++) {
      await page.mouse.click(box.x + 60 + (i % 4) * 60, box.y + 60 + Math.floor(i / 4) * 50);
    }
    await expect.poll(() => page.evaluate(() => window.__sketch3d.app.doc.value.parts.length)).toBe(12);
    await page.getByTestId('see-3d').click();
    const m = await page.evaluate(() => {
      const r = (q: string) => document.querySelector(q)?.getBoundingClientRect() ?? null;
      return { iw: innerWidth, ih: innerHeight, sw: document.documentElement.scrollWidth, three: r('.three')!, panel: r('.partpanel'), undo: r('[data-testid="undo"]')! };
    });
    expect(m.sw).toBeLessThanOrEqual(m.iw);
    expect(m.three.right).toBeLessThanOrEqual(m.iw + 1);
    if (m.panel && m.panel.width > 0) expect(m.panel.left).toBeGreaterThanOrEqual(m.three.right - 1);
    expect(m.undo.left).toBeGreaterThanOrEqual(0);
    expect(m.undo.bottom).toBeLessThanOrEqual(m.ih);
    // the list of parts scrolls inside the panel instead of growing the page
    const overflowY = await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
    expect(overflowY).toBeLessThanOrEqual(0);
  });
}

test('focus ring and control edges meet 3:1 contrast against the panels', async ({ page }) => {
  await page.goto('/');
  const ratios = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const hex = (name: string) => css.getPropertyValue(name).trim();
    const lum = (h: string) => {
      const n = parseInt(h.slice(1), 16);
      const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    return { focusOnPanel: ratio('--focus', '--panel'), focusOnBg: ratio('--focus', '--bg'), borderOnPanel: ratio('--border', '--panel') };
  });
  expect(ratios.focusOnPanel).toBeGreaterThanOrEqual(3);
  expect(ratios.focusOnBg).toBeGreaterThanOrEqual(3);
  expect(ratios.borderOnPanel).toBeGreaterThanOrEqual(3);
});
