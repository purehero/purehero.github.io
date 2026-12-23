// Stack Relay game rules, shared by solo, computer and online host play.
// The two boards get independent draws from the same seeded seven-piece bags.
import { missions } from './missions.mjs';

export const W = 10, H = 16, SECONDS = 180;
export const shapes = [
  [[0,1],[1,1],[2,1],[3,1]], [[1,0],[2,0],[1,1],[2,1]],
  [[1,0],[0,1],[1,1],[2,1]], [[0,0],[0,1],[1,1],[2,1]],
  [[2,0],[0,1],[1,1],[2,1]], [[1,0],[2,0],[0,1],[1,1]],
  [[0,0],[1,0],[1,1],[2,1]]
];
const rotations = shapes.map((cells, i) => {
  const turns = [cells], edge = i === 0 ? 3 : 2;
  for (let r = 1; r < 4; r++) {
    turns.push(i === 1 ? cells : turns[r-1].map(([x,y]) => [edge-y,x]));
  }
  return turns;
});
const kicks = [[0,0],[-1,0],[1,0],[0,-1],[-1,-1],[1,-1]];
const points = [0,120,320,620,1000];
const row = () => Array(W).fill(0);
const grid = () => Array.from({length:H}, row);
const copy = matrix => matrix.map(r => r.slice());
const newSeed = () => 1 + Math.floor(Math.random() * 0xfffffffe);
export const actions = ['left','right','down','rotate','rotate_counterclockwise','drop'];

function fits(board, id, x, y, r) {
  for (const [dx,dy] of rotations[id][r]) {
    const a = x+dx, b = y+dy;
    if (a < 0 || b < -2 || a >= W || b >= H || (b >= 0 && board[b][a])) return false;
  }
  return true;
}
function rotate(board, id, x, y, r, dir) {
  if (id === 1) return null;
  const next = (r+dir+4)%4;
  for (const [dx,dy] of kicks) {
    if (fits(board,id,x+dx,y+dy,next)) return [x+dx,y+dy,next];
  }
  return null;
}
function landing(board,id,x,y,r) {
  while (fits(board,id,x,y+1,r)) y++;
  return y;
}
function fullRows(board) {
  const rows = [];
  for (let y=H-1; y>=0; y--) if (!board[y].includes(0)) rows.push(y);
  return rows;
}
function removeRows(board,rows) {
  for (const y of rows) board.splice(y,1);
  for (let i=0; i<rows.length; i++) board.unshift(row());
}

export class Run {
  constructor(mission=-1, seed=newSeed()) {
    this.board=grid();
    this.owners=grid();
    this.seed=seed;
    this.mission=mission;
    this.score=this.combo=this.placed=this.lines=this.targets=0;
    this.won=this.ended=false;
    this.queue=[];
    this.bag=[];
    this.incoming=[];
    this.effects=[];
    this.clearId=this.sent=this.cancelled=this.notice=0;
    this.attack=null;
    if (mission>=0) {
      const level=missions[mission];
      level.rows.forEach((line,i)=>{
        const tiles=Array.from(line, v=>v==='.' ? 0 : Number(v));
        this.targets+=tiles.filter(v=>v===8).length;
        this.board[H-level.rows.length+i]=tiles;
      });
      this.queue=level.queue.slice();
    }
    this.spawn();
  }

  fillQueue() {
    if (this.mission>=0) return;
    while (this.queue.length<3) {
      if (!this.bag.length) this.bag=[0,1,2,3,4,5,6];
      let n=this.seed;
      n^=n<<13; n^=n>>>17; n^=n<<5;
      this.seed=n>>>0;
      this.queue.push(this.bag.splice(this.seed%this.bag.length,1)[0]);
    }
  }
  spawn() {
    this.fillQueue();
    this.active=this.queue.shift() ?? -1;
    this.x=3; this.y=this.r=this.fall=0;
    if (this.active<0 || !this.fits(this.x,this.y)) {
      this.ended=true;
      this.active=-1;
    }
    this.fillQueue();
  }
  fits(x,y) { return fits(this.board,this.active,x,y,this.r); }
  cells(y=this.y) {
    return rotations[this.active][this.r].map(([dx,dy])=>[this.x+dx,y+dy]);
  }
  ghost() { return landing(this.board,this.active,this.x,this.y,this.r); }
  get delay() {return this.mission>=0 ? 1.45 : Math.max(.16,.95-this.lines*.022);}
  get clearing() {return this.effects.length>0;}

  act(action) {
    if (this.ended || this.clearing) return false;
    switch(action) {
      case 'left': case 'right': {
        const x=this.x+(action==='left' ? -1 : 1);
        if (!this.fits(x,this.y)) return false;
        this.x=x;
        break;
      }
      case 'down':
        if (!this.fits(this.x,this.y+1)) return false;
        this.y++;
        break;
      case 'rotate': case 'rotate_counterclockwise': {
        const pose=rotate(this.board,this.active,this.x,this.y,this.r,action==='rotate'?1:-1);
        if (!pose) return false;
        [this.x,this.y,this.r]=pose;
        break;
      }
      case 'drop':
        this.y=this.ghost();
        this.settle();
        break;
      default: return false;
    }
    return true;
  }
  advanceEffects(dt) {
    if (this.notice>0 && (this.notice-=dt)<=0) this.sent=this.cancelled=0;
    while (this.clearing) {
      const e=this.effects[0];
      e.time+=dt;
      if (e.time<e.duration) break;
      dt=e.time-e.duration;
      this.effects.shift();
    }
  }
  tick(dt) {
    const wasClearing=this.clearing;
    this.advanceEffects(dt);
    if (wasClearing || this.ended) return;
    this.fall+=dt;
    while (this.fall>=this.delay) {
      this.fall-=this.delay;
      if (!this.act('down')) {this.settle(); return;}
      if (!this.fits(this.x,this.y+1)) {this.fall=0; return;}
    }
  }
  clear(rows,raised=null,fall=null) {
    if (!rows.length) return;
    this.effects.push({board:copy(this.board),rows,id:++this.clearId,time:0,
      duration:fall ? .784 : .464,raised,fall});
    for (const y of rows) this.targets-=this.board[y].filter(v=>v===8).length;
    removeRows(this.board,rows);
    removeRows(this.owners,rows);
    this.score+=points[Math.min(rows.length,4)];
    this.lines+=rows.length;
  }
  settle() {
    const cells=this.cells();
    if (cells.some(([,y])=>y<0)) {this.ended=true;this.active=-1;return;}
    this.placed++;
    for (const [x,y] of cells) {
      this.board[y][x]=this.active+1;
      this.owners[y][x]=this.placed;
    }
    const previous=this.lines, rows=fullRows(this.board);
    const attack=rows.filter(y=>!this.board[y].includes(9)).length;
    this.clear(rows);
    if (this.attack) this.resolveAttack(attack);
    this.combo=this.lines>previous ? this.combo+1 : 0;
    this.score+=Math.min(250,Math.max(0,this.combo-1)*50);
    if (this.mission>=0 && !this.targets) this.won=this.ended=true;
    if (this.ended) this.active=-1;
    else this.spawn();
  }
  resolveAttack(lines) {
    const cancel=Math.min(lines,this.incoming.length);
    if (lines>0) {
      this.sent=lines-cancel;
      this.cancelled=cancel;
      this.notice=2;
      if (this.sent>0) this.attack(this.sent);
    }
    for (let i=cancel;i<this.incoming.length;i++) {
      if (this.board[0].some(Boolean)) {this.ended=true;break;}
      const hole=this.incoming[i], garbage=row().fill(9);
      garbage[hole]=0;
      this.board.shift(); this.board.push(garbage);
      this.owners.shift(); this.owners.push(row());
      this.dropFragment(hole);
    }
    this.incoming=[];
  }
  // A severed piece above a new gap can fall into it. Identical colors on
  // adjacent pieces do not join, and garbage clears never generate attacks.
  dropFragment(hole) {
    const owner=this.owners[H-2][hole];
    if (!owner) return;
    const fragment=new Set([(H-2)*W+hole]);
    for (const i of fragment) {
      const x=i%W, y=Math.floor(i/W);
      for (const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        if (this.owners[y+dy]?.[x+dx]===owner) fragment.add(i+dy*W+dx);
      }
    }
    for (const i of fragment) {
      if (this.board[Math.floor(i/W)+1][i%W] && !fragment.has(i+W)) return;
    }
    const raised=copy(this.board),tile=this.board[H-2][hole];
    for (const i of fragment) this.board[Math.floor(i/W)][i%W]=this.owners[Math.floor(i/W)][i%W]=0;
    for (const i of fragment) {
      const y=Math.floor(i/W)+1;
      this.board[y][i%W]=tile;
      this.owners[y][i%W]=owner;
    }
    this.clear(fullRows(this.board),raised,Array.from(fragment,i=>i+W));
  }
  view() {
    const e=this.effects[0], visible=!this.ended && !e;
    const view={
      board:e ? (e.fall && e.time<.32 ? e.raised : e.board) : this.board,
      tile:this.active+1,piece:visible ? this.cells() : [],ghost:visible ? this.cells(this.ghost()) : [],
      score:this.score,incoming:this.incoming.length,hold:-1,next:this.queue.slice(0,2),
      sent:this.sent,cancelled:this.cancelled
    };
    if (e) {
      view.clear={board:e.board,rows:e.rows,progress:e.time/e.duration,id:e.id};
      if (e.fall) view.clear.fall=e.fall;
    }
    return view;
  }

  // Practice on a copy of the confirmed board. Only the two visible next
  // pieces carry over, so practice cannot reveal a live match's future bag.
  static practice(view,lines=0,combo=0) {
    if (!view?.tile) return null;
    const run=new Run();
    run.board=copy(view.clear?.board??view.board);
    run.active=view.tile-1;
    if (view.clear) removeRows(run.board,fullRows(run.board));
    else if (!readPose(run,view.piece)) return null;
    if (!run.fits(run.x,run.y)) return null;
    run.score=view.score;
    run.lines=lines;
    run.combo=combo;
    run.queue=view.next.slice();
    run.bag=[];
    run.fillQueue();
    return run;
  }

  // Solo saves use the post-clear board. No network or animation state is restored.
  save() {
    if (this.ended || this.attack) return null;
    const {board,seed,mission,x,y,r,active,score,combo,placed,lines,queue,bag,fall}=this;
    return {board,seed,mission,x,y,r,active,score,combo,placed,lines,queue,bag,fall};
  }
  static restore(s) {
    const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
    const list=(a,n,max)=>Array.isArray(a)&&a.length<=n&&a.every(v=>int(v,0,max));
    if (!s || !int(s.mission,-1,missions.length-1) || !int(s.seed,1,0xffffffff) ||
      !int(s.x,-3,W-1) || !int(s.y,-2,H-1) || !int(s.r,0,3) || !int(s.active,0,6) ||
      ![s.score,s.combo,s.placed,s.lines].every(v=>int(v,0,1e9)) || s.combo>s.placed ||
      !list(s.queue,16,6) || !list(s.bag,7,6) || !Array.isArray(s.board) || s.board.length!==H ||
      !s.board.every(r=>list(r,W,8)&&r.length===W) || !Number.isFinite(s.fall) || s.fall<0 || s.fall>1.45) return null;
    const run=new Run(s.mission,s.seed);
    for (const key of ['seed','x','y','r','active','score','combo','placed','lines','fall']) run[key]=s[key];
    run.board=copy(s.board);run.queue=s.queue.slice();run.bag=s.bag.slice();
    run.targets=run.board.flat().filter(v=>v===8).length;
    return run.fits(run.x,run.y) ? run : null;
  }
}

export class Match {
  constructor(round=1,duration=SECONDS,seed=newSeed()) {
    this.players=[new Run(-1,seed),new Run(-1,seed)];
    this.round=round;
    this.phase='countdown';
    this.remaining=3;
    this.duration=duration;
    this.winner=-1;
    this.interrupted=this.ready=false;
    this.players.forEach((p,i)=>{
      let hole=-1;
      p.attack=n=>{
        hole=hole<0 ? Math.floor(Math.random()*W) : (hole+1+Math.floor(Math.random()*(W-1)))%W;
        this.players[1-i].incoming.push(...Array(n).fill(hole));
      };
    });
  }
  get displayPhase() {
    if (this.phase==='result' && this.players.some(p=>p.clearing)) return 'finishing';
    return this.phase;
  }
  check(seat) {
    if (this.players[seat].ended) {this.phase='result';this.winner=1-seat;}
  }
  act(seat,action) {
    if (this.phase!=='play') return false;
    const moved=this.players[seat].act(action);
    this.check(seat);
    return moved;
  }
  tick(dt) {
    if (this.phase==='countdown') {
      this.remaining-=dt;
      if (this.remaining<=0) {this.phase='play';this.remaining=this.duration;}
    } else if (this.phase==='result') {
      for (const p of this.players) p.advanceEffects(dt);
    } else {
      for (let i=0;i<2;i++) {
        this.players[i].tick(dt);
        this.check(i);
        if (this.phase==='result') return;
      }
      this.remaining=Math.max(0,this.remaining-dt);
      if (!this.remaining) {
        this.phase='result';
        const [a,b]=this.players;
        if (a.score!==b.score) this.winner=a.score>b.score ? 0 : 1;
      }
    }
  }
  view(seat=0,settledOnly=false) {
    const rival=this.players[1-seat];
    const view={type:'state',phase:this.displayPhase,remaining:Math.ceil(this.remaining),round:this.round,
      winner:this.winner,ready:this.ready,interrupted:this.interrupted,
      you:this.players[seat].view(),opponent:settledOnly?{
        board:rival.board,score:rival.score,incoming:rival.incoming.length,
        piece:[],ghost:[],tile:0,next:[],hold:-1,sent:0,cancelled:0
      }:rival.view()};
    if (this.players[seat].combo>1) view.combo=this.players[seat].combo;
    if (this.phase==='result') {
      view.lines=this.players.map(p=>p.lines);
      view.elapsed=this.duration-view.remaining;
    }
    return view;
  }
}

// Score only moves a player can perform. Hard mode also examines the next piece.
function evaluate(board,id,x,y,r,incoming) {
  const b=copy(board);
  for (const [dx,dy] of rotations[id][r]) {
    if (y+dy<0) return {score:-100000};
    b[y+dy][x+dx]=id+1;
  }
  const rows=fullRows(b);
  const lines=rows.filter(y=>!b[y].includes(9)).length;
  removeRows(b,rows);
  let score=rows.length*55+Math.min(incoming,lines)*50, peak=0, prev=0;
  for (let x=0;x<W;x++) {
    let height=0;
    for (let y=0;y<H;y++) {
      if (b[y][x]) {if (!height) height=H-y;}
      else if (height) score-=32;
    }
    score-=3*height;
    if (x) score-=3*Math.abs(height-prev);
    peak=Math.max(peak,height);prev=height;
  }
  peak+=Math.max(0,incoming-lines);
  score-=Math.max(0,peak-9)*14;
  if (peak>H) score-=50000;
  return {score,board:b};
}
function candidates(board,id,x,y,r,incoming) {
  const moves=[];
  if (!fits(board,id,x,y,r)) return moves;
  const turns=[2,1,4,4,4,2,2][id];
  for (let t=0;t<turns;t++) {
    for (const dir of [-1,1]) {
      for (let col=x;fits(board,id,col,y,r);col+=dir) {
        if (dir===1 && col===x) continue;
        const result=evaluate(board,id,col,landing(board,id,col,y,r),r,incoming);
        moves.push({...result,turns:t,shift:col-x});
      }
    }
    const next=rotate(board,id,x,y,r,1);
    if (!next) break;
    [x,y,r]=next;
  }
  return moves;
}
export function plan(run,difficulty) {
  const choices=candidates(run.board,run.active,run.x,run.y,run.r,run.incoming.length);
  let best=-Infinity, actions=['drop'];
  for (const move of choices) {
    let value=move.score-move.turns-Math.abs(move.shift);
    if (difficulty==='hard' && move.board) {
      const future=candidates(move.board,run.queue[0],3,0,0,0);
      value+=2*Math.max(-100000,...future.map(m=>m.score));
    }
    if (difficulty==='easy') value+=Math.random()*45;
    if (value>best) {
      best=value;
      actions=[...Array(move.turns).fill('rotate'),
        ...Array(Math.abs(move.shift)).fill(move.shift<0?'left':'right'),'drop'];
    }
  }
  return actions;
}
export class Computer {
  constructor(difficulty) {
    this.difficulty=difficulty;
    this.delay={easy:.4,normal:.235,hard:.13}[difficulty];
    this.time=0;
    this.placed=-1;
  }
  tick(match,dt) {
    const p=match.players[1];
    if (match.phase!=='play'||p.clearing||p.ended) return;
    this.time+=dt;
    if (this.time<this.delay) return;
    this.time-=this.delay;
    if (this.placed!==p.placed || !this.actions?.length) {
      this.actions=plan(p,this.difficulty);
      this.placed=p.placed;
    }
    if (!match.act(1,this.actions.shift())) this.actions=[];
  }
}

// Recover a pose from the ordered cells in a network snapshot.
function readPose(run,piece) {
  if (piece.length!==4) return false;
  run.r=rotations[run.active].findIndex(cells=>{
    run.x=piece[0][0]-cells[0][0];
    run.y=piece[0][1]-cells[0][1];
    return cells.every(([x,y],i)=>run.x+x===piece[i][0]&&run.y+y===piece[i][1]);
  });
  return run.r>=0;
}

// Only the visible piece moves speculatively. Scores, attacks and results
// belong to the host, even during a high-latency drop.
export function projectInput(view,action) {
  if (!view?.tile || view.clear) return null;
  const run=Object.create(Run.prototype);
  Object.assign(run,{board:view.board,active:view.tile-1,effects:[]});
  if (!readPose(run,view.piece)) return null;
  if (action==='drop') {
    const board=copy(view.board);
    for (const [x,y] of run.cells(run.ghost())) {
      if (y<0) return null;
      board[y][x]=view.tile;
    }
    // Do not predict incoming garbage or a line-clear sequence.
    const locked={...view,board,piece:[],ghost:[]};
    if (view.incoming || !view.next.length || fullRows(board).length) return locked;
    run.board=board;
    run.x=3;run.y=run.r=0;run.active=view.next[0];
    if (!run.fits(run.x,run.y)) return locked;
    return {...locked,tile:run.active+1,piece:run.cells(),ghost:run.cells(run.ghost()),next:view.next.slice(1)};
  }
  if (!run.act(action)) return null;
  return {...view,piece:run.cells(),ghost:run.cells(run.ghost())};
}

function samePose(expected,actual,down) {
  if (expected.tile!==actual.tile || expected.piece.length!==4 || actual.piece.length!==4) return false;
  const dy=actual.piece[0][1]-expected.piece[0][1];
  return (!down || dy>=0) && expected.piece.every(([x,y],i)=>
    actual.piece[i][0]===x && actual.piece[i][1]===y+dy);
}

export class Prediction {
  pending=[];
  lifetime=1500;
  enqueue(state,action,seq,now) {
    const before=this.pending.at(-1)?.view??state.you;
    const view=projectInput(before,action);
    if (!view || this.pending.length>=64) return false;
    this.pending.push({action,seq,now,view,before});
    return true;
  }
  reconcile(state,now,rtt) {
    this.lifetime=Math.min(3500,Math.max(1500,(rtt??0)*2+250));
    if (state.phase!=='play' || state.you.clear || this.round!==state.round) this.pending=[];
    this.round=state.round;
    if (!this.pending.length) return;
    if (state.ack!==undefined) {
      this.pending=this.pending.filter(input=>input.seq>state.ack);
    } else {
      // An Android host has no input sequence field. A left/right/left burst
      // visits the same position twice. Retire the earliest matching prefix,
      // keeping the rest visible while the other replies are in flight.
      const actual=state.you;
      const sameBoard=view=>view.board===actual.board || view.board.every((row,y)=>
        row.every((tile,x)=>tile===actual.board[y][x]));
      const before=this.pending[0].before;
      const unchanged=sameBoard(before) && samePose(before,actual,true);
      let confirmed=-1,offset=Infinity;
      for (const [i,item] of this.pending.entries()) {
        if (!sameBoard(item.view)) continue;
        // A snapshot caused by the rival or gravity can predate our input.
        if (unchanged && now-item.now<(rtt??150)*.7) continue;
        if (item.action==='drop') confirmed=i;
        if (!samePose(item.view,actual,item.action==='down')) continue;
        // Several down inputs may be folded into one native update. Match
        // the exact height first and allow gravity as a fallback.
        const distance=Math.abs(item.view.piece[0][1]-actual.piece[0][1]);
        if (distance<offset) {confirmed=i;offset=distance;}
        if (!distance) break;
      }
      if (confirmed<0 && !sameBoard(before)) this.pending=[];
      this.pending.splice(0,confirmed+1);
    }
    let view=state.you;
    this.pending=this.pending.filter(input=>{
      if (now-input.now>this.lifetime) return false;
      const after=projectInput(view,input.action);
      if (!after) return false;
      input.before=view;
      input.view=view=after;
      return true;
    });
  }
  apply(state,now) {
    if (!state || !this.pending.length) return state;
    if (now-this.pending[0].now>this.lifetime || state.phase!=='play') {this.pending=[];return state;}
    return {...state,you:this.pending.at(-1).view};
  }
}
