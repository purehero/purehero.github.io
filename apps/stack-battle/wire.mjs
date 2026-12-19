// The Android Stack Relay host starts with JSON. Peers can negotiate packed
// boards (format2) and acknowledged board revisions + a precise clock (format3).
import { W, H, SECONDS } from './game.mjs?v=20261219-2';
const phases = ['lobby','countdown','play','finishing','result'];
export const terminal = phase => phase==='finishing' || phase==='result';
const int = (n,lo,hi) => Number.isInteger(n) && n>=lo && n<=hi;
const list = (v,min,max,fn) => Array.isArray(v) && v.length>=min && v.length<=max && v.every(fn);
const count = v => int(v,0,10000);
const revision = n => int(n,1,2147483647);

function packBoard(b) {
  let bytes='';
  for (const row of b) for (let x=0;x<W;x+=2) bytes+=String.fromCharCode(row[x]|(row[x+1]<<4));
  return btoa(bytes);
}
function unpackBoard(s) {
  if (typeof s!=='string' || s.length!==108) return null;
  const bytes=atob(s);
  if (bytes.length!==W*H/2) return null;
  return Array.from({length:H},(_,y)=>Array.from({length:W},(_,x)=>
    bytes.charCodeAt((y*W+x)>>1) >> (4*(x%2)) & 15));
}
function packCells(cells) {
  return cells.map(([x,y])=>((y+2)*W+x).toString(16).padStart(2,'0')).join('');
}
function unpackCells(s) {
  if (s==='') return [];
  if (typeof s!=='string' || !/^[a-f0-9]{8}$/i.test(s)) return null;
  return s.match(/../g).map(hex=>{
    const n=parseInt(hex,16);
    return [n%W,Math.floor(n/W)-2];
  });
}
function packView(v,includeClear) {
  const data=[packBoard(v.board),packCells(v.piece),packCells(v.ghost),v.tile,v.score,v.incoming,
    -1,v.next,v.sent,v.cancelled];
  if (includeClear && v.clear) data.push([packBoard(v.clear.board),v.clear.rows,v.clear.id]);
  return data;
}
function unpackView(data,cache,fall) {
  if (!Array.isArray(data)||![10,11].includes(data.length)) return null;
  const [board,piece,ghost,tile,score,incoming,hold,next,sent,cancelled,clear]=data;
  const v={board:board===null?cache:unpackBoard(board),piece:unpackCells(piece),ghost:unpackCells(ghost),
    tile,score,incoming,hold,next,sent,cancelled};
  if (data.length===11) {
    if (!Array.isArray(clear)||clear.length!==3) return null;
    v.clear={board:unpackBoard(clear[0]),rows:clear[1],id:clear[2],progress:0};
    if (fall!==undefined) v.clear.fall=fall;
  }
  return v;
}

export class Encoder {
  constructor() {
    this.version=1;
    this.reference=this.ack=0;
    this.boards=['',''];
    this.ids=[0,0];
    this.confirmed=[0,0];
  }
  command(cmd) {
    if (cmd==='format5') {this.web=true;this.settled=true;this.version=3;}
    else if (cmd==='format4') {this.web=true;this.version=3;}
    else if (cmd==='format3') this.version=3;
    else if (cmd==='format2') this.version=Math.max(2,this.version);
    else if (cmd==='boards?') this.confirmed.fill(0);
    else if (/^boards:\d+:\d+$/.test(cmd)) {
      const [,a,b]=cmd.split(':');
      [a,b].forEach((id,i)=>{ if (Number(id)===this.ids[i]) this.confirmed[i]=this.ids[i]; });
    } else return false;
    return true;
  }
  encode(state,remaining,placed=0) {
    if (this.version===1) return JSON.stringify(state);
    const v3=this.version===3;
    const data=[phases.indexOf(state.phase),v3?Math.round(remaining*1000)/1000:state.remaining,
      state.round,state.ready,state.winner,state.interrupted,packView(state.you,true),packView(state.opponent,false)];
    if (v3) {
      for (let i=0;i<2;i++) {
        const view=data[6+i];
        if (this.round!==state.round || this.boards[i]!==view[0]) {
          this.ids[i]++;
          this.boards[i]=view[0];
        }
        if (this.ids[i]===this.confirmed[i]) view[0]=null;
      }
      this.round=state.round;
    }
    // Browser peers negotiate position-only frames after both board revisions
    // have been acknowledged. Any score, queue, attack or phase change always
    // carries a complete view. The Android formats remain byte-compatible.
    if (this.web) {
      const stable=state.phase==='play' && !state.you.clear && !state.opponent.clear;
      const key=stable?JSON.stringify([state.round,placed,this.ids,state.combo,
        data[6].slice(3),data[7].slice(3)]):null;
      if (stable && key===this.baseline && data[6][0]===null && data[7][0]===null) {
        const move=[this.reference,this.ack,Math.round(remaining*1000),data[6][1]+data[6][2]];
        if (!this.settled || state.opponent.tile) move.push(data[7][1]+data[7][2]);
        return JSON.stringify(move);
      }
      this.reference++;
      this.baseline=key;
    }
    return JSON.stringify({format5:this.web && !this.settled && this.reference===1?true:undefined,
      ref:this.web?this.reference:undefined,ack:this.web?this.ack:undefined,placed:this.web?placed:undefined,type:v3?'state3':'state2',data,v:v3?this.ids:undefined,
      fall:state.you.clear?.fall,combo:state.combo,lines:state.lines,elapsed:state.elapsed});
  }
}

const validBoard = b=>list(b,H,H,r=>list(r,W,W,t=>int(t,0,9)));
const validCells = cells=>list(cells,0,4,c=>Array.isArray(c)&&c.length===2&&int(c[0],0,W-1)&&int(c[1],-2,H-1));
function validView(v) {
  if (!v || !validBoard(v.board) || !validCells(v.piece) || !validCells(v.ghost) ||
    !int(v.tile,v.piece.length?1:0,7) || !int(v.score,0,200000) || !count(v.incoming) ||
    !int(v.hold,-1,6) || !list(v.next,0,2,n=>int(n,0,6)) ||
    !count(v.sent??0) || !count(v.cancelled??0)) return false;
  const c=v.clear;
  return c===undefined || (c && validBoard(c.board) && list(c.rows,1,H,y=>int(y,0,H-1)) &&
    int(c.id,0,2147483647) && Number.isFinite(c.progress) && c.progress>=0 && c.progress<=1 &&
    (c.fall===undefined || list(c.fall,1,4,index=>int(index,W,W*H-1))));
}
function validState(s,prev,rematch) {
  if (!phases.slice(1).includes(s.phase) || !revision(s.round) || !Number.isFinite(s.remaining) ||
    s.remaining<0 || s.remaining>SECONDS || typeof s.ready!=='boolean' || typeof s.interrupted!=='boolean' ||
    !int(s.winner,-1,1) || !validView(s.you) || !validView(s.opponent)) return false;
  const end=terminal(s.phase);
  if ((!end && (s.interrupted || s.winner!==-1)) || (s.interrupted && s.winner!==-1)) return false;
  if (!prev) return s.round===1 && !end;
  if (prev.round!==s.round) return rematch && prev.phase==='result' && prev.round+1===s.round && !end;
  if (terminal(prev.phase)) {
    return end && (prev.phase!=='result' || s.phase==='result') && s.winner===prev.winner &&
      s.interrupted===prev.interrupted && s.you.score===prev.you.score && s.opponent.score===prev.opponent.score;
  }
  return (prev.phase!=='play' || s.phase!=='countdown') &&
    s.you.score>=prev.you.score && s.opponent.score>=prev.opponent.score;
}

export class Decoder {
  constructor(send) {
    this.send=send;
    this.rematch=false;
    this.needSync=0;
  }
  receive(payload,now) {
    if (typeof payload!=='string'||payload.length>16384) return false;
    let message,state,ack=false;
    const prev=this.state;
    try {
      message=JSON.parse(payload);
      if (Array.isArray(message)) {
        if (![4,5].includes(message.length) || !revision(message[0]) || !int(message[1],0,999999) ||
            !int(message[2],0,SECONDS*1000) || !message.slice(3).every(s=>typeof s==='string' && /^[a-f0-9]{16}$/.test(s))) return false;
        if (prev?.phase!=='play'||prev.ref!==message[0]) {
          if (now>=this.needSync) {this.send('boards?');this.needSync=now+500;}
          return false;
        }
        const move=(view,cells)=>({...view,piece:unpackCells(cells.slice(0,8)),ghost:unpackCells(cells.slice(8))});
        if (message.length===4 && prev.opponent.tile!==0) return false;
        state={...prev,remaining:message[2]/1000,ack:message[1],
          you:move(prev.you,message[3]),opponent:message.length===4?prev.opponent:move(prev.opponent,message[4])};
        message=state;
      } else if (message.type==='state') {
        state=message;
        delete state.v;delete state.ref;delete state.ack;delete state.placed;
      } else if (message.type==='state2'||message.type==='state3') {
        const {data,v,fall}=message,versioned=message.type==='state3';
        if (!Array.isArray(data) || data.length!==8 || !int(data[0],1,4) ||
            (versioned && !list(v,2,2,revision))) return false;
        const [phase,remaining,round,ready,winner,interrupted]=data;
        state={type:'state',phase:phases[phase],remaining,round,ready,winner,interrupted};
        if (versioned) state.v=v;
        if (versioned && revision(message.ref) && int(message.ack,0,999999) && int(message.placed,0,999999)) {
          state.ref=message.ref;state.ack=message.ack;state.placed=message.placed;
        }
        for (const [i,key] of ['you','opponent'].entries()) {
          const cache=versioned && prev?.round===round && prev.v?.[i]===v[i] ? prev[key].board : null;
          if (data[6+i][0]===null && !cache) {
            if (versioned && now>=this.needSync) {this.send('boards?');this.needSync=now+500;}
            return false;
          }
          if (versioned && data[6+i][0]!==null) ack=true;
          state[key]=unpackView(data[6+i],cache,i===0?fall:undefined);
        }
      } else return false;
      if (!validState(state,prev,this.rematch)) return false;
      if (prev?.ref && prev.round===state.round &&
          (!state.ref || state.ref<prev.ref || state.ack<prev.ack || state.placed<prev.placed)) return false;
    } catch { return false; }
    if (state.ref && message.format5===true) this.supportsFormat5=true;
    state.combo=int(message.combo,2,10000)?message.combo:undefined;
    state.elapsed=int(message.elapsed,0,SECONDS)?message.elapsed:undefined;
    state.lines=list(message.lines,2,2,count)?message.lines:undefined;
    if (ack) this.send('boards:'+state.v.join(':'));
    if (state.round!==prev?.round) this.rematch=false;
    if (state.you.clear && (state.round!==prev?.round || state.you.clear.id!==prev?.you.clear?.id)) {
      this.clearStart=now;
    }
    this.state=state;
    this.compact=message.type!=='state';
    this.updated=now;
    return true;
  }
  view(now) {
    const state=this.state;
    if (!state) return null;
    const result={...state};
    if (state.v && !terminal(state.phase)) result.remaining=Math.max(0,state.remaining-Math.max(0,now-this.updated)/1000);
    const clear=state.you.clear;
    if (this.compact && clear) {
      result.you={...state.you,clear:{...clear,progress:Math.min(1,(now-this.clearStart)/(clear.fall?784:464))}};
    }
    return result;
  }
}
