// Small helpers for moving between the two rooms in browser tests.
import type { Page } from '@playwright/test';

export const room = (page: Page) => page.evaluate(() => window.__sketch3d.app.room.value);

/** Opens the drawing room (with Add a part) if the 3D room is showing. */
export async function toDraw(page: Page) {
  if ((await room(page)) === '3d') await page.getByTestId('add-part').click();
}

/** Goes back to the 3D room (with See in 3D) if the drawing room is showing. */
export async function to3d(page: Page) {
  if ((await room(page)) === 'draw') await page.getByTestId('see-3d').click();
}

/** Places a ball with the Shapes tool in the drawing room, a little off the middle if asked. */
export async function placeBall(page: Page, dx = 0, dy = 0) {
  await toDraw(page);
  await page.getByTestId('tool-shape:circle').click();
  const b = (await page.getByTestId('canvas-front').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy);
}
