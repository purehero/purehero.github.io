import {Match} from './match.mjs';
import {movement} from './geometry.mjs';

const randomRoll = () => {
  const byte = new Uint8Array(1);
  do { crypto.getRandomValues(byte); } while (byte[0] >= 252);
  return byte[0] % 6 + 1;
};

// Only the local table or the room host advances time, rolls dice and moves.
// A revision identifies a particular opportunity to act, including animations.
export class Table {
  constructor(game, changed, {now = () => performance.now(), roll = randomRoll, lesson = false} = {}) {
    Object.assign(this, {game, changed, now, roll, lesson});
    this.revision = this.round = 1;
    this.rolling = -1;
    this.motion = null;
    this.schedule();
  }
  get locked() { return this.rolling >= 0 || !!this.motion; }
  get automatic() { return !this.lesson && this.game.equivalent() >= 0; }
  get remaining() { return Math.max(0, Math.ceil(this.deadline - this.now())); }
  get timed() { return !this.lesson && this.game.players.filter(p => !p.bot).length > 1; }
  get packet() {
    return {phase: 'game', state: this.game.snapshot(), winner: this.game.winner,
      revision: this.revision, round: this.round, turn_ms: this.remaining, rolling: this.rolling,
      locked: this.locked};
  }
  schedule() {
    const {game} = this;
    this.deadline = this.autoAt = 0;
    if (game.ended || this.locked) return;
    if (!this.lesson && game.players[game.turn].bot) this.autoAt = this.now() + (game.die ? 580 : 850);
    else if (this.automatic) this.autoAt = this.now() + 450;
    else if (this.timed) this.deadline = this.now() + (game.die ? 15000 : 10000);
  }
  commit() {
    this.revision++;
    this.schedule();
    this.changed();
  }
  action(seat, revision, kind, index) {
    const game = this.game;
    if (this.locked || game.ended || this.revision !== revision || game.turn !== seat ||
        game.players[seat].bot || this.automatic || (this.deadline && !this.remaining)) return false;
    if (kind === 'roll' && !game.die) return this.beginRoll();
    if (kind === 'move' && game.legal().includes(index)) return this.move(index);
    return false;
  }
  beginRoll() {
    this.rolling = this.game.turn;
    this.until = this.now() + 720;
    this.commit();
    return true;
  }
  move(index) {
    const before = Match.restore(this.game.snapshot());
    if (!this.game.move(index)) return false;
    const move = this.motion = movement(before, this.game);
    this.until = this.now() + 1000 * (move.duration + (move.captured.length ? move.knock_duration : 0));
    this.commit();
    return true;
  }
  tick() {
    const now = this.now(), game = this.game;
    if (this.locked && now >= this.until) {
      if (this.rolling >= 0) {
        this.rolling = -1;
        game.roll(this.roll());
      }
      this.motion = null;
      this.commit();
    } else if (!this.locked && !game.ended &&
        ((this.autoAt && now >= this.autoAt) || (this.deadline && now >= this.deadline))) {
      if (game.die) this.move(game.botMove());
      else this.beginRoll();
    }
  }
  replace(seat) {
    if (seat < 1 || !this.game.players[seat] || this.game.players[seat].bot) return;
    Object.assign(this.game.players[seat], {bot: true, nickname: ''});
    this.commit();
  }
  rematch() {
    if (this.locked || !this.game.ended) return;
    this.game = this.game.rematch();
    this.round++;
    this.commit();
  }
}
