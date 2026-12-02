/**
 * Transporte de mensagens entre jogadores. O jogo só conhece esta
 * interface; trocar de servidor é trocar o transporte.
 *  - BroadcastTransport: abas do mesmo navegador (teste local, sem servidor)
 *  - WebSocketTransport: servidor próprio (server/relay.mjs)
 *  - SupabaseTransport: Supabase Realtime (ex.: projeto publicado no Lovable)
 */
export interface NetMessage { t: string; from: string; to?: string; [k: string]: unknown }

export interface Transport {
  readonly kind: string;
  connect(room: string): Promise<void>;
  send(msg: NetMessage): void;
  onMessage(fn: (msg: NetMessage) => void): void;
  close(): void;
}

export class BroadcastTransport implements Transport {
  readonly kind = 'mesmo navegador';
  private ch: BroadcastChannel | null = null;
  private fn: (m: NetMessage) => void = () => {};
  async connect(room: string) {
    this.ch = new BroadcastChannel(`deriva-${room}`);
    this.ch.onmessage = (e) => this.fn(e.data as NetMessage);
  }
  send(msg: NetMessage) { this.ch?.postMessage(msg); }
  onMessage(fn: (m: NetMessage) => void) { this.fn = fn; }
  close() { this.ch?.close(); }
}

export class WebSocketTransport implements Transport {
  readonly kind = 'servidor';
  private ws: WebSocket | null = null;
  private fn: (m: NetMessage) => void = () => {};
  private queue: string[] = [];
  constructor(private url: string) {}
  connect(room: string) {
    return new Promise<void>((resolve, reject) => {
      const sep = this.url.includes('?') ? '&' : '?';
      this.ws = new WebSocket(`${this.url}${sep}room=${encodeURIComponent(room)}`);
      this.ws.onopen = () => { this.queue.forEach((q) => this.ws!.send(q)); this.queue = []; resolve(); };
      this.ws.onerror = () => reject(new Error('Não foi possível conectar ao servidor'));
      this.ws.onmessage = (e) => { try { this.fn(JSON.parse(String(e.data))); } catch { /* ignora */ } };
    });
  }
  send(msg: NetMessage) {
    const s = JSON.stringify(msg);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(s); else this.queue.push(s);
  }
  onMessage(fn: (m: NetMessage) => void) { this.fn = fn; }
  close() { this.ws?.close(); }
}

/** Formato mínimo do cliente Supabase (supabase-js v2) usado aqui. */
export interface SupabaseLike {
  channel(name: string, opts?: unknown): SupabaseChannelLike;
}
interface SupabaseChannelLike {
  on(type: 'broadcast', filter: { event: string }, cb: (p: { payload: unknown }) => void): SupabaseChannelLike;
  subscribe(cb?: (status: string) => void): unknown;
  send(m: { type: 'broadcast'; event: string; payload: unknown }): unknown;
  unsubscribe(): unknown;
}

export class SupabaseTransport implements Transport {
  readonly kind = 'Supabase';
  private ch: SupabaseChannelLike | null = null;
  private fn: (m: NetMessage) => void = () => {};
  constructor(private client: SupabaseLike) {}
  connect(room: string) {
    return new Promise<void>((resolve) => {
      this.ch = this.client.channel(`deriva-${room}`, { config: { broadcast: { self: false } } });
      this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.fn(payload as NetMessage));
      this.ch.subscribe((status) => { if (status === 'SUBSCRIBED') resolve(); });
    });
  }
  send(msg: NetMessage) { void this.ch?.send({ type: 'broadcast', event: 'm', payload: msg }); }
  onMessage(fn: (m: NetMessage) => void) { this.fn = fn; }
  close() { void this.ch?.unsubscribe(); }
}

/**
 * Escolhe o transporte: cliente Supabase em `window.DERIVA_SUPABASE`
 * (Lovable), URL de servidor WebSocket, ou abas do mesmo navegador.
 */
export function createTransport(serverUrl: string): Transport {
  const sb = (window as unknown as { DERIVA_SUPABASE?: SupabaseLike }).DERIVA_SUPABASE;
  if (sb) return new SupabaseTransport(sb);
  if (serverUrl.trim()) return new WebSocketTransport(serverUrl.trim());
  return new BroadcastTransport();
}
