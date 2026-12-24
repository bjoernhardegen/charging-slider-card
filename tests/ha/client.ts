/** Minimal client for the REST and WebSocket API of the test instance. */

export interface HaTokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  hassUrl: string;
  clientId: string;
  expires: number;
}

interface WsReply {
  id: number;
  success: boolean;
  result: unknown;
  error?: { code: string; message: string };
}

export class HaClient {
  readonly tokens: HaTokens;
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, (reply: WsReply) => void>();

  private constructor(tokens: HaTokens, ws: WebSocket) {
    this.tokens = tokens;
    this.ws = ws;
  }

  static connect(tokens: HaTokens): Promise<HaClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(tokens.hassUrl.replace(/^http/, 'ws') + '/api/websocket');
      const client = new HaClient(tokens, ws);
      ws.onerror = () => reject(new Error('WebSocket connection to Home Assistant failed'));
      ws.onmessage = (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'auth_required') {
          ws.send(JSON.stringify({ type: 'auth', access_token: tokens.access_token }));
        } else if (msg.type === 'auth_ok') {
          resolve(client);
        } else if (msg.type === 'auth_invalid') {
          reject(new Error(`Home Assistant rejected the token: ${msg.message}`));
        } else if (msg.type === 'result') {
          client.pending.get(msg.id)?.(msg);
          client.pending.delete(msg.id);
        }
      };
    });
  }

  close(): void {
    this.ws.close();
  }

  /** Sends a WebSocket command; throws on errors. */
  async send<T = unknown>(type: string, data: Record<string, unknown> = {}): Promise<T> {
    const id = this.nextId++;
    const reply = await new Promise<WsReply>((resolve) => {
      this.pending.set(id, resolve);
      this.ws.send(JSON.stringify({ id, type, ...data }));
    });
    if (!reply.success) throw new Error(`${type}: ${reply.error?.code} ${reply.error?.message}`);
    return reply.result as T;
  }

  private rest(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(this.tokens.hassUrl + path, {
      method,
      headers: {
        authorization: `Bearer ${this.tokens.access_token}`,
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async state(entityId: string): Promise<string> {
    const res = await this.rest('GET', `/api/states/${entityId}`);
    if (!res.ok) throw new Error(`State of ${entityId}: HTTP ${res.status}`);
    return ((await res.json()) as { state: string }).state;
  }

  async numericState(entityId: string): Promise<number> {
    return parseFloat(await this.state(entityId));
  }

  /** Writes directly to the state machine, even for entities that do not exist. */
  async forceState(entityId: string, state: string, attributes: Record<string, unknown> = {}): Promise<void> {
    const res = await this.rest('POST', `/api/states/${entityId}`, { state, attributes });
    if (!res.ok) throw new Error(`Setting state of ${entityId}: HTTP ${res.status}`);
  }

  async removeState(entityId: string): Promise<void> {
    await this.rest('DELETE', `/api/states/${entityId}`);
  }

  async callService(domain: string, service: string, data: Record<string, unknown>): Promise<void> {
    await this.send('call_service', { domain, service, service_data: data });
  }
}
