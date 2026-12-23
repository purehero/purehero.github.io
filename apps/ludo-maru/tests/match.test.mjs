import test from 'node:test';
import assert from 'node:assert/strict';
import {Match, HOME, BASE} from '../match.mjs';

const players = [{icon: 0}, {icon: 10, bot: true}, {icon: 9}, {icon: 1}];
test('출발 도움과 세 번째 6, 같은 결과 자동 이동', () => {
  const game = new Match(players.slice(0, 2));
  for (let i = 0; i < 6; i++) game.roll(4);
  assert(game.assistDue);
  game.roll(5);
  assert.equal(game.die, 6);
  assert.equal(game.equivalent(), 0);
  assert(game.move(0));
  game.roll(6);
  assert.equal(game.equivalent(), -1);
  assert(game.move(1));
  game.roll(6);
  assert.equal(game.turn, 1);
  assert.equal(game.sixes, 0);
  assert.deepEqual(game.tokens[0], [0, 0, -1, -1]);
});

test('안전 칸과 일반 칸, 정확한 결승 진입, 무효 조작', () => {
  const g = new Match(players.slice(0, 2), {quick: true});
  g.row[0] = 5;
  g.tokens[1] = [47, 48, 48, BASE];
  g.roll(3);
  assert.equal(g.victims(8).length, 0);
  g.move(0);
  assert.equal(g.row[0], 47);
  g.turn = 0;
  g.roll(1);
  assert.equal(g.victims(9).length, 2);
  g.move(0);
  assert.deepEqual(g.row, [47, BASE, BASE, BASE]);
  g.tokens[1] = [54, HOME, HOME, HOME];
  g.roll(3);
  assert.equal(g.turn, 0);
  assert(!g.move(0));
  g.turn = 1;
  g.roll(2);
  assert(g.move(0));
  assert.equal(g.winner, 1);
  assert(!g.roll(6));
});

test('2~4인 대전과 전체 순위·재대전, 전 차례 저장 복구', () => {
  let seed = 81;
  for (const rankAll of [true, false]) for (let n = 2; n <= 4; n++) {
    let game = new Match(players.slice(0, n), {rankAll});
    let actions = 0;
    while (!game.ended && ++actions < 3500) {
      seed = seed * 16807 % 2147483647;
      if (game.die) assert(game.move(game.botMove()));
      else assert(game.roll(1 + seed % 6));
      const next = Match.restore(game.snapshot(), game.winner);
      assert.deepEqual(next, game);
      game = next;
    }
    assert(game.ended);
    assert.equal(game.finish_order.length, rankAll && n > 2 ? n : 1);
    assert.deepEqual(game.rematch(), new Match(players.slice(0, n), {rankAll}));
  }
});

test('손상된 데이터 및 중복 좌석 거부', () => {
  const snap = new Match(players).snapshot();
  for (const data of [null, [], {...snap, turn: -1}, {...snap, die: 4}, {...snap, finish_order: [2, 2]},
    {...snap, players: [...players]}, {...snap, players: snap.players.map(() => snap.players[0])}])
    assert.equal(Match.restore(data), null);
});
