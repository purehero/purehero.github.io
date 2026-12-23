// Keep the 428-unit coordinate system of the original Ludo Maru board. The
// canvas backing store scales separately to the screen's physical resolution.
import {HOME, LAST_SHARED} from './match.mjs';
const quarter = [[1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0]];
const unit = 408 / 15;
const pixel = n => 10 + n * unit;
function rotate([x, y], turns) {
  for (let i = 0; i < turns; i++) [x, y] = [14 - y, x];
  return [x, y];
}
export const route = Array.from({length: 52}, (_, i) => rotate(quarter[i % 13], Math.floor(i / 13)));

export function position(color, index, step) {
  if (step < 0) return [pixel((color === 1 || color === 2 ? 11 : 2) + 2 * (index % 2)),
    pixel((color >= 2 ? 11 : 2) + 2 * Math.floor(index / 2))];
  const [x, y] = step <= LAST_SHARED ? route[(color * 13 + step) % 52] : rotate([step - 50, 7], color);
  const offset = step === HOME ? (index - 1.5) * .68 : 0;
  return [pixel(x + .5 - (y - 7) * offset), pixel(y + .5 + (x - 7) * offset)];
}

export function layout(game, active = false) {
  const groups = new Map(), legal = active ? game.legal() : [];
  const tokens = [];
  for (const [player, row] of game.tokens.entries()) {
    const {icon, color} = game.players[player];
    row.forEach((step, index) => {
      const [x, y] = position(color, index, step);
      const token = {player, index, x, y, icon, waiting: step < 0,
        r: unit * (step < 0 ? .74 : step === HOME ? .35 : .52),
        legal: player === game.turn && legal.includes(index)};
      tokens.push(token);
      const key = [x, y].join();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(token);
    });
  }
  // Stacks on safe squares remain visible and selectable.
  for (const group of groups.values()) if (group.length > 1) {
    const cols = Math.ceil(Math.sqrt(group.length)), rows = Math.ceil(group.length / cols);
    group.forEach((token, i) => {
      const colsHere = Math.min(cols, group.length - Math.floor(i / cols) * cols);
      token.x += (i % cols - (colsHere - 1) / 2) * unit / cols;
      token.y += (Math.floor(i / cols) - (rows - 1) / 2) * unit / cols;
      token.r = unit * .57 / cols;
    });
  }
  return tokens;
}

export function destinations(game) {
  const cells = new Map();
  for (const i of game.legal()) {
    const step = game.destination(i);
    const [x, y] = position(game.players[game.turn].color, i, step);
    cells.set([x, y].join(), {x, y, index: i, capture: game.victims(step).length > 0});
  }
  return [...cells.values()];
}

export function movement(before, after) {
  if (!before || !after || before.players.length !== after.players.length) return null;
  const player = before.turn;
  const index = before.tokens[player].findIndex((p, i) => after.tokens[player][i] > p);
  if (index < 0) return null;
  const prev = layout(before), next = layout(after);
  const start = prev[player * 4 + index], end = next[player * 4 + index];
  const points = [[start.x, start.y]], captured = [];
  for (let step = before.tokens[player][index] + 1; step < after.tokens[player][index]; step++) {
    points.push(position(before.players[player].color, index, step));
  }
  points.push([end.x, end.y]);
  prev.forEach((t, i) => {
    if (t.player !== player && !t.waiting && next[i].waiting) {
      captured.push({...t, land_x: next[i].x, land_y: next[i].y, land_r: next[i].r});
    }
  });
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i-1][0], points[i][1] - points[i-1][1]) / unit;
  }
  return {player, index, points, captured, duration: Math.max(.34, length * .18),
    cycles: Math.max(1, Math.round(length)), knock_duration: 1.1, impact: .19};
}
