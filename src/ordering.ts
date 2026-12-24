import type { HandleDef } from './types.js';

type Grid = Pick<HandleDef, 'entityMin' | 'entityMax' | 'step'>;

const EPSILON = 1e-9;

function decimalsOf(n: number): number {
  return String(n).split('.')[1]?.length ?? 0;
}

/** Decimals needed to represent every value of the entity's step grid. */
export function gridDecimals(grid: Grid): number {
  return Math.max(decimalsOf(grid.step), decimalsOf(grid.entityMin));
}

function gridValue(grid: Grid, steps: number): number {
  const value = Number((grid.entityMin + steps * grid.step).toFixed(gridDecimals(grid)));
  // The maximum is always reachable, even if it is not a multiple of step
  return Math.min(value, grid.entityMax);
}

/** Largest valid value <= value, or -Infinity if there is none. */
function floorToGrid(grid: Grid, value: number): number {
  if (value < grid.entityMin - EPSILON) return -Infinity;
  if (value >= grid.entityMax) return grid.entityMax;
  return gridValue(grid, Math.floor((value - grid.entityMin) / grid.step + EPSILON));
}

/** Smallest valid value >= value, or Infinity if there is none. */
function ceilToGrid(grid: Grid, value: number): number {
  if (value > grid.entityMax + EPSILON) return Infinity;
  if (value <= grid.entityMin) return grid.entityMin;
  return gridValue(grid, Math.ceil((value - grid.entityMin) / grid.step - EPSILON));
}

function nearestOnGrid(grid: Grid, value: number): number {
  const clamped = Math.max(grid.entityMin, Math.min(grid.entityMax, value));
  const below = floorToGrid(grid, clamped);
  const above = ceilToGrid(grid, clamped);
  return clamped - below < above - clamped ? below : above;
}

/**
 * Moves one handle and returns the new values of all handles.
 *
 * Neighbours are pushed along so that values stay ordered with at least `gap`
 * between them. Locked handles never move: they act as a wall, as do the entity
 * limits. Handles without a known value (NaN) are ignored.
 */
export function moveHandle(
  handles: Grid[],
  values: number[],
  locked: boolean[],
  movedIdx: number,
  target: number,
  gap: number
): number[] {
  // Neighbours per side, nearest first, up to and including the first locked one
  const neighbours = (direction: -1 | 1): number[] => {
    const found: number[] = [];
    for (let i = movedIdx + direction; i >= 0 && i < values.length; i += direction) {
      if (!Number.isFinite(values[i])) continue;
      found.push(i);
      if (locked[i]) break;
    }
    return found;
  };
  const left = neighbours(-1);
  const right = neighbours(1);
  const moved = handles[movedIdx];

  // How far the moved handle can go once all neighbours are pushed to their limit
  let bound = -Infinity;
  for (const i of [...left].reverse()) bound = locked[i] ? values[i] : ceilToGrid(handles[i], bound + gap);
  const lowest = ceilToGrid(moved, bound + gap);
  bound = Infinity;
  for (const i of [...right].reverse()) bound = locked[i] ? values[i] : floorToGrid(handles[i], bound - gap);
  const highest = floorToGrid(moved, bound - gap);
  if (lowest > highest) return values;

  const result = [...values];
  result[movedIdx] = Math.max(lowest, Math.min(highest, nearestOnGrid(moved, target)));

  let limit = result[movedIdx] - gap;
  for (const i of left) {
    if (locked[i]) break;
    if (result[i] > limit + EPSILON) result[i] = floorToGrid(handles[i], limit);
    limit = result[i] - gap;
  }
  limit = result[movedIdx] + gap;
  for (const i of right) {
    if (locked[i]) break;
    if (result[i] < limit - EPSILON) result[i] = ceilToGrid(handles[i], limit);
    limit = result[i] + gap;
  }
  return result;
}
