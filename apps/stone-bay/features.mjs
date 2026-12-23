import {Board, PASS} from './rules.mjs';

// Read atari escapes and forced ladders. A defender can extend the string or
// capture a neighbouring attacker. When the read is inconclusive, never mark
// the string as captured. Work is bounded even for crowded positions.
function ladder(board, anchor, chain, budget) {
  const color = board.cells[anchor];
  const limit = 2 * board.size + 10;
  let nodes = 100;
  function caught(b, defend, ply) {
    if (!b.cells[anchor]) return true;
    if (ply > limit || --nodes < 0 || --budget.left < 0) return false;
    const {group, free} = b.region(anchor);
    if (free.size > (defend ? 1 : 2)) return false;
    if (defend) {
      const seen = new Set();
      for (const s of group) for (const q of b.adjacent[s]) {
        if (b.cells[q] !== 3 - color || seen.has(q)) continue;
        const enemy = b.region(q);
        for (const r of enemy.group) seen.add(r);
        if (enemy.free.size === 1) free.add(enemy.free.values().next().value);
      }
    }
    for (const move of free) {
      const next = b.copy();
      next.turn = defend ? color : 3 - color;
      if (!next.play(move)) continue;
      const captured = caught(next, !defend, ply + 1);
      if (defend && !captured) return false;
      if (!defend && captured) return true;
    }
    return defend;
  }
  if (chain.free.size === 1) return caught(board, true, 0) ? [] : null;
  const attacks = [];
  for (const move of chain.free) {
    const next = board.copy();
    next.turn = 3 - color;
    if (next.play(move) && caught(next, true, 0)) attacks.push(move);
  }
  return attacks.length ? attacks : null;
}

function strings(board) {
  const groups = [], at = new Array(board.cells.length);
  for (let p = 0; p < board.cells.length; p++) {
    if (!board.cells[p] || at[p]) continue;
    const {group, free} = board.region(p);
    const chain = {anchor: p, color: board.cells[p], group, free};
    for (const q of group) at[q] = chain;
    groups.push(chain);
  }
  return {groups, at};
}

function ladders(board, groups) {
  const stuck = new Uint8Array(board.cells.length), targets = new Set();
  const budget = {left: 600};
  for (const chain of groups) {
    if (chain.free.size > 2 || budget.left <= 0) continue;
    const attacks = ladder(board, chain.anchor, chain, budget);
    if (!attacks) continue;
    for (const q of chain.group) stuck[q] = 1;
    if (chain.color !== board.turn) for (const move of attacks) targets.add(move);
  }
  return {stuck, targets};
}

// Find pass-alive strings by Benson's two vital regions test. This is an
// input to the net, not a change to Stone Bay's explicit-capture scoring.
function markArea(board, {groups, at}, color, area) {
  const {cells, adjacent} = board;
  const alive = new Set(groups.filter(g => g.color === color));
  if (!alive.size) return;
  const seen = new Uint8Array(cells.length), regions = [];
  for (let p = 0; p < cells.length; p++) {
    if (seen[p] || cells[p]) continue;
    const points = [p], border = new Set();
    let vital, internal = 0, opponent = false;
    seen[p] = 1;
    for (const q of points) {
      const near = [];
      for (const r of adjacent[q]) {
        if (cells[r] === color) {
          border.add(at[r]);
          near.push(at[r]);
        } else if (!seen[r]) {
          seen[r] = 1;
          points.push(r);
        }
      }
      if (!near.length) internal++;
      if (cells[q]) opponent = true;
      else vital = vital ? vital.filter(chain => near.includes(chain)) : [...new Set(near)];
    }
    // A completely enclosed empty component belongs to its boundary colour.
    if (!opponent) for (const q of points) if (!area[q]) area[q] = color;
    regions.push({points, border: [...border], vital, internal});
  }
  for (;;) {
    const count = new Map();
    for (const r of regions) {
      if (r.border.every(chain => alive.has(chain))) {
        for (const chain of r.vital) count.set(chain, (count.get(chain) ?? 0) + 1);
      }
    }
    const before = alive.size;
    for (const chain of alive) if ((count.get(chain) ?? 0) < 2) alive.delete(chain);
    if (alive.size === before) break;
  }
  for (const r of regions) {
    if (r.internal <= 1 && r.border.every(chain => alive.has(chain))) {
      for (const q of r.points) area[q] = color;
    }
  }
}

function previousLadders(board, current) {
  // Positional superko makes the insertion order a unique list of boards.
  // Passes have no entry. Restore at most two earlier positions.
  const keys = [...board.history], earlier = [];
  let index = keys.length - 1, last = current;
  for (let i = 1; i <= 2; i++) {
    if (board.moves.at(-i) >= 0 && index > 0) {
      const b = new Board(board.size);
      const key = keys[--index];
      for (let j = 0; j < key.length; j++) b.cells[j] = key.charCodeAt(j);
      b.history = new Set(keys.slice(0, index + 1));
      last = ladders(b, strings(b).groups).stuck;
    }
    earlier.push(last);
  }
  return earlier;
}

const maps = new Map();
export function symmetry(size, id) {
  const key = size * 8 + id;
  if (!maps.has(key)) {
    maps.set(key, Uint16Array.from({length:size*size}, (_, p) => {
      let x = p % size, y = Math.floor(p / size);
      if (id & 1) x = size - 1 - x;
      if (id & 2) y = size - 1 - y;
      return id & 4 ? y + x*size : x + y*size;
    }));
  }
  return maps.get(key);
}

// KataGo input version 7, specialised to positional superko, no suicide,
// area scoring and a fixed 6.5 komi. Spatial features are NHWC.
export function encode(board, input, global, map, history) {
  const {cells, turn, moves} = board;
  const chains = strings(board);
  const {stuck, targets} = ladders(board, chains.groups);
  const [last, previous] = history ?? previousLadders(board, stuck);
  const area = cells.slice();
  markArea(board, chains, 1, area);
  markArea(board, chains, 2, area);

  input.fill(0);
  global.fill(0);
  for (let p = 0; p < cells.length; p++) {
    const i = map[p] * 22;
    input[i] = 1;
    if (cells[p]) {
      input[i + (cells[p] === turn ? 1 : 2)] = 1;
      const liberties = chains.at[p].free.size;
      if (liberties <= 3) input[i + 2 + liberties] = 1;
    }
    input[i + 14] = stuck[p];
    input[i + 15] = last[p];
    input[i + 16] = previous[p];
    if (area[p]) input[i + (area[p] === turn ? 18 : 19)] = 1;
  }
  for (const move of targets) input[map[move] * 22 + 17] = 1;
  // Only a capture can recreate a previous position under these rules.
  for (const chain of chains.groups) {
    if (chain.color === turn || chain.free.size !== 1) continue;
    const p = chain.free.values().next().value;
    if (!board.copy().play(p)) input[map[p] * 22 + 6] = 1;
  }
  for (let i = 0; i < 5 && i < moves.length; i++) {
    const p = moves.at(-i-1);
    if (p === PASS) global[i] = 1;
    else input[map[p] * 22 + 9 + i] = 1;
  }
  global[5] = (turn === 2 ? 6.5 : -6.5) / 20;
  global[6] = 1;
  global[7] = .5;
  global[14] = Number(moves.at(-1) === PASS);
  global[18] = turn === 2 ? -.5 : .5; // Komi parity for odd board sizes.
  return {history:[stuck, last], chains, area};
}
