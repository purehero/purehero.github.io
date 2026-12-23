import {Match, SECONDS, actions, Prediction} from './game.mjs?v=20261219-2';
import {Encoder, Decoder, terminal} from './wire.mjs?v=20261219-2';
import {Directory} from './discovery.mjs?v=20261223-1';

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
        this.recoveryRound=0;
        this.replay=false;
        this.last=this.lastSent=this.now();
        if (this.role==='host') {
          this.encoder=new Encoder();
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
          // A format4 frame reference alone says nothing about support
          // for fixed opponent boards or mid-match recovery.
          if (this.decoder.supportsFormat5 && !this.requestedSettled) {
            this.requestedSettled=this.link.send('format5');
          }
          this.prediction.reconcile(this.decoder.state,this.now(),this.link.rtt);
          if (!terminal(this.decoder.state.phase)) this.replay=false;
          this.checkResult(this.now());
        }
        break;
      case 'command':
        if (this.role==='host' && !this.dead) this.command(e.data);
        break;
      case 'reconnecting':
        this.pausedAt=this.now();
        break;
      case 'restored':
        this.last=this.lastSent=this.now();
        this.pausedAt=null;
        this.path=e.data;
        if (this.role==='host') {
          this.encoder.command('boards?');
          this.publish(this.last,true);
        } else this.prediction.pending=[];
        break;
      case 'disconnected': case 'error':
        if (this.role) {
          if (this.dead) return;
          this.dead=true;
          this.notify({kind:'disconnected'});
        } else this.notify(e);
        break;
      default:
        if (!this.role) this.notify(e);
    }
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
    if (this.recoveryRound===this.match.round) return;
    this.recoveryRound=this.match.round;
    this.link.enableRecovery?.(()=>this.match.phase==='countdown'?this.match.duration+3:this.match.remaining);
  }
  get confirmed() {return !this.receipts || this.seat===1 || this.acknowledged===this.match?.round;}
  get canReplay() {return !this.dead && this.confirmed && this.link.seconds>this.cap+5;}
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
    if (!state || !terminal(state.phase) || state.interrupted || !this.confirmed) return;
    if (this.recorded!==state.round) {
      this.recordResult(this.view(now),this.seat);
      this.recorded=state.round;
      this.link.clearRecovery?.();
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
    if (this.link.send(this.encoder.encode(m.view(1,settled),m.remaining,m.players[1].placed))) {
      this.previous=signature;
      this.lastSent=now;
    } else this.encoder.baseline=null;
  }
  update(now) {
    if (!this.role||this.dead||this.closed||this.pausedAt!=null) return;
    if (this.link.lastRead && now-this.link.lastRead>12500) {
      this.event({kind:'disconnected'});
      this.link.lobby();
      return;
    }
    if (this.role==='host') {
      let dt=Math.min(12,Math.max(0,(now-this.last)/1000));
      this.last=Math.max(now,this.last);
      // Keep gravity and clock moving even if a background tab throttles rAF.
      while (dt>0) {const step=Math.min(.05,dt);this.match.tick(step);dt-=step;}
      this.publish(now);
    }
    this.checkResult(now);
    if (now-this.lastSent>=1500 && this.link.send('ping')) this.lastSent=now;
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
    if (this.encoder.settled) this.enableRecovery();
    this.replay=false;
    this.last=this.now();
    this.publish(this.last,true);
  }
  lobby(record) {
    this.role='';
    this.match=this.decoder=this.encoder=null;
    this.link.lobby(record);
  }
  close() {
    this.closed=true;
    clearInterval(this.timer);
    this.link.close();
  }
}
