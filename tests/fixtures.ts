import { randomBytes } from 'node:crypto';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import type { ChargingSliderCardConfig, HandleKey } from '../src/types.ts';
import { HaClient } from './ha/client.ts';
import { readTokens } from './ha/container.ts';

type CardConfig = Omit<ChargingSliderCardConfig, 'type' | 'entities'>;

interface NumberOptions {
  unit_of_measurement: string;
  min: number;
  max: number;
  step: number;
}

export interface SetValueCall {
  entityId: string;
  value: unknown;
}

/** Entities of a single test. Every test has its own, so all of them can run in parallel. */
export class Sandbox {
  readonly id = `csc${randomBytes(4).toString('hex')}`;
  private cleanups: Array<() => Promise<unknown>> = [];
  readonly ha: HaClient;
  private page: Page;

  constructor(ha: HaClient, page: Page) {
    this.ha = ha;
    this.page = page;
  }

  private async helper(domain: string, name: string, data: Record<string, unknown>): Promise<string> {
    const { id } = await this.ha.send<{ id: string }>(`${domain}/create`, { name: `${this.id} ${name}`, ...data });
    this.cleanups.push(() => this.ha.send(`${domain}/delete`, { [`${domain}_id`]: id }));
    const entityId = `${domain}.${id}`;
    await expect.poll(() => this.ha.state(entityId).catch(() => null)).not.toBeNull();
    return entityId;
  }

  number(name: string, initial: number, options: Partial<NumberOptions> = {}): Promise<string> {
    return this.helper('input_number', name, {
      min: 0, max: 100, step: 5, unit_of_measurement: '%', ...options, initial,
    });
  }

  text(name: string, initial: string): Promise<string> {
    return this.helper('input_text', name, { initial });
  }

  boolean(name: string, initial = false): Promise<string> {
    return this.helper('input_boolean', name, { initial });
  }

  /** Reserves an entity ID that does not exist (yet). */
  reserve(name: string): string {
    const entityId = `number.${this.id}_${name}`;
    this.cleanups.push(() => this.ha.removeState(entityId));
    return entityId;
  }

  /** Min 20 / ideal 70 / max 90, the default case for most tests. */
  async handles(): Promise<{ min: string; ideal: string; max: string }> {
    return {
      min: await this.number('min', 20),
      ideal: await this.number('ideal', 70),
      max: await this.number('max', 90),
    };
  }

  /** Creates a dashboard with exactly one card and opens it. */
  async open(
    entities: ChargingSliderCardConfig['entities'],
    config: CardConfig = {},
    { edit = false } = {}
  ): Promise<CardPage> {
    const urlPath = `csc-${this.id}`;
    const card = { type: 'custom:charging-slider-card', title: 'Test card', layout: 'bottom', ...config, entities };
    const { id } = await this.ha.send<{ id: string }>('lovelace/dashboards/create', {
      url_path: urlPath, title: this.id, mode: 'storage', show_in_sidebar: false,
    });
    this.cleanups.push(() => this.ha.send('lovelace/dashboards/delete', { dashboard_id: id }));
    await this.ha.send('lovelace/config/save', {
      url_path: urlPath,
      config: { views: [{ title: 'Test', path: 'test', type: 'sections', sections: [{ type: 'grid', cards: [card] }] }] },
    });

    const cardPage = new CardPage(this.page, this.ha, urlPath, card);
    await this.page.goto(`/${urlPath}/test${edit ? '?edit=1' : ''}`);
    await cardPage.root.waitFor();
    return cardPage;
  }

  async cleanup(): Promise<void> {
    for (const fn of this.cleanups.reverse()) await fn();
  }
}

export class CardPage {
  readonly page: Page;
  readonly root: Locator;
  readonly handles: Locator;
  readonly setValueCalls: SetValueCall[] = [];
  readonly problems: string[] = [];
  readonly initialConfig: Record<string, unknown>;
  private ha: HaClient;
  private urlPath: string;

  constructor(page: Page, ha: HaClient, urlPath: string, initialConfig: Record<string, unknown>) {
    this.page = page;
    this.ha = ha;
    this.urlPath = urlPath;
    this.initialConfig = initialConfig;
    this.root = page.locator('charging-slider-card').first();
    this.handles = this.root.locator('.csc-handle');

    page.on('pageerror', (err) => this.problems.push(`exception: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') this.problems.push(`${msg.type()}: ${msg.text()}`);
    });
    page.on('websocket', (ws) =>
      ws.on('framesent', ({ payload }) => {
        const parsed = JSON.parse(String(payload));
        for (const msg of Array.isArray(parsed) ? parsed : [parsed]) {
          if (msg.type === 'call_service' && msg.service === 'set_value') {
            this.setValueCalls.push({ entityId: msg.service_data.entity_id, value: msg.service_data.value });
          }
        }
      })
    );
  }

  handle(key: HandleKey): Locator {
    return this.root.locator(`.csc-handle[data-handle="${key}"]`);
  }

  async expectValue(key: HandleKey, value: number): Promise<void> {
    await expect(this.handle(key)).toHaveAttribute('aria-valuenow', String(value));
  }

  /** Grabs a handle without releasing it. */
  async grab(key: HandleKey, button: 'left' | 'right' = 'left'): Promise<void> {
    // hover() waits until the handle can actually be hit: right after the first render,
    // HA's launch screen still covers the card for a moment.
    await this.handle(key).hover();
    await this.page.mouse.down({ button });
  }

  /** Drags a handle to a position given in percent of the track. */
  async drag(key: HandleKey, percent: number, button: 'left' | 'right' = 'left'): Promise<void> {
    const track = (await this.root.locator('.csc-track-container').boundingBox())!;
    await this.grab(key, button);
    await this.page.mouse.move(track.x + (track.width * percent) / 100, track.y + track.height / 2, { steps: 6 });
    await this.page.mouse.up({ button });
  }

  /** State the card currently knows from HA. */
  knownState(entityId: string): Promise<string | undefined> {
    return this.root.evaluate(
      (el, id) => (el as unknown as { hass: { states: Record<string, { state: string }> } }).hass.states[id]?.state,
      entityId
    );
  }

  async openEditor(): Promise<Locator> {
    await this.page.locator('hui-card-edit-mode').first().click();
    const editor = this.page.locator('charging-slider-card-editor');
    await editor.locator('ha-form').first().waitFor();
    return editor;
  }

  /** Card configuration as saved in HA. */
  async savedConfig(index = 0): Promise<Record<string, unknown> | undefined> {
    const config = await this.ha.send<{ views: Array<{ sections: Array<{ cards: Array<Record<string, unknown>> }> }> }>(
      'lovelace/config',
      { url_path: this.urlPath }
    );
    return config.views[0].sections[0].cards[index];
  }
}

export const test = base.extend<{ sandbox: Sandbox }, { ha: HaClient }>({
  ha: [
    async ({}, use) => {
      const client = await HaClient.connect(readTokens());
      await use(client);
      client.close();
    },
    { scope: 'worker' },
  ],
  page: async ({ page, ha }, use) => {
    await page.addInitScript((tokens) => localStorage.setItem('hassTokens', tokens), JSON.stringify(ha.tokens));
    await use(page);
  },
  sandbox: async ({ ha, page }, use) => {
    const sandbox = new Sandbox(ha, page);
    await use(sandbox);
    await sandbox.cleanup();
  },
});

export { expect };
