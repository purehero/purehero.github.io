// Serialized field names, seat order, Korean event keys and distances match
// scripts/match.gd in Ludo Maru. Hosts alone roll dice and advance a turn.
export const COLORS = [3, 0, 1, 2];
export const BASE = -1, HOME = 56, LAST_SHARED = 50;
export const AGAIN = ' 한 번 더 굴려요.';
export const PICK = '화살표가 표시된 말을 골라 주세요.';
export const ASSIST = '{n}번 플레이어는 다음 차례에 6이 나와요!';
export const safe = cell => [0, 8].includes(cell % 13);
export const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
export const validName = name => typeof name === 'string' && name === name.trim() &&
  [...name].length <= 16 && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(name);

export class Match {
  constructor(players, {quick = false, assist = true, rankAll = false} = {}) {
    this.players = players.map(({slot, bot, icon, nickname}, i) => ({
      slot: slot ?? i, color: COLORS[slot ?? i], bot: !!bot, icon: icon ?? i, nickname: nickname || ''
    }));
    this.tokens = players.map(() => [quick ? 0 : BASE, BASE, BASE, BASE]);
    this.player_dice = players.map(() => 0);
    this.start_misses = players.map(() => 0);
    this.quick_start = quick;
    this.start_assist = assist;
    this.rank_mode = Number(rankAll);
    this.finish_order = [];
    this.turn = this.die = this.shown_die = this.sixes = 0;
    this.message = '';
    this.winner = -1;
  }

  shared(seat, pos) { return (this.players[seat].color * 13 + pos) % 52; }
  get row() { return this.tokens[this.turn]; }
  get ended() { return this.winner >= 0; }
  get waiting() { return this.row.includes(BASE) && this.row.every(p => p === BASE || p === HOME); }
  get assistDue() {
    return this.start_assist && !this.die && !this.sixes && !this.ended &&
      this.start_misses[this.turn] === 3 && this.waiting;
  }
  legal() {
    if (!this.die || this.ended) return [];
    return [0, 1, 2, 3].filter(i => this.row[i] === BASE
      ? this.die === 6 : this.row[i] + this.die <= HOME);
  }
  equivalent() {
    const legal = this.legal();
    return legal.length && legal.every(i => this.row[i] === this.row[legal[0]]) ? legal[0] : -1;
  }
  destination(i) { return this.row[i] === BASE ? 0 : this.row[i] + this.die; }
  victims(dest) {
    if (dest > LAST_SHARED || dest < 0) return [];
    const square = this.shared(this.turn, dest);
    if (safe(square)) return [];
    const hits = [];
    this.tokens.forEach((row, seat) => {
      if (seat === this.turn) return;
      row.forEach((p, i) => {
        if (p >= 0 && p <= LAST_SHARED && this.shared(seat, p) === square) hits.push({seat, i});
      });
    });
    return hits;
  }
  nextSeat(direction = 1) {
    for (let i = 1; i <= 4; ++i) {
      const slot = (this.players[this.turn].slot + i * direction + 4) % 4;
      const seat = this.players.findIndex(p => p.slot === slot);
      if (seat >= 0 && !this.finish_order.includes(seat)) return seat;
    }
    return this.turn;
  }
  endTurn(extra) {
    this.die = 0;
    if (extra) this.message += AGAIN;
    else {
      this.sixes = 0;
      this.turn = this.nextSeat();
    }
  }
  roll(value) {
    if (this.die || this.ended || !int(value, 1, 6)) return false;
    const assisted = this.assistDue;
    if (assisted) value = 6;
    if (this.start_assist) {
      if (value === 6 || !this.waiting) this.start_misses[this.turn] = 0;
      else if (!this.sixes) this.start_misses[this.turn]++;
    }
    this.shown_die = this.die = this.player_dice[this.turn] = value;
    this.sixes = value === 6 ? this.sixes + 1 : 0;
    if (this.sixes === 3) {
      this.message = '한 차례에 6이 세 번 나와 차례가 넘어갔어요.';
      this.endTurn(false);
    } else if (!this.legal().length) {
      this.message = this.start_misses[this.turn] === 3 ? ASSIST : '움직일 수 있는 말이 없어요.';
      this.endTurn(value === 6);
    } else this.message = assisted ? '출발 도움으로 6이 나왔어요.' : PICK;
    return true;
  }
  move(i) {
    if (!this.legal().includes(i)) return false;
    const start = this.row[i], dest = this.destination(i), hits = this.victims(dest);
    this.row[i] = dest;
    for (const victim of hits) this.tokens[victim.seat][victim.i] = BASE;
    if (this.row.every(p => p === HOME)) {
      this.finish_order.push(this.turn);
      this.message = '말 네 개가 모두 결승에 도착했어요!';
      this.die = this.sixes = 0;
      if (!this.rank_mode || this.players.length === 2) this.winner = this.turn;
      else if (this.finish_order.length === this.players.length - 1) {
        this.finish_order.push(this.nextSeat());
        this.winner = this.finish_order[0];
        this.message = '모든 순위가 확정됐어요!';
      } else this.endTurn(false);
    } else {
      this.message = dest === HOME ? '말 하나가 결승에 도착했어요!' :
        hits.length ? '상대 말을 잡아 대기 자리로 돌려보냈어요.' :
        start === BASE ? '말 하나가 출발했어요.' : '말을 옮겼어요.';
      this.endTurn(this.die === 6);
    }
    return true;
  }
  botMove() {
    let best = -1, bestScore = -1;
    for (const i of this.legal()) {
      const dest = this.destination(i);
      let score = dest;
      if (dest === HOME) score += 100;
      else if (this.row[i] === BASE) score += 45;
      else if (dest <= LAST_SHARED) score += safe(this.shared(this.turn, dest)) ? 12 : this.victims(dest).length * 80;
      if (score > bestScore) { best = i; bestScore = score; }
    }
    return best;
  }
  rematch() {
    return new Match(this.players, {quick: this.quick_start, rankAll: !!this.rank_mode, assist: this.start_assist});
  }
  snapshot() {
    const {winner, ...state} = this;
    return {version: 1, ranking_pending: false, ...structuredClone(state)};
  }
  // Validate both local saves and untrusted snapshots from a remote host.
  static restore(data, winner = -1) {
    if (data?.version !== 1 || !Array.isArray(data.players)) return null;
    const n = data.players.length, list = (a, len) => Array.isArray(a) && a.length === len;
    if (!int(n, 2, 4) || !int(winner, -1, n - 1) || !int(data.turn, 0, n - 1) ||
        !int(data.die, 0, 6) || !int(data.shown_die, 0, 6) || !int(data.sixes, 0, 2) ||
        !int(data.rank_mode, 0, 1) || data.ranking_pending !== false ||
        typeof data.quick_start !== 'boolean' || typeof data.start_assist !== 'boolean' ||
        typeof data.message !== 'string' || data.message.length > 150 ||
        !list(data.tokens, n) || !list(data.player_dice, n) || !list(data.start_misses, n)) return null;
    const ranks = data.finish_order;
    if (!Array.isArray(ranks) || ranks.length > (winner < 0 ? n - 2 : n) ||
        ranks.some(i => !int(i, 0, n - 1)) || new Set(ranks).size !== ranks.length) return null;
    if (winner < 0 ? ranks.includes(data.turn) : ranks[0] !== winner || data.die ||
        ![1, n].includes(ranks.length) || data.turn !== ranks[Math.max(0, ranks.length - 2)]) return null;
    const used = new Set();
    for (let i = 0; i < n; ++i) {
      const p = data.players[i], row = data.tokens[i];
      if (!p || typeof p.bot !== 'boolean' || !int(p.slot, 0, 3) || (!i && p.slot !== 0) ||
          used.has(p.slot) || COLORS[p.slot] !== p.color || !int(p.icon, 0, 11) ||
          !validName(p.nickname) || !int(data.player_dice[i], 0, 6) || !int(data.start_misses[i], 0, 3) ||
          !list(row, 4) || row.some(v => !int(v, BASE, HOME))) return null;
      used.add(p.slot);
      if (row.every(v => v === HOME) !== (ranks.includes(i) && !(ranks.length === n && ranks.at(-1) === i))) return null;
    }
    const game = new Match(data.players);
    for (const key of Object.keys(game)) {
      if (key !== 'players' && key !== 'winner') game[key] = structuredClone(data[key]);
    }
    game.winner = winner;
    if (game.die && (!game.legal().length || game.shown_die !== game.die)) return null;
    return game;
  }
}
