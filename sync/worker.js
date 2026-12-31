/* Toothpaws "brush together" relay: a Cloudflare Worker with one Durable Object per join code.
   It passes messages between the main phone and the phones that joined it. It keeps
   nothing but the room's random host key, logs nothing, and forgets the room a couple of
   minutes after everyone leaves. */
import { DurableObject } from 'cloudflare:workers';
import core from '../together-core.js';

const SITES = ['https://eight1fivedesign.com', 'https://www.eight1fivedesign.com'];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const ROOM_MINUTES = 30;
// An emptied room stays its main phone's, longer than the other phones keep looking for it.
const GRACE_MINUTES = 2;
// A joined phone says hello every two seconds, so one quiet this long has gone.
const SILENT_MS = 10000;
// Messages each socket may send: a steady rate per second, with room for a burst.
const BUDGET = { host: { rate: 8, burst: 40 }, guest: { rate: 2, burst: 10 } };
const STRIKES = 100;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowed = SITES.includes(origin) || LOCAL.test(origin);
    if (url.pathname.endsWith('/health')) {
      return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store', ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}) } });
    }
    const code = url.pathname.match(/\/room\/([a-l]{4})$/)?.[1];
    if (!code || request.headers.get('Upgrade') !== 'websocket') return new Response('Not found', { status: 404 });
    if (!allowed) return new Response('Forbidden', { status: 403 });
    // Slows anyone guessing codes. The address is only used for this count and is not stored.
    if (env.JOIN_LIMIT && !(await env.JOIN_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })).success) {
      return new Response('Slow down', { status: 429 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  }
};

export class Room extends DurableObject {
  sockets(role) {
    return this.ctx.getWebSockets(role).filter(ws => ws.readyState === 1 && !ws.deserializeAttachment()?.gone);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get('role') === 'host' ? 'host' : 'guest';
    const { 0: client, 1: server } = new WebSocketPair();
    // Refusals are sent as close codes, because a browser can't read a failed upgrade.
    const refuse = (code, reason) => {
      server.accept();
      server.close(code, reason);
      return new Response(null, { status: 101, webSocket: client });
    };

    let id = 0;
    if (role === 'host') {
      const key = url.searchParams.get('key') || '';
      if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) return refuse(4000, 'bad key');
      const owner = await this.ctx.storage.get('key');
      if (owner && owner !== key) return refuse(4001, 'taken');
      for (const old of this.ctx.getWebSockets('host')) this.close(old, 4002, 'replaced');
      await this.ctx.storage.put('key', key);
      await this.ctx.storage.setAlarm(Date.now() + ROOM_MINUTES * 60000);
    } else {
      if (!this.sockets('host').length) return refuse(4004, 'no room');
      this.dropSilent();
      const taken = new Set(this.sockets('guest').map(ws => ws.deserializeAttachment().id));
      id = Array.from({ length: core.MAX_FRIENDS }, (_, i) => i + 1).find(n => !taken.has(n));
      if (!id) return refuse(4003, 'full');
    }

    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, id, seen: Date.now() });
    // A new phone needs the current timer straight away.
    if (role === 'guest') this.tell('host', { t: 'joined', from: id });
    return new Response(null, { status: 101, webSocket: client });
  }

  // A phone that lost its connection without closing it mustn't keep a friend's place.
  dropSilent() {
    for (const ws of this.sockets('guest')) {
      const state = ws.deserializeAttachment();
      if (Date.now() - state.seen <= SILENT_MS) continue;
      ws.serializeAttachment({ ...state, gone: true });
      this.close(ws, 4006, 'silent');
      this.tell('host', { t: 'left', from: state.id });
    }
  }

  // Charges one message to this socket's budget; false means drop it.
  afford(ws) {
    const state = ws.deserializeAttachment();
    const { rate, burst } = BUDGET[state.role];
    const now = Date.now();
    let tokens = Math.min(burst, (state.tokens ?? burst) + (now - state.seen) / 1000 * rate);
    const ok = tokens >= 1;
    const strikes = (state.strikes || 0) + (ok ? 0 : 1);
    ws.serializeAttachment({ ...state, seen: now, tokens: ok ? tokens - 1 : tokens, strikes });
    if (strikes > STRIKES) this.close(ws, 1008, 'too many messages');
    return ok;
  }

  tell(role, message) {
    const text = JSON.stringify(message);
    for (const ws of this.sockets(role)) {
      try { ws.send(text); } catch {}
    }
  }

  close(ws, code, reason) {
    try { ws.close(code, reason); } catch {}
  }

  webSocketMessage(ws, data) {
    if (ws.readyState !== 1) return;
    if (typeof data !== 'string' || data.length > 4096) return this.close(ws, 1009, 'too big');
    if (!this.afford(ws)) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    const { role, id } = ws.deserializeAttachment();
    if (role === 'host') {
      const state = core.cleanState(message);
      if (state) this.tell('guest', state);
    } else {
      const clean = core.cleanGuest(message);
      if (clean) this.tell('host', { ...clean, from: id });
    }
  }

  async webSocketClose(ws, code) {
    const { role, id, gone } = ws.deserializeAttachment();
    this.close(ws, 1000, 'bye');
    // 4002 means the same main phone reconnected, so the others stay with it.
    if (role === 'guest') { if (!gone) this.tell('host', { t: 'left', from: id }); }
    else if (code !== 4002 && !this.sockets('host').filter(other => other !== ws).length) this.tell('guest', { t: 'host-left' });
    if (!this.ctx.getWebSockets().some(other => other !== ws && other.readyState === 1)) {
      await this.ctx.storage.setAlarm(Date.now() + GRACE_MINUTES * 60000);
    }
  }

  webSocketError(ws) {
    return this.webSocketClose(ws, 1011);
  }

  async forget() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // Rooms never outlive one brushing session by much.
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) this.close(ws, 4005, 'expired');
    await this.forget();
  }
}
