import {pointName} from './rules.mjs';

const SIZE = 1200;
const stones = [null, new Image(), new Image()];
stones[1].src = './assets/stone1.png';
stones[2].src = './assets/stone2.png';
const clamp = (n, max) => Math.max(0, Math.min(n, max));
const stars = n => n === 9 ? [2, 4, 6] : n === 13 ? [3, 6, 9] : [3, 9, 15];

export class Goban {
  constructor(canvas, play, describe) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.play = play;
    this.describe = describe;
    this.hover = this.cursor = -1;
    canvas.width = canvas.height = SIZE;
    canvas.onpointerdown = e => {
      if (e.button !== 0 || !this.enabled || !e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      this.drag = e.pointerId;
      this.preview(this.point(e));
    };
    canvas.onpointermove = e => {
      if (!this.enabled || (!e.isPrimary && this.drag !== e.pointerId)) return;
      if (e.pointerType === 'mouse' || e.pointerId === this.drag) this.preview(this.point(e));
    };
    canvas.onpointerup = e => {
      if (this.drag !== e.pointerId) return;
      const p = this.point(e);
      this.drag = null;
      this.preview(-1);
      if (p >= 0 && this.enabled) play(p);
    };
    canvas.onpointercancel = () => { this.drag = null; this.preview(-1); };
    canvas.onpointerleave = () => { if (this.drag == null) this.preview(-1); };
    canvas.onblur = () => { this.cursor = -1; this.preview(-1); };
    canvas.onkeydown = e => this.key(e);
    for (const stone of stones.slice(1)) {
      if (!stone.complete) stone.addEventListener('load', () => {
        if (canvas.isConnected) this.paint();
      }, {once: true});
    }
  }
  update(board, {span = board.size, marks = [], pending = -1, hint = -1, wrong = -1, enabled = true}) {
    Object.assign(this, {board, span, marks, pending, hint, wrong, enabled});
    if (!enabled) this.hover = -1;
    this.step = SIZE / (span - 1 + (span < 9 ? 1.6 : 2));
    this.start = (SIZE - this.step * (span - 1)) / 2;
    this.canvas.style.cursor = enabled ? 'crosshair' : 'default';
    this.paint();
  }
  point(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) * SIZE / rect.width - this.start) / this.step);
    const y = Math.round(((e.clientY - rect.top) * SIZE / rect.height - this.start) / this.step);
    if (x < 0 || x >= this.span || y < 0 || y >= this.span) return -1;
    return x + this.board.size * y;
  }
  preview(p) {
    if (this.hover === p) return;
    this.hover = p;
    this.paint();
  }
  key(e) {
    if (!this.enabled || e.ctrlKey || e.altKey || e.metaKey) return;
    const vectors = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]};
    const n = this.board.size;
    if (this.cursor < 0) this.cursor = Math.floor(this.span / 2) * (n + 1);
    if (Object.hasOwn(vectors, e.key)) {
      const [dx, dy] = vectors[e.key];
      this.cursor = clamp(Math.floor(this.cursor / n) + dy, this.span - 1) * n +
        clamp(this.cursor % n + dx, this.span - 1);
      this.preview(this.cursor);
      this.describe(this.cursor, this.board.cells[this.cursor]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) this.play(this.cursor);
    } else return;
    e.preventDefault();
  }
  paint() {
    if (!this.board) return;
    const {ctx, span, board, start, step} = this;
    const n = board.size;
    const point = i => start + i * step;
    const xy = p => [point(p % n), point(Math.floor(p / n))];
    const last = board.moves.at(-1);
    const circle = (x, y, r, color, width = 0) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (width) { ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(); }
      else { ctx.fillStyle = color; ctx.fill(); }
    };
    const cross = (p, color) => {
      const [x, y] = xy(p), d = step * .16;
      ctx.strokeStyle = color;
      ctx.lineWidth = step * .069;
      ctx.beginPath();
      ctx.moveTo(x-d, y-d); ctx.lineTo(x+d, y+d);
      ctx.moveTo(x-d, y+d); ctx.lineTo(x+d, y-d);
      ctx.stroke();
    };
    ctx.clearRect(0, 0, SIZE, SIZE);
    const edge = span === n ? point(span - 1) : SIZE;
    ctx.fillStyle = '#462808';
    ctx.font = `600 ${Math.min(29, step * .36)}px system-ui`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < span; i++) {
      const v = point(i);
      ctx.strokeStyle = '#40210bec';
      ctx.lineWidth = i === 0 || i === n - 1 ? 3.9 : 2.25;
      ctx.beginPath();
      ctx.moveTo(start, v); ctx.lineTo(edge, v);
      ctx.moveTo(v, start); ctx.lineTo(v, edge);
      ctx.stroke();
      if (span === n) {
        const label = pointName(i, n)[0];
        for (const a of [start * .39, SIZE - start * .39]) {
          ctx.fillText(label, v, a);
          ctx.fillText(String(n - i), a, v);
        }
      }
    }
    for (const x of stars(n)) for (const y of stars(n)) {
      if (x >= span || y >= span || (n < 19 && ((x === (n-1)/2) !== (y === (n-1)/2)))) continue;
      circle(point(x), point(y), step * .095, '#2d1909');
    }
    const stone = (p, color, opacity = 1) => {
      const [x, y] = xy(p), d = step * .985;
      const image = stones[color];
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.shadowColor = '#301707a0';
      ctx.shadowOffsetY = step * .054; ctx.shadowOffsetX = step * .018;
      ctx.shadowBlur = step * .055;
      if (image.naturalWidth) ctx.drawImage(image, x - d / 2, y - d / 2, d, d);
      else circle(x, y, d * .48, color === 1 ? '#080909' : '#fff9ed');
      ctx.restore();
    };
    for (const [p, color] of board.cells.entries()) if (color && p % n < span && p < span * n) stone(p, color);
    if (last >= 0) {
      const [x, y] = xy(last);
      circle(x, y, step * .148, board.cells[last] === 1 ? '#fff9ed' : '#713716', step * .049);
    }
    for (const p of this.marks) if (board.cells[p]) cross(p, board.cells[p] === 1 ? '#ffdb91' : '#b73519');
    if (this.pending >= 0) {
      const [x, y] = xy(this.pending);
      ctx.strokeStyle = '#047a72'; ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x, SIZE);
      ctx.moveTo(0, y); ctx.lineTo(SIZE, y);
      ctx.stroke();
      stone(this.pending, board.turn, .83);
      circle(x, y, step * .46, '#02947b', step * .065);
    }
    if (this.hint >= 0) {
      const [x, y] = xy(this.hint);
      circle(x, y, step * .41, '#fff6da');
      circle(x, y, step * .34, '#087a6c');
      circle(x, y, step * .095, '#fff6da');
    }
    if (this.wrong >= 0) cross(this.wrong, '#b12816');
    if (this.hover >= 0 && this.enabled && this.hover !== this.pending && this.hover !== this.hint) {
      if (!board.cells[this.hover]) stone(this.hover, board.turn, .47);
      else circle(...xy(this.hover), step * .38, '#d95d3f', step * .05);
    }
  }
}
