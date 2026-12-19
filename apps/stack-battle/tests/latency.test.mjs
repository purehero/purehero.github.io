import test from 'node:test';
import assert from 'node:assert/strict';
import {Online} from '../online.mjs';
import {Quality} from '../discovery.mjs';

// An ordered duplex stream with asymmetric delay, jitter, retransmission
// stalls and congestion. The simulation advances a local clock, not the OS.
function network(rtt=100,jitter=0) {
  let now=10000,order=0;
  const receipts=[],players=[0,1].map(()=>new Online(()=>{},(s,i)=>receipts.push([s.round,i,s.winner]),()=>now));
  const [host,guest]=players;
  const queues=[[],[]],sent=[[],[]];
  for (const [side,p] of players.entries()) {
    p.link={
      seconds:Infinity,
      send(data) {
        order++;
        const queue=queues[side];
        const stall=order%17===0?jitter*2:0;
        const time=now+rtt*(side ? .55:.45)+Math.sin(order*1.45)*jitter+stall;
        const at=Math.max(now,queue.at(-1)?.at??0,time);
        queue.push({at,kind:side?'command':'state',data});
        sent[side].push(data);
        return true;
      },
      close(){}
    };
  }
  guest.event({kind:'guest',name:'Host',confirmed:true});
  host.event({kind:'host',name:'Guest',confirmed:true});
  function advance(ms) {
    const end=now+ms;
    while(now<end){
      now=Math.min(now+1000/60,end);
      for (const [i,queue] of queues.entries()) {
        while(queue.length && queue[0].at<=now) players[1-i].event(queue.shift());
      }
      for (const p of players) p.update(now);
    }
  }
  advance(3200+rtt);
  assert.equal(guest.view().phase,'play');
  return {host,guest,advance,sent,receipts,queues};
}

for (const [rtt,jitter] of [[50,5],[150,25],[300,40],[600,90],[1000,130]]) {
  test('guest shows input before the first network response at '+rtt+' ms RTT',()=>{
    const {host,guest,advance,receipts}=network(rtt,jitter);
    const x=guest.view().you.piece[0][0];
    assert.ok(guest.input('left'));
    assert.equal(guest.view().you.piece[0][0],x-1);
    assert.equal(host.view().opponent.piece[0][0],x);
    advance(25);
    guest.input('left');guest.input('drop');
    assert.equal(guest.view().you.board.flat().filter(Boolean).length,4);
    guest.input('right');guest.input('drop');
    assert.equal(guest.view().you.board.flat().filter(Boolean).length,8);
    advance(2*rtt+700);
    assert.equal(guest.prediction.pending.length,0);
    assert.deepEqual(guest.view().you.board,host.view().opponent.board);
    assert.equal(host.match.players[1].placed,2);
    assert.equal(guest.view().you.score,host.view().opponent.score);
    // Deliver enough simultaneous drops to finish. Confirmation is idempotent.
    for(let i=0;i<18 && host.match.phase==='play';i++)host.input('drop');
    advance(2*rtt+1300);
    assert.equal(host.view().phase,'result');
    assert.equal(guest.view().winner,host.view().winner);
    assert.deepEqual(receipts,[[1,1,1],[1,0,1]]);
  });
}
test('a late drop cannot affect a new piece after gravity locks the old one',()=>{
  const {host,guest,advance}=network(600,30);
  guest.input('drop');
  const run=host.match.players[1];
  run.y=run.ghost();run.fall=run.delay-.001;
  advance(1200);
  assert.equal(run.placed,1);
  assert.equal(guest.prediction.pending.length,0);
  assert.deepEqual(guest.view().you.board,run.board);
});
test('a stalled transport gets the latest state instead of a queue of old positions',()=>{
  const {host,guest,advance,sent}=network(150);
  host.link.congested=true;
  const frames=sent[0].length;
  for(let i=0;i<6;i++){host.input(i%2?'right':'left');advance(70);}
  host.input('drop');
  assert.equal(sent[0].length,frames);
  host.link.congested=false;advance(210);
  assert.deepEqual(guest.view().opponent.board,host.view().you.board);
  assert.ok(sent[0].length<=frames+2);
});
test('unstable links rank behind consistently fast ones, failures carry a penalty',()=>{
  const smooth=new Quality(),unstable=new Quality();
  for(const dt of [91,90,87,92,89,91]) smooth.update(dt);
  for(const dt of [70,290,185,25,175,20]) unstable.update(dt);
  assert.ok(smooth.rank<unstable.rank);
  smooth.update(null);assert.ok(smooth.rank>250);
  smooth.update(86);assert.ok(smooth.rank<100);
});

test('only locked rival blocks are shown, while input and scoring remain authoritative',()=>{
  const {host,guest,advance,sent}=network(300,0);
  assert.ok(host.encoder.settled);
  const frames=sent[0].length;
  assert.ok(host.input('left'));assert.ok(host.input('right'));
  host.input('rotate');host.input('down');
  advance(100);
  assert.equal(sent[0].length,frames);
  assert.deepEqual(guest.view().opponent.piece,[]);
  assert.deepEqual(guest.view().opponent.ghost,[]);
  assert.ok(host.input('drop'));
  assert.equal(sent[0].length,frames+1);
  advance(400);
  assert.deepEqual(guest.view().opponent.board,host.match.players[0].board);
  const x=guest.view().you.piece[0][0];
  guest.input('right');
  assert.equal(guest.view().you.piece[0][0],x+1);
  advance(400);
  assert.equal(host.view().opponent.piece[0][0],x+1);
  assert.deepEqual(host.view(undefined,true).opponent.piece,[]);
  assert.equal(guest.prediction.pending.length,0);
  assert.equal(JSON.parse(sent[0].at(-1)).length,4);
});

test('a simultaneous attack and clear resolve before the next fixed board is sent',()=>{
  const {host,guest,advance}=network(300,0);
  const [a,b]=host.match.players;
  for(const p of [a,b]){
    p.active=0;p.r=0;p.x=3;p.y=0;
    p.board[15]=[1,1,1,0,0,0,0,3,3,3];
  }
  host.publish(14000,true);advance(350);
  guest.input('drop');host.input('drop');
  advance(1350);
  assert.equal(a.score,120);
  assert.equal(b.score,120);
  assert.equal(b.cancelled,1);
  assert.equal(a.incoming.length,0);
  assert.equal(b.incoming.length,0);
  assert.deepEqual(guest.view().you.board,b.board);
  assert.deepEqual(guest.view().opponent.board,a.board);
  assert.deepEqual(guest.view().opponent.piece,[]);
});

test('a web host sends legacy guests their own motion immediately but no intermediate rival poses',()=>{
  const frames=[];
  let now=1000;
  const host=new Online(()=>{},()=>{},()=>now);
  host.link={send:s=>{frames.push(s);return true;},seconds:Infinity};
  host.event({kind:'host',name:'Guest',confirmed:true});
  host.command('format3');now+=3100;host.update(now);
  const before=frames.length;
  host.input('left');host.input('down');host.input('rotate');
  assert.equal(frames.length,before);
  host.input('drop');
  assert.equal(frames.length,before+1);
  host.command('left');
  assert.equal(frames.length,before+2);
  const snapshot=JSON.parse(frames.at(-1));
  assert.equal(snapshot.type,'state3');
  assert.equal(snapshot.data[6][1].length,8);
  assert.deepEqual(snapshot.data[7].slice(1,4),['','',0]);
});

test('a route change freezes the clock and resends both boards before play continues',()=>{
  const {host,guest,advance,sent}=network(150);
  host.input('drop');advance(310);
  const left=host.match.remaining,shown=guest.view().remaining;
  for(const p of [host,guest]){
    p.event({kind:'reconnecting'});
    assert.equal(p.input('drop'),false);
  }
  const count=sent[0].length;
  advance(1600);
  assert.equal(host.match.remaining,left);
  assert.equal(guest.view().remaining,shown);
  assert.equal(sent[0].length,count);
  for(const p of [guest,host]) p.event({kind:'restored',data:'relay'});
  const packet=JSON.parse(sent[0].at(-1));
  assert.equal(packet.data[6][0].length,108);
  assert.equal(packet.data[7][0].length,108);
  advance(300);
  assert.ok(Math.abs(host.match.remaining-(left-.3))<.001);
  assert.equal(host.match.round,1);
  assert.equal(guest.path,'relay');
  assert.deepEqual(guest.view().opponent.board,host.view().you.board);
  assert.ok(guest.input('drop'));advance(300);
  assert.deepEqual(guest.view().you.board,host.view().opponent.board);
});
