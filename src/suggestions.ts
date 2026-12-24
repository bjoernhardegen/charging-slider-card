import type { ChargingSliderCardConfig, HandleKey, Hass } from './types.js';

type HandleEntities = Pick<ChargingSliderCardConfig['entities'], HandleKey>;

/** Words that mark the role of an entity in its ID, e.g. number.wallbox_min_soc */
const ROLE_WORDS: Record<HandleKey, string[]> = {
  min: ['min', 'minimum'],
  ideal: ['ideal', 'target', 'optimal'],
  max: ['max', 'maximum'],
};

function isUsableNumber(hass: Hass, entityId: string): boolean {
  const state = hass.states[entityId];
  return /^(input_)?number\./.test(entityId) && !!state && !isNaN(parseFloat(state.state));
}

/** Finds the min / ideal / max entities that belong together by their IDs. */
export function findRelatedEntities(hass: Hass, entityId: string): HandleEntities | null {
  if (!isUsableNumber(hass, entityId)) return null;
  const unit = hass.states[entityId].attributes.unit_of_measurement;
  const [domain, objectId] = entityId.split('.');
  const words = objectId.split('_');

  for (let i = 0; i < words.length; i++) {
    if (!Object.values(ROLE_WORDS).some((role) => role.includes(words[i]))) continue;
    const find = (key: HandleKey): string | undefined =>
      ROLE_WORDS[key]
        .map((word) => `${domain}.${words.map((w, j) => (j === i ? word : w)).join('_')}`)
        .find((id) => isUsableNumber(hass, id) && hass.states[id].attributes.unit_of_measurement === unit);
    const min = find('min');
    const max = find('max');
    const ideal = find('ideal');
    if (min && max) return { min, ...(ideal ? { ideal } : {}), max };
  }
  return null;
}

/** Entities for a newly added card, or null if there are no suitable ones. */
export function pickStubEntities(hass: Hass, entityIds: string[]): HandleEntities | null {
  const numbers = entityIds.filter((id) => isUsableNumber(hass, id));
  for (const id of numbers) {
    const related = findRelatedEntities(hass, id);
    if (related) return related;
  }

  // Otherwise any two entities with the same unit, the lower value first
  const value = (id: string): number => parseFloat(hass.states[id].state);
  for (const first of numbers) {
    const unit = hass.states[first].attributes.unit_of_measurement;
    const second = numbers.find(
      (id) => hass.states[id].attributes.unit_of_measurement === unit && value(id) !== value(first)
    );
    if (second) {
      const [min, max] = [first, second].sort((a, b) => value(a) - value(b));
      return { min, max };
    }
  }
  return null;
}
