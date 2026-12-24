import { spawn } from 'node:child_process';
import { existsSync, statSync, watchFile } from 'node:fs';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { HaClient } from './client.ts';
import { CARD_FILE, HA_URL, readTokens, ROOT, up, updateResource } from './container.ts';
import { createDemo } from './demo.ts';

const PORT = Number(process.env.DEV_PORT ?? 18124);

const WAITING_PAGE = `<!doctype html><meta charset="utf-8"><title>Starting Home Assistant</title>
<style>body{font:16px system-ui;display:grid;place-content:center;height:90vh;text-align:center;color-scheme:light dark}</style>
<p>Starting Home Assistant …<br><small id="status"></small></p>
<script>
setInterval(async () => {
  try {
    const { url, status } = await (await fetch('/status')).json();
    document.getElementById('status').textContent = status;
    if (url) location.replace(url);
  } catch {}
}, 700);
</script>`;

/** Starts the instance with the demo dashboard and the current build. */
export async function openDemo(): Promise<string> {
  await up();
  const client = await HaClient.connect(readTokens());
  try {
    await updateResource(client);
    return HA_URL + (await createDemo(client));
  } finally {
    client.close();
  }
}

/**
 * Demo for development: rebuilds on changes and keeps running. The page on PORT is
 * available at once and leads to the demo as soon as Home Assistant is ready.
 */
export async function runDev(): Promise<void> {
  let url: string | null = null;
  let status = 'Building the card';

  const server = createServer((req, res) => {
    if (req.url === '/status') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ url, status }));
    } else if (url) {
      res.writeHead(302, { location: url, 'cache-control': 'no-store' }).end();
    } else {
      res.setHeader('content-type', 'text/html');
      res.end(WAITING_PAGE);
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) =>
      reject(err.code === 'EADDRINUSE' ? new Error(`Already running: http://127.0.0.1:${PORT}`) : err)
    );
    server.listen(PORT, '127.0.0.1', resolve);
  });
  console.log(`Open http://127.0.0.1:${PORT}`);

  const startedAt = Date.now();
  const rollup = spawn(process.execPath, ['node_modules/rollup/dist/bin/rollup', '-c', '--watch'], {
    cwd: ROOT,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  rollup.once('exit', (code) => process.exit(code ?? 1));
  process.once('exit', () => rollup.kill());
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => process.exit(0));

  while (!existsSync(CARD_FILE) || statSync(CARD_FILE).mtimeMs < startedAt) await sleep(200);
  status = 'Starting the container, this takes about half a minute';
  url = await openDemo();
  console.log(`Demo ready: ${url}\nReload the page after a change. Remove the instance: npm run ha -- down`);

  watchFile(CARD_FILE, { interval: 500 }, () => {
    openDemo().then(
      () => console.log('New build is live, reload the page.'),
      (err: Error) => console.error(err.message)
    );
  });
}
