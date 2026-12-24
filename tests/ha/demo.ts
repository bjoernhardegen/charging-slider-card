import type { HaClient } from './client.ts';

const URL_PATH = 'csc-demo';

/** Legt ein Dashboard zum Ausprobieren von Hand an, falls es noch nicht existiert. */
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

  const soc = await number('Ladestand', 55, { step: 1 });
  const power = await number('Ladeleistung', 7400, { max: 11000, step: 100, unit_of_measurement: 'W' });
  const time = await helper('input_text', 'Ladezeit', { initial: '2:30' });
  const override = await helper('input_boolean', 'Override', { initial: true });
  const normal = await handles('Normal');
  const locked = await handles('Gesperrt');
  const partial = await handles('Ausfall');
  const grid = { min: 6, max: 32, step: 2.5, unit_of_measurement: 'A' };
  const amps = { min: await number('Strom Min', 8.5, grid), max: await number('Strom Max', 26, grid) };

  const card = (title: string, entities: Record<string, string>, extra: Record<string, unknown> = {}) => ({
    type: 'custom:charging-slider-card', title, icon: 'mdi:ev-station', layout: 'bottom', ...extra, entities,
  });
  const section = (heading: string, text: string, ...cards: unknown[]) => ({
    type: 'grid',
    cards: [{ type: 'heading', heading }, { type: 'markdown', content: text }, ...cards],
  });

  await ha.send('lovelace/dashboards/create', {
    url_path: URL_PATH, title: 'Slider-Demo', icon: 'mdi:ev-station', mode: 'storage', show_in_sidebar: true,
  });
  await ha.send('lovelace/config/save', {
    url_path: URL_PATH,
    config: {
      views: [{
        title: 'Demo', path: 'demo', type: 'sections', max_columns: 2,
        sections: [
          section(
            'Normalbetrieb',
            'Beide Layouts mit denselben Entitäten. Ladestand und Leistung lassen sich darunter verstellen.',
            card('Inline', { ...normal, soc, charging_time: time, charging_power: power }, { layout: 'inline', show_state: true }),
            card('Bottom', { ...normal, soc, charging_time: time, charging_power: power }, { show_state: true }),
            { type: 'entities', entities: [soc, power, time] }
          ),
          section(
            'Override',
            'Ideal ist gesperrt und wirkt als Wand: Min lässt sich nicht darüber ziehen. Der Blitz hebt die Sperre auf.',
            card('Ideal gesperrt', { ...locked, override_entity: override })
          ),
          section(
            'Entität nicht verfügbar',
            'Das Ideal-Handle ist ausgeblendet, Min und Max bleiben bedienbar. Darunter fehlt die Max-Entität ganz.',
            card('Ideal nicht verfügbar', partial),
            card('Max fehlt', { min: partial.min, max: 'number.gibt_es_nicht' })
          ),
          section(
            'Raster ab Minimum',
            'Minimum 6 A, Schritt 2,5 A: Werte rasten auf 6 / 8,5 / 11 … ein, das Maximum 32 bleibt erreichbar.',
            card('Ladestrom', amps),
            { type: 'entities', entities: [amps.min, amps.max] }
          ),
        ],
      }],
    },
  });
  await ha.forceState(partial.ideal, 'unavailable', { min: 0, max: 100, step: 5, friendly_name: 'Ausfall Ideal' });
  return path;
}
