/** Bugs that used to exist. The numbers come from the review against HA 2026.12.3. */
import { expect, test } from './fixtures.ts';

test.describe('fixed bugs', () => {
  test('1: unavailable entity causes neither NaN nor invalid calls', async ({ sandbox, ha, page }) => {
    const entities = await sandbox.handles();
    await ha.forceState(entities.ideal, 'unavailable', { min: 0, max: 100, step: 5 });
    const card = await sandbox.open(entities);
    await card.expectValue('min', 20);

    await card.drag('min', 40);
    await page.waitForTimeout(500);

    expect.soft(card.setValueCalls.filter((c) => !Number.isFinite(c.value))).toEqual([]);
    await expect.soft(card.root.locator('.csc-legend')).not.toContainText('NaN');
    await expect.soft(card.handle('max')).toHaveAttribute('aria-valuenow', '90');
    await expect.soft(card.handle('ideal')).toBeHidden();
    await expect.soft(card.root.locator('.csc-notice')).toContainText('nicht verfügbar');
    expect(await ha.numericState(entities.min)).toBe(40);

    // Everything is back once the entity returns
    await ha.forceState(entities.ideal, '70', { min: 0, max: 100, step: 5 });
    await expect(card.handle('ideal')).toBeVisible();
    await expect(card.root.locator('.csc-notice')).toHaveCount(0);
  });

  test('2: locked handle ignores the keyboard', async ({ sandbox, ha, page }) => {
    const entities = { ...(await sandbox.handles()), override_entity: await sandbox.boolean('override', true) };
    await ha.callService('input_number', 'set_value', { entity_id: entities.min, value: 65 });
    const card = await sandbox.open(entities);
    await expect(card.handle('ideal')).toHaveClass(/is-overridden/);

    await card.handle('ideal').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(500);

    expect(card.setValueCalls).toEqual([]);
    expect(await ha.numericState(entities.min)).toBe(65);
  });

  test('3: dragging against a locked handle keeps the order', async ({ sandbox, ha }) => {
    const entities = { ...(await sandbox.handles()), override_entity: await sandbox.boolean('override', true) };
    const card = await sandbox.open(entities);
    await expect(card.handle('ideal')).toHaveClass(/is-overridden/);

    await card.drag('min', 85);

    await expect.poll(() => ha.numericState(entities.min)).not.toBe(20);
    expect(await ha.numericState(entities.ideal)).toBe(70);
    expect(await ha.numericState(entities.min)).toBeLessThan(70);
  });

  test('4: handles appear once missing entities show up', async ({ sandbox, ha }) => {
    const min = sandbox.reserve('min');
    const max = sandbox.reserve('max');
    const card = await sandbox.open({ min, max });
    await expect(card.root.locator('.csc-track')).toBeAttached();
    await expect(card.handles).toHaveCount(0);
    await expect(card.root.locator('.csc-notice')).toContainText(min);

    await ha.forceState(min, '20', { min: 0, max: 100, step: 5 });
    await ha.forceState(max, '80', { min: 0, max: 100, step: 5 });
    await expect.poll(() => card.knownState(max)).toBe('80');

    await expect(card.handles).toHaveCount(2);
    await expect(card.root.locator('.csc-notice')).toHaveCount(0);
  });

  test('5: changes during a drag are shown afterwards', async ({ sandbox, ha, page }) => {
    const soc = await sandbox.number('soc', 55, { step: 1 });
    const card = await sandbox.open({ ...(await sandbox.handles()), soc });
    const bar = card.root.locator('.csc-soc');
    await expect(bar).toHaveAttribute('style', /width: 55%/);

    await card.grab('max');
    await ha.callService('input_number', 'set_value', { entity_id: soc, value: 12 });
    await expect.poll(async () => parseFloat((await card.knownState(soc)) ?? '')).toBe(12);
    await page.mouse.up();

    await expect(bar).toHaveAttribute('style', /width: 12%/);
  });

  test('6: editor only writes what was changed', async ({ sandbox, page }) => {
    const card = await sandbox.open(await sandbox.handles(), { layout: undefined }, { edit: true });
    const editor = await card.openEditor();

    await editor.locator('ha-selector-text input').first().fill('New title');
    await page.getByRole('button', { name: 'Speichern' }).click();

    await expect.poll(async () => (await card.savedConfig())?.title).toBe('New title');
    expect(await card.savedConfig()).toEqual({ ...card.initialConfig, title: 'New title' });
  });

  test("7: values snap to the entity's grid", async ({ sandbox }) => {
    const grid = { min: 6, max: 32, step: 2.5 };
    const card = await sandbox.open({
      min: await sandbox.number('min', 8.5, grid),
      max: await sandbox.number('max', 26, grid),
    });
    await card.expectValue('min', 8.5);

    await card.drag('min', 30);

    await expect.poll(() => card.setValueCalls.length).toBeGreaterThan(0);
    const steps = (Number(card.setValueCalls[0].value) - grid.min) / grid.step;
    expect(steps).toBeCloseTo(Math.round(steps), 6);
  });

  test('8: right mouse button does not drag', async ({ sandbox, ha, page }) => {
    const entities = await sandbox.handles();
    const card = await sandbox.open(entities);
    await card.expectValue('min', 20);

    await card.drag('min', 50, 'right');
    await page.waitForTimeout(500);

    expect(card.setValueCalls).toEqual([]);
    expect(await ha.numericState(entities.min)).toBe(20);
  });

  test('change of another handle during a drag is kept', async ({ sandbox, ha, page }) => {
    const entities = await sandbox.handles();
    const card = await sandbox.open(entities);
    const track = (await card.root.locator('.csc-track-container').boundingBox())!;

    await card.grab('min');
    await page.mouse.move(track.x + track.width * 0.4, track.y + track.height / 2, { steps: 4 });
    await ha.callService('input_number', 'set_value', { entity_id: entities.max, value: 80 });
    await expect.poll(async () => parseFloat((await card.knownState(entities.max)) ?? '')).toBe(80);
    await page.mouse.up();

    await expect.poll(() => ha.numericState(entities.min)).toBe(40);
    await card.expectValue('max', 80);
    expect(card.setValueCalls).toEqual([{ entityId: entities.min, value: 40 }]);
  });

  test('card returns to the actual value when HA rejects the call', async ({ sandbox, ha }) => {
    const entities = await sandbox.handles();
    // The card assumes a maximum of 200, the entity only allows 100
    await ha.forceState(entities.max, '90', { min: 0, max: 200, step: 5 });
    const card = await sandbox.open(entities);
    await card.expectValue('max', 90);

    await card.drag('max', 80);

    await expect.poll(() => card.setValueCalls).toEqual([{ entityId: entities.max, value: 160 }]);
    await card.expectValue('max', 90);
    expect(card.problems.filter((p) => p.startsWith('exception'))).toEqual([]);
  });
});
