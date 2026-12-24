/** Fehler, die es einmal gab. Die Nummern stammen aus dem Review gegen HA 2026.12.3. */
import { expect, test } from './fixtures.ts';

test.describe('behobene Fehler', () => {
  test('1: nicht verfügbare Entität erzeugt weder NaN noch ungültige Aufrufe', async ({ sandbox, ha, page }) => {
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

    // Kommt die Entität zurück, ist alles wieder da
    await ha.forceState(entities.ideal, '70', { min: 0, max: 100, step: 5 });
    await expect(card.handle('ideal')).toBeVisible();
    await expect(card.root.locator('.csc-notice')).toHaveCount(0);
  });

  test('2: gesperrtes Handle reagiert nicht auf die Tastatur', async ({ sandbox, ha, page }) => {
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

  test('3: Ziehen gegen ein gesperrtes Handle hält die Reihenfolge ein', async ({ sandbox, ha }) => {
    const entities = { ...(await sandbox.handles()), override_entity: await sandbox.boolean('override', true) };
    const card = await sandbox.open(entities);
    await expect(card.handle('ideal')).toHaveClass(/is-overridden/);

    await card.drag('min', 85);

    await expect.poll(() => ha.numericState(entities.min)).not.toBe(20);
    expect(await ha.numericState(entities.ideal)).toBe(70);
    expect(await ha.numericState(entities.min)).toBeLessThan(70);
  });

  test('4: Karte erscheint, sobald fehlende Entitäten auftauchen', async ({ sandbox, ha }) => {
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

  test('5: Änderungen während des Ziehens werden danach angezeigt', async ({ sandbox, ha, page }) => {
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

  test('6: Editor ändert nur, was geändert wurde', async ({ sandbox, page }) => {
    const card = await sandbox.open(await sandbox.handles(), { layout: undefined }, { edit: true });
    const editor = await card.openEditor();

    await editor.locator('ha-selector-text input').first().fill('Neuer Titel');
    await page.getByRole('button', { name: 'Speichern' }).click();

    await expect.poll(async () => (await card.savedConfig()).title).toBe('Neuer Titel');
    expect(await card.savedConfig()).toEqual({ ...card.initialConfig, title: 'Neuer Titel' });
  });

  test('7: Werte rasten im Raster der Entität ein', async ({ sandbox }) => {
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

  test('8: rechte Maustaste zieht nicht', async ({ sandbox, ha, page }) => {
    const entities = await sandbox.handles();
    const card = await sandbox.open(entities);
    await card.expectValue('min', 20);

    await card.drag('min', 50, 'right');
    await page.waitForTimeout(500);

    expect(card.setValueCalls).toEqual([]);
    expect(await ha.numericState(entities.min)).toBe(20);
  });

  test('Änderung eines anderen Handles während des Ziehens bleibt erhalten', async ({ sandbox, ha, page }) => {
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

  test('lehnt HA den Aufruf ab, zeigt die Karte wieder den echten Wert', async ({ sandbox, ha }) => {
    const entities = await sandbox.handles();
    // Karte glaubt an ein Maximum von 200, die Entität erlaubt nur 100
    await ha.forceState(entities.max, '90', { min: 0, max: 200, step: 5 });
    const card = await sandbox.open(entities);
    await card.expectValue('max', 90);

    await card.drag('max', 80);

    await expect.poll(() => card.setValueCalls).toEqual([{ entityId: entities.max, value: 160 }]);
    await card.expectValue('max', 90);
    expect(card.problems.filter((p) => p.startsWith('Ausnahme'))).toEqual([]);
  });
});
