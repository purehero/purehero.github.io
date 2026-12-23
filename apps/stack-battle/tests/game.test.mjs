import test from 'node:test';
import assert from 'node:assert/strict';
import {Run, Match, Computer, H, W, shapes, projectInput,Prediction} from '../game.mjs';
import {missions} from '../missions.mjs';

const snapshot=object=>structuredClone(object);
const zeros=()=>Array(W).fill(0);
const cells=(board,n)=>board.flat().filter(v=>v===n).length;

test('practice copies the current piece, visible queue and gray blocks without touching the match',()=>{
  const match=new Match(1,90,985);
  const [source,opponent]=match.players;
  source.act('drop');
  source.act('left');source.act('rotate');source.act('down');
  source.board[15][9]=9;
  source.score=620;source.lines=3;source.combo=2;
  source.incoming.push(3,8);
  const before=snapshot(match.view());
  const practice=Run.practice(before.you,source.lines,source.combo);
  assert.deepEqual(practice.view().board,source.board);
  assert.deepEqual(practice.cells(),source.cells());
  assert.deepEqual(practice.view().next,source.view().next);
  assert.deepEqual([practice.score,practice.lines,practice.combo],[620,3,2]);
  assert.deepEqual(practice.incoming,[]);
  assert.equal(practice.attack,null);
  practice.act('drop');
  assert.notDeepEqual(practice.board,source.board);
  assert.deepEqual(match.view(),before);
  assert.deepEqual(opponent.incoming,[]);
});

test('practice during a line clear uses the settled board once and rejects invalid poses',()=>{
  const source=new Run(-1,22);
  source.board[15].fill(3);
  source.board[14][0]=9;
  source.clear([15]);
  const view=source.view();
  const practice=Run.practice(view,source.lines);
  assert.deepEqual(practice.board,source.board);
  assert.equal(practice.board[15][0],9);
  assert.equal(practice.score,120);
  assert.equal(practice.lines,1);
  assert.equal(view.board[15][0],3);
  assert.equal(Run.practice({...view,tile:0}),null);
  assert.equal(Run.practice({...view,clear:undefined,piece:[[1,1]]}),null);
});

test('all native missions include targets, a finite queue and both locales',()=>{
  assert.equal(missions.length,30);
  for (const [i,level] of missions.entries()) {
    assert.ok(level.title.ko && level.title.en);
    assert.ok(level.rows.every(r=>r.length===10 && /^[.1-8]+$/.test(r)));
    assert.ok(level.queue.every(id=>shapes[id]));
    const run=new Run(i);
    assert.ok(run.targets>0 && !run.ended);
    assert.equal(run.queue.length+1,level.queue.length);
    for (let n=0;n<=level.queue.length&&!run.ended;n++) {
      run.act('drop');
      run.tick(1);
    }
    assert.equal(run.ended,true);
  }
  const first=new Run(0);
  first.act('drop');
  assert.ok(first.won);
  assert.equal(first.targets,0);
  assert.equal(first.score,120);
  assert.equal(first.lines,1);
  assert.equal(first.save(),null);
});
test('same-seed seven bags stay in sync regardless of play speed',()=>{
  const a=new Run(-1,4),b=new Run(-1,4);
  const bag=[];
  for (let i=0;i<35;i++) {
    assert.equal(a.active,b.active);
    assert.deepEqual(a.queue,b.queue);
    bag.push(a.active);
    if (i%7===6) {assert.equal(new Set(bag).size,7);bag.length=0;}
    a.spawn();b.tick(.1);b.spawn();
  }
});
test('autosave restores pose, gravity and future pieces, rejects damaged saves',()=>{
  const a=new Run(-1,91);a.act('left');a.act('rotate');a.tick(.76);
  const data=snapshot(a.save());
  const b=Run.restore(data);
  assert.deepEqual(a.save(),b.save());
  for (let i=0;i<5;i++) {
    a.act('drop');b.act('drop');
    assert.deepEqual(a.save(),b.save());
  }
  assert.equal(Run.restore({...data,board:[]}),null);
  assert.equal(Run.restore({...data,x:42}),null);
  assert.equal(Run.restore({...data,active:-1}),null);
  assert.equal(Run.restore({...data,queue:[100]}),null);
});
test('wall constraints, rotation, landing interval and soft drop',()=>{
  const p=new Run(0);
  assert.equal(p.act('rotate'),true);
  assert.equal(p.act('rotate_counterclockwise'),true);
  for (let i=0;i<10;i++) p.act('left');
  assert.equal(p.x,0);assert.equal(p.act('left'),false);
  const a=new Run(-1,5);
  a.y=a.ghost()-1;
  a.tick(a.delay*1.7);
  assert.equal(a.placed,0);assert.equal(a.fall,0);assert.equal(a.act('down'),false);
  a.tick(a.delay);
  assert.equal(a.placed,1);
});
function verticalClear(p,lines,tile=2) {
  p.board=Array.from({length:H},zeros);
  p.owners=Array.from({length:H},zeros);
  for(let n=0;n<lines;n++) {p.board[H-1-n].fill(tile);p.board[H-1-n][5]=0;}
  p.active=0;p.x=3;p.y=0;p.r=1;
  p.act('drop');
}
test('line scores, combo cap, equal attacks and different subsequent gaps',()=>{
  for(let n=1;n<=4;n++){
    const m=new Match();m.tick(3);
    const [a,b]=m.players;
    verticalClear(a,n);
    assert.equal(a.score,[0,120,320,620,1000][n]);
    assert.equal(b.incoming.length,n);
    assert.equal(new Set(b.incoming).size,1);
    assert.equal(a.act('left'),false);
    a.tick(.5);
    verticalClear(a,n);
    assert.equal(b.incoming.length,n*2);
    assert.notEqual(b.incoming[0],b.incoming[n]);
    assert.equal(a.score,2*[0,120,320,620,1000][n]+50);
    a.tick(.5);a.combo=8;
    const before=a.score;
    verticalClear(a,1);
    assert.equal(a.score-before,120+250);
  }
});
test('incoming first cancels attacks, gray lines give points only',()=>{
  const [a,b]=new Match().players;
  a.incoming=[3,3];
  verticalClear(a,3);
  assert.equal(a.cancelled,2);assert.equal(a.sent,1);
  assert.equal(b.incoming.length,1);
  // Keep the new gap away from the vertical piece in column 5. A fragment
  // falling through that gap would clear the incoming line a second time.
  b.incoming[0]=2;
  verticalClear(b,1,9);
  assert.equal(b.sent,0);assert.equal(b.cancelled,0);
  assert.equal(a.incoming.length,0);
  assert.equal(cells(b.board,9),9);
});
test('a connected fragment falls through a garbage gap, adjacent same colors stay separate',()=>{
  const [a,b]=new Match().players;
  a.board[H-1][0]=a.board[H-1][1]=3;
  a.owners[H-1][0]=1;a.owners[H-1][1]=2;
  a.incoming=[0];a.resolveAttack(0);
  assert.equal(a.score,120);assert.equal(a.lines,1);
  assert.deepEqual(a.effects[0].fall,[150]);
  assert.equal(a.board[H-1][1],3);assert.equal(a.board[H-1][0],0);
  assert.equal(b.incoming.length,0);
  const c=new Match().players[0];
  c.board[H-1][0]=c.board[H-1][1]=3;
  c.owners[H-1][0]=c.owners[H-1][1]=1;
  c.incoming=[0];c.resolveAttack(0);
  assert.equal(c.score,0);
});
test('the clock, top-out and finishing animation resolve authoritatively',()=>{
  const m=new Match();
  assert.equal(m.act(1,'drop'),false);
  m.tick(3);assert.equal(m.remaining,180);m.remaining=.03;
  verticalClear(m.players[0],2);m.tick(.04);
  assert.equal(m.winner,0);assert.equal(m.displayPhase,'finishing');m.tick(.5);
  assert.equal(m.displayPhase,'result');assert.equal(m.act(0,'left'),false);
  const draw=new Match(1,90);
  draw.tick(3);assert.equal(draw.remaining,90);
  draw.remaining=.01;draw.tick(.02);assert.equal(draw.winner,-1);
  const other=new Match();other.tick(3);
  for(let i=0;i<18;i++) other.act(1,'drop');
  assert.equal(other.winner,0);assert.equal(other.phase,'result');
});
test('all three CPU levels make legal moves and score against an idle player',t=>{
  // Match seeds cover the pieces. Seed easy-mode mistakes and gaps too.
  const random=Math.random;
  t.after(()=>{Math.random=random;});
  let seed=1066;
  Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  for(const level of ['easy','normal','hard']){
    const m=new Match(1,180,43210),bot=new Computer(level);
    for(let i=0;i<11000 && m.phase!=='result';i++) {m.tick(1/60);bot.tick(m,1/60);}
    assert.equal(m.phase,'result');assert.ok(m.players[1].placed>5);
    assert.ok(m.players[1].score>0);
  }
});
test('local projection matches host movements without changing its board or scoring',()=>{
  for(let id=0;id<7;id++){
    const p=new Run(-1,17);p.active=id;
    for(const cmd of ['rotate','rotate_counterclockwise','left','right','down','drop']){
      const before=snapshot(p.view());
      const predicted=projectInput(before,cmd);
      assert.deepEqual(before,p.view());
      if (!p.act(cmd)) {assert.equal(predicted,null);continue;}
      assert.deepEqual(predicted.piece,p.view().piece);
      assert.deepEqual(predicted.board,p.board);
      assert.equal(predicted.score,before.score);
    }
  }
});
test('pending moves survive old snapshots, retired inputs cannot change a later board',()=>{
  const m=new Match(1,180,45);m.tick(3);
  const client=new Prediction();
  const s=snapshot(m.view(1));client.reconcile(s,0);
  client.enqueue(s,'left',1,1);client.enqueue(s,'left',2,2);
  assert.equal(client.apply(s,3).you.piece[0][0],s.you.piece[0][0]-2);
  client.reconcile(s,60);m.act(1,'left');
  client.reconcile(m.view(1),105);
  assert.equal(client.pending.length,1);
  m.act(1,'left');client.reconcile(m.view(1),130);
  assert.equal(client.pending.length,0);
  client.enqueue(m.view(1),'right',3,140);
  client.apply(m.view(1),1800);
  assert.equal(client.pending.length,0);
});

test('late Android left/right/left echoes never replay the last two visible moves',()=>{
  const m=new Match(1,180,45);m.tick(3);
  const prediction=new Prediction();
  const initial=snapshot(m.view(1));
  prediction.reconcile(initial,0,520);
  const moves=['left','right','left'];
  moves.forEach((action,i)=>prediction.enqueue(initial,action,i+1,10+62*i));
  const target=prediction.apply(initial,145).you.piece;
  prediction.reconcile(initial,160,520);
  assert.equal(prediction.pending.length,3);
  moves.forEach((action,i)=>{
    m.act(1,action);
    const state=snapshot(m.view(1)),now=530+i*62;
    prediction.reconcile(state,now,520);
    assert.deepEqual(prediction.apply(state,now).you.piece,target);
    assert.equal(prediction.pending.length,2-i);
  });
});
test('a combined Android soft drop update retires all steps already applied',()=>{
  const m=new Match(1,180,45);m.tick(3);
  const prediction=new Prediction(),initial=snapshot(m.view(1));
  prediction.reconcile(initial,0,520);
  for (let i=1;i<=4;i++) {
    prediction.enqueue(initial,'down',i,45*i);
    m.act(1,'down');
  }
  const actual=m.view(1);
  prediction.reconcile(actual,700,520);
  assert.equal(prediction.pending.length,0);
  assert.deepEqual(prediction.apply(actual,701).you.piece,actual.you.piece);
});
