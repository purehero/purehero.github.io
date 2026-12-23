import {Peers} from '../board-games/peers.mjs';
import {encode, decode} from '../board-games/wire.mjs';
import {pack, unpack, validMatch} from './packets.mjs';

const key = 'bafkreicgas373o6uyeeqrpu4x7hutjaio7cturr2tyy3rakzmpehctfc7e';
const path = '/stone-bay/19/fischer/';
const [PROFILE, FEED, MESSAGE, JSON_STATE, STATE, WATCH] =
  ['profile/1', 'profile/2', 'message/1', 'state/2', 'state/3', 'watch/1'].map(p => path + p);
const ACK = Uint8Array.of(1);
export const validName = name => typeof name === 'string' && /^[a-zA-Z0-9가-힣_]{1,12}$/.test(name);
export const validRate = rate => Number.isInteger(rate) && rate >= -1 && rate <= 100;

export class GoLink {
  constructor(session) {
    this.session = session;
    this.feeds = new Map();
    this.outbox = new Map();
    const handlers = {
      [PROFILE]: (_, wire) => wire.send(encode(JSON.stringify(session.profile))),
      [FEED]: (_, wire) => this.feed(wire)
    };
    for (const protocol of [MESSAGE, JSON_STATE, STATE, WATCH]) {
      handlers[protocol] = (id, wire) => this.read(id, wire);
    }
    this.net = new Peers(key, {
      handlers, changed: () => session.changed(), searching: () => session.mode === 'lobby',
      probe: id => this.probe(id)
    });
  }
  async probe(id) {
    const wire = await this.net.open(id, PROFILE);
    try {
      const profile = JSON.parse(await wire.text());
      if (!validName(profile?.name) || !validRate(profile.rate) || !validRate(profile.white_rate) ||
          (profile.match === '' ? profile.white !== '' :
            !validMatch(profile.match) || !validName(profile.white))) return null;
      const {name, rate, white, white_rate, match} = profile;
      return {name, rate, white, white_rate, match};
    } finally { wire.close(); }
  }
  async feed(wire) {
    if (this.feeds.size >= 32) return wire.writeFrame(new Uint8Array());
    const send = () => {
      const data = JSON.stringify(this.session.profile);
      wire.writeFrame(encode(this.feeds.get(wire)?.last === data ? '' : data));
      this.feeds.set(wire, {send, last: data});
    };
    send();
    const timer = setInterval(() => {
      try { send(); } catch { wire.abort(); }
    }, 10000);
    try { await wire.waitFor(() => wire.eof || wire.bytes.length, 3600000); }
    finally {
      clearInterval(timer);
      this.feeds.delete(wire);
    }
  }
  publish() {
    for (const [wire, feed] of this.feeds) {
      try { feed.send(); } catch { wire.abort(); }
    }
  }
  async read(id, wire) {
    const protocol = wire.protocol;
    do {
      const msg = protocol === MESSAGE ? JSON.parse(await wire.text()) :
        protocol === JSON_STATE ? JSON.parse(decode(await wire.frame(10000))) :
          unpack(await wire.frame(protocol === WATCH ? 35000 : 10000), protocol === WATCH);
      if (!validMatch(msg?.match) || typeof msg.kind !== 'string') return;
      wire.send(ACK);
      await this.session.receive(id, msg);
    } while (protocol !== MESSAGE && !wire.eof && !this.net.closed);
  }
  // Serialize per peer, retaining one acknowledged stream for state updates.
  send(id, msg) {
    const box = this.outbox.get(id) ?? {pending: 0, ready: Promise.resolve()};
    if (box.pending >= 6 || this.net.closed) return Promise.resolve(false);
    this.outbox.set(id, box);
    box.pending++;
    clearTimeout(box.expire);
    box.ready = box.ready.then(async () => {
      const channels = msg.kind === 'state' ? [STATE, JSON_STATE, MESSAGE] :
        ['watch', 'view'].includes(msg.kind) ? [WATCH, MESSAGE] : [MESSAGE];
      const attempts = ['invite', 'bye'].includes(msg.kind) ? 1 : 2;
      for (let i = 0; i < attempts && !this.net.closed; i++) {
        try {
          if (box.wire && (box.wire.eof || !channels.includes(box.wire.protocol))) {
            box.wire.close();
            box.wire = null;
          }
          const wire = box.wire ??= await this.net.open(id, ...channels);
          if (wire.protocol === MESSAGE) {
            wire.send(encode(JSON.stringify(msg)));
            await wire.close();
          } else {
            wire.writeFrame(wire.protocol === JSON_STATE ? encode(JSON.stringify(msg)) : pack(msg));
          }
          if ((await wire.take(1, 4000))[0] !== 1) throw new Error('Invalid ACK');
          if (wire.protocol === MESSAGE) box.wire = null;
          return true;
        } catch {
          box.wire?.abort();
          box.wire = null;
        }
      }
      return false;
    }).finally(() => {
      if (--box.pending) return;
      if (!box.wire) this.outbox.delete(id);
      else box.expire = setTimeout(() => {
        box.wire?.close();
        this.outbox.delete(id);
      }, box.wire.protocol === WATCH ? 30000 : 8000);
    });
    return box.ready;
  }
  close() {
    for (const wire of this.feeds.keys()) wire.abort();
    for (const box of this.outbox.values()) {
      clearTimeout(box.expire);
      box.wire?.abort();
    }
    this.net.close();
  }
}
