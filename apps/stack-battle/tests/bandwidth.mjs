// Measure the exact same positions, drops, clears and attacks in each format.
// This covers game frames + one LF byte, excluding transport headers/crypto.
import {Match,plan} from '../game.mjs';
import {Encoder,Decoder} from '../wire.mjs';
import assert from 'node:assert/strict';

const reports=[[1],[2],[3],[4],[3,true],[5,true]].map(([version,settled=false])=>{
  const encoder=new Encoder();
  encoder.command('format'+version);
  const stats={version,settled,encoder,frames:0,bytes:0,ackBytes:0,motionBytes:0,motions:0};
  stats.decoder=new Decoder(cmd=>{encoder.command(cmd);stats.ackBytes+=Buffer.byteLength(cmd)+1;});
  return stats;
});
const previousRandom=Math.random;
let seed=1066;
Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
const match=new Match(1,180,412);
const inputs=[[],[]];
let frames=0,signature='',tick=0;
for (;tick<60*186;tick++) {
  match.tick(1/60);
  if (match.phase==='play') {
    for (const seat of [0,1]) {
      const p=match.players[seat];
      if (p.clearing || tick%(seat?10:11)) continue;
      if (!inputs[seat].length) inputs[seat]=plan(p,'normal');
      match.act(seat,inputs[seat].shift());
      if (seat) for (const s of reports) if (s.encoder.web) s.encoder.ack++;
    }
  }
  const state=match.view(1),fixed=match.view(1,true);
  const signatureOf=view=>JSON.stringify(view,(k,v)=>['progress','remaining'].includes(k)?undefined:v);
  const key=signatureOf(state);
  if (signature!==key) {
    frames++;
    signature=key;
    const locked=signatureOf(fixed);
    for (const s of reports) {
      if (s.settled && s.previous===locked) continue;
      s.previous=locked;
      s.frames++;
      const view=s.settled?fixed:state;
      const frame=s.encoder.encode(view,match.remaining,match.players[1].placed);
      const bytes=Buffer.byteLength(frame)+1;
      assert.ok(s.decoder.receive(frame,tick*1000/60));
      assert.deepEqual(s.decoder.state.you.board,state.you.board);
      assert.deepEqual(s.decoder.state.you.piece,state.you.piece);
      assert.deepEqual(s.decoder.state.opponent.board,view.opponent.board);
      assert.equal(s.decoder.state.opponent.score,state.opponent.score);
      s.bytes+=bytes;
      if (frame.startsWith('[')) {s.motionBytes+=bytes;s.motions++;}
    }
  }
  if (match.displayPhase==='result') break;
}
Math.random=previousRandom;
const seconds=(tick+1)/60;
console.log(frames+' snapshots, '+seconds.toFixed(1)+' seconds. Board acknowledgements are counted separately.');
console.table(reports.map(s=>({format:s.version,rival:s.settled?'settled':'live',frames:s.frames,
  bytes:s.bytes,avgFrame:Math.round(s.bytes/s.frames),
  stateBytesPerSecond:Math.round(s.bytes/seconds),ackBytes:s.ackBytes,
  motionAverage:s.motions?Math.round(s.motionBytes/s.motions):'-'})));
