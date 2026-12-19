import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Match} from '../game.mjs';
import {Decoder,Encoder} from '../wire.mjs';
import {Online} from '../online.mjs';
import {parsePeer,isLAN} from '../discovery.mjs';

test('a Godot countdown, cached board, drop and result are decoded',()=>{
  const packets=readFileSync(new URL('./godot.ndjson',import.meta.url),'utf8').trim().split('\n');
  const acks=[],d=new Decoder(cmd=>acks.push(cmd));
  for(const [i,p] of packets.entries()){
    assert.equal(d.receive(p,i*100),true);
    assert.equal(d.state.phase,['countdown','play','play','result'][i]);
  }
  assert.deepEqual(acks,['boards:1:1','boards:2:1','boards:2:1']);
  assert.equal(d.state.winner,1);assert.equal(d.state.you.score,620);
});
test('the Android packed board uses low nibble first and negative-y cells survive',()=>{
  const m=new Match(1,180,3),e=new Encoder(),d=new Decoder(()=>{});
  e.command('format3');
  m.players[1].board[15]=[1,2,3,4,5,6,7,8,9,0];
  const state=m.view(1);state.you.piece[0]=[1,-2];
  const packet=e.encode(state,2.44);
  const board=JSON.parse(packet).data[6][0];
  assert.equal(board.length,108);
  assert.equal(Buffer.from(board,'base64').at(-5),0x21);
  assert.equal(d.receive(packet,0),true);
  assert.deepEqual(d.state.you,state.you);
  assert.equal(Math.ceil(d.view(1500).remaining),1);
});
test('a lost board reference requests a fresh board and can recover',()=>{
  const m=new Match(),e=new Encoder(),ack=[],d=new Decoder(cmd=>ack.push(cmd));
  e.command('format3');e.encode(m.view(1),3);
  e.command('boards:1:1');
  const cached=e.encode(m.view(1),2.5);
  assert.equal(d.receive(cached,0),false);assert.equal(d.receive(cached,50),false);
  assert.deepEqual(ack,['boards?']);
  e.command(ack[0]);assert.equal(d.receive(e.encode(m.view(1),2),100),true);
  assert.deepEqual(ack,['boards?','boards:1:1']);
});
test('format4 movement packets only reuse a confirmed keyframe',()=>{
  const m=new Match(),e=new Encoder(),d=new Decoder(cmd=>e.command(cmd));
  e.command('format4');m.tick(3);
  const send=()=>{
    const packet=e.encode(m.view(1),m.remaining);
    assert.ok(d.receive(packet,1));assert.deepEqual(d.state.you,m.view(1).you);
    return packet;
  };
  assert.ok(send().length>200);
  m.act(1,'right');e.ack=1;
  const movement=send();assert.ok(movement.length<64);assert.equal(d.state.ack,1);
  m.act(1,'drop');assert.ok(send().length>200);
  assert.equal(d.receive(movement,90),false);
  assert.ok(send().length>200);
});
test('all formats reproduce the authoritative boards across moves and disappearing rows',()=>{
  for (const protocol of [1,2,3,4]) {
    const m=new Match(),e=new Encoder(),d=new Decoder(cmd=>e.command(cmd));
    e.command('format'+protocol);
    const send=()=>{
      const s=m.view(1);
      assert.ok(d.receive(e.encode(s,m.remaining),performance.now()));
      assert.deepEqual(d.state.you.board,s.you.board);
      assert.deepEqual(d.state.you.piece,s.you.piece);
      assert.deepEqual(d.state.opponent.board,s.opponent.board);
      assert.equal(d.state.you.score,s.you.score);
    };
    send();m.tick(3);send();m.act(1,'right');send();
    const p=m.players[1];p.active=0;p.r=0;p.x=3;p.y=0;
    p.board[15]=[1,1,1,0,0,0,0,3,3,3];
    m.act(1,'drop');send();
    assert.equal(d.state.you.clear.rows[0],15);
    assert.equal(d.state.opponent.incoming,1);
    m.tick(.5);send();m.tick(.5);send();
  }
});
test('malformed boards, out-of-range pieces, stale rounds and forged results are ignored',()=>{
  const m=new Match(),d=new Decoder(()=>{});
  const accept=s=>d.receive(JSON.stringify(s),0);
  assert.ok(!d.receive('{"type":"state3","data":null}',0));
  assert.ok(!d.receive('xx'.repeat(12000),0));
  m.tick(3);assert.ok(accept(m.view(1)));
  for (const modify of [
    s=>s.you.board[0][0]=30,s=>s.you.piece=[[11,1]],s=>s.you.next=[8],
    s=>s.round=2,s=>s.winner=0,s=>s.remaining=181,s=>s.phase='countdown',s=>s.ready=1,
    s=>s.you.clear={id:3,progress:1,rows:[16],board:s.you.board}
  ]) {
    const s=structuredClone(m.view(1));modify(s);assert.equal(accept(s),false);
  }
  m.remaining=.01;m.tick(.02);
  assert.ok(accept(m.view(1)));
  m.players[0].score=50;
  assert.equal(accept(m.view(1)),false);
  const restart=new Match(2);
  assert.equal(accept(restart.view(1)),false);
  d.rematch=true;assert.ok(accept(restart.view(1)));
});
test('native records and web nicknames are allowed, Wi-Fi hints are restricted to local IPv4',()=>{
  const p=parsePeer('id','available 12 9 Browser Player');
  assert.deepEqual(p.record,{wins:12,losses:9});assert.equal(p.data,'Browser Player');
  assert.equal(parsePeer('n','available 0 0 [Web] 케이스').data,'[Web] 케이스');
  assert.equal(parsePeer('x','busy'),null);
  for (const ip of ['192.168.3.42','172.30.2.22','10.14.2.17']) assert.ok(isLAN(ip));
  for (const ip of ['127.0.0.1','0.0.0.0','8.8.8.8','192.168.4.999','10.0.0.255','10.02.1.1','172.32.0.2','169.254.1.1']) assert.ok(!isLAN(ip));
});
test('web peers handle latency, verify a result once, and agree on the rematch',()=>{
  const records=[],queue=[];
  const players=[0,1].map(i=>new Online(()=>{},(s,seat)=>records.push([s.round,seat,s.winner])));
  for (const [i,peer] of players.entries()) peer.link={
    seconds:Infinity,send(data){queue.push([1-i,{kind:i?'command':'state',data}]);return true;},close(){}
  };
  const [host,guest]=players;
  const turn=()=>{while(queue.length){const [i,e]=queue.shift();players[i].event(e);}};
  guest.event({kind:'guest',name:'Host',confirmed:true});
  host.event({kind:'host',name:'Guest',confirmed:true});
  turn();host.match.tick(3);host.publish(performance.now());turn();
  const x=guest.view().you.piece[0][0];
  guest.input('right');
  assert.equal(guest.view().you.piece[0][0],x+1);
  assert.equal(host.view().opponent.piece[0][0],x);
  turn();assert.equal(host.view().opponent.piece[0][0],x+1);
  assert.equal(guest.prediction.pending.length,0);
  host.match.remaining=.01;host.match.tick(.02);host.publish(performance.now());
  assert.equal(records.length,0);
  turn();guest.checkResult(performance.now()+1100);turn();
  assert.deepEqual(records,[[1,1,-1],[1,0,-1]]);
  guest.rematch();turn();host.rematch();turn();
  assert.equal(guest.view().round,2);assert.equal(host.match.round,2);
  host.event({kind:'disconnected'});guest.event({kind:'disconnected'});
  assert.equal(records.length,2);
});

test('Godot format4 handles movement and results without activating web-only capabilities',()=>{
  const packets=readFileSync(new URL('./godot-format4.ndjson',import.meta.url),'utf8').trim().split('\n');
  const guest=new Online(()=>{},()=>{}),sent=[];
  guest.link={send:line=>{sent.push(line);return true;},rtt:520};
  guest.event({kind:'guest',name:'Player',confirmed:true});
  for (const data of packets) {
    const before=guest.decoder.state;
    guest.event({kind:'state',data});
    assert.notEqual(guest.decoder.state,before);
  }
  assert.equal(guest.view().phase,'result');
  assert.equal(guest.view().you.score,620);
  assert.ok(!sent.includes('format5'));
  assert.ok(!sent.includes('boards?'));
});

test('a late frame cannot undo an acknowledged input or replace a newer board',()=>{
  const match=new Match(1,180,45),encoder=new Encoder();
  const decoder=new Decoder(command=>encoder.command(command));
  encoder.command('format5');
  match.tick(3);
  const send=()=>encoder.encode(match.view(1,true),match.remaining,match.players[1].placed);
  const first=send();
  assert.ok(decoder.receive(first,1));
  match.act(1,'left');encoder.ack++;
  const older=send();
  assert.ok(decoder.receive(older,2));
  match.act(1,'right');encoder.ack++;
  assert.ok(decoder.receive(send(),3));
  assert.equal(decoder.receive(older,4),false);
  match.act(1,'drop');encoder.ack++;
  assert.ok(decoder.receive(send(),5));
  assert.equal(decoder.receive(first,6),false);
  assert.deepEqual(decoder.state.you.board,match.players[1].board);
  assert.equal(decoder.state.ack,3);
});
