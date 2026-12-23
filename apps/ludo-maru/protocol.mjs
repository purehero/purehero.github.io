import {Match, validName, int} from './match.mjs';

export const KEY = 'bafkreifsj5f2k5uq3ztllnmtcc56tjslqhlqd5zabwlbgfqllupgjndlgy';
export const INFO = '/ludo-maru/room-info/3', ROOM = '/ludo-maru/room/3';
export const nickname = s => !!s && validName(s);
const object = o => o && typeof o === 'object' && !Array.isArray(o);

export function roomInfo(value) {
  if (!nickname(value?.name) || !int(value.capacity, 2, 4) || !int(value.count, 1, value.capacity - 1)) return null;
  return {name: value.name, capacity: value.capacity, count: value.count};
}

export function roster(value, mine) {
  const {players, capacity} = value;
  if (!int(capacity, 2, 4) || !Array.isArray(players) || !int(players.length, 2, capacity)) return null;
  const slots = new Set(), ids = new Set();
  for (const p of players) {
    if (!p || typeof p.bot !== 'boolean' || typeof p.connected !== 'boolean' ||
        !int(p.slot, 0, capacity - 1) || !int(p.icon, 0, 11) || slots.has(p.slot) ||
        typeof p.id !== 'string' || p.id.length > 128 || !validName(p.name) ||
        (!p.bot && (!p.id || !p.name || ids.has(p.id)))) return null;
    slots.add(p.slot);
    ids.add(p.id);
  }
  const seat = players.findIndex(p => p.id === mine && !p.bot);
  if (seat < 1 || players[0].slot !== 0 || players[0].bot) return null;
  return {players, seat, capacity};
}

function changedFields(before, after) {
  const fields = Object.create(null);
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) fields[k] = after[k] ?? null;
  }
  return fields;
}
export function boardFrame(prev, packet) {
  const full = 'b' + JSON.stringify(packet);
  if (prev?.phase !== 'game' || packet.phase !== 'game') return full;
  const diff = changedFields(prev, packet);
  if (diff.state) diff.state = changedFields(prev.state, packet.state);
  const delta = 'd' + JSON.stringify(diff);
  return delta.length < full.length ? delta : full;
}
export function applyDelta(prev, changes) {
  if (!object(prev) || !object(changes)) throw new Error('Missing board');
  const result = {...prev};
  for (const [key, value] of Object.entries(changes)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('Invalid field');
    if (value === null) delete result[key];
    else result[key] = key === 'state' ? applyDelta(prev[key], value) : value;
  }
  return result;
}
export function readMatch(packet, roster, seat) {
  if (packet?.phase !== 'game' || !int(packet.round, 0, 2147483647) ||
      !int(packet.revision, 0, 2147483647) || typeof packet.locked !== 'boolean' ||
      !int(packet.turn_ms, 0, 60000) || !int(packet.rolling, -1, roster.length - 1) ||
      (packet.rolling >= 0 && !packet.locked)) return null;
  const game = Match.restore(packet.state, packet.winner);
  if (!game || game.players.length !== roster.length || game.players[seat]?.bot ||
      game.players.some((p, i) => p.slot !== roster[i].slot)) return null;
  return game;
}
