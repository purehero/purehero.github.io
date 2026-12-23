import {Wire} from './wire.mjs';
import {Tabs} from './tabs.mjs';

const transport = () => import('../stack-battle/vendor/transport.mjs?v=20261219-2');
const peerID = /^(?:12D3KooW|Qm|16Uiu2HAm)[a-zA-Z0-9]{35,60}$/;
const limit = (signal, ms) => AbortSignal.any([signal, AbortSignal.timeout(ms)]);

async function directory(key, signal) {
  const response = await fetch('https://delegated-ipfs.dev/routing/v1/providers/' + key, {
    headers: {Accept: 'application/x-ndjson'}, credentials: 'omit', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal
  });
  if (!response.ok) throw new Error('Directory offline');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let text = '';
  try {
    while (text.length < 524288) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value, {stream: true});
    }
  } finally { await reader.cancel(); }
  return text.split('\n').slice(0, 128).flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

export function routes(record, multiaddr) {
  const result = [];
  const seen = new Set();
  if (!record || !peerID.test(record.ID) || !Array.isArray(record.Addrs)) return result;
  for (const a of record.Addrs.slice(0, 24)) {
    if (typeof a !== 'string' || a.length > 768 || !/^\/(ip[46]|dns[46]?)\//.test(a)) continue;
    if (!((globalThis.WebTransport && a.includes('/webtransport/')) ||
         (globalThis.RTCPeerConnection && a.includes('/webrtc-direct/')) ||
         /\/(tls\/ws|wss)(\/|$)/.test(a))) continue;
    try {
      const tail = '/p2p/' + record.ID;
      const addr = multiaddr(a.endsWith(tail) ? a : a + tail);
      const path = addr.toString();
      if (!path.endsWith(tail) || seen.has(path)) continue;
      seen.add(path);
      result.push(addr);
    } catch { /* Unsupported address. */ }
  }
  return result;
}

// Each visit has its own ephemeral identity. No libp2p module is fetched and
// no third-party requests run until the player explicitly enters online mode.
export class Peers {
  constructor(key, {changed, searching, probe, handlers = {}, provider = transport}) {
    Object.assign(this, {key, changed, searching, probe, provider});
    this.handlers = new Map(Object.entries(handlers).map(([protocol, handler]) => [
      protocol, async (id, wire) => {
        try { if (!this.closed) await handler(id, wire); }
        catch { wire.abort(); }
        finally { await wire.close(); }
      }
    ]));
    this.rooms = new Map();
    this.records = new Map();
    this.pending = new Map();
    this.probing = new Set();
    this.known = new Map();
    this.local = new Map();
    this.controller = new AbortController();
    this.signal = this.controller.signal;
    this.listing = this.handlers.size ? 'publishing' : '';
    this.connecting = true;
    this.closed = false;
    this.nextLookup = Date.now() + (this.handlers.size ? 8000 : 0);
  }
  get id() { return this.node?.peerId.toString(); }
  myID(remote) { return remote?.startsWith('tab-') ? this.tabs?.id : this.id; }
  async start() {
    try {
      if (!globalThis.isSecureContext || !crypto.subtle) throw new Error('HTTPS required');
      const api = this.api = await this.provider();
      if (this.closed) return;
      const node = this.node = await api.createPeer(Boolean(this.handlers.size));
      if (this.closed) return node.stop();
      for (const [protocol, run] of this.handlers) {
        await node.handle(protocol, (stream, conn) => {
          this.protect(conn);
          return run(conn.remotePeer.toString(), new Wire(stream));
        }, {runOnLimitedConnection: true, maxInboundStreams: 6});
      }
      if (this.closed) return;
      this.startTabs();
      this.connecting = false;
      this.changed();
      if (this.handlers.size) this.announce();
      this.scan();
      this.timer = setInterval(() => {
        if (this.searching() && !this.closed) {
          for (const [id, room] of this.rooms) if (room.expires <= Date.now()) this.remove(id);
          this.poll();
        }
      }, 1000);
    } catch {
      if (!this.closed) {
        this.error = true;
        this.connecting = false;
        this.changed();
      }
    }
  }
  startTabs() {
    if (!globalThis.BroadcastChannel) return;
    try {
      this.tabs = new Tabs(this.key, this.handlers, (id, peer) => {
        // A sibling tab also appears in the public directory. Only offer
        // the shorter, same-browser route when both are available.
        if (peerID.test(peer) && this.local.size < 128) {
          this.local.set(id, peer);
          this.remove(peer);
        }
        this.found(id, []);
      }, id => {
        this.local.delete(id);
        this.remove(id);
      }, this.id);
    } catch { /* Private browsing may disable same-origin messaging. */ }
  }
  remove(id) {
    this.records.delete(id);
    if (this.rooms.delete(id)) this.changed();
  }
  async announce() {
    let ok = false;
    try { ok = await this.api.advertise(this.node, this.key, limit(this.signal, 60000)); }
    catch { /* Retry a failed reservation while the lobby remains open. */ }
    if (this.closed) return;
    this.listing = ok ? 'listed' : 'unlisted';
    this.changed();
    this.renew = setTimeout(() => this.announce(), ok ? 1800000 : 35000);
  }
  async lookup() {
    if (this.lookupActive) return;
    this.lookupActive = true;
    this.nextLookup = Date.now() + 35000;
    try {
      const signal = limit(this.signal, 22000);
      for await (const record of this.api.findPeers(this.node, this.key, signal)) {
        if (signal.aborted || !this.searching()) break;
        this.ingest(record);
      }
    } catch { /* The HTTPS directory refreshes independently. */ }
    finally { this.lookupActive = false; }
  }
  async scan() {
    if (!this.node || this.connecting || this.scanning || this.closed || !this.searching()) return;
    clearTimeout(this.refresh);
    this.scanning = true;
    this.tabs?.post('search');
    this.poll();
    if (Date.now() >= this.nextLookup) this.lookup();
    try {
      const records = await directory(this.key, limit(this.signal, 8500));
      if (this.closed || !this.searching()) return;
      for (const record of records) this.ingest(record);
      this.offline = false;
    } catch {
      this.offline = true;
      if (!this.closed && this.searching() && !this.rooms.size) this.lookup();
    } finally {
      this.scanning = false;
      if (!this.closed && this.searching()) {
        this.changed();
        this.refresh = setTimeout(() => this.scan(), 8500);
      }
    }
  }
  ingest(record) {
    const addresses = routes(record, this.api.multiaddr);
    if (addresses.length) this.found(record.ID, addresses);
  }
  found(id, addresses) {
    if (this.closed || !this.searching() || id === this.id || [...this.local.values()].includes(id)) return;
    const prev = this.records.get(id);
    if (!prev && this.records.size >= 128) {
      const first = [...this.records.keys()].find(k => !this.rooms.has(k) && !this.probing.has(k));
      if (!first) return;
      this.records.delete(first);
    }
    const record = prev ?? {next: 0, failures: 0};
    this.records.set(id, Object.assign(record, {addresses, seen: Date.now()}));
    this.poll();
  }
  poll() {
    const now = Date.now();
    const order = [...this.records].sort(([a, p], [b, q]) =>
      Number(this.rooms.has(b)) - Number(this.rooms.has(a)) || p.next - q.next);
    for (const [id, record] of order) {
      if (this.probing.size >= 5) break;
      if (this.probing.has(id) || now < record.next) continue;
      if (!this.rooms.has(id) && now - record.seen > 90000) { this.records.delete(id); continue; }
      this.check(id, record);
    }
  }
  async check(id, record) {
    this.probing.add(id);
    const interval = id.startsWith('tab-') ? 3800 : 8500;
    try {
      const room = await this.probe(id);
      record.failures = 0;
      if (this.closed || !this.searching() || this.records.get(id) !== record) return;
      if (room) {
        this.rooms.set(id, {...room, id, expires: Date.now() + 26000});
        this.changed();
      } else if (this.rooms.delete(id)) this.changed();
    } catch {
      // DHT records can outlive a closed browser by many hours. Avoid
      // letting stale routes monopolize the dial queue on every scan.
      if (!this.rooms.has(id)) record.failures = Math.min(4, record.failures + 1);
    } finally {
      record.next = Date.now() + interval * 2 ** Math.max(0, record.failures - 1);
      this.probing.delete(id);
    }
  }
  protect(conn) {
    const id = conn.remotePeer.toString();
    this.known.delete(id);
    this.known.set(id, conn.remotePeer);
    if (this.known.size > 128) this.known.delete(this.known.keys().next().value);
    const mark = peer => this.node.peerStore.merge(peer, {
      tags: {[this.key]: {value: 100, ttl: 120000}}
    }).catch(() => {});
    mark(conn.remotePeer);
    const relay = conn.remoteAddr?.toString().match(/\/p2p\/([^/]+)\/p2p-circuit/)?.[1];
    if (relay) {
      const parent = this.node.getConnections().find(c => c.remotePeer.toString() === relay);
      if (parent) mark(parent.remotePeer);
    }
  }
  async connect(id) {
    const existing = this.node.getConnections().find(c => c.status === 'open' && c.remotePeer.toString() === id);
    if (existing) return existing;
    const addresses = this.records.get(id)?.addresses;
    if (!addresses?.length) {
      const peer = this.known.get(id);
      if (!peer) throw new Error('Peer no longer reachable');
      return this.node.dial(peer, {signal: limit(this.signal, 6000)});
    }
    const rtc = [], fast = [], direct = [];
    for (const address of addresses) {
      const a = address.toString();
      if (a.includes('/webrtc/')) rtc.push(address);
      else if (a.includes('/webrtc-direct/')) direct.push(address);
      else fast.push(address);
    }
    for (const group of [rtc, fast, direct]) {
      if (!group.length || this.closed) continue;
      try {
        const conn = await this.node.dial(group, {signal: limit(this.signal, 5500)});
        if (conn.remotePeer.toString() === id) return conn;
      } catch { /* Try the next available transport. */ }
    }
    throw new Error('Cannot dial peer');
  }
  async connection(id) {
    if (!this.pending.has(id)) {
      this.pending.set(id, this.connect(id).finally(() => this.pending.delete(id)));
    }
    const conn = await this.pending.get(id);
    if (this.closed || conn.remotePeer.toString() !== id) throw new Error('Peer changed');
    this.protect(conn);
    return conn;
  }
  async open(id, ...protocols) {
    if (this.closed || !id) throw new Error('Lobby closed');
    if (id.startsWith('tab-')) return this.tabs.open(id, protocols[0]);
    const stream = conn => conn.newStream(protocols, {
      runOnLimitedConnection: true, signal: limit(this.signal, 5000)
    });
    const conn = await this.connection(id);
    try {
      return new Wire(await stream(conn));
    } catch (error) {
      // A relay can close between discovery and the click. Redial once
      // before handing the channel to the game, so an invite is never replayed.
      if (this.closed || conn.status === 'open') throw error;
      return new Wire(await stream(await this.connection(id)));
    }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.controller.abort();
    clearInterval(this.timer);
    clearTimeout(this.refresh);
    clearTimeout(this.renew);
    this.tabs?.close();
    this.node?.stop().catch(() => {});
  }
}
