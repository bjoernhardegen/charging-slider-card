/**
 * Steuert die Home-Assistant-Wegwerfinstanz für die Tests.
 *
 *   npm run ha -- up|demo|down|status
 *
 * Andere HA-Fassung prüfen: HA_VERSION=2027.1.0 npm test
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { HaClient, type HaTokens } from './client.ts';
import { createDemo } from './demo.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOKEN_FILE = join(ROOT, 'tests', '.auth', 'ha.json');
const IMAGE = `ghcr.io/home-assistant/home-assistant:${process.env.HA_VERSION ?? '2026.12.3'}`;
const CONTAINER = 'csc-ha-test';
const PORT = process.env.HA_PORT ?? '18123';

export const HA_URL = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = `${HA_URL}/`;

function docker(...args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function assertDocker(): void {
  try {
    docker('version', '--format', '{{.Server.Version}}');
  } catch {
    throw new Error('Docker ist nicht erreichbar. Bitte Docker Desktop starten und erneut versuchen.');
  }
}

/** Image des laufenden Test-Containers, sonst null. */
function runningImage(): string | null {
  return docker('ps', '--filter', `name=^${CONTAINER}$`, '--format', '{{.Image}}') || null;
}

export function readTokens(): HaTokens {
  return JSON.parse(readFileSync(TOKEN_FILE, 'utf8')) as HaTokens;
}

async function requestTokens(params: Record<string, string>): Promise<HaTokens> {
  const res = await fetch(`${HA_URL}/auth/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...params, client_id: CLIENT_ID }),
  });
  if (!res.ok) throw new Error(`Token-Anfrage: HTTP ${res.status}`);
  const token = (await res.json()) as HaTokens;
  const tokens: HaTokens = {
    ...token,
    // Beim Erneuern liefert HA kein neues Refresh-Token mit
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
  throw new Error(`Zeitüberschreitung: ${what}. Details: docker logs ${CONTAINER}`);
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

  // Nur für die lokale Wegwerfinstanz, die ausschließlich an 127.0.0.1 lauscht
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

/** Startet die Instanz oder verwendet die laufende weiter. */
export async function up(): Promise<{ started: boolean }> {
  assertDocker();

  if (runningImage() === IMAGE && existsSync(TOKEN_FILE)) {
    try {
      await requestTokens({ grant_type: 'refresh_token', refresh_token: readTokens().refresh_token });
      return { started: false };
    } catch {
      // Tokens passen nicht zur Instanz: unten neu aufsetzen
    }
  }

  down();
  console.log(`Starte ${IMAGE} …`);
  mkdirSync(join(ROOT, 'dist'), { recursive: true });
  execFileSync(
    'docker',
    [
      'run', '-d', '--rm',
      '--name', CONTAINER,
      '-p', `127.0.0.1:${PORT}:8123`,
      '-e', 'TZ=Europe/Berlin',
      '-v', `${join(ROOT, 'tests', 'ha', 'configuration.yaml')}:/config/configuration.yaml:ro`,
      '-v', `${join(ROOT, 'dist')}:/config/www:ro`,
      IMAGE,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] }
  );

  await waitUntil('Home Assistant antwortet nicht', async () => (await fetch(`${HA_URL}/api/onboarding`)).ok);
  const client = await HaClient.connect(await onboard());
  try {
    await waitUntil(
      'Home Assistant ist nicht fertig gestartet',
      async () => (await client.send<{ state: string }>('get_config')).state === 'RUNNING'
    );
    await client.send('lovelace/resources/create', {
      res_type: 'module',
      url: '/local/charging-slider-card.js',
    });
  } finally {
    client.close();
  }
  return { started: true };
}

export function down(): void {
  if (docker('ps', '-aq', '--filter', `name=^${CONTAINER}$`)) docker('rm', '-f', CONTAINER);
}

async function main(command: string | undefined): Promise<void> {
  switch (command) {
    case 'up': {
      const { started } = await up();
      console.log(`${started ? 'Gestartet' : 'Läuft bereits'}: ${HA_URL} (Benutzer test / Passwort test-only)`);
      break;
    }
    case 'demo': {
      await up();
      const client = await HaClient.connect(readTokens());
      const path = await createDemo(client).finally(() => client.close());
      console.log(`Demo: ${HA_URL}${path} (Benutzer test / Passwort test-only)`);
      break;
    }
    case 'down':
      assertDocker();
      down();
      console.log('Entfernt.');
      break;
    case 'status':
      assertDocker();
      console.log(runningImage() ?? 'läuft nicht');
      break;
    default:
      console.error('Aufruf: npm run ha -- up|demo|down|status');
      process.exitCode = 2;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv[2]).catch((err: Error) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
