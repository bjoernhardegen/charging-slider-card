/** Reihenfolge und Raster ohne Browser. */
import { expect, test } from '@playwright/test';
import { moveHandle } from '../src/ordering.ts';

const percent = { entityMin: 0, entityMax: 100, step: 5 };
const three = [percent, percent, percent];
const free = [false, false, false];

test('schiebt Nachbarn in beide Richtungen', () => {
  expect(moveHandle(three, [20, 70, 90], free, 0, 80, 5)).toEqual([80, 85, 90]);
  expect(moveHandle(three, [20, 70, 90], free, 2, 10, 5)).toEqual([0, 5, 10]);
});

test('hält an, wenn die Nachbarn am Anschlag sind', () => {
  expect(moveHandle(three, [20, 70, 90], free, 0, 100, 5)).toEqual([90, 95, 100]);
  expect(moveHandle(three, [20, 70, 90], free, 2, 0, 5)).toEqual([0, 5, 10]);
});

test('gesperrte Handles wirken als Wand', () => {
  const locked = [false, true, false];
  expect(moveHandle(three, [20, 70, 90], locked, 0, 85, 5)).toEqual([65, 70, 90]);
  expect(moveHandle(three, [20, 70, 90], locked, 2, 10, 5)).toEqual([20, 70, 75]);
});

test('unbekannte Werte werden übergangen', () => {
  expect(moveHandle(three, [20, NaN, 90], [false, true, false], 0, 95, 5)).toEqual([95, NaN, 100]);
});

test('Raster beginnt beim Minimum, das Maximum bleibt erreichbar', () => {
  const grid = { entityMin: 1, entityMax: 100, step: 5 };
  expect(moveHandle([grid], [1], [false], 0, 50, 5)).toEqual([51]);
  expect(moveHandle([grid], [1], [false], 0, 100, 5)).toEqual([100]);
  const fine = { entityMin: 0, entityMax: 1, step: 0.1 };
  expect(moveHandle([fine], [0], [false], 0, 0.31, 0.1)).toEqual([0.3]);
});

test('Zufallsfälle: geordnet, im Raster, Gesperrtes unverändert', () => {
  // Verstöße sammeln statt je Fall expect(): das ist bei dieser Fallzahl um Größenordnungen schneller
  const violations: string[] = [];
  let checked = 0;
  let seed = 42;
  const random = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 20_000; run++) {
    const handles = three.map(() => {
      const entityMin = random(10);
      const step = [0.5, 1, 2.5, 5][random(4)];
      return { entityMin, entityMax: entityMin + step * (20 + random(40)), step };
    });
    const gap = Math.min(...handles.map((h) => h.step));
    const locked = handles.map(() => random(4) === 0);
    const values = handles.map((h) => h.entityMin + h.step * random(20));
    if (values[1] - values[0] < gap || values[2] - values[1] < gap) continue;
    const idx = random(3);
    if (locked[idx]) continue;

    const result = moveHandle(handles, values, locked, idx, random(150) - 10, gap);

    checked++;
    const valid =
      result[1] - result[0] >= gap - 1e-6 &&
      result[2] - result[1] >= gap - 1e-6 &&
      result.every((value, i) => {
        const steps = (value - handles[i].entityMin) / handles[i].step;
        return (
          Math.abs(steps - Math.round(steps)) < 1e-6 &&
          value >= handles[i].entityMin &&
          value <= handles[i].entityMax &&
          (!locked[i] || value === values[i])
        );
      });
    if (!valid) violations.push(JSON.stringify({ handles, values, locked, idx, result }));
  }
  expect(violations.slice(0, 5)).toEqual([]);
  expect(checked).toBeGreaterThan(1000);
});
