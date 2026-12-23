import {Board, RESIGN} from './rules.mjs';
import {GoLink, validName, validRate} from './network.mjs';
import {hex, validMatch} from './packets.mjs';

const BONUS = 10000, INITIAL = 60000;
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const point = p => Number.isInteger(p) && p >= -2 && p < 361;
const time = () => Math.floor(performance.now());
async function stamp(moves) {
  const json = new TextEncoder().encode(JSON.stringify(moves));
  const digest = await crypto.subtle.digest('SHA-256', json);
  return {v: 2, n: moves.length, h: hex(new Uint8Array(digest, 0, 8))};
}

export class Session {
  constructor(name, record, changed, Link = GoLink, now = time) {
    if (!validName(name)) throw new Error('Invalid nickname');
    Object.assign(this, {name, record, changed, now});
    this.link = new Link(this);
    this.net = this.link.net;
    this.reset();
  }
  start() {
    this.timer = setInterval(() => this.tick(), 250);
    this.net.start();
  }
  get rate() {
    return this.record.games ? Math.round(this.record.wins * 100 / this.record.games) : -1;
  }
  get profile() {
    const live = this.mode === 'play' && this.color === 1 && this.synced && !this.board.winner;
    if (!live && this.mode !== 'lobby') return {};
    return {name: this.name, rate: this.rate, white: live ? this.white : '',
      white_rate: live ? this.rivalRate : -1, match: live ? this.token : ''};
  }
  reset(status = '') {
    for (const id of this.viewers?.keys() ?? []) this.send(id, 'bye');
    Object.assign(this, {
      mode: 'lobby', status, color: 0, other: '', token: '', opponent: '', synced: false,
      compact: false, full: false, retry: 0, repairAt: 0, viewers: new Map(), subscribed: false,
      banks: [INITIAL, INITIAL], turnAt: null, peerStarted: false, flagged: 0,
      board: new Board(), broadcastCount: -1, cache: null
    });
  }
  update() {
    this.link.publish();
    this.changed();
  }
  send(id, kind, fields = {}) {
    return this.link.send(id, {...fields, match: this.token, kind});
  }
  cancel(status = '') {
    if (this.opponent && this.mode !== 'result') this.send(this.opponent, 'bye');
    this.net.rooms.delete(this.opponent);
    this.reset(status);
    this.update();
    this.net.scan();
  }
  close() {
    clearInterval(this.timer);
    if (this.opponent && this.mode !== 'result') this.send(this.opponent, 'bye');
    this.reset();
    this.mode = 'offline';
    this.link.publish();
    setTimeout(() => this.link.close(), 800);
  }
  choose(room) {
    if (this.mode !== 'lobby' || room.expires <= Date.now() ||
        this.net.rooms.get(room.id)?.match !== room.match) return;
    this.opponent = room.id;
    this.rivalRate = room.rate;
    this.other = room.name;
    this.token = room.match || hex(crypto.getRandomValues(new Uint8Array(16)));
    this.deadline = this.now() + 20000;
    this.pulse = this.now() + 2000;
    this.status = 'waiting';
    this.net.rooms.clear();
    if (room.match) {
      this.mode = 'joining';
      this.black = room.name;
      this.white = room.white;
      this.requestWatch();
    } else {
      this.mode = 'outgoing';
      const token = this.token;
      this.send(room.id, 'invite', {name: this.name, rate: this.rate}).then(ok => {
        if (!ok && this.mode === 'outgoing' && this.token === token) this.cancel('network');
      });
    }
    this.update();
  }
  accept() {
    if (this.mode !== 'incoming') return;
    this.begin(2);
    this.send(this.opponent, 'accept');
  }
  begin(color) {
    this.mode = 'play';
    this.color = color;
    this.black = color === 1 ? this.name : this.other;
    this.white = color === 2 ? this.name : this.other;
    this.deadline = this.now() + 20000;
    this.pulse = this.now() + 2000;
    this.status = 'waiting';
    this.update();
  }
  get canMove() {
    return this.mode === 'play' && this.synced && this.status !== 'reconnecting' &&
      !this.board.winner && this.board.turn === this.color;
  }
  remaining(side) {
    const running = this.turnAt !== null && this.board.turn === side && !this.board.winner;
    return Math.max(0, this.banks[side - 1] - (running ? this.now() - this.turnAt : 0));
  }
  clocks() { return [this.remaining(1), this.remaining(2)]; }
  expire() {
    if (this.mode !== 'play' || !this.synced || this.board.winner ||
        this.board.turn !== this.color || this.remaining(this.color)) return false;
    this.banks[this.color - 1] = 0;
    this.flagged = this.color;
    this.board.play(RESIGN);
    this.sync(true);
    this.update();
    return true;
  }
  move(p) {
    if (!this.canMove || this.expire()) return false;
    const remaining = this.remaining(this.color);
    if (!this.board.play(p)) return false;
    this.banks[this.color - 1] = remaining + (p === RESIGN ? 0 : BONUS);
    this.turnAt = this.now();
    this.peerStarted = false;
    this.sync(true);
    this.update();
    return true;
  }
  get snapshot() { return {v: 2, moves: this.board.moves.slice()}; }
  digest() {
    if (this.cache?.n !== this.board.moves.length) {
      this.cache = {n: this.board.moves.length, value: stamp(this.board.moves.slice())};
    }
    return this.cache.value;
  }
  async requestWatch() {
    const token = this.token;
    const fields = this.mode === 'watch' ? await this.digest() : {v: 2};
    if (token === this.token) this.send(this.opponent, 'watch', {...fields, sub: 1});
  }
  async sync(played = false) {
    const {token, board, opponent} = this;
    const n = board.moves.length;
    const broadcast = this.color === 1 && this.broadcastCount !== n;
    const single = broadcast && this.broadcastCount === n - 1 && n && !board.winner;
    const compact = this.compact && this.full && !board.winner;
    const digest = compact || (single && this.viewers.size) ? await this.digest() : null;
    if (token !== this.token || board.moves.length !== n) return;
    const ms = this.synced && board.turn === this.color ? this.clocks() : this.banks.slice();
    const packet = compact ? {...digest} : this.snapshot;
    if (compact && played) packet.p = board.moves.at(-1);
    this.send(opponent, 'state', {...packet, ms});
    this.full = true;
    if (!broadcast) return;
    this.broadcastCount = n;
    for (const [id, viewer] of this.viewers) {
      const data = single && viewer.modern ? {...digest, p: board.moves.at(-1)} : this.snapshot;
      this.send(id, 'view', {...data, ms: this.clocks()});
    }
  }
  async watch(id, msg) {
    if (this.color !== 1 || !this.synced || !['play', 'result'].includes(this.mode) ||
        (this.viewers.size >= 32 && !this.viewers.has(id))) return;
    const modern = msg.v === 2, sub = modern && msg.sub === 1;
    this.viewers.set(id, {modern, until: this.now() + (sub ? 65000 : 12000)});
    const digest = await this.digest();
    if (this.token !== msg.match || !this.viewers.has(id)) return;
    const same = modern && msg.n === this.board.moves.length && msg.n === digest.n &&
      digest.h === msg.h && !this.board.winner;
    const packet = same ? {...digest} : this.snapshot;
    if (sub) packet.sub = 1;
    this.send(id, 'view', {...packet, ms: this.clocks()});
  }
  // A player can advance the opponent's record by exactly one legal turn.
  // A spectator may accept a longer prefix extension after losing connectivity.
  async apply(msg, watching) {
    const {board, color} = this;
    const n = board.moves.length, side = board.turn, ms = msg.ms;
    let moves = msg.moves;
    if (moves === undefined) {
      if (msg.v !== 2 || (watching ? this.mode === 'joining' : !this.compact)) return false;
      const tail = msg.n === n ? [] : watching && Array.isArray(msg.tail) ? msg.tail : [msg.p];
      if (tail.length > 64 || msg.n !== n + tail.length || msg.n > 4096 || !tail.every(point)) return false;
      moves = board.moves.concat(tail);
      const check = await (tail.length ? stamp(moves) : this.digest());
      if (check.h !== msg.h || this.board !== board || board.moves.length !== n || this.token !== msg.match) return false;
    }
    if (!Array.isArray(moves) || moves.length < n || moves.length > 4096 ||
        !board.moves.every((p, i) => p === moves[i])) return false;
    const advance = moves.length > n;
    if (ms != null && (!Array.isArray(ms) || ms.length !== 2 ||
        !ms.every(t => integer(t, INITIAL + BONUS * 2048)))) return false;
    if (advance && !watching) {
      if (moves.length !== n + 1 || side === color || !ms) return false;
      const bonus = moves[n] === RESIGN ? 0 : BONUS;
      if (ms[side - 1] > this.banks[side - 1] + bonus || (bonus && ms[side - 1] <= bonus)) return false;
      if (!board.play(moves[n])) return false;
    } else if (advance) {
      const copy = board.copy();
      for (let i = n; i < moves.length; i++) if (!copy.play(moves[i])) return false;
      this.board = copy;
    }
    if (this.turnAt === null || advance || (watching && ms)) {
      this.turnAt = this.now();
      if (watching && ms) this.banks = ms.slice();
      else if (advance && ms) this.banks[side - 1] = ms[side - 1];
      if (this.board.winner && moves.at(-1) === RESIGN && !this.banks[2 - this.board.winner]) {
        this.flagged = 3 - this.board.winner;
      }
    }
    if (!watching && !advance && !board.winner && side !== color && ms) {
      if (!this.peerStarted) this.turnAt = this.now();
      this.peerStarted = true;
      if (ms[side - 1] < this.remaining(side)) this.turnAt = this.now() - this.banks[side - 1] + ms[side - 1];
    }
    return true;
  }
  finish() {
    this.mode = 'result';
    this.record.games++;
    if (this.board.winner === this.color) this.record.wins++;
    this.update();
  }
  async receive(id, msg) {
    if (this.mode === 'offline' || !validMatch(msg?.match)) return;
    const kind = msg.kind;
    if (kind === 'invite' && validName(msg.name) && validRate(msg.rate)) {
      if (this.mode === 'lobby') {
        this.net.rooms.clear();
        Object.assign(this, {mode: 'incoming', opponent: id, token: msg.match,
          rivalRate: msg.rate, other: msg.name, deadline: this.now() + 20000, status: ''});
        this.update();
      } else if (this.opponent !== id || this.token !== msg.match) {
        this.link.send(id, {kind: 'bye', match: msg.match});
      }
      return;
    }
    if (this.token !== msg.match) {
      if (kind === 'watch') this.link.send(id, {kind: 'bye', match: msg.match});
      return;
    }
    if (id !== this.opponent) {
      if (kind === 'bye') this.viewers.delete(id);
      if (kind === 'watch') await this.watch(id, msg);
      return;
    }
    if (kind === 'bye' && this.mode !== 'result') {
      this.opponent = '';
      this.cancel(this.mode === 'outgoing' ? 'declined' : 'disconnected');
    } else if (kind === 'accept' && this.mode === 'outgoing') {
      this.begin(1);
      this.sync();
    } else if (kind === 'resync' && this.compact && ['play', 'result'].includes(this.mode)) {
      this.send(id, 'state', {...this.snapshot, ms: this.clocks()});
    } else if (kind === 'ack' && this.mode === 'play' && this.board.winner &&
        Array.isArray(msg.moves) && msg.moves.length === this.board.moves.length &&
        this.board.moves.every((p, i) => msg.moves[i] === p)) {
      this.finish();
    } else if ((kind === 'state' && ['play', 'result'].includes(this.mode)) ||
        (kind === 'view' && ['watch', 'joining'].includes(this.mode))) {
      await this.receiveBoard(id, msg, kind === 'view');
    }
  }
  async receiveBoard(id, msg, watching) {
    const first = watching ? this.mode === 'joining' : !this.synced;
    const n = this.board.moves.length;
    const ok = await this.apply(msg, watching);
    if (msg.match !== this.token || id !== this.opponent) return;
    if (!ok) {
      if (msg.v === 2 && !msg.moves && this.now() >= this.repairAt &&
          (msg.n > n || (!this.compact && !watching))) {
        this.repairAt = this.now() + 1000;
        if (watching) this.requestWatch();
        else this.send(id, 'resync', {v: 2, sub: 1});
      }
      return;
    }
    const changed = first || this.board.moves.length !== n;
    const recovering = this.status === 'reconnecting';
    this.status = '';
    this.deadline = this.now() + 60000;
    this.retry = this.now() + (watching ? 18000 : 8000);
    if (watching) {
      if (msg.sub === 1) this.subscribed = true;
      this.mode = this.board.winner ? 'result' : 'watch';
    } else {
      if (msg.v === 2) this.compact = true;
      this.synced = true;
      // Echo the final record on the existing state stream, too. A native
      // opponent need not wait for a separate acknowledgement stream to open.
      if (this.mode !== 'result' && (changed || this.board.winner)) this.sync();
      if (this.board.winner) {
        this.send(id, 'ack', {moves: this.board.moves.slice()});
        if (this.mode !== 'result') this.finish();
        return;
      }
    }
    if (changed || recovering) this.update();
  }
  tick() {
    const now = this.now();
    for (const [id, v] of this.viewers) if (now > v.until) this.viewers.delete(id);
    if (['lobby', 'result', 'offline'].includes(this.mode) || this.expire()) return;
    if (now >= this.deadline) {
      this.cancel(['play', 'watch'].includes(this.mode) ? 'disconnected' : 'timeout');
      return;
    }
    if (this.retry && now >= this.retry && this.status !== 'reconnecting') {
      this.status = 'reconnecting';
      this.pulse = now;
      this.changed();
    }
    if (now < this.pulse) return;
    this.pulse = now + (this.subscribed && this.status !== 'reconnecting' ? 12000 : 2000);
    if (['joining', 'watch'].includes(this.mode)) this.requestWatch();
    if (this.mode === 'play') {
      if (this.color === 2 && !this.synced) this.send(this.opponent, 'accept');
      else this.sync();
    }
  }
}
