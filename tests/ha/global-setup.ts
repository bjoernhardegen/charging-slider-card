import { down, up } from './container.ts';

/** Räumt nur ab, was dieser Lauf selbst gestartet hat; `npm run ha -- up` bleibt also stehen. */
export default async function globalSetup(): Promise<(() => void) | void> {
  const { started } = await up();
  if (started) return down;
}
