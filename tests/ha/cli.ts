/** npm run ha -- up|demo|dev|down|status */
import { down, HA_URL, runningImage, up } from './container.ts';
import { openDemo, runDev } from './dev.ts';

async function main(command: string | undefined): Promise<void> {
  switch (command) {
    case 'up': {
      const { started } = await up();
      console.log(`${started ? 'Started' : 'Already running'}: ${HA_URL}`);
      break;
    }
    case 'demo':
      console.log(`Demo: ${await openDemo()}`);
      break;
    case 'dev':
      await runDev();
      break;
    case 'down':
      await down();
      console.log('Removed.');
      break;
    case 'status':
      console.log((await runningImage()) ?? 'not running');
      break;
    default:
      console.error('Usage: npm run ha -- up|demo|dev|down|status');
      process.exitCode = 2;
  }
}

await main(process.argv[2]).catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
