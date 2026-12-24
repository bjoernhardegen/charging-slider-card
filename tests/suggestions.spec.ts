/** Entity selection for the card picker, without a browser. */
import { expect, test } from '@playwright/test';
import { findRelatedEntities, pickStubEntities } from '../src/suggestions.ts';
import type { Hass } from '../src/types.ts';

function hassWith(states: Record<string, [state: string, unit?: string]>): Hass {
  return {
    language: 'en',
    localize: () => '',
    callService: async () => {},
    states: Object.fromEntries(
      Object.entries(states).map(([entity_id, [state, unit_of_measurement]]) => [
        entity_id,
        { entity_id, state, attributes: { unit_of_measurement } },
      ])
    ),
  };
}

test('finds related entities from any of them', () => {
  const hass = hassWith({
    'number.wallbox_min_soc': ['20', '%'],
    'number.wallbox_target_soc': ['60', '%'],
    'number.wallbox_max_soc': ['80', '%'],
  });
  const expected = { min: 'number.wallbox_min_soc', ideal: 'number.wallbox_target_soc', max: 'number.wallbox_max_soc' };
  for (const id of Object.values(expected)) expect(findRelatedEntities(hass, id)).toEqual(expected);
});

for (const [min, ideal, max] of [
  ['number.car_minimum_percentage', 'number.car_target_percentage', 'number.car_maximum_percentage'],
  ['number.minimum_percentage', 'number.ideal_percentage', 'number.maximum_percentage'],
  ['number.percentage_min', 'number.percentage_ideal', 'number.percentage_max'],
  // Role words may also be part of the rest of the name
  ['number.target_min_percentage', undefined, 'number.target_max_percentage'],
]) {
  test(`recognizes ${min}`, () => {
    const ids = [min, ideal, max].filter((id) => id !== undefined);
    const hass = hassWith(Object.fromEntries(ids.map((id, i) => [id, [String(20 + i * 30), '%']])));
    for (const id of ids) expect(findRelatedEntities(hass, id)).toEqual(ideal ? { min, ideal, max } : { min, max });
  });
}

test('does not suggest unrelated or unavailable entities', () => {
  const hass = hassWith({
    'number.volume': ['20', '%'],
    'number.a_min': ['20', '%'],
    'number.a_max': ['16', 'A'],
    'number.b_min': ['20', '%'],
    'number.b_max': ['unavailable', '%'],
    'sensor.c_min': ['20', '%'],
    'sensor.c_max': ['80', '%'],
  });
  for (const id of Object.keys(hass.states)) expect(findRelatedEntities(hass, id), id).toBeNull();
});

test('stub prefers related entities, then any two with the same unit', () => {
  const hass = hassWith({
    'number.high': ['70', '%'],
    'number.low': ['10', '%'],
    'number.current': ['16', 'A'],
    'number.car_minimum': ['20', '%'],
    'number.car_maximum': ['80', '%'],
  });
  const ids = Object.keys(hass.states);
  expect(pickStubEntities(hass, ids)).toEqual({ min: 'number.car_minimum', max: 'number.car_maximum' });
  expect(pickStubEntities(hass, ids.slice(0, 3))).toEqual({ min: 'number.low', max: 'number.high' });
  expect(pickStubEntities(hass, ['number.current'])).toBeNull();
});
