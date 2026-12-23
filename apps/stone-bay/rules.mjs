// Coordinates, komi and positional superko match Stone Bay's rules.gd.
export const PASS = -1, RESIGN = -2;
export const SIZES = [9, 13, 19];
export const pointName = (p, size) => 'ABCDEFGHJKLMNOPQRST'[p % size] + (size - Math.floor(p / size));
const grids = new Map(SIZES.map(size => [size, Array.from({length: size ** 2}, (_, p) => {
  const near = [];
  if (p >= size) near.push(p - size);
  if (p < size * (size - 1)) near.push(p + size);
  if (p % size) near.push(p - 1);
  if (p % size < size - 1) near.push(p + 1);
  return near;
})]));

export class Board {
  constructor(size = 19, black = [], white = [], first = 1) {
    if (!grids.has(size)) throw new RangeError('Invalid board size');
    this.size = size;
    this.adjacent = grids.get(size);
    this.cells = new Uint8Array(size * size);
    for (const p of black) this.cells[p] = 1;
    for (const p of white) this.cells[p] = 2;
    this.history = new Set([this.key()]);
    this.moves = [];
    this.turn = first;
    this.captured = [];
    this.taken = [0, 0, 0];
    this.winner = 0;
    this.score = null;
  }
  key() { return String.fromCharCode(...this.cells); }

  static replay(size, moves) {
    if (!SIZES.includes(size) || !Array.isArray(moves)) return null;
    const b = new Board(size);
    for (const p of moves) if (!b.play(p)) return null;
    return b;
  }

  copy() {
    const b = Object.create(Board.prototype);
    return Object.assign(b, this, {
      cells: this.cells.slice(), moves: this.moves.slice(), taken: this.taken.slice(),
      history: new Set(this.history)
    });
  }

  // Connected stones (or empty points) and the colours and liberties at their edge.
  region(start) {
    const group = new Set([start]), border = new Set(), free = new Set();
    const color = this.cells[start];
    for (const p of group) {
      for (const q of this.adjacent[p]) {
        const next = this.cells[q];
        if (next === color) group.add(q);
        else {
          border.add(next);
          if (!next) free.add(q);
        }
      }
    }
    return {group, border, free};
  }

  area() {
    const score = [0, 0, 6.5];
    const seen = new Set();
    for (let i = 0; i < this.cells.length; i++) {
      if (this.cells[i]) score[this.cells[i]]++;
      else if (!seen.has(i)) {
        const {group, border} = this.region(i);
        for (const p of group) seen.add(p);
        if (border.size === 1) score[border.values().next().value] += group.size;
      }
    }
    return score;
  }

  // The AI probes many candidate moves. Only commit a legal position to history.
  play(p) {
    if (this.winner || !Number.isInteger(p) || p < RESIGN || p >= this.cells.length) return false;
    const removed = [];
    if (p === RESIGN) this.winner = 3 - this.turn;
    else if (p === PASS) {
      if (this.moves.at(-1) === PASS) {
        this.score = this.area();
        this.winner = this.score[1] > this.score[2] ? 1 : 2;
      }
    } else {
      if (this.cells[p]) return false;
      this.cells[p] = this.turn;
      for (const q of this.adjacent[p]) {
        if (this.cells[q] !== 3 - this.turn) continue;
        const {group, free} = this.region(q);
        if (free.size) continue;
        for (const r of group) {
          this.cells[r] = 0;
          removed.push(r);
        }
      }
      const key = this.key();
      if (this.history.has(key) || !this.region(p).free.size) {
        this.cells[p] = 0;
        for (const r of removed) this.cells[r] = 3 - this.turn;
        return false;
      }
      this.history.add(key);
      this.taken[this.turn] += removed.length;
    }
    this.captured = removed;
    this.moves.push(p);
    this.turn = 3 - this.turn;
    return true;
  }
}

export class Problem {
  constructor(data) {
    const [kill, span, black, white, paths] = Array.isArray(data) ? data
      : [false, 19, data.black, data.white, data.paths];
    this.task = Array.isArray(data) ? null : data;
    this.board = new Board(19, black, white, data.color || 1);
    this.kill = kill;
    this.span = span;
    this.paths = paths;
    this.done = false;
  }
  get hint() { return this.done ? null : this.paths[0][this.board.moves.length]; }
  submit(p) {
    if (this.done) return false;
    const n = this.board.moves.length;
    const paths = this.paths.filter(path => path[n] === p);
    if (!paths.length || !this.board.play(p)) return false;
    this.paths = paths;
    this.done = paths[0].length === n + 1;
    if (!this.done) this.board.play(paths[0][n + 1]);
    return true;
  }
}
