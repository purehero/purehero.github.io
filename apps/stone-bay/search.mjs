import {PASS} from './rules.mjs';

function margin(board) {
  const area = board.score ?? board.area();
  return area[board.turn] - area[3 - board.turn];
}

// The trained policy can pass with dead enemy strings still on the board.
// Stone Bay counts them until actually removed. Prefer safe liberties of
// those strings, or a neutral border point if the current count would lose.
function cleanup(board, {chains, ownership, policy, area}, behind) {
  const options = new Map();
  for (const chain of chains.groups) {
    if (chain.color === board.turn) continue;
    const dead = area[chain.anchor] === board.turn || ownership[chain.anchor] > .72;
    if (!dead && (chain.free.size > 1 || ownership[chain.anchor] < -.35)) continue;
    if (chain.free.size > 8) continue;
    for (const p of chain.free) {
      const priority = chain.group.size / chain.free.size + (chain.free.size === 1 ? 20 : 0);
      options.set(p, Math.max(options.get(p) ?? 0, priority));
    }
  }
  if (behind) {
    for (let p = 0; p < area.length; p++) {
      if (!area[p] && Math.abs(ownership[p]) < .8 && !options.has(p)) options.set(p, 0);
    }
  }
  let best = -Infinity, move = PASS;
  for (const [p, priority] of options) {
    const next = board.copy();
    if (!next.play(p)) continue;
    const {free, group} = next.region(p);
    if (free.size === 1 && next.captured.length <= group.size) continue;
    const score = priority + .2 * Math.min(free.size, 4) + .4 * policy[p];
    if (score > best) { best = score; move = p; }
  }
  return move;
}

function expand(board, estimate, gap) {
  const {policy} = estimate;
  const pass = board.cells.length;
  const points = [];
  for (let p = 0; p < pass; p++) if (!board.cells[p]) points.push(p);
  points.sort((a,b) => policy[b] - policy[a]);
  const edges = [];
  let best = -Infinity, sum = 0;
  for (const move of points) {
    if (edges.length === 32 || policy[move] < best - 8) break;
    const next = board.copy();
    if (!next.play(move)) continue;
    if (!edges.length) {
      best = policy[move];
      if (policy[pass] >= best) {
        const finish = cleanup(board, estimate, (gap ?? margin(board)) < 0);
        if (finish !== PASS || board.moves.length > pass * .4) {
          return [{move: finish, prior: 1, visits: 0, total: 0}];
        }
      }
    }
    const prior = Math.exp((policy[move] - best) / 1.1);
    edges.push({move, prior, visits: 0, total: 0});
    sum += prior;
  }
  if (!edges.length) return [{move: PASS, prior: 1, visits: 0, total: 0}];
  for (const edge of edges) edge.prior /= sum;
  return edges;
}

function select(node) {
  const explore = 1.45 * Math.sqrt(node.visits);
  const unvisited = node.value - .16;
  let best = -Infinity, selected;
  for (const edge of node.edges) {
    const q = edge.visits ? edge.total / edge.visits : unvisited;
    const score = q + explore * edge.prior / (1 + edge.visits);
    if (score > best) { best = score; selected = edge; }
  }
  return selected;
}

// Neural-guided Monte Carlo tree search. Every node's values are expressed
// from the side to move there, so an opponent's good reply lowers our value.
// Score gain still matters after win probability has nearly saturated.
export function search(board, evaluate, level, random, {
  visits = level === 3 ? 64 : 6,
  milliseconds = level === 3 ? 1350 : 330
} = {}) {
  const start = performance.now(), end = start + milliseconds;
  const orientation = Math.floor(random() * 8);
  let target;
  function node(b, history) {
    const gap = b.winner || b.moves.at(-1) === PASS ? margin(b) : null;
    if (b.winner || gap > 0) {
      return {value: Math.sign(gap), visits: 1, edges: []};
    }
    const estimate = evaluate(b, orientation, history);
    const {score, value, history: recent} = estimate;
    target ??= score;
    const center = board.turn === b.turn ? target : -target;
    const utility = .65 * value + .35 * Math.tanh((score - center) / (.7 * b.size));
    return {board: b, visits: 1, value: utility, history: recent, edges: expand(b, estimate, gap)};
  }
  function visit(parent) {
    if (!parent.edges.length) return parent.value;
    const edge = select(parent);
    let result;
    if (edge.child) result = -visit(edge.child);
    else {
      const child = parent.board.copy();
      child.play(edge.move);
      edge.child = node(child, parent.history);
      result = -edge.child.value;
    }
    edge.total += result;
    edge.visits++;
    parent.visits++;
    return result;
  }

  const root = node(board);
  if (!root.edges.length) return PASS;
  if (root.edges.length === 1) return root.edges[0].move;
  const cost = performance.now() - start;
  while (root.visits < visits && performance.now() + cost * .7 < end) visit(root);
  return root.edges.reduce((best, edge) => edge.visits > best.visits ? edge : best).move;
}
