/** Verhalten, das heute funktioniert und so bleiben soll. */
import { expect, test } from './fixtures.ts';

for (const layout of ['inline', 'bottom'] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`zeigt alle Werte: ${layout}, ${colorScheme}`, async ({ sandbox, page }, testInfo) => {
      await page.emulateMedia({ colorScheme });
      const entities = {
        ...(await sandbox.handles()),
        soc: await sandbox.number('soc', 55, { step: 1 }),
        charging_time: await sandbox.text('time', '2:30'),
        charging_power: await sandbox.number('power', 7400, { max: 22000, step: 100 }),
      };
      const card = await sandbox.open(entities, { layout, show_state: true, icon: 'mdi:ev-station' });

      await expect(card.handles).toHaveCount(3);
      await card.expectValue('min', 20);
      await card.expectValue('ideal', 70);
      await card.expectValue('max', 90);
      await expect(card.root.locator('.csc-state')).toHaveText('55 %');
      await expect(card.root.locator('.csc-charging-time')).toHaveText('2:30');
      await expect(card.root.locator('.csc-soc')).toHaveClass(/is-charging/);
      await expect(card.root.locator('.csc-soc')).toHaveAttribute('style', /width: 55%/);
      expect(card.problems).toEqual([]);

      await testInfo.attach(`${layout}-${colorScheme}`, { body: await card.root.screenshot(), contentType: 'image/png' });
    });
  }
}

test('passt ohne Überlauf auf Mobilbreite', async ({ sandbox, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const card = await sandbox.open(await sandbox.handles(), { layout: 'inline' });
  await expect(card.handles).toHaveCount(3);

  const box = (await card.root.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Ziehen schiebt den Nachbarn mit und speichert beide Werte', async ({ sandbox, ha }) => {
  const entities = await sandbox.handles();
  const card = await sandbox.open(entities);
  await card.expectValue('min', 20);

  await card.drag('min', 80);

  await expect.poll(() => ha.numericState(entities.min)).toBe(80);
  await expect.poll(() => ha.numericState(entities.ideal)).toBe(85);
  expect(await ha.numericState(entities.max)).toBe(90);
  await card.expectValue('min', 80);
  await card.expectValue('ideal', 85);
});

test('Pfeiltasten verstellen um einen Schritt und speichern', async ({ sandbox, ha }) => {
  const entities = await sandbox.handles();
  const card = await sandbox.open(entities);
  await card.expectValue('min', 20);

  await card.handle('min').press('ArrowRight');

  await expect.poll(() => ha.numericState(entities.min)).toBe(25);
  await card.expectValue('min', 25);
});

test('übernimmt Änderungen aus Home Assistant', async ({ sandbox, ha }) => {
  const entities = await sandbox.handles();
  const card = await sandbox.open(entities);
  await card.expectValue('min', 20);

  await ha.callService('input_number', 'set_value', { entity_id: entities.min, value: 35 });

  await card.expectValue('min', 35);
});

test('Override-Knopf schaltet die Entität und sperrt das Ideal-Handle', async ({ sandbox, ha }) => {
  const override = await sandbox.boolean('override');
  const card = await sandbox.open({ ...(await sandbox.handles()), override_entity: override });
  await expect(card.handle('ideal')).not.toHaveClass(/is-overridden/);

  await card.root.locator('.csc-override-toggle').click();

  await expect.poll(() => ha.state(override)).toBe('on');
  await expect(card.handle('ideal')).toHaveClass(/is-overridden/);
  await expect(card.handle('min')).not.toHaveClass(/is-overridden/);
});

test('Editor zeigt in allen Abschnitten funktionierende Eingabefelder', async ({ sandbox }) => {
  const entities = { ...(await sandbox.handles()), override_entity: await sandbox.boolean('override') };
  const card = await sandbox.open(entities, {}, { edit: true });
  const editor = await card.openEditor();

  const panels = editor.locator('ha-expansion-panel');
  await expect(panels).toHaveCount(5);
  for (const panel of await panels.all()) {
    await panel.evaluate((el) => ((el as unknown as { expanded: boolean }).expanded = true));
  }

  // Ein Selektor, den HA nicht mehr kennt, hätte keinen sichtbaren Inhalt
  const selectors = editor.locator('ha-selector');
  await expect(selectors).toHaveCount(24);
  await expect
    .poll(() =>
      selectors.evaluateAll((els) =>
        els
          .filter((el) => !el.shadowRoot?.firstElementChild?.getBoundingClientRect().height)
          .map((el) => (el as unknown as { label: string }).label)
      )
    )
    .toEqual([]);
  expect(card.problems).toEqual([]);
});
