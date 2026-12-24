import type { HaClient } from './client.ts';

const URL_PATH = 'csc-demo';

/** Creates a dashboard for trying the card by hand, unless it already exists. */
export async function createDemo(ha: HaClient): Promise<string> {
  const path = `/${URL_PATH}/demo`;
  const dashboards = await ha.send<Array<{ url_path: string }>>('lovelace/dashboards/list');
  if (dashboards.some((d) => d.url_path === URL_PATH)) return path;

  const helper = async (domain: string, name: string, data: Record<string, unknown>): Promise<string> => {
    const { id } = await ha.send<{ id: string }>(`${domain}/create`, { name, ...data });
    return `${domain}.${id}`;
  };
  const number = (name: string, initial: number, data: Record<string, unknown> = {}): Promise<string> =>
    helper('input_number', name, { min: 0, max: 100, step: 5, unit_of_measurement: '%', ...data, initial });
  const handles = async (prefix: string): Promise<{ min: string; ideal: string; max: string }> => ({
    min: await number(`${prefix} Min`, 20),
    ideal: await number(`${prefix} Ideal`, 70),
    max: await number(`${prefix} Max`, 90),
  });

  const soc = await number('State of charge', 55, { step: 1 });
  const power = await number('Charging power', 7400, { max: 11000, step: 100, unit_of_measurement: 'W' });
  const time = await helper('input_text', 'Charging time', { initial: '2:30' });
  const override = await helper('input_boolean', 'Override', { initial: true });
  const normal = await handles('Normal');
  const locked = await handles('Locked');
  const partial = await handles('Partial');
  const grid = { min: 6, max: 32, step: 2.5, unit_of_measurement: 'A' };
  const amps = { min: await number('Current min', 8.5, grid), max: await number('Current max', 26, grid) };

  const card = (title: string, entities: Record<string, string>, extra: Record<string, unknown> = {}) => ({
    type: 'custom:charging-slider-card', title, icon: 'mdi:ev-station', layout: 'bottom', ...extra, entities,
  });
  const section = (heading: string, text: string, ...cards: unknown[]) => ({
    type: 'grid',
    cards: [{ type: 'heading', heading }, { type: 'markdown', content: text }, ...cards],
  });

  await ha.send('lovelace/dashboards/create', {
    url_path: URL_PATH, title: 'Slider demo', icon: 'mdi:ev-station', mode: 'storage', show_in_sidebar: true,
  });
  await ha.send('lovelace/config/save', {
    url_path: URL_PATH,
    config: {
      views: [{
        title: 'Demo', path: 'demo', type: 'sections', max_columns: 2,
        sections: [
          section(
            'Normal operation',
            'Both layouts with the same entities. Change state of charge and power below.',
            card('Inline', { ...normal, soc, charging_time: time, charging_power: power }, { layout: 'inline', show_state: true }),
            card('Bottom', { ...normal, soc, charging_time: time, charging_power: power }, { show_state: true }),
            { type: 'entities', entities: [soc, power, time] }
          ),
          section(
            'Override',
            'Ideal is locked and acts as a wall: min cannot be dragged past it. The lightning bolt unlocks it.',
            card('Ideal locked', { ...locked, override_entity: override })
          ),
          section(
            'Unavailable entity',
            'The ideal handle is hidden, min and max still work. Below, the max entity does not exist at all.',
            card('Ideal unavailable', partial),
            card('Max missing', { min: partial.min, max: 'number.does_not_exist' })
          ),
          section(
            'Grid starts at minimum',
            'Minimum 6 A, step 2.5 A: values snap to 6 / 8.5 / 11 …, the maximum of 32 stays reachable.',
            card('Charging current', amps),
            { type: 'entities', entities: [amps.min, amps.max] }
          ),
          section(
            'Next release',
            'The newest version in CHANGELOG.md as an update. Select it to see the release notes.',
            { type: 'tile', entity: 'update.charging_slider_card', tap_action: { action: 'more-info' } }
          ),
        ],
      }],
    },
  });
  await ha.forceState(partial.ideal, 'unavailable', { min: 0, max: 100, step: 5, friendly_name: 'Partial Ideal' });
  return path;
}
