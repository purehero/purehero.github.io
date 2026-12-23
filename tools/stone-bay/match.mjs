// Compare a stand-alone baseline choose() module with the shipped computer.
import {readFileSync} from 'node:fs';
import {Board, SIZES} from '../../apps/stone-bay/rules.mjs';
import {choose} from '../../apps/stone-bay/computer.mjs';
import {createNetwork} from '../../apps/stone-bay/neural.mjs';

const [baseline, ...args] = process.argv.slice(2);
const [size = 9, level = 2, pairs = 1] = args.map(Number);
if (!baseline || !SIZES.includes(size) || ![1, 2, 3].includes(level) ||
    !Number.isSafeInteger(pairs) || pairs < 1) {
  throw new Error('Usage: node tools/stone-bay/match.mjs /absolute/path/to/old.mjs [size] [level] [pairs]');
}
const {choose: before} = await import(baseline);
const read = name => readFileSync(new URL('../../apps/stone-bay/assets/' + name, import.meta.url));
const evaluate = level === 1 ? null : await createNetwork(read('infer.wasm'), read('b10c128.bin'));

function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}

const results = {wins: 0, losses: 0, unfinished: 0};
for (let i = 1; i <= pairs; i++) {
  for (const side of [1, 2]) {
    const seed = i * 5710 + 919;
    const cur = random(seed), prev = random(seed + 128);
    const board = new Board(size);
    while (!board.winner && board.moves.length < Math.ceil(size * size * 2.25)) {
      const p = board.turn === side ? choose(board, level, cur, {evaluate}) : before(board, level, prev);
      if (!board.play(p)) throw new Error(`Illegal move ${p} after ${board.moves}`);
    }
    const outcome = !board.winner ? 'unfinished' : board.winner === side ? 'wins' : 'losses';
    results[outcome]++;
    const area = board.score ?? board.area();
    console.log({seed, side, outcome, moves: board.moves.length, margin: area[side] - area[3 - side]});
  }
}
console.log({size, level, ...results});
