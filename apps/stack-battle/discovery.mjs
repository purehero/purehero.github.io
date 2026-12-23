// CIDv1(raw, sha256("stack-relay/available/1")), the same provider key
// advertised by Stack Relay's Android networking service.
const key='bafkreieykb5lnsohuim5s77yyo3jkffsdcoqm3vbezm7vm7acmgdtc6zuy';
const directory='https://delegated-ipfs.dev/routing/v1/providers/'+key;
const availability='/stack-relay/availability/4';
const challenge='/stack-relay/challenge/2';
const legacyChallenge='/stack-relay/challenge/1';
const game='/stack-relay/game/2';
const encoder=new TextEncoder();
const clean=s=>Array.from(s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,24).join('');
const timeout=ms=>({signal:AbortSignal.timeout(ms),runOnLimitedConnection:true});
const usable=(conn,id,seconds=0)=>conn?.status==='open' && conn.remotePeer.toString()===id &&
  (conn.limits?.seconds??Infinity)>=seconds;
const relayId=addr=>addr?.toString().match(/\/p2p\/([^/]+)\/p2p-circuit/)?.[1];
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');

// Exponentially weighted delay and variation avoid ranking a jittery route
// above a consistently responsive one on the strength of one lucky reply.
export class Quality {
  constructor() {this.mean=null;this.jitter=0;this.failures=0;}
  update(ms) {
    if (!Number.isFinite(ms)||ms<0) {this.failures++;return this;}
    if (this.mean===null) this.mean=ms;
    else {
      this.jitter+=.25*(Math.abs(ms-this.mean)-this.jitter);
      this.mean+=.25*(ms-this.mean);
    }
    this.failures=0;
    return this;
  }
  get ms() {return this.mean===null?null:Math.max(1,Math.round(this.mean));}
  get rank() {return (this.mean??Infinity)+this.jitter*1.5+this.failures*200;}
}

export function isLAN(s) {
  if (typeof s!=='string'||!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) return false;
  const ip=s.split('.').map(Number);
  return ip.join('.')===s && ip.every(o=>o<256) && ip[3]>0 && ip[3]<255 &&
    (ip[0]===10 || ip[0]===192 && ip[1]===168 || ip[0]===172 && ip[1]>=16 && ip[1]<=31);
}

export function parsePeer(id,line) {
  const match=/^available (\d{1,16}) (\d{1,16}) (.{1,128})$/u.exec(line);
  if (!match || !Number.isSafeInteger(+match[1]) || !Number.isSafeInteger(+match[2])) return null;
  const data=clean(match[3]);
  if (!data) return null;
  return {kind:'peer',peer:id,data,record:{wins:+match[1],losses:+match[2]}};
}

// libp2p chunks can split UTF-8 characters or contain multiple newline frames.
class Lines {
  constructor(stream) {
    this.stream=stream;
    this.decoder=new TextDecoder();
    this.pending='';
    this.ended=false;
    stream.addEventListener('message',e=>{
      this.pending+=this.decoder.decode(e.data.subarray(),{stream:true});
      let i;
      while ((i=this.pending.indexOf('\n'))>=0) {
        if (i>=16384) return this.close();
        const frame=this.pending.slice(0,i);
        this.pending=this.pending.slice(i+1);
        if (this.first) this.first(frame);
        else this.next?.(frame);
      }
      if (this.pending.length>=16384) this.close();
    });
    const finish=()=>{
      if (this.ended) return;
      this.ended=true;
      this.first?.(null);
      this.done?.();
    };
    stream.addEventListener('close',finish);
    stream.addEventListener('remoteCloseWrite',finish);
  }
  send(data) {
    if (this.ended || this.stream.writeBufferLength>32768) return false;
    try {this.stream.send(encoder.encode(data+'\n'));return true;} catch {return false;}
  }
  ask(data,ms,sent,signal) {
    return new Promise((resolve,reject)=>{
      const stop=()=>this.first?.(null);
      const timer=setTimeout(stop,ms);
      signal?.addEventListener('abort',stop,{once:true});
      this.first=answer=>{
        this.first=null;
        clearTimeout(timer);
        signal?.removeEventListener('abort',stop);
        if (answer===null) reject(new Error('No answer'));
        else resolve(answer);
      };
      if (this.ended || signal?.aborted || (data!==null && !this.send(data))) stop();
      else sent?.();
    });
  }
  close() {
    if (!this.closing) {
      this.closing=this.stream.close(timeout(1200)).catch(()=>{
        if (!this.ended) this.stream.abort(new Error('Closed'));
      });
    }
    return this.closing;
  }
}

async function providers(signal) {
  const response=await fetch(directory,{signal,headers:{Accept:'application/x-ndjson'},credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if (!response.ok) throw new Error('Discovery failed');
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let data='';
  try {
    for (;;) {
      const next=await reader.read();
      if (next.done) break;
      data+=decoder.decode(next.value,{stream:true});
      if (data.length>512000) break;
    }
  } finally {reader.cancel().catch(()=>{});}
  const found=[];
  for (const line of data.split('\n')) {
    if (found.length>=48) break;
    try {
      const {ID,Addrs}=JSON.parse(line);
      if (/^[a-z0-9]{32,100}$/i.test(ID) && Array.isArray(Addrs)) found.push({ID,Addrs});
    } catch { /* A malformed provider must not block discovery of the others. */ }
  }
  return found;
}

export class Directory {
  constructor(emit) {
    this.emit=emit;
    this.records=new Map();
    this.checked=new Map();
    this.probing=new Set();
    this.closed=false;
    this.busy=false;
  }
  async start(name,record,receive) {
    this.record=record;
    this.receive=receive;
    this.declined=new Map();
    this.name=clean(name);
    try {
      if (!globalThis.isSecureContext || !globalThis.crypto?.subtle) throw new Error('HTTPS required');
      const {createPeer,multiaddr,advertise,findPeers}=await import('./vendor/transport.mjs?v=20261219-2');
      if (this.closed) return;
      this.addr=multiaddr;
      this.advertise=advertise;
      this.findPeers=findPeers;
      this.allowedLocal=new Set();
      this.node=await createPeer(receive,this.allowedLocal);
      if (this.closed) return this.node.stop();
      this.node.addEventListener('connection:open',({detail:conn})=>{
        const id=conn.remotePeer.toString();
        if (this.probing.has(id) || this.outgoing===id ||
            (this.receive && conn.direction==='inbound' && conn.limits)) this.protect(conn);
      });
      this.emit({kind:'identity'});
      if (receive) await this.register();
      this.nextLookup=performance.now()+8000;
      this.scan();
    } catch {
      if (!this.closed) this.emit({kind:'error'});
    }
  }
  async register() {
    if (this.closed||!this.receive) return;
    const node=this.node;
    const options={runOnLimitedConnection:true,maxInboundStreams:3};
    // Verify the remote peer identity on both the challenge and game stream.
    for (const [protocol,handler] of [[availability,this.query],[challenge,this.challenge],[game,this.join]]) {
      await node.handle(protocol,async(stream,conn)=>{
        const pipe=new Lines(stream);
        try {
          const line=await pipe.ask(null,5000);
          if (!this.closed) await handler.call(this,pipe,conn,line);
        } catch { /* A caller closed before completing the handshake. */ }
        finally {if (this.session!==pipe) pipe.close();}
      },options);
    }
    this.announce();
  }
  async announce() {
    if (this.closed || !this.receive) return;
    if (this.session || this.recovery) {this.deferListing=true;return;}
    const abort=new AbortController();
    this.advertising=abort;
    const stop=setTimeout(()=>abort.abort(),60000);
    let ok=false;
    this.emit({kind:'advertise'});
    try {ok=await this.advertise(this.node,key,abort.signal);} catch { /* Retry after a route change. */ }
    clearTimeout(stop);
    if (this.closed || this.advertising!==abort) return;
    this.advertising=null;
    this.emit({kind:ok?'listed':'listenError'});
    this.republish=setTimeout(()=>this.announce(),ok?1800000:35000);
  }
  // DHT lookups can fill the connection pool. Keep both the opponent and
  // its underlying relay above idle routing peers while a player decides.
  protect(conn,playing=false) {
    const tag=playing?{value:100,ttl:230000}:{value:80,ttl:45000};
    const mark=peer=>this.node.peerStore.merge(peer,{tags:{'stack-battle':tag}}).catch(()=>{});
    mark(conn.remotePeer);
    const relay=relayId(conn.remoteAddr);
    if (relay) {
      const parent=this.node.getConnections().find(c=>c.remotePeer.toString()===relay);
      if (parent) mark(parent.remotePeer);
    }
  }
  query(pipe,conn,line) {
    if (line!=='query') return;
    if (this.busy) return pipe.send('busy');
    if (!this.receive) return pipe.send('unavailable');
    this.protect(conn);
    const {wins,losses}=this.record;
    pipe.send('available '+wins+' '+losses+' '+this.name);
  }
  async challenge(pipe,conn,line) {
    if (!line.startsWith('challenge ') || line.length>160) return;
    const id=conn.remotePeer.toString();
    const crossed=this.outgoing===id;
    if (crossed && this.node.peerId.toString()<id) return pipe.send('crossed');
    if (!this.receive || (this.busy&&!crossed) || this.session || (this.declined.get(id)??0)>Date.now()) return pipe.send('busy');
    this.protect(conn);
    this.outgoing=null;
    this.attempt?.abort();
    this.busy=true;
    this.fetch?.abort();
    this.lookup?.abort();
    const name=clean(line.slice(10));
    let reply='accepted';
    if (!crossed) {
      reply=await new Promise(resolve=>{
        const end=setTimeout(()=>resolve('expired'),18000);
        this.answer=result=>{clearTimeout(end);resolve(result);};
        pipe.done=()=>this.answer?.('unavailable');
        this.emit({kind:'invite',peer:id,name});
      });
      this.answer=null;
      pipe.done=null;
    }
    if (this.closed) return;
    if (reply!=='accepted') {
      if (reply==='declined') this.declined.set(id,Date.now()+30000);
      pipe.send(reply);
      this.busy=false;
      this.emit({kind:reply,peer:id});
      this.scan();
      return;
    }
    const ticket=nonce();
    if (!pipe.send(ticket+' '+this.name)) {
      this.busy=false;
      this.emit({kind:'joinError',peer:id});
      this.scan();
      return;
    }
    this.invite={id,name,ticket};
    this.ticketTimer=setTimeout(()=>{
      this.invite=null;
      this.busy=false;
      this.emit({kind:'joinError',peer:id});
      this.scan();
    },12000);
  }
  reply(allow) {this.answer?.(allow?'accepted':'declined');}
  join(pipe,conn,line) {
    if (line.startsWith('resume:')) {
      if (this.role!=='guest' || !this.resumeKey || line!==this.resumeKey ||
          conn.remotePeer.toString()!==this.connection?.remotePeer.toString()) return;
      if (!pipe.send('resumed')) return;
      this.play(pipe,conn,'guest',null,true);
      return;
    }
    const invite=this.invite;
    if (!invite || this.session || conn.remotePeer.toString()!==invite.id || invite.ticket!==line) return;
    if (!pipe.send('accepted')) return;
    clearTimeout(this.ticketTimer);
    this.invite=null;
    this.play(pipe,conn,'guest',invite.name);
  }
  play(pipe,conn,role,name,resumed=false) {
    if (this.advertising) {
      this.advertising.abort();
      this.advertising=null;
      this.deferListing=true;
    }
    this.clearRecovery();
    this.role=role;
    this.protect(conn,true);
    const old=this.session;
    this.session=pipe;
    old?.close();
    this.connection=conn;
    this.stalled=false;
    if (role==='guest') pipe.next=data=>{
      if (data==='ping') return;
      if (!this.resumeKey && /^resume:[0-9a-f]{32}$/.test(data)) {this.resumeKey=data;return;}
      this.emit({kind:'state',data});
    };
    this.lastRead=performance.now();
    this.quality=new Quality();
    this.rtt=null;
    this.testLatency();
    clearInterval(this.monitor);
    this.monitor=setInterval(()=>this.testLatency(),15000);
    const receive=pipe.next;
    pipe.next=data=>{
      if (this.session!==pipe || this.closed) return;
      if (data==='quit') {
        this.clearRecovery();
        this.detach(pipe);
        return;
      }
      this.lastRead=performance.now();
      // Silence may affect just one direction. Tell the receiving peer to
      // pause too, while still letting its normal heartbeat travel back.
      if (data==='wait' && this.resumeKey) {
        this.pause();
        return;
      }
      if (this.stalled) {
        this.stalled=false;
        this.emit({kind:'responsive'});
      }
      receive(data);
    };
    pipe.done=()=>this.detach(pipe);
    this.emit({kind:resumed?'restored':role,peer:conn.remotePeer.toString(),name,confirmed:true,
      data:conn.limits?'relay':'direct',seconds:conn.limits?.seconds});
  }
  pause() {
    if (this.stalled) return;
    this.stalled=true;
    this.emit({kind:'reconnecting'});
  }
  // A missing heartbeat need not mean the stream is gone. Keep it open
  // for older peers that cannot attach a replacement to the same game.
  checkActivity(now,finished=false) {
    if (!this.session) return;
    const idle=now-this.lastRead;
    if (finished) {
      if (idle>=12500) {
        this.clearRecovery();
        this.detach(this.session);
      }
      return;
    }
    if (idle<4500) return;
    this.pause();
    if (!this.resumeKey) return;
    if (idle>=12500) this.detach(this.session);
    else return 'wait';
  }
  detach(pipe) {
    if (this.closed || this.session!==pipe) return;
    this.session=null;
    clearInterval(this.monitor);
    pipe.close();
    if (this.resumeKey) this.recover();
    else this.emit({kind:'disconnected'});
  }
  // Only peers that agreed to format5 can switch streams mid-round. The
  // recovery key is separate from the original one-use invitation ticket.
  enableRecovery(remaining) {
    if (this.role!=='host' || this.resumeKey || this.remaining) return;
    const key='resume:'+nonce();
    if (this.send(key)) {this.resumeKey=key;this.remaining=remaining;}
  }
  clearRecovery() {
    clearTimeout(this.recoveryTimer);
    this.recovery?.abort();
    this.recovery=this.resumeKey=this.remaining=null;
  }
  recover() {
    const stop=new AbortController();
    this.recovery=stop;
    this.pause();
    if (stop.signal.aborted) return;
    if (this.role!=='host') return;
    const id=this.connection.remotePeer.toString();
    const record=this.records.get(id);
    if (!record || !this.remaining) {
      this.clearRecovery();
      this.emit({kind:'disconnected'});
      return;
    }
    // One dial at a time, only to the original peer. A shorter relay can
    // bridge part of a long match because each restore issues a new key.
    let delay=1000;
    const attempt=async()=>{
      if (stop.signal.aborted) return;
      const minimum=Math.min(98,Math.ceil(this.remaining())+7);
      let joined;
      try {joined=await this.hostStream(id,record,this.resumeKey,stop.signal,minimum);}
      catch {
        if (stop.signal.aborted) return;
        this.recoveryTimer=setTimeout(attempt,delay);
        delay=Math.min(15000,delay*2);
        return;
      }
      if (stop.signal.aborted) {joined.pipe.close();return;}
      this.play(joined.pipe,joined.conn,'host',null,true);
      for (const data of joined.pending) this.emit({kind:'command',data});
    };
    attempt();
  }
  async measure(conn,options) {
    // Measure the actual match transport (the same peer can have multiple
    // live relay circuits). Exclude stream negotiation from round-trip time.
    let ping;
    try {
      ping=await conn.newStream('/ipfs/ping/1.0.0',options);
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      const sent=performance.now();
      return await new Promise((resolve,reject)=>{
        let offset=0;
        ping.addEventListener('message',event=>{
          const chunk=event.data.subarray();
          for (const byte of chunk) if (bytes[offset++]!==byte) return reject();
          if (offset===bytes.length) resolve(Math.max(1,Math.round(performance.now()-sent)));
        });
        options.signal.addEventListener('abort',reject,{once:true});
        ping.addEventListener('close',reject,{once:true});
        ping.send(bytes);
      });
    } finally {ping?.close(timeout(900)).catch(()=>{});}
  }
  async testLatency() {
    const conn=this.connection;
    try {
      const delay=await this.measure(conn,timeout(4500));
      if (conn===this.connection) this.rtt=this.quality.update(delay).ms;
    } catch {
      if (conn===this.connection && this.quality.update(null).failures>1) this.rtt=null;
    }
  }
  routes({ID,Addrs}) {
    const result=[];
    for (const a of Addrs.slice(0,24)) {
      if (typeof a!=='string' || a.length>768 || !/^\/(ip[46]|dns[46]?)\//.test(a)) continue;
      if (!((globalThis.WebTransport && a.includes('/webtransport/')) ||
            (globalThis.RTCPeerConnection && a.includes('/webrtc-direct/')) ||
            /\/(tls\/ws|wss)(\/|$)/.test(a))) continue;
      try {
        const addr=this.addr(a.endsWith('/p2p/'+ID)?a:a+'/p2p/'+ID);
        result.push(addr);
      } catch { /* Reject unknown transports. */ }
    }
    return result;
  }
  async connect(addresses,signal) {
    const dial=(routes,ms)=>{
      if (this.closed || (this.busy&&!signal) || !routes.length) throw new Error('No route');
      signal?.throwIfAborted();
      const limit=AbortSignal.timeout(ms);
      return this.node.dial(routes,signal?
        {force:true,priority:100,signal:AbortSignal.any([signal,limit])}:{signal:limit});
    };
    // Circuit relay transports dial the first supplied address of the relay.
    // Prefer WebTransport or WSS before trying the slower WebRTC paths.
    const viaRtc=addresses.filter(a=>a.toString().includes('/webrtc/'));
    const fast=addresses.filter(a=>!a.toString().includes('/webrtc-direct/')&&!a.toString().includes('/webrtc/'));
    if (viaRtc.length && globalThis.RTCPeerConnection) {
      try {return await dial(viaRtc,signal?3400:5500);}
      catch { /* Relay-only paths also work through restrictive NATs. */ }
    }
    const rtc=addresses.filter(a=>a.toString().includes('/webrtc-direct/')&&!a.toString().includes('/webrtc/'));
    if (fast.length) {
      try {return await dial(fast,signal&&rtc.length?4000:8000);}
      catch (error) {if (!rtc.length) throw error;}
    }
    return dial(rtc,5500);
  }
  // HTTP directory results can lag behind a new advertisement, or be
  // unreachable in some regions. Query the same CID via authenticated DHT
  // connections in the background without delaying regular lobby refreshes.
  async lookupPeers() {
    if (this.lookup || this.closed || this.busy || this.records.size || !this.findPeers) return;
    const controller=new AbortController();
    this.lookup=controller;
    const timer=setTimeout(()=>controller.abort(),20000);
    this.attemptedLookup=true;
    this.nextLookup=performance.now()+35000;
    try {
      for await (const record of this.findPeers(this.node,key,controller.signal)) {
        if (controller.signal.aborted || this.closed || this.busy) return;
        if (this.records.has(record.ID) || this.probing.has(record.ID)) continue;
        const routes=this.routes(record);
        if (!routes.length) continue;
        await this.probe(record.ID,routes);
        if (this.records.size>=3) break;
      }
    } catch { /* The HTTP directory continues to refresh independently. */ }
    finally {clearTimeout(timer);this.lookup=null;}
  }
  async scan() {
    if (this.busy || this.closed || this.scanning) return;
    this.scanning=true;
    clearTimeout(this.timer);
    this.emit({kind:'searching'});
    const abort=new AbortController();
    const started=performance.now();
    this.fetch=abort;
    const deadline=setTimeout(()=>abort.abort(),10000);
    if (started>=this.nextLookup) this.lookupPeers();
    try {
      let entries=[],offline=false;
      try {entries=await providers(abort.signal);}
      catch {
        offline=true;
        if (!this.attemptedLookup) this.lookupPeers();
      }
      if (this.busy || this.closed) return;
      const candidates=new Map();
      for (const {ID,Addrs} of entries) {
        if (ID===this.node.peerId.toString()) continue;
        const addresses=this.routes({ID,Addrs});
        if (addresses.length) candidates.set(ID,addresses);
      }
      for (const [id,peer] of this.records) if (!candidates.has(id)) candidates.set(id,peer.addresses);
      // Rotate stale DHT advertisements out of the way. Otherwise the first
      // group of expired peers can hide new players on every refresh.
      const queue=Array.from(candidates)
        .sort(([a],[b])=>(this.checked.get(a)??0)-(this.checked.get(b)??0)).slice(0,12);
      for (const id of this.checked.keys()) if (!candidates.has(id)) this.checked.delete(id);
      const worker=async()=>{
        while (queue.length && !this.closed && !this.busy) await this.probe(...queue.shift());
      };
      await Promise.all([worker(),worker(),worker(),worker()]);
      if (!this.closed && !this.busy) this.emit({kind:offline?'offline':'scanned'});
    } catch {
      if (!this.busy && !this.closed) this.emit({kind:'offline'});
    } finally {
      clearTimeout(deadline);
      this.scanning=false;
      if (!this.closed && !this.busy) {
        const elapsed=performance.now()-started;
        this.timer=setTimeout(()=>this.scan(),Math.max(1700,10000-elapsed));
      }
    }
  }
  async probe(id,addresses) {
    if (this.probing.has(id) || this.busy || this.closed) return;
    this.probing.add(id);
    this.checked.set(id,performance.now());
    let pipe,answer;
    try {
      const previous=this.records.get(id)?.conn;
      const conn=previous?.status==='open'?previous:await this.connect(addresses);
      if (this.busy||this.closed) return;
      pipe=new Lines(await conn.newStream(availability,timeout(4000)));
      const start=performance.now();
      answer=await pipe.ask('query',4000);
      const info=parsePeer(id,answer);
      if (info && usable(conn,id) && !this.busy && !this.closed) {
        this.protect(conn);
        const quality=previous===conn?this.records.get(id)?.quality??new Quality():new Quality();
        quality.update(performance.now()-start);
        info.rtt=quality.ms;
        info.rank=quality.rank;
        this.records.set(id,{addresses,conn,name:info.data,misses:0,rtt:info.rtt,quality});
        this.emit(info);
        return;
      }
    } catch { /* An advertised phone may be offline or on an unreachable relay. */ }
    finally {this.probing.delete(id);pipe?.close();}
    const old=this.records.get(id);
    if (old) old.quality.update(null);
    if (old && !this.busy && !this.closed && (answer || ++old.misses>=2)) {
      this.records.delete(id);
      this.emit({kind:'peer_left',peer:id});
    }
  }
  async direct(id,record,localIP,signal) {
    let peer;
    try {peer=await this.node.peerStore.get(record.conn.remotePeer);} catch {return;}
    if (this.closed || signal.aborted) return;
    const addresses=peer.addresses.map(a=>a.multiaddr.toString())
      .filter(s=>!s.includes('/p2p-circuit') && /^\/ip[46]\/[^/]+\/udp\/\d+\/(?:webrtc-direct|quic-v1\/webtransport)\/certhash\//.test(s));
    // Android may expose only a loopback address for its UDP listeners.
    // A user-supplied LAN IP is scoped to this peer's authenticated transport
    // and certificate, for this single connection attempt only.
    const routes=[];
    for (let a of addresses) {
      if (localIP && isLAN(localIP) && a.startsWith('/ip4/')) {
        a=a.replace(/^\/ip4\/[^/]+/,'/ip4/'+localIP);
      } else if (/^\/ip4\/(127\.|0\.)|^\/ip6\/::1\//.test(a)) continue;
      if (!/^\/ip[46]\/[^/]+\/udp\/\d+\/(?:webrtc-direct|quic-v1\/webtransport)(?:\/certhash\/[a-z0-9_-]+){1,2}$/i.test(a)) continue;
      const target=a+'/p2p/'+id;
      if (localIP && isLAN(localIP) && a.startsWith('/ip4/'+localIP+'/')) {
        this.allowedLocal.add(target);
        this.allowedLocal.add(a);
      }
      routes.push(this.addr(target));
    }
    if (!routes.length) return;
    try {
      return await this.node.dial(routes.slice(0,4),{force:true,priority:100,
        signal:AbortSignal.any([signal,AbortSignal.timeout(localIP?3300:1800)])});
    } catch {return;}
    finally {this.allowedLocal.clear();}
  }
  // Use the verified stream for the invitation immediately. A direct route
  // or fresher relay may become available while the other player decides.
  async prepareGame(id,record,localIP,signal) {
    const current=record.conn;
    if (!current.limits) return;
    const direct=await this.direct(id,record,localIP,signal);
    if (signal.aborted) return;
    if (usable(direct,id,98) && !direct.limits) return direct;
    const renew=!usable(current,id,105);
    if (!renew && record.rtt<115) return;
    const relay=relayId(current.remoteAddr);
    const routes=record.addresses.filter(addr=>{
      const path=addr.toString();
      return path.includes('/p2p-circuit/p2p/') && (renew || relayId(addr)!==relay);
    });
    if (!routes.length) return;
    const conn=await this.connect(routes,signal);
    if (!usable(conn,id,98) || signal.aborted) return;
    if (renew) return conn;
    const rtt=await this.measure(conn,{signal,runOnLimitedConnection:true});
    if (rtt<record.rtt) return conn;
  }
  // Retry only before a frame was sent. Neither a challenge nor an accepted
  // one-use ticket may be duplicated if a reply is lost.
  async handshake(id,record,protocol,data,signal,onSend,minimum=25) {
    const joining=protocol===game;
    // Older PC bots support availability/4 and game/2 but only challenge/1.
    // Negotiate before sending so a lost reply never triggers a second invite.
    const protocols=protocol===challenge?[challenge,legacyChallenge]:protocol;
    const budget=AbortSignal.any([signal,AbortSignal.timeout(joining?8000:10500)]);
    const failed=this.recovery?this.connection:null;
    const tried=new Set();
    let dialed=false;
    while (tried.size<3) {
      budget.throwIfAborted();
      // WebRTC can report an abandoned inbound connection as open for
      // several seconds. Reserve one attempt for a fresh authenticated dial.
      const live=tried.size>=2?[]:[record.conn,...this.node.getConnections(record.conn.remotePeer).slice().reverse()]
        .filter(c=>c!==failed && usable(c,id,minimum) && !tried.has(c));
      let conn=live.find(c=>!c.limits)??live[0];
      if (!conn) {
        if (dialed) break;
        dialed=true;
        conn=await this.connect(record.addresses,budget);
        if (conn===failed || !usable(conn,id,minimum) || tried.has(conn)) break;
      }
      tried.add(conn);
      this.protect(conn);
      let pipe,sent=false;
      try {
        const wait=failed && !dialed ? Math.max(600,Math.min(1600,3*record.rtt+300)) : 3600;
        const opening=AbortSignal.any([budget,AbortSignal.timeout(wait)]);
        pipe=new Lines(await conn.newStream(protocols,{signal:opening,runOnLimitedConnection:true}));
        opening.throwIfAborted();
        if (!usable(conn,id,minimum-3)) throw new Error('Route closed');
        const frame=pipe.stream.protocol===legacyChallenge?'challenge':data;
        const answer=await pipe.ask(frame,joining?5000:22000,()=>{
          sent=true;
          record.conn=conn;
          onSend(pipe);
        },signal);
        return {conn,pipe,answer};
      } catch (error) {
        pipe?.close();
        if (sent || budget.aborted) throw error;
      }
    }
    throw new Error('No usable connection');
  }
  async hostStream(id,record,token,signal,minimum) {
    const pending=[];
    let count=0,windowStart=performance.now();
    const joined=await this.handshake(id,record,game,token,signal,pipe=>{
      pipe.next=data=>{
        if (data==='ping'||data.length>32||this.closed) return;
        if (performance.now()-windowStart>=1000) {windowStart=performance.now();count=0;}
        if (++count>45) return;
        if (this.session===pipe) this.emit({kind:'command',data});
        else if (!this.session && pending.length<10) pending.push(data);
      };
    },minimum);
    const expected=token.startsWith('resume:')?'resumed':'accepted';
    if (signal.aborted || joined.answer!==expected || joined.pipe.ended) {
      joined.pipe.close();
      throw new Error('Disconnected');
    }
    return {...joined,pending};
  }
  async request(id,localIP) {
    if (this.busy || this.closed) return;
    const record=this.records.get(id);
    if (!record) return this.emit({kind:'unavailable',peer:id});
    this.busy=true;
    this.fetch?.abort();
    this.lookup?.abort();
    const attempt=new AbortController(),search=new AbortController();
    const {signal}=attempt;
    this.attempt=attempt;
    this.outgoing=id;
    this.emit({kind:'linking',peer:id});
    let upgrade,grace,failure='routeError';
    try {
      const invitation=await this.handshake(id,record,challenge,'challenge '+this.name,signal,()=>{
        failure='replyError';
        this.emit({kind:'requesting',peer:id});
        const limit=AbortSignal.any([signal,search.signal,AbortSignal.timeout(localIP?4200:3500)]);
        upgrade=this.prepareGame(id,record,localIP,limit).catch(()=>null);
      });
      invitation.pipe.close();
      const {answer}=invitation;
      if (answer==='crossed') {
        for (let i=0;i<25 && !signal.aborted;i++) await new Promise(resolve=>setTimeout(resolve,200));
      }
      if (signal.aborted) return;
      if (['declined','expired','busy','unavailable'].includes(answer)) {
        if (answer==='unavailable'||answer==='busy') this.records.delete(id);
        this.emit({kind:answer==='declined'?'rejected':answer,peer:id});
        return;
      }
      const ticket=/^([a-f\d]{32})(?: (.*))?$/.exec(answer);
      if (!ticket) throw new Error('Invalid reply');
      failure='joinError';
      this.emit({kind:'connecting',peer:id});
      // The ticket is bound to the authenticated opponent, not to a socket.
      // Leave time within the 12 s ticket window for a replacement stream.
      if (usable(record.conn,id,101)) grace=setTimeout(()=>search.abort(),localIP?1200:300);
      const joinSignal=AbortSignal.any([signal,AbortSignal.timeout(10500)]);
      const better=await upgrade;
      if (signal.aborted) return;
      if (usable(better,id,98)) record.conn=better;
      const joined=await this.hostStream(id,record,ticket[1],joinSignal,98);
      if (signal.aborted) {joined.pipe.close();return;}
      this.outgoing=null;
      this.legacyPeer=invitation.pipe.stream.protocol===legacyChallenge;
      this.play(joined.pipe,joined.conn,'host',clean(ticket[2]||'')||record.name);
      for (const data of joined.pending) this.emit({kind:'command',data});
    } catch {
      if (!signal.aborted) this.emit({kind:failure,peer:id});
    } finally {
      clearTimeout(grace);
      if (this.attempt===attempt) this.attempt=null;
      attempt.abort();
      if (this.outgoing===id) {
        this.outgoing=null;
        this.busy=false;
        if (!this.closed) this.scan();
      }
    }
  }
  get congested() {return (this.session?.stream.writeBufferLength??0)>2048;}
  send(data) {return this.session?.send(data)??false;}
  get seconds() {return this.connection?.limits?.seconds??Infinity;}
  get bytes() {return Number(this.connection?.limits?.bytes??Infinity);}
  lobby(record) {
    if (record) this.record=record;
    const match=this.session;
    if (this.resumeKey) this.send('quit');
    this.clearRecovery();
    clearInterval(this.monitor);
    this.session=null;
    this.connection=null;
    match?.close();
    this.busy=false;
    this.emit({kind:'lobby_ready'});
    if (this.deferListing) {this.deferListing=false;this.announce();}
    this.scan();
  }
  close() {
    this.closed=true;
    this.attempt?.abort();
    this.answer?.('declined');
    this.advertising?.abort();
    clearTimeout(this.republish);
    clearTimeout(this.ticketTimer);
    clearTimeout(this.timer);
    this.fetch?.abort();
    this.lookup?.abort();
    clearInterval(this.monitor);
    const session=this.session;
    if (this.resumeKey) this.send('quit');
    this.clearRecovery();
    this.session=this.connection=null;
    // Let the final receipt or decline flush before closing the peer.
    Promise.resolve(session?.close())
      .then(()=>new Promise(resolve=>setTimeout(resolve,150)))
      .then(()=>this.node?.stop()).catch(()=>{});
  }
}
