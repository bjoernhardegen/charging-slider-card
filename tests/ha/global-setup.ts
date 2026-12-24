import { down, up } from './container.ts';

/** Only removes what this run started itself, so `npm run ha -- up` keeps running. */
export default async function globalSetup(): Promise<(() => Promise<void>) | void> {
  const { started } = await up();
  if (started) return down;
}
