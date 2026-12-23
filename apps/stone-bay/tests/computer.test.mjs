import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Board, PASS} from '../rules.mjs';
import {choose} from '../computer.mjs';
import {encode, symmetry} from '../features.mjs';
import {createNetwork} from '../neural.mjs';

const asset = file => readFileSync(new URL('../assets/' + file, import.meta.url));
const wasm = asset('infer.wasm'), weights = asset('b10c128.bin');
const evaluate = await createNetwork(wasm, weights);
const fixed = () => 0;

test('잘린 모델과 잘못된 형식은 대국 전에 감지한다', async () => {
  await assert.rejects(createNetwork(wasm, weights.subarray(1)), /Incomplete/);
  await assert.rejects(createNetwork(wasm, new Uint8Array(weights.length)), /format/);
});

// Reference policy, win probability and points from the original FP32 model.
// Allow for rounding of the 8-bit residual filters and floating-point operations.
for (const [size, first, reply, win, score] of [
  [9, 56, 32, .5571, .490], [13, 48, 120, .4067, -1.298], [19, 72, 288, .4360, -1.572]
]) {
  test(`${size}줄 · 압축 신경망의 첫 응수와 형세가 원본에 가깝다`, () => {
    const board = Board.replay(size, [first]);
    const original = board.copy();
    const result = evaluate(board);
    assert.equal(result.policy.length, size ** 2 + 1);
    assert.equal(result.policy.indexOf(Math.max(...result.policy)), reply);
    assert.equal(result.ownership.length, size ** 2);
    assert(result.ownership.every(x => Math.abs(x) <= 1));
    assert(Math.abs((1 + result.value) / 2 - win) < .02);
    assert(Math.abs(result.score - score) < .35);
    const move = choose(board, 2, fixed, {evaluate, visits: 3, milliseconds: Infinity});
    assert.deepEqual(board, original);
    assert(move >= 0 && board.play(move));
  });
}

test('회전과 대칭을 적용해도 패와 최근 수, 한 수 쉼이 올바르게 입력된다', () => {
  const board = Board.replay(9, [2, 1, 10, 9, 0]);
  const spatial = new Float32Array(81 * 22), global = new Float32Array(19);
  const maps = new Set();
  for (let id = 0; id < 8; id++) {
    const map = symmetry(9, id);
    assert.equal(new Set(map).size, 81);
    maps.add(map.join());
    encode(board, spatial, global, map);
    assert.equal(spatial[map[1] * 22 + 6], 1);
    assert.equal(spatial[map[0] * 22 + 9], 1);
    assert.equal(spatial[map[9] * 22 + 10], 1);
    assert.equal(global[0], 0);
  }
  assert.equal(maps.size, 8);
  const map = symmetry(9, 0);
  const {history} = encode(board, spatial, global, map);
  assert(board.play(PASS));
  encode(board, spatial, global, map, history);
  assert.equal(global[0], 1);
  assert.equal(global[14], 1);
  assert.equal(spatial[10], 1);
  const cached = spatial.slice();
  encode(board, spatial, global, map);
  assert.deepEqual(spatial, cached);
});

test('초급과 기본 AI는 큰 돌을 잡을 기회를 놓치지 않는다', () => {
  const board = new Board(9, [0, 1, 9], [2, 10], 2);
  for (const level of [1, 2, 3]) {
    for (const x of [0, .5, .999]) assert.equal(choose(board, level, () => x), 18);
  }
  assert(board.play(18));
  assert.equal(board.captured.length, 3);
});

test('수읽기는 상대에게 유리한 응수를 피하고 지정한 횟수 안에서 끝난다', () => {
  const board = new Board(9);
  let calls = 0;
  function assess(b) {
    calls++;
    const policy = new Float32Array(82).fill(-20);
    policy[81] = -40;
    policy[20] = policy[60] = 0;
    policy[40] = b.moves.length ? 1 : -20;
    const advantage = b.moves[0] === 20 ? -1 : b.moves[0] === 60 ? 1 : 0;
    const value = b.turn === 1 ? advantage : -advantage;
    return {policy, value, score: 10 * value};
  }
  assert.equal(choose(board, 3, fixed, {evaluate: assess, visits: 6, milliseconds: Infinity}), 60);
  assert.equal(calls, 6);
  calls = 0;
  assert.equal(choose(board, 2, fixed, {evaluate: assess, milliseconds: 0}), 20);
  assert.equal(calls, 1);
});

test('끝내기에서 먼저 쉰 뒤 자기 집에 침입한 돌을 실제로 잡고 계가한다', () => {
  // The old computer passed six times and lost this 9x9 game by 2.5.
  // Both open liberties of the black stone in the top left must be filled.
  const board = Board.replay(9, [
    65,24,23,60,51,20,64,41,42,39,33,32,50,40,59,15,49,14,31,22,48,30,29,38,
    47,28,19,61,13,44,52,71,43,79,53,35,37,62,34,26,25,17,16,10,8,18,55,77,
    11,12,68,4,69,2,70,78,80,76,67,75,66,71,62,36,80,46,74,45,54,6,78,7,35,
    17,76,8,26,PASS,57,PASS,63,PASS,72,PASS,0,PASS,61
  ]);
  assert.deepEqual(board.area(), [0, 44, 41.5]);
  const reply = () => choose(board, 2, fixed, {evaluate, visits: 6, milliseconds: Infinity});
  for (let i = 0; i < 2; i++) {
    const move = reply();
    assert([1, 9].includes(move) && board.play(move));
    assert(board.play(PASS));
  }
  assert.equal(board.cells[0], 0);
  assert.equal(reply(), PASS);
  assert(board.play(PASS));
  assert.equal(board.winner, 2);
  assert.deepEqual(board.score, [0, 43, 44.5]);
});
