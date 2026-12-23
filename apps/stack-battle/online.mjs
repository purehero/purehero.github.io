import {Match, Run, SECONDS, actions, Prediction} from './game.mjs?v=20261223-2';
import {Encoder, Decoder, terminal} from './wire.mjs?v=20261223-2';
import {Directory} from './discovery.mjs?v=20261223-2';

export class Online {
  constructor(notify,recordResult,now=()=>performance.now()) {
    this.now=now;
    this.notify=notify;
    this.recordResult=recordResult;
    this.handle=e=>this.event(e);
    this.link=new Directory(this.handle);
    this.role='';
    this.closed=false;
  }
  start(name,record,accept=false) {
    this.link.start(name,record,accept);
    this.timer=setInterval(()=>this.update(this.now()),250);
  }
  event(e) {
    if (this.closed) return;
    switch(e.kind) {
      case 'host':case 'guest': {
        this.dead=false;
        this.pausedAt=null;
        this.path=e.data;
        this.role=e.kind;
        this.name=e.name||'Player '+e.peer.slice(-8);
        this.receipts=Boolean(e.confirmed);
        this.cap=(e.seconds??Infinity)<SECONDS+8 ? 90 : SECONDS;
        this.recorded=this.acknowledged=this.lastReceipt=0;
        this.replay=false;
        this.last=this.lastSent=this.now();
        if (this.role==='host') {
          this.encoder=new Encoder();
          this.bytesPerSecond=null;
          this.duration=90;
          this.match=new Match(1,this.duration);
          this.publish(this.last,true);
        } else {
          this.prediction=new Prediction();
          this.seq=0;
          this.requestedSettled=false;
          this.decoder=new Decoder(cmd=>this.link.send(cmd));
          this.link.send('format2');
          this.link.send('format3');
          this.link.send('format4');
          if (this.cap===SECONDS) this.link.send('clock180');
        }
        this.notify(e);
        break;
      }
      case 'state':
        if (this.role==='guest' && !this.dead && this.decoder.receive(e.data,this.now())) {
          if (this.decoder.state.interrupted) {
            this.link.clearRecovery?.();
            this.event({kind:'disconnected'});
            return;
          }
          // A format4 frame reference alone says nothing about support
          // for fixed opponent boards or mid-match recovery.
          if (this.decoder.supportsFormat5 && !this.requestedSettled) {
            this.requestedSettled=this.link.send('format5');
          }
          this.prediction.reconcile(this.decoder.state,this.now(),this.link.rtt);
          if (!terminal(this.decoder.state.phase)) this.replay=false;
          // A reopened stream alone is not a fresh board. Keep the guest
          // paused until a validated snapshot from the host arrives.
          if (this.pausedAt!=null) this.resume();
          this.checkResult(this.now());
        }
        break;
      case 'command':
        if (this.role==='host' && !this.dead && this.pausedAt==null) this.command(e.data);
        break;
      case 'reconnecting':
        if (!this.role || this.dead || this.pausedAt!=null) return;
        if (terminal(this.role==='host'?this.match.phase:this.decoder.state?.phase)) {
          this.link.clearRecovery?.();
          this.event({kind:'disconnected'});
          return;
        }
        this.pausedAt=this.now();
        this.notify(e);
        break;
      case 'responsive':case 'restored':
        if (!this.role || this.dead) return;
        if (e.kind==='restored') this.path=e.data;
        if (this.role==='host') {
          if (e.kind==='restored' && this.encoder.settled) this.enableRecovery();
          this.resume();
        } else {
          this.prediction.pending=[];
          if (e.kind==='responsive') this.link.send('boards?');
        }
        break;
      case 'disconnected': case 'error':
        if (this.role) {
          if (this.dead) return;
          this.dead=true;
          this.pausedAt??=this.now();
          this.notify({kind:'disconnected'});
        } else this.notify(e);
        break;
      default:
        if (!this.role) this.notify(e);
    }
  }
  resume() {
    this.last=this.lastSent=this.now();
    this.pausedAt=null;
    if (this.role==='host') {
      this.encoder.command('boards?');
      this.publish(this.last,true);
    }
    this.notify({kind:'restored'});
  }
  command(cmd) {
    const m=this.match;
    if (cmd==='result:'+m.round && m.phase==='result') {
      this.acknowledged=m.round;
      this.checkResult(this.now());
    } else if (cmd==='clock180' && m.phase!=='play') {
      m.duration=this.duration=this.cap;
    } else if (this.encoder.command(cmd)) {
      if (cmd==='format5') this.enableRecovery();
      if (cmd==='boards?') this.publish(this.now(),true);
    } else if (cmd==='ready' && m.displayPhase==='result' && this.confirmed) {
      m.ready=true;
      if (this.replay) this.newRound();
    } else {
      const move=this.encoder.web && /^!([0-5]):(\d{1,6}):(\d{1,6}):(\d{1,6})$/.exec(cmd);
      if (move) {
        const [,key,seq,round,placed]=move;
        if (+round!==m.round || +seq<=this.encoder.ack) return;
        this.encoder.ack=+seq;
        // A late drop for a piece that already locked must not drop its successor.
        if (+placed!==m.players[1].placed) {this.publish(this.now());return;}
        cmd=actions[+key];
      }
      if (actions.includes(cmd)) {
        m.act(1,cmd);
        this.publish(this.now());
      }
    }
  }
  get seat() {return this.role==='guest'?1:0;}
  enableRecovery() {
    if (terminal(this.match.phase)) return;
    this.link.enableRecovery?.(()=>this.match.phase==='countdown'?this.match.duration+3:this.match.remaining);
  }
  get confirmed() {return !this.receipts || this.seat===1 || this.acknowledged===this.match?.round;}
  get canReplay() {return !this.dead && this.pausedAt==null && this.confirmed && this.link.seconds>this.cap+5;}
  practice() {
    if (!this.role || this.pausedAt==null) return null;
    const host=this.role==='host';
    const state=host?this.match.view():this.decoder.state;
    if (!state || terminal(state.phase) && !state.interrupted) return null;
    return Run.practice(state.you,host?this.match.players[0].lines:state.lines?.[1],state.combo);
  }
  view(now=this.now(),settledOnly=false) {
    if (this.role==='host') return this.match.view(0,settledOnly);
    now=this.pausedAt??now;
    const state=this.prediction?.apply(this.decoder?.view(now),now);
    if (!settledOnly || !state?.opponent.tile) return state;
    return {...state,opponent:{...state.opponent,tile:0,piece:[],ghost:[],next:[]}};
  }
  checkResult(now) {
    const host=this.role==='host';
    const state=host?this.match:this.decoder.state;
    if (!state || !terminal(state.phase) || state.interrupted) return;
    if (this.recorded!==state.round) {
      // A new round's recovery key can arrive just before its countdown.
      // Never clear it while acknowledging an already recorded result.
      if (this.link.resumeKey) this.link.clearRecovery();
      if (!this.confirmed) return;
      this.recordResult(this.view(now),this.seat);
      this.recorded=state.round;
    }
    if (!host && this.receipts && now-this.lastReceipt>=500) {
      if (this.link.send('result:'+state.round)) this.lastReceipt=now;
    }
  }
  input(action) {
    if (!this.role || this.dead || this.pausedAt!=null) return false;
    const now=this.now();
    if (this.role==='host') {
      const moved=this.match.act(0,action);
      if (moved) this.publish(now);
      return moved;
    }
    const s=this.decoder.state;
    if (s?.phase!=='play' || s.you.clear || !actions.includes(action)) return false;
    const displayed=this.prediction.apply(s,now).you;
    if (displayed.piece.length!==4) return false;
    const seq=++this.seq;
    const placed=s.placed+this.prediction.pending.filter(p=>p.action==='drop').length;
    const cmd=s.ref ? '!'+actions.indexOf(action)+':'+seq+':'+s.round+':'+placed : action;
    const projected=this.prediction.enqueue(s,action,seq,now);
    if (!projected && (action==='left'||action==='right'||action==='down')) return false;
    if (!this.link.send(cmd)) {
      if (projected) this.prediction.pending.pop();
      return false;
    }
    this.lastSent=now;
    return true;
  }
  publish(now,force=false) {
    const m=this.match;
    // Legacy PC bots request a fresh snapshot for each move and cannot
    // rejoin after exhausting a relay. Allow bursts, then coalesce changes
    // to the latest position if transfer is ahead of the round's budget.
    if (this.link.legacyPeer && !this.encoder.web && m.phase==='play' && Number.isFinite(this.link.bytes)) {
      const left=this.link.bytes;
      this.bytesPerSecond??=Math.max(0,left-4096)/m.duration;
      if (!force && left<this.bytesPerSecond*m.remaining+2048 && now-this.lastSent<600) return;
    }
    // The guest needs immediate responses for its own inputs. Changes to
    // the host's falling piece alone never trigger a spectator update.
    // Format4 requires both poses in every motion frame.
    const settled=!this.encoder.web || this.encoder.settled===true;
    const key=[m.displayPhase,this.encoder.version===3?0:Math.ceil(m.remaining),
      m.ready,m.round,this.encoder.version,this.encoder.web,settled,this.encoder.ack];
    for (const [seat,p] of m.players.entries()) {
      if (seat===0) {
        key.push(p.placed,p.score,p.incoming.length);
        if (!settled) key.push(p.effects[0]?.id);
        continue;
      }
      const e=p.effects[0];
      key.push(p.placed,p.x,p.y,p.r,p.active,p.sent,p.cancelled,p.incoming.length,
        e?.id,e?.fall && e.time<.32,e&&this.encoder.version===1?Math.floor(e.time*15):0);
    }
    const signature=key.join('/');
    if (!force && signature===this.previous) return;
    // Never let outdated snapshots pile up behind a congested transport.
    // Leaving previous unchanged retries the latest state on the next frame.
    if (this.link.congested && !terminal(m.displayPhase)) return;
    const state=m.view(1,settled);
    if (this.encoder.settled) state.lines=m.players.map(p=>p.lines);
    if (this.link.send(this.encoder.encode(state,m.remaining,m.players[1].placed))) {
      this.previous=signature;
      this.lastSent=now;
    } else this.encoder.baseline=null;
  }
  update(now) {
    if (!this.role||this.dead||this.closed) return;
    const state=this.role==='host'?this.match:this.decoder.state;
    const heartbeat=this.link.checkActivity?.(now,terminal(state?.phase))??'ping';
    if (this.dead) return;
    if (this.pausedAt==null && this.role==='host') {
      let dt=Math.min(12,Math.max(0,(now-this.last)/1000));
      this.last=Math.max(now,this.last);
      // Keep gravity and clock moving even if a background tab throttles rAF.
      while (dt>0) {const step=Math.min(.05,dt);this.match.tick(step);dt-=step;}
      this.publish(now);
    }
    if (this.pausedAt==null) this.checkResult(now);
    if ((this.pausedAt==null || this.link.session) && now-this.lastSent>=1500 && this.link.send(heartbeat)) this.lastSent=now;
  }
  rematch() {
    if (!this.canReplay || this.replay) return;
    if (this.role==='guest') {
      if (this.link.send('ready')) this.decoder.rematch=this.replay=true;
    } else {
      this.replay=true;
      if (this.match.ready) this.newRound();
    }
  }
  newRound() {
    if (!this.canReplay) return;
    this.match=new Match(this.match.round+1,this.duration);
    this.bytesPerSecond=null;
    if (this.encoder.settled) this.enableRecovery();
    this.replay=false;
    this.last=this.now();
    this.publish(this.last,true);
  }
  lobby(record) {
    this.role='';
    this.pausedAt=null;
    this.match=this.decoder=this.encoder=null;
    this.link.lobby(record);
  }
  close() {
    this.closed=true;
    clearInterval(this.timer);
    this.link.close();
  }
}
