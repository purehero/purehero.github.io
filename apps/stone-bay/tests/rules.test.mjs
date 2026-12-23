import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Board, SIZES, Problem, pointName} from '../rules.mjs';
import {candidates, choose} from '../computer.mjs';

const puzzles = JSON.parse(readFileSync(new URL('../assets/problems.json', import.meta.url)));

test('680문제의 모든 정답 분기와 자동 응수, 오답 시 불변성', t => {
  assert.deepEqual(puzzles.map(g => g.length), [300, 200, 120, 60]);
  let lines = 0;
  for (const group of puzzles) for (const task of group) {
    for (const path of new Problem(task).paths) {
      lines++;
      const quiz = new Problem(task);
      for (let j = 0; j < path.length; j += 2) {
        const before = quiz.board.key();
        assert.equal(quiz.submit(-1), false);
        assert.equal(quiz.board.key(), before);
        assert(quiz.paths.some(row => row[j] === quiz.hint));
        assert(quiz.submit(path[j]));
        assert.deepEqual(quiz.board.moves, path.slice(0, j + 2));
      }
      assert(quiz.done);
      assert.equal(quiz.hint, null);
      assert(!quiz.submit(0));
    }
  }
  t.diagnostic(`${lines}개 정답 수순 검증`);
});

for (const n of SIZES) {
  test(`${n}줄 · 패, 자살수, 포획, 통과, 계가, 기권`, () => {
    const ko = Board.replay(n, [2, 1, n + 1, n, 0]);
    assert.deepEqual(ko.captured, [1]);
    assert.equal(ko.taken[1], 1);
    const before = ko.key();
    assert(!ko.play(1));
    assert.equal(ko.key(), before);
    assert(!candidates(ko).some(x => x.p === 1));
    assert.equal(Board.replay(n, [1, n * n - 1, n, 0]), null);
    const end = Board.replay(n, [n * n - 1, -1, -1]);
    assert.deepEqual(end.score, [0, n * n, 6.5]);
    assert.equal(end.winner, 1);
    assert(!end.play(0));
    assert.equal(Board.replay(n, [-2]).winner, 2);
    for (const invalid of [null, '3', -3, n * n, 2.5, NaN]) assert(!new Board(n).play(invalid));
  });
  test(`${n}줄 · 3단계 합법 응수와 유리한 형세에서 맞통과`, () => {
    for (const level of [1, 2, 3]) {
      const board = Board.replay(n, [Math.floor(n * n / 2)]);
      const original = board.copy();
      const p = choose(board, level, () => .55);
      assert.deepEqual(board, original);
      assert(p >= 0 && board.play(p));
      assert(board.play(-1));
      assert.equal(choose(board, level), -1);
    }
  });
}
test('좌표는 가로 I를 건너뛰고 아래부터 센다', () => {
  assert.equal(pointName(360, 19), 'T1');
  assert.equal(pointName(0, 9), 'A9');
});
