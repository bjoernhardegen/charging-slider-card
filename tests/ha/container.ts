/**
 * Controls the disposable Home Assistant instance used by the tests (see cli.ts).
 *
 * Test another HA version: HA_VERSION=2027.1.0 npm test
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readLatestRelease } from '../../scripts/release-notes.ts';
import { HaClient, type HaTokens } from './client.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CARD_FILE = join(ROOT, 'dist', 'charging-slider-card.js');
const TOKEN_FILE = join(ROOT, 'tests', '.auth', 'ha.json');
const IMAGE = `ghcr.io/home-assistant/home-assistant:${process.env.HA_VERSION || '2026.12.3'}`;
const CONTAINER = 'csc-ha-test';
const PORT = process.env.HA_PORT ?? '18123';

export const HA_URL = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = `${HA_URL}/`;

async function docker(...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)('docker', args);
  return stdout.trim();
}

async function isDockerRunning(): Promise<boolean> {
  return docker('version', '--format', '{{.Server.Version}}').then(() => true, () => false);
}

async function ensureDocker(): Promise<void> {
  if (await isDockerRunning()) return;
  console.log('Starting Docker Desktop …');
  await docker('desktop', 'start').catch(() => {}); // not available on Linux servers
  if (!(await isDockerRunning())) throw new Error('Docker is not reachable. Start Docker and try again.');
}

/** Image of the running test container, or null. */
export async function runningImage(): Promise<string | null> {
  if (!(await isDockerRunning())) return null;
  return (await docker('ps', '--filter', `name=^${CONTAINER}$`, '--format', '{{.Image}}')) || null;
}

export function readTokens(): HaTokens {
  return JSON.parse(readFileSync(TOKEN_FILE, 'utf8')) as HaTokens;
}

async function requestTokens(params: Record<string, string>): Promise<HaTokens> {
  const res = await fetch(`${HA_URL}/auth/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...params, client_id: CLIENT_ID }),
  });
  if (!res.ok) throw new Error(`Token request: HTTP ${res.status}`);
  const token = (await res.json()) as HaTokens;
  const tokens: HaTokens = {
    ...token,
    // HA does not return a new refresh token when refreshing
    refresh_token: token.refresh_token ?? params.refresh_token,
    hassUrl: HA_URL,
    clientId: CLIENT_ID,
    expires: Date.now() + token.expires_in * 1000,
  };
  mkdirSync(dirname(TOKEN_FILE), { recursive: true });
  writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
  return tokens;
}

async function waitUntil(what: string, check: () => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await sleep(500);
  }
  throw new Error(`Timeout: ${what}. Details: docker logs ${CONTAINER}`);
}

async function onboard(): Promise<HaTokens> {
  const post = async (path: string, body: unknown, token?: string): Promise<Record<string, string>> => {
    const res = await fetch(HA_URL + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return (await res.json()) as Record<string, string>;
  };

  // Only for the disposable local instance, which listens on 127.0.0.1 only
  const user = await post('/api/onboarding/users', {
    client_id: CLIENT_ID,
    name: 'Test',
    username: 'test',
    password: 'test-only',
    language: 'de',
  });
  const tokens = await requestTokens({ grant_type: 'authorization_code', code: user.auth_code });
  await post('/api/onboarding/core_config', {}, tokens.access_token);
  await post('/api/onboarding/analytics', {}, tokens.access_token);
  await post('/api/onboarding/integration', { client_id: CLIENT_ID, redirect_uri: CLIENT_ID }, tokens.access_token);
  return tokens;
}

/**
 * Points the dashboard resource to the current build. HA lets browsers cache
 * /local for 31 days, so without a new URL they would keep running an old card.
 */
export async function updateResource(client: HaClient): Promise<void> {
  const hash = createHash('sha256').update(readFileSync(CARD_FILE)).digest('hex');
  const url = `/local/charging-slider-card.js?v=${hash.slice(0, 8)}`;
  const resources = await client.send<Array<{ id: string; url: string }>>('lovelace/resources');
  const existing = resources.find((r) => r.url.startsWith('/local/charging-slider-card.js'));
  if (!existing) await client.send('lovelace/resources/create', { res_type: 'module', url });
  else if (existing.url !== url) await client.send('lovelace/resources/update', { resource_id: existing.id, url });
}

/** Starts the instance or reuses the running one. */
export async function up(): Promise<{ started: boolean }> {
  if (!existsSync(CARD_FILE)) throw new Error('The card has not been built yet. Run: npm run build');
  // Read by the release_preview integration when the instance starts
  writeFileSync(join(ROOT, 'dist', 'release.json'), JSON.stringify(readLatestRelease()));
  await ensureDocker();

  if ((await runningImage()) === IMAGE && existsSync(TOKEN_FILE)) {
    try {
      await requestTokens({ grant_type: 'refresh_token', refresh_token: readTokens().refresh_token });
      return { started: false };
    } catch {
      // Tokens do not match the instance: set it up again below
    }
  }

  await down();
  console.log(`Starting ${IMAGE} …`);
  await docker(
    'run', '-d', '--rm',
    '--name', CONTAINER,
    '-p', `127.0.0.1:${PORT}:8123`,
    '-e', 'TZ=Europe/Berlin',
    '-v', `${join(ROOT, 'tests', 'ha', 'configuration.yaml')}:/config/configuration.yaml:ro`,
    '-v', `${join(ROOT, 'tests', 'ha', 'custom_components')}:/config/custom_components:ro`,
    '-v', `${join(ROOT, 'dist')}:/config/www:ro`,
    IMAGE
  );

  await waitUntil('Home Assistant does not respond', async () => (await fetch(`${HA_URL}/api/onboarding`)).ok);
  const client = await HaClient.connect(await onboard());
  try {
    await waitUntil(
      'Home Assistant did not finish starting',
      async () => (await client.send<{ state: string }>('get_config')).state === 'RUNNING'
    );
    await updateResource(client);
  } finally {
    client.close();
  }
  return { started: true };
}

export async function down(): Promise<void> {
  if (!(await isDockerRunning())) return;
  if (await docker('ps', '-aq', '--filter', `name=^${CONTAINER}$`)) await docker('rm', '-f', CONTAINER);
}
