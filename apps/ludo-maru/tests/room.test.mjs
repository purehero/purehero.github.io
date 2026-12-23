import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../match.mjs';
import {Table} from '../table.mjs';
import {movement, route, layout, position} from '../geometry.mjs';
import {boardFrame, applyDelta, readMatch, roomInfo, roster} from '../protocol.mjs';
import {Room} from '../room.mjs';

const players = ['one', 'two', 'three'].map((name, slot) => ({name, id: name, bot: false, slot, icon: slot, connected: true}));
function start() {
  let time = 100;
  const table = new Table(new Match(players, {quick: true}), () => {}, {now: () => time, roll: () => 4});
  return {table, tick: n => { time += n; table.tick(); }};
}

test('Authenticated roster and host-controlled turns, revisions and animations', () => {
  const info = {players, capacity: 3};
  assert.equal(roster(info, 'two').seat, 1);
  assert.equal(roster(info, 'one'), null);
  assert.equal(roster({...info, players: [players[0], players[1], players[1]]}, 'two'), null);
  assert.equal(roomInfo({name:'me', count:2, capacity:2}), null);
  const {table, tick} = start();
  const rev = table.revision;
  assert(!table.action(1, rev, 'roll'));
  assert(table.action(0, rev, 'roll'));
  assert(!table.action(0, rev, 'roll'));
  assert(!table.action(0, table.revision, 'move', 0));
  tick(720);
  assert.equal(table.game.die, 4);
  tick(451);
  assert(table.locked);
  assert.equal(table.game.tokens[0][0], 4);
  tick(2500);
  assert.equal(table.game.turn, 1);
  assert.equal(table.remaining, 10000);
  tick(10001);
  assert.equal(table.rolling, 1);
  assert(!table.action(1, table.revision, 'roll'));
  table.replace(1);
  assert(table.game.players[1].bot);
});

test('A departing player gives the computer their pieces, but not their display name', () => {
  const room = new Room('one', 0, () => {}, {capacity: 3, quick: true});
  room.net.connecting = false;
  room.players = structuredClone(players);
  const guest = {player: room.players[1]};
  room.guests.set('two', guest);
  room.startGame();
  const positions = structuredClone(room.table.game.tokens);
  room.removeGuest(guest);
  assert(!room.guests.has('two'));
  assert.equal(room.players[1].name, '');
  assert.equal(room.players[1].id, '');
  assert.equal(room.table.game.players[1].nickname, '');
  assert(room.table.game.players[1].bot);
  assert.deepEqual(room.table.game.tokens, positions);
  assert.equal(room.table.game.rematch().players[1].nickname, '');
  assert(readMatch(room.packet, room.players, 2));
});

test('Android /room/3 nested deltas, full replacement and rejected corruption', () => {
  const {table, tick} = start();
  let previous = table.packet;
  for (let i = 0; i < 50; i++) {
    tick(20000);
    const next = table.packet;
    const frame = boardFrame(previous, next);
    const restored = frame[0] === 'd' ? applyDelta(previous, JSON.parse(frame.slice(1))) : JSON.parse(frame.slice(1));
    assert.deepEqual(restored, next);
    assert(readMatch(restored, players, 1));
    previous = next;
  }
  assert.deepEqual(applyDelta({state:{a: 1, b: 2}, c: 1}, {state:{a: null}, c: null}), {state:{b: 2}});
  assert.equal(readMatch({...previous, rolling:20}, players, 1), null);
  assert.throws(() => applyDelta({}, JSON.parse('{"__proto__":{"test":1}}')));
  const guest = new Room('two', 1, () => {});
  guest.net.myID = () => 'two';
  assert(guest.receive(JSON.stringify({players, capacity:3, board:JSON.stringify(previous)})));
  assert(!guest.receive('d{"revision":-1}'));
  assert(!guest.receive('b{}'));
  assert(!guest.receive('d{"state":{"tokens":[]}}'));
  assert.deepEqual(guest.table.game.tokens, previous.state.tokens);
});

test('52 shared cells, 4 home rows, stack offsets, capture and safe square', () => {
  assert.equal(new Set(route.map(r => r.join())).size, 52);
  for (let color=0; color<4; color++) for (let step=-1; step<=56; step++) {
    assert(position(color, 3, step).every(p => p > 0 && p < 428));
  }
  for (const safe of [true, false]) {
    const game = new Match(players);
    game.tokens[0][0] = safe ? 4 : 1;
    game.tokens[1][0] = safe ? 47 : 44;
    game.roll(4);
    const before = Match.restore(game.snapshot());
    game.move(0);
    const motion = movement(before, game);
    assert.equal(motion.points.length, 5);
    assert.equal(motion.captured.length, safe ? 0 : 1);
    const tokens = layout(game);
    assert.notEqual(tokens[0].x, tokens[4].x);
  }
});
