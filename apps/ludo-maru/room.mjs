import {Peers} from '../board-games/peers.mjs';
import {Match, int} from './match.mjs';
import {movement} from './geometry.mjs';
import {Table} from './table.mjs';
import {KEY, INFO, ROOM, nickname, roomInfo, roster, boardFrame, applyDelta, readMatch} from './protocol.mjs';

function write(wire, data) {
  if (!wire) return false;
  try { wire.writeLine(data); return true; }
  catch { wire.abort(); return false; }
}

export class Room {
  constructor(name, icon, changed, {capacity = 0, assist = true, quick = false, rankAll = false} = {}) {
    if (!nickname(name) || !int(icon, 0, 11) || (capacity && !int(capacity, 2, 4))) throw new Error('Invalid room');
    Object.assign(this, {name, icon, capacity, assist, quick, rankAll, changed});
    this.host = capacity > 0;
    this.mode = this.host ? 'lobby' : 'browse';
    this.seat = this.host ? 0 : -1;
    this.players = this.host ? [{slot: 0, name, icon, id: '', bot: false, connected: true}] : [];
    this.guests = new Map();
    this.net = new Peers(KEY, {
      changed: () => {
        if (this.host) this.players[0].id = this.net.id ?? '';
        this.changed();
      },
      searching: () => this.mode === 'browse',
      probe: async id => {
        const wire = await this.net.open(id, INFO);
        try {
          const line = await wire.line();
          return line === 'closed' ? null : roomInfo(JSON.parse(line));
        } finally { wire.close(); }
      },
      handlers: this.host ? {
        [INFO]: (_, wire) => {
          const count = this.players.length;
          wire.writeLine(!this.table && count < this.capacity && !this.closed ?
            JSON.stringify({name, count, capacity: this.capacity}) : 'closed');
        },
        [ROOM]: (id, wire) => this.admit(id, wire)
      } : {}
    });
  }
  start() {
    this.net.start();
    this.timer = setInterval(() => this.tick(), 80);
  }
  get canStart() {
    return this.host && !this.net.connecting && !this.net.error && !this.table && this.players.length > 1 &&
      this.players.every(p => p.connected);
  }
  get packet() {
    return this.table?.packet ?? {phase: 'lobby', assist: this.assist, quick_start: this.quick, rank_all: this.rankAll};
  }
  sendTo(guest, packet, full) {
    if (!guest.wire) return;
    const line = full || !guest.sent ? JSON.stringify({players: this.players, capacity: this.capacity,
      started: !!this.table, board: JSON.stringify(packet)}) : boardFrame(guest.sent, packet);
    if (write(guest.wire, line)) guest.sent = packet;
  }
  publish(full = false) {
    if (!this.host || this.closed) return;
    const packet = this.packet;
    for (const guest of this.guests.values()) this.sendTo(guest, packet, full);
    this.changed();
  }
  startGame() {
    if (!this.canStart) return;
    const players = this.players.map(p => ({...p, nickname: p.name}));
    this.table = new Table(new Match(players, this), () => this.publish());
    this.mode = 'game';
    this.publish(true);
  }
  toggleBot(slot) {
    if (!this.host || this.table || !int(slot, 1, this.capacity - 1)) return;
    const i = this.players.findIndex(p => p.slot === slot);
    if (i < 0) this.players.push({slot, name: '', id: '', bot: true, icon: slot, connected: true});
    else if (this.players[i].bot) this.players.splice(i, 1);
    this.publish(true);
  }
  selectIcon(icon) {
    if (this.table || !int(icon, 0, 11)) return;
    this.icon = icon;
    if (!this.host) return write(this.wire, 'icon:' + icon);
    this.players[0].icon = icon;
    this.publish(true);
  }
  async admit(id, wire) {
    const hello = /^(join|resume) (.+)$/u.exec(await wire.line(6000));
    let guest = this.guests.get(id);
    if (!hello || !nickname(hello[2]) || this.closed || (guest ? hello[1] !== 'resume' :
        this.table || this.players.length >= this.capacity)) return wire.writeLine('closed');
    if (!guest) {
      const slot = [1, 2, 3].find(n => !this.players.some(p => p.slot === n));
      const player = {id, name: hello[2], slot, icon: slot, bot: false, connected: true};
      this.players.push(player);
      guest = {player};
      this.guests.set(id, guest);
    }
    guest.wire?.abort();
    guest.wire = wire;
    guest.player.connected = true;
    guest.until = 0;
    let left = false;
    try {
      wire.writeLine('ok');
      this.publish(true);
      while (!this.closed && wire === guest.wire) {
        const cmd = await wire.line(15000);
        if (this.closed || wire !== guest.wire || cmd.length > 64) break;
        if (cmd === 'leave') { left = true; write(wire, 'bye'); break; }
        if (cmd === 'ping') continue;
        if (cmd === 'sync') { this.sendTo(guest, this.packet, true); continue; }
        const parts = /^(roll|move|icon):(\d{1,10})(?::([0-3]))?$/.exec(cmd);
        if (!parts) continue;
        const [, action, number, index] = parts;
        if (!this.table && action === 'icon' && int(+number, 0, 11) && !index) {
          guest.player.icon = +number;
          this.publish(true);
        } else if (this.table && ((action === 'roll' && !index) || (action === 'move' && index))) {
          const seat = this.players.indexOf(guest.player);
          if (!this.table.action(seat, +number, action, Number(index))) this.sendTo(guest, this.packet, true);
        }
      }
    } finally {
      if (!this.closed && guest.wire === wire) {
        guest.wire = null;
        guest.player.connected = false;
        guest.until = performance.now() + 60000;
        if (left) this.removeGuest(guest);
        else this.publish(true);
      }
    }
  }
  removeGuest(guest) {
    const p = guest.player, seat = this.players.indexOf(p);
    this.guests.delete(p.id);
    if (this.table) {
      Object.assign(p, {id: '', name: '', bot: true, connected: true});
      this.table.replace(seat);
    } else this.players.splice(seat, 1);
    this.publish(true);
  }
  join(room) {
    if (this.mode !== 'browse' || !room || this.net.rooms.get(room.id) !== room || room.expires <= Date.now()) return;
    this.remote = room.id;
    this.mode = 'joining';
    this.reason = '';
    this.net.rooms.clear();
    this.changed();
    this.follow();
  }
  async follow() {
    const id = this.remote;
    let joined = false, backoff = 800, deadline = performance.now() + 20000;
    while (!this.closed && this.remote === id && performance.now() < deadline) {
      let wire, done = false, synced = false;
      try {
        wire = await this.net.open(id, ROOM);
        if (this.closed) return;
        this.wire = wire;
        wire.writeLine((joined ? 'resume ' : 'join ') + this.name);
        const reply = await wire.line(6000);
        if (reply !== 'ok') { done = true; break; }
        joined = true;
        while (!this.closed) {
          const line = await wire.line(15000);
          if (this.closed) return;
          if (line === 'closed' || line === 'bye') { done = true; break; }
          if (line === 'ok') continue;
          if (!this.receive(line)) {
            if (this.syncing) throw new Error('Invalid state');
            this.syncing = true;
            wire.writeLine('sync');
            continue;
          }
          this.syncing = false;
          synced = true;
          backoff = 800;
          if (!this.table && this.players[this.seat].icon !== this.icon) this.selectIcon(this.icon);
        }
      } catch { /* Redial with the same ephemeral peer ID and request a full board. */ }
      finally {
        wire?.close();
        this.wire = null;
        this.syncing = false;
      }
      if (done || this.closed) break;
      if (synced) deadline = performance.now() + 60000;
      this.mode = joined ? 'reconnecting' : 'joining';
      this.changed();
      await new Promise(resolve => setTimeout(resolve, backoff));
      backoff = Math.min(5000, backoff * 1.5);
    }
    if (this.closed) return;
    this.reason = joined ? 'closed' : 'unavailable';
    this.remote = null;
    if (this.table?.game.ended) this.mode = 'finished';
    else {
      this.mode = 'browse';
      this.table = this.received = null;
      this.players = [];
      this.seat = -1;
      this.net.scan();
    }
    this.changed();
  }
  receive(line) {
    let packet, info;
    try {
      if (line.startsWith('b')) packet = JSON.parse(line.slice(1));
      else if (line.startsWith('d')) packet = applyDelta(this.received, JSON.parse(line.slice(1)));
      else {
        const full = JSON.parse(line);
        info = roster(full, this.net.myID(this.remote));
        if (!info) return false;
        packet = full.board ? JSON.parse(full.board) : {phase: 'lobby'};
      }
    } catch { return false; }
    const {players, seat} = info ?? this;
    if (seat < 1 || !packet) return false;
    if (packet.phase === 'lobby' && !this.table) {
      this.mode = 'lobby';
      this.assist = packet.assist !== false;
      this.quick = packet.quick_start === true;
      this.rankAll = packet.rank_all === true;
    } else {
      const game = readMatch(packet, players, seat);
      if (!game || packet.revision < (this.table?.revision ?? -1)) return false;
      const {round, rolling, locked, revision} = packet;
      const before = this.table?.round === round ? this.table.game : null;
      const motion = movement(before, game);
      const deadline = performance.now() + packet.turn_ms;
      this.table = {game, round, rolling, locked, revision, motion,
        get remaining() { return Math.max(0, Math.ceil(deadline - performance.now())); },
        get automatic() { return game.equivalent() >= 0; }};
      this.mode = 'game';
      this.pending = 0;
    }
    if (info) Object.assign(this, info);
    this.received = packet;
    this.changed();
    return true;
  }
  action(kind, index) {
    if (this.mode !== 'game' || !this.table || this.pending) return false;
    const {revision, game, locked} = this.table;
    if (locked || game.turn !== this.seat || game.ended) return false;
    if (this.host) return this.table.action(this.seat, revision, kind, index);
    if (!write(this.wire, kind + ':' + revision + (kind === 'move' ? ':' + index : ''))) return false;
    this.pending = performance.now() + 3500;
    this.changed();
    return true;
  }
  tick() {
    const now = performance.now();
    if (this.host) this.table?.tick();
    for (const guest of this.guests.values()) {
      if (guest.until && guest.until <= now) this.removeGuest(guest);
    }
    if (this.pending && now >= this.pending) {
      this.pending = 0;
      write(this.wire, 'sync');
      this.changed();
    }
    if (now < this.heartbeat) return;
    this.heartbeat = now + 4900;
    if (this.host) for (const g of this.guests.values()) write(g.wire, 'ok');
    else write(this.wire, 'ping');
  }
  close() {
    this.closed = true;
    clearInterval(this.timer);
    if (this.wire) {
      write(this.wire, 'leave');
      this.wire.close();
    }
    for (const guest of this.guests.values()) {
      write(guest.wire, 'closed');
      guest.wire?.close();
    }
    setTimeout(() => this.net.close(), 500);
  }
}
