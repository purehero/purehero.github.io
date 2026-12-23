import {PASS} from './rules.mjs';
import {search} from './search.mjs';

// Lightweight reader for the introductory level and browsers without SIMD.
function position(b) {
  const chains = [], eyes = new Map(), territory = new Set();
  const {cells, adjacent, size} = b;
  for (let p = 0; p < cells.length; ++p) {
    if (!cells[p] || chains[p]) continue;
    const {group, free} = b.region(p);
    const chain = {size: group.size, liberties: free.size, eyes: 0};
    for (const q of group) chains[q] = chain;
  }
  for (let p = 0; p < cells.length; ++p) {
    if (cells[p]) continue;
    const near = adjacent[p], color = cells[near[0]];
    if (!color || !near.every(q => cells[q] === color)) continue;
    let hostile = 0;
    for (const q of near) {
      if (Math.abs(q - p) !== size) continue;
      if (p % size && cells[q - 1] === 3 - color) hostile++;
      if (p % size < size - 1 && cells[q + 1] === 3 - color) hostile++;
    }
    if (hostile > Number(near.length === 4)) continue;
    eyes.set(p, color);
    const chain = chains[near[0]];
    if (near.every(q => chains[q] === chain)) chain.eyes++;
  }
  const opening = b.moves.length < Math.floor(cells.length / 8);
  if (!opening) {
    const seen = new Set();
    for (let p = 0; p < cells.length; p++) {
      if (cells[p] || seen.has(p)) continue;
      const {group, border} = b.region(p);
      for (const q of group) seen.add(q);
      if (group.size > 10 || border.size !== 1) continue;
      const safe = [...group].every(q => adjacent[q].every(r =>
        !cells[r] || chains[r].eyes >= 2 || (cells[r] === b.turn && chains[r].liberties >= 3)));
      if (safe) for (const q of group) territory.add(q);
    }
  }
  return {chains, eyes, territory, opening};
}

function emptyCorner(b, x, y) {
  const n = b.size, w = n === 9 ? 4 : 6;
  const left = x < n / 2 ? 0 : n - w, top = y < n / 2 ? 0 : n - w;
  for (let j = top; j < top + w; j++)
    for (let i = left; i < left + w; i++) if (b.cells[j * n + i]) return false;
  return true;
}

function shapeValue(b, p, opening) {
  const n = b.size, x = p % n, y = Math.floor(p / n);
  const dx = Math.min(x, n - x - 1), dy = Math.min(y, n - y - 1);
  const line = Math.min(dx, dy), corner = Math.max(dx, dy);
  if (opening && corner <= 3 && line >= 2 && emptyCorner(b, x, y)) {
    if (n === 9 && corner === 2) return 9;
    if (n > 9 && corner === 3) return line === 3 ? 9 : 8.6;
  }
  let own = 0, rival = 0, shape = 0;
  for (let j = Math.max(0, y - 5); j < Math.min(n, y + 6); j++) {
    const v = Math.abs(j - y);
    for (let i = Math.max(0, x - 5 + v); i < Math.min(n, x + 6 - v); i++) {
      const color = b.cells[j * n + i];
      if (!color) continue;
      const u = Math.abs(i - x), d = u + v;
      if (color === b.turn) own += 6 - d;
      else rival += 6 - d;
      if (line === 2 || line === 3) {
        if (d === 3 && Math.min(u, v) === 1) shape = 2.3;
        else if (d >= 3 && Math.min(u, v) === 0) shape = Math.max(shape, color === b.turn ? 1.8 : 1);
      }
    }
  }
  const frontier = Math.min(5, Math.min(own, rival) * .55);
  let value = 3 + frontier - .42 * Math.abs(own - rival);
  if (opening) value += shape + (line === 2 || line === 3 ? 2.5 : 0) - .5 * frontier;
  if (line < 2) value -= (2 - line) * (opening ? 2 : .9);
  return value;
}

export function candidates(b) {
  const {chains, eyes, territory, opening} = position(b), options = [];
  const trial = b.copy();
  for (let p = 0; p < b.cells.length; ++p) {
    if (b.cells[p]) continue;
    let allies = 0, rivals = 0, saved = 0, weak = 0, attack = 0, threatened = 0;
    const touched = new Set();
    for (const q of b.adjacent[p]) {
      const group = chains[q];
      if (!group || touched.has(group) || group.eyes >= 2) continue;
      touched.add(group);
      if (b.cells[q] === b.turn) {
        allies++;
        if (group.liberties === 1) saved += group.size;
        if (group.liberties === 2) weak++;
      } else {
        rivals++;
        if (group.liberties === 2) { attack += group.size; threatened++; }
      }
    }
    if (eyes.get(p) === b.turn && !saved) continue;
    if (!trial.play(p)) continue;
    const captured = trial.captured.length;
    const {group, free} = trial.region(p);
    // A capture followed by a larger immediate recapture is a snapback.
    // A genuine ko is different because recapture is illegal there.
    const snapback = free.size === 1 && captured && group.size > captured &&
      trial.copy().play(free.values().next().value);
    // Discard the hypothetical move while retaining the parent's superko set.
    trial.history.delete(trial.key());
    trial.cells.set(b.cells);
    trial.turn = b.turn;
    trial.taken[b.turn] -= captured;
    trial.moves.pop();
    if (snapback || (free.size === 1 && !captured)) continue;
    if (!saved && !captured && (eyes.has(p) || territory.has(p))) continue;
    let value = shapeValue(b, p, opening);
    if (allies || rivals) value -= opening ? 3.5 : 1;
    if (allies >= 2 && rivals) value += 5;
    if (rivals >= 2 && free.size >= 2) value += 4;
    if (saved || captured) value = Math.max(value, 0);
    value += 16 * captured + 14 * saved + 3 * weak + 3 * Math.min(attack, 5);
    if (threatened >= 2) value += 10;
    if (saved && free.size >= 3) value += 5;
    if (free.size === 1) value -= 5 * group.size;
    else if (free.size === 2) value -= 1.5;
    if (value >= 1 || captured || saved || (allies && rivals)) options.push({value, p});
  }
  return options.sort((a, b) => b.value - a.value);
}

function replyCost(b, p) {
  const next = b.copy();
  next.play(p);
  let worst = 0;
  for (const reply of candidates(next).slice(0, 2)) {
    const after = next.copy();
    after.play(reply.p);
    const gain = candidates(after)[0]?.value ?? 0;
    worst = Math.max(worst, reply.value - .65 * gain);
  }
  return worst;
}

export function choose(board, level, random = Math.random, options = {}) {
  if (board.winner) return PASS;
  if (board.moves.at(-1) === PASS) {
    const score = board.area();
    if (score[board.turn] > score[3 - board.turn]) return PASS;
  }
  if (level > 1 && options.evaluate) return search(board, options.evaluate, level, random, options);
  const top = candidates(board).slice(0, level === 3 ? 6 : 12);
  if (!top.length) return PASS;
  if (level === 1) {
    // Vary comparable moves without occasionally ignoring a large capture.
    const close = top.slice(0, 4).filter(m => m.value >= top[0].value - 1.5);
    return close[Math.floor(random() * close.length)].p;
  }
  let best = -Infinity, move = PASS;
  for (const {value, p} of top) {
    const score = value + random() * .8 - (level === 3 ? .8 * replyCost(board, p) : 0);
    if (score > best) { move = p; best = score; }
  }
  return move;
}
