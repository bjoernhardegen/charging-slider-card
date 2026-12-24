/** How the card fits into current Home Assistant dashboards. */
import { type CardPage, expect, type Sandbox, test } from './fixtures.ts';

async function expectRows(card: CardPage, rows: number): Promise<void> {
  const haCard = card.root.locator('ha-card');
  await expect.poll(async () => (await haCard.boundingBox())!.height).toBe(rows * 64 - 8);
  const overflow = await haCard.locator('.card-content').evaluate((content) => {
    const card = content.parentElement!.getBoundingClientRect();
    const box = content.getBoundingClientRect();
    return Math.max(card.top - box.top, box.bottom - card.bottom);
  });
  expect(overflow).toBeLessThanOrEqual(0);
}

const full = async (sandbox: Sandbox) => ({
  ...(await sandbox.handles()),
  soc: await sandbox.number('soc', 55, { step: 1 }),
  override_entity: await sandbox.boolean('override'),
});

test('inline layout is one grid row high', async ({ sandbox }) => {
  const card = await sandbox.open(await full(sandbox), { layout: 'inline', show_state: true, icon: 'mdi:ev-station' });
  await expect(card.root.locator('.csc-state')).toHaveText('55 %');
  await expectRows(card, 1);
});

test('bottom layout is two grid rows high', async ({ sandbox }) => {
  const entities = { ...(await full(sandbox)), charging_time: await sandbox.text('time', '2:30') };
  const card = await sandbox.open(entities, { layout: 'bottom', show_state: true, icon: 'mdi:ev-station' });
  await expect(card.root.locator('.csc-charging-time')).toHaveText('2:30');
  await expectRows(card, 2);
});

for (const [layout, rows] of [['inline', 1], ['bottom', 2]] as const) {
  test(`notice does not change the height: ${layout}`, async ({ sandbox, ha }) => {
    const entities = await full(sandbox);
    const card = await sandbox.open(entities, { layout, show_state: true, icon: 'mdi:ev-station' });
    await expect(card.root.locator('.csc-state')).toHaveText('55 %');

    await ha.forceState(entities.ideal, 'unavailable', { min: 0, max: 100, step: 5 });
    await expect(card.root.locator('.csc-notice')).toBeVisible();
    await expectRows(card, rows);

    await ha.forceState(entities.ideal, '70', { min: 0, max: 100, step: 5 });
    await expect(card.root.locator('.csc-state')).toHaveText('55 %');
  });
}

test("values use the user's number format", async ({ sandbox }) => {
  const amps = { min: 6, max: 32, step: 2.5, unit_of_measurement: 'A' };
  const card = await sandbox.open(
    {
      min: await sandbox.number('min', 8.5, amps),
      max: await sandbox.number('max', 26, amps),
      soc: await sandbox.number('soc', 55.5, { step: 0.1 }),
    },
    { show_state: true }
  );
  await expect(card.root.locator('.csc-state')).toHaveText('55,5 %');
  await expect(card.root.locator('.csc-legend-item').first()).toHaveText('8,5 A');
  await expect(card.handle('min')).toHaveAttribute('aria-valuetext', /^8,5\sA$/);
});

test('accepts theme colors, hex values and CSS color names', async ({ sandbox }) => {
  const card = await sandbox.open(await sandbox.handles(), { colors: { min: 'red', ideal: '#ff00ff', max: 'tomato' } });
  const inner = (key: 'min' | 'ideal' | 'max') => card.handle(key).locator('.csc-handle-inner');
  await expect(inner('min')).toHaveCSS('border-top-color', 'rgb(244, 67, 54)'); // red as defined by HA
  await expect(inner('ideal')).toHaveCSS('border-top-color', 'rgb(255, 0, 255)');
  await expect(inner('max')).toHaveCSS('border-top-color', 'rgb(255, 99, 71)');
});

test('override button has a translated label and a state', async ({ sandbox }) => {
  const card = await sandbox.open({ ...(await sandbox.handles()), override_entity: await sandbox.boolean('override') });
  const button = card.root.locator('.csc-override-toggle');
  await expect(button).toHaveAttribute('title', `${sandbox.id} override: Aus`);
  await expect(button).toHaveAttribute('aria-pressed', 'false');

  await card.root.getByRole('button', { name: `${sandbox.id} override` }).click();

  await expect(button).toHaveAttribute('title', `${sandbox.id} override: Ein`);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
});

test('card picker shows a working preview', async ({ sandbox, page }) => {
  await sandbox.open(await sandbox.handles(), {}, { edit: true });
  await page.locator('hui-grid-section .add').first().click();
  await page.getByText('Nach Karte').click();
  await page.locator('hui-card-picker input').first().fill('charging');

  await expect.poll(() => page.locator('hui-card-picker charging-slider-card .csc-handle').count()).toBeGreaterThanOrEqual(2);
});

test('card picker suggests the card for minimum/maximum percentage entities', async ({ sandbox, page }, testInfo) => {
  const entities = {
    min: await sandbox.number('minimum percentage', 20),
    ideal: await sandbox.number('target percentage', 60),
    max: await sandbox.number('maximum percentage', 80),
  };
  const card = await sandbox.open(entities, {}, { edit: true });
  await page.locator('hui-grid-section .add').first().click();
  const dialog = page.locator('hui-dialog-create-card');
  await dialog.locator('input').first().fill(entities.min);
  await dialog.getByText(`${sandbox.id} minimum percentage`).first().click();

  // Custom cards are listed below the built-in ones and render once visible
  await dialog.getByText('Community').first().scrollIntoViewIfNeeded();
  await expect(dialog.locator('charging-slider-card .csc-handle')).toHaveCount(3);
  await dialog.locator('hui-suggestion-card').last().scrollIntoViewIfNeeded();
  await testInfo.attach('suggestion', { body: await page.screenshot(), contentType: 'image/png' });

  // The picked suggestion is saved as a clean config
  await dialog.locator('hui-suggestion-card').last().locator('.overlay').click();
  await expect.poll(() => card.savedConfig(1)).toEqual({
    type: 'custom:charging-slider-card',
    layout: 'bottom',
    entities,
  });
});
