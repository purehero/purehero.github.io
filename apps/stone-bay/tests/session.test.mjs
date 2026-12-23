import test from 'node:test';
import assert from 'node:assert/strict';
import {Session} from '../session.mjs';
import {hex, pack, unpack} from '../packets.mjs';
import {validName} from '../network.mjs';

const match = '00112233445566778899aabbccddeeff';

test('Android state/3 and watch/1 binary layout, point zero, pass and resign', () => {
  const state = {v: 2, kind: 'state', match, ms: [60000, 70000], moves: [0, -1, 360, -2]};
  assert.equal(hex(pack(state)), '0041' + match + '0000ea600001117000020001016a0000');
  const delta = {v: 2, n: 2, h: 'ffccee7788221144', match, sub: 1};
  for (const p of [state, {...delta, kind: 'watch'}, {...delta, kind: 'state', p: 0},
    {v: 2, match, sub: 1, kind: 'watch'}, {...delta, kind: 'view', tail: [0, -1], ms: [5, 10]}]) {
    assert.deepEqual(unpack(pack(p), p.kind !== 'state'), p);
  }
  assert.throws(() => unpack(pack(state), true));
  assert.throws(() => unpack(pack({...state, moves: [361]}), false));
  assert.throws(() => unpack(pack(state).slice(0, 21), false));
  assert(validName('돌마루_1'));
  assert(!validName('abc\n'));
});

async function setup() {
  let ms = 0;
  const players = {}, queue = [];
  class Link {
    constructor(owner) {
      this.owner = owner;
      this.net = {rooms: new Map(), scan() {}};
    }
    publish() {}
    send(id, msg) {
      queue.push({from: this.owner.name, to: id, msg});
      return Promise.resolve(true);
    }
  }
  for (const name of ['B', 'W', 'V']) {
    players[name] = new Session(name, {games: 0, wins: 0}, () => {}, Link, () => ms);
  }
  async function drain(drop = () => false) {
    for (let i = 0; i < 80; i++) {
      if (!queue.length) {
        await Promise.all(Object.values(players).map(p => p.cache?.value));
        await new Promise(resolve => setImmediate(resolve));
      }
      if (!queue.length) return;
      const packet = queue.shift();
      if (!drop(packet)) await players[packet.to].receive(packet.from, packet.msg);
    }
    assert.fail('Runaway packet exchange');
  }
  function choose(p, q) {
    const room = {...q.profile, id: q.name, expires: Infinity};
    p.net.rooms.set(q.name, room);
    p.choose(room);
  }
  const {B, W, V} = players;
  choose(B, W);
  await drain();
  assert.equal(W.mode, 'incoming');
  W.accept();
  await drain();
  assert(B.canMove && !W.canMove);
  choose(V, B);
  await drain();
  assert.equal(V.mode, 'watch');
  return {...players, drain, advance: t => { ms += t; }};
}

test('Strict move prefix, peer identity, clock bounds, no turns for spectators', async () => {
  const {B, W, V, drain, advance} = await setup();
  advance(700);
  assert(!V.move(77));
  assert(B.move(33));
  await drain();
  const data = {match: B.token, kind: 'state', moves: [33, 45], ms: [69000, 69999]};
  await B.receive('V', data);
  for (const change of [{moves: [1, 2]}, {ms: [80000, 70001]}, {ms: [10, 1]},
    {moves: [33, 45, 46]}, {moves: [33, 33]}, {match}]) {
    await B.receive('W', {...data, ...change});
  }
  assert.deepEqual(B.board.moves, [33]);
  assert.equal(W.banks[0], 69300);
  assert.equal(V.banks[0], 69300);
  assert(W.move(45));
  await drain();
  for (const p of [B, W, V]) assert.deepEqual(p.board.moves, [33, 45]);
});

test('Missed turn, re-synchronization, spectator repair and exactly one result per player', async () => {
  const {B, W, V, drain, advance} = await setup();
  assert(B.move(120));
  await Promise.all([B.digest(), W.digest()]);
  await drain(() => true);
  advance(9000);
  B.tick();
  W.tick();
  assert.equal(B.status, 'reconnecting');
  await drain(packet => packet.to === 'V');
  assert(W.canMove);
  assert(W.move(121));
  await drain();
  assert.deepEqual(V.board.moves, [120, 121]);
  for (const p of [B, W]) {
    assert(p.move(-1));
    await drain();
  }
  for (const p of [B, W, V]) assert.equal(p.mode, 'result');
  await B.receive('W', {kind: 'ack', match: B.token, moves: B.board.moves});
  assert.deepEqual(B.record, {games: 1, wins: 0});
  assert.deepEqual(W.record, {games: 1, wins: 1});
  assert.equal(V.record.games, 0);
});

test('Local timeout resigns. No fabricated result on a disconnected opponent', async () => {
  const {B, W, drain, advance} = await setup();
  advance(60001);
  B.tick();
  await drain();
  assert.equal(W.flagged, 1);
  assert.equal(B.mode, 'result');
  assert.equal(W.board.winner, 2);
  const {W: waiting, advance: elapse} = await setup();
  elapse(61000);
  waiting.tick();
  assert.equal(waiting.mode, 'lobby');
  assert.equal(waiting.record.games, 0);
});
