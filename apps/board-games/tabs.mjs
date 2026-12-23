// A second tab on the same origin may be playing behind the same NAT.
// Keep its identities separate from libp2p peer IDs. The same wire protocols
// run over this short path, with no board data written to shared storage.
import {Wire} from './wire.mjs';

class TabStream extends EventTarget {
  constructor(bus, remote, key, protocol) {
    super();
    Object.assign(this, {bus, remote, key, protocol});
    bus.streams.set(key, this);
  }
  send(bytes) { this.bus.post('data', this.remote, this.key, bytes); }
  async close() {
    if (this.closed) return;
    this.closed = true;
    this.bus.post('end', this.remote, this.key);
    if (this.ended) this.finish();
    else this.timer = setTimeout(() => this.finish(), 5000);
  }
  receive(bytes) {
    if (bytes instanceof Uint8Array) {
      this.dispatchEvent(new MessageEvent('message', {data: bytes}));
    } else {
      this.ended = true;
      this.dispatchEvent(new Event('remoteCloseWrite'));
      if (this.closed) this.finish();
    }
  }
  finish() {
    clearTimeout(this.timer);
    this.dispatchEvent(new Event('close'));
    this.bus.streams.delete(this.key);
  }
  abort() { this.close(); this.finish(); }
}

export class Tabs {
  constructor(key, handlers, found, lost, publicID) {
    this.id = 'tab-' + crypto.randomUUID();
    this.streams = new Map();
    this.bus = new BroadcastChannel(key);
    this.bus.onmessage = ({data}) => {
      const {type, from, to, key, value} = data ?? {};
      if (!/^tab-[\da-f-]{36}$/.test(from) || (to && this.id !== to)) return;
      if (type === 'search' && handlers.size) this.post('here', from, null, publicID);
      if (type === 'here') found(from, value);
      if (type === 'gone') lost(from);
      if (!to || !key) return;
      const stream = this.streams.get(key);
      if (type === 'open' && !stream && handlers.has(value) && this.streams.size < 96) {
        const wire = new Wire(new TabStream(this, from, key, value));
        handlers.get(value)(from, wire);
      } else if (stream?.remote === from && (type === 'data' || type === 'end')) {
        stream.receive(value);
      }
    };
    if (handlers.size) this.post('here', null, null, publicID);
  }
  post(type, to, key, value) {
    this.bus?.postMessage({type, from: this.id, to, key, value});
  }
  open(id, protocol) {
    const key = crypto.randomUUID();
    const wire = new Wire(new TabStream(this, id, key, protocol));
    this.post('open', id, key, protocol);
    return wire;
  }
  close() {
    this.post('gone');
    for (const stream of this.streams.values()) stream.abort();
    this.bus.close();
    this.bus = null;
  }
}
