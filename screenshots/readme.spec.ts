/** Generates the images in assets/. The GIF needs ffmpeg on the PATH. */
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import type { ChargingSliderCardConfig } from '../src/types.ts';
import { type CardPage, expect, type Sandbox, test } from '../tests/fixtures.ts';
import type { HaClient } from '../tests/ha/client.ts';

const ASSETS = 'assets';
const MARGIN = 8;

const LOOK = {
  title: 'Charge settings',
  icon: 'mdi:ev-station',
  show_state: true,
  colors: { soc: 'orange' },
} satisfies Partial<ChargingSliderCardConfig>;

async function entities(sandbox: Sandbox, ha: HaClient): Promise<ChargingSliderCardConfig['entities']> {
  const result = {
    min: await sandbox.number('min', 20),
    ideal: await sandbox.number('ideal', 40),
    max: await sandbox.number('max', 80),
    soc: await sandbox.number('soc', 29, { step: 1 }),
    charging_time: await sandbox.text('time', '1 h 20 min remaining'),
    charging_power: await sandbox.number('power', 7400, { max: 11000, step: 100, unit_of_measurement: 'W' }),
  };
  const names = { min: 'Minimum charge', ideal: 'Ideal charge', max: 'Maximum charge' };
  for (const [key, name] of Object.entries(names)) {
    await ha.send('config/entity_registry/update', { entity_id: result[key as keyof typeof names], name });
  }
  return result;
}

async function clipOf(card: CardPage): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = (await card.root.boundingBox())!;
  return { x: box.x - MARGIN, y: box.y - MARGIN, width: box.width + 2 * MARGIN, height: box.height + 2 * MARGIN };
}

async function ready(card: CardPage): Promise<void> {
  await card.handle('min').hover(); // waits until HA's launch screen is gone
  await card.page.mouse.move(0, 0);
  await card.page.waitForTimeout(500);
}

async function shoot(card: CardPage, name: string): Promise<void> {
  await ready(card);
  await card.page.screenshot({ path: `${ASSETS}/${name}.png`, clip: await clipOf(card), animations: 'disabled' });
}

test('inline', async ({ sandbox, ha }) => {
  await shoot(await sandbox.open(await entities(sandbox, ha), { ...LOOK, layout: 'inline' }), 'screenshot-inline');
});

test('bottom', async ({ sandbox, ha }) => {
  await shoot(await sandbox.open(await entities(sandbox, ha), { ...LOOK, layout: 'bottom' }), 'screenshot-bottom');
});

test('override with custom icons and colors', async ({ sandbox, ha }) => {
  const override_entity = await sandbox.boolean('override', true);
  const card = await sandbox.open(
    { ...(await entities(sandbox, ha)), override_entity },
    {
      ...LOOK,
      layout: 'bottom',
      handle_icons: { min: 'mdi:battery-low', ideal: 'mdi:leaf', max: 'mdi:battery-high' },
      colors: { min: 'red', ideal: 'green', max: 'light-blue', soc: 'orange' },
    }
  );
  await expect(card.handle('ideal')).toHaveClass(/is-overridden/);
  await shoot(card, 'screenshot-override');
});

test('editor', async ({ sandbox, ha }) => {
  const card = await sandbox.open(await entities(sandbox, ha), { ...LOOK, layout: 'bottom' }, { edit: true });
  const editor = await card.openEditor();
  await editor
    .locator('ha-expansion-panel')
    .first()
    .evaluate((el) => ((el as unknown as { expanded: boolean }).expanded = true));
  await card.page.waitForTimeout(1500);
  const dialog = card.page.locator('hui-dialog-edit-card dialog').first();
  await card.page.screenshot({
    path: `${ASSETS}/screenshot-editor.png`,
    clip: (await dialog.boundingBox())!,
    animations: 'disabled',
  });
});

test('recording', async ({ sandbox, ha, page }, testInfo) => {
  const override_entity = await sandbox.boolean('override');
  const card = await sandbox.open({ ...(await entities(sandbox, ha)), override_entity }, { ...LOOK, layout: 'bottom' });
  await ready(card);
  const clip = await clipOf(card);
  const track = (await card.root.locator('.csc-track-container').boundingBox())!;

  // Headless browsers draw no mouse pointer
  await page.evaluate(() => {
    const pointer = document.createElement('div');
    pointer.id = 'csc-pointer';
    pointer.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;width:20px;height:20px';
    pointer.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 2v17l4.6-4.2 3 6.8 3-1.3-3-6.7H18z" fill="#fff" stroke="#000" stroke-width="1.2"/></svg>';
    document.body.append(pointer);
  });

  // Frames are rendered one by one with a virtual clock, so the result does not
  // depend on how fast screenshots are taken.
  const FPS = 20;
  let frame = 0;
  const pointer = { x: track.x + track.width * 0.6, y: clip.y + clip.height - 20 };
  const capture = async (count = 1): Promise<void> => {
    for (let i = 0; i < count; i++) {
      await card.root.evaluate((el, { now, x, y }) => {
        const cursor = document.getElementById('csc-pointer')!;
        cursor.style.left = `${x - 3}px`;
        cursor.style.top = `${y - 2}px`;
        for (const animation of el.shadowRoot!.getAnimations() as Array<Animation & { start?: number }>) {
          animation.start ??= now;
          animation.pause();
          const end = animation.effect!.getComputedTiming().endTime as number;
          if (now - animation.start >= end) animation.finish();
          else animation.currentTime = now - animation.start;
        }
      }, { now: (frame * 1000) / FPS, ...pointer });
      await page.screenshot({ path: testInfo.outputPath(`${String(frame++).padStart(4, '0')}.png`), clip });
    }
  };
  const moveTo = async (x: number, y: number, frames: number): Promise<void> => {
    const from = { ...pointer };
    for (let i = 1; i <= frames; i++) {
      const eased = (1 - Math.cos((Math.PI * i) / frames)) / 2;
      pointer.x = from.x + (x - from.x) * eased;
      pointer.y = from.y + (y - from.y) * eased;
      await page.mouse.move(pointer.x, pointer.y);
      await capture();
    }
  };
  const trackY = track.y + track.height / 2;
  const at = (percent: number): number => track.x + (track.width * percent) / 100;
  const toggle = async (state: string): Promise<void> => {
    const box = (await card.root.locator('.csc-override-toggle').boundingBox())!;
    await moveTo(box.x + box.width / 2, box.y + box.height / 2, 14);
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => card.knownState(override_entity)).toBe(state);
    await capture(14);
  };

  await capture(12);
  // Ideal pushes max along
  await moveTo(at(40), trackY, 12);
  await page.mouse.down();
  await moveTo(at(90), trackY, 28);
  await capture(6);
  await moveTo(at(60), trackY, 18);
  await page.mouse.up();
  await page.waitForTimeout(500);
  await capture(10);
  // With the override active, ideal is locked and stops min
  await toggle('on');
  await moveTo(at(20), trackY, 14);
  await page.mouse.down();
  await moveTo(at(75), trackY, 26);
  await capture(10);
  await page.mouse.up();
  await page.waitForTimeout(500);
  await capture(8);
  await toggle('off');
  await capture(14);

  const gif = `${ASSETS}/recording_charging-slider.gif`;
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', testInfo.outputPath('%04d.png'),
    '-vf', 'scale=774:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    gif,
  ]);
  console.log(`${gif}: ${frame} frames, ${Math.round(statSync(gif).size / 1024)} KB`);
});
