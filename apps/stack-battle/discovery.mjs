// CIDv1(raw, sha256("stack-relay/available/1")), the same provider key
// advertised by Stack Relay's Android networking service.
const key='bafkreieykb5lnsohuim5s77yyo3jkffsdcoqm3vbezm7vm7acmgdtc6zuy';
const directory='https://delegated-ipfs.dev/routing/v1/providers/'+key;
const availability='/stack-relay/availability/4';
const challenge='/stack-relay/challenge/2';
const game='/stack-relay/game/2';
const encoder=new TextEncoder();
const clean=s=>Array.from(s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,24).join('');
const timeout=ms=>({signal:AbortSignal.timeout(ms),runOnLimitedConnection:true});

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
  ask(data,ms) {
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.first?.(null),ms);
      this.first=answer=>{
        this.first=null;
        clearTimeout(timer);
        if (answer===null) reject(new Error('No answer'));
        else resolve(answer);
      };
      if (data!==null && !this.send(data)) this.first?.(null);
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
      const {createPeer,multiaddr,advertise,findPeers}=await import('./vendor/transport.mjs');
      if (this.closed) return;
      this.addr=multiaddr;
      this.advertise=advertise;
      this.findPeers=findPeers;
      this.allowedLocal=new Set();
      this.node=await createPeer(receive,this.allowedLocal);
      if (this.closed) return this.node.stop();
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
    const abort=new AbortController();
    this.advertising=abort;
    const stop=setTimeout(()=>abort.abort(),60000);
    let ok=false;
    this.emit({kind:'advertise'});
    try {ok=await this.advertise(this.node,key,abort.signal);} catch { /* Retry after a route change. */ }
    clearTimeout(stop);
    if (this.closed) return;
    this.emit({kind:ok?'listed':'listenError'});
    this.republish=setTimeout(()=>this.announce(),ok?1800000:35000);
  }
  query(pipe,conn,line) {
    if (line!=='query') return;
    if (this.busy) return pipe.send('busy');
    if (!this.receive) return pipe.send('unavailable');
    const {wins,losses}=this.record;
    pipe.send('available '+wins+' '+losses+' '+this.name);
  }
  async challenge(pipe,conn,line) {
    if (!line.startsWith('challenge ') || line.length>160) return;
    const id=conn.remotePeer.toString();
    const crossed=this.outgoing===id;
    if (crossed && this.node.peerId.toString()<id) return pipe.send('crossed');
    if (!this.receive || (this.busy&&!crossed) || this.session || (this.declined.get(id)??0)>Date.now()) return pipe.send('busy');
    this.outgoing=null;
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
    const ticket=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    this.invite={id,name,ticket};
    this.ticketTimer=setTimeout(()=>{
      this.invite=null;
      this.busy=false;
      this.emit({kind:'unavailable',peer:id});
      this.scan();
    },12000);
    pipe.send(ticket+' '+this.name);
  }
  reply(allow) {this.answer?.(allow?'accepted':'declined');}
  join(pipe,conn,line) {
    const invite=this.invite;
    if (!invite || this.session || conn.remotePeer.toString()!==invite.id || invite.ticket!==line) return;
    clearTimeout(this.ticketTimer);
    this.invite=null;
    if (!pipe.send('accepted')) {
      this.busy=false;
      this.emit({kind:'unavailable',peer:invite.id});
      this.scan();
      return;
    }
    pipe.next=data=>{
      if (this.session===pipe && data!=='ping') this.emit({kind:'state',data});
    };
    this.play(pipe,conn,'guest',invite.name);
  }
  play(pipe,conn,role,name) {
    this.session=pipe;
    this.connection=conn;
    this.lastRead=performance.now();
    this.quality=new Quality();
    this.rtt=null;
    this.testLatency();
    clearInterval(this.monitor);
    this.monitor=setInterval(()=>this.testLatency(),15000);
    pipe.stream.addEventListener('message',()=>{if (this.session===pipe) this.lastRead=performance.now();});
    pipe.done=()=>{
      if (this.session===pipe && !this.closed) {
        this.session=null;
        clearInterval(this.monitor);
        this.emit({kind:'disconnected'});
      }
    };
    this.emit({kind:role,peer:conn.remotePeer.toString(),name,confirmed:true,
      data:conn.limits?'relay':'direct',seconds:conn.limits?.seconds});
  }
  async testLatency() {
    const conn=this.connection;
    // Measure the actual match transport (the same peer can have multiple
    // live relay circuits). Exclude stream negotiation from round-trip time.
    const options=timeout(4500);
    let ping;
    try {
      ping=await conn.newStream('/ipfs/ping/1.0.0',options);
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      const sent=performance.now();
      const delay=await new Promise((resolve,reject)=>{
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
      if (conn===this.connection) this.rtt=this.quality.update(delay).ms;
    } catch {
      if (conn===this.connection && this.quality.update(null).failures>1) this.rtt=null;
    }
    finally {ping?.close(timeout(900)).catch(()=>{});}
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
  async connect(addresses) {
    // Circuit relay transports dial the first supplied address of the relay.
    // Prefer WebTransport or WSS before trying the slower WebRTC paths.
    const viaRtc=addresses.filter(a=>a.toString().includes('/webrtc/'));
    const fast=addresses.filter(a=>!a.toString().includes('/webrtc-direct/')&&!a.toString().includes('/webrtc/'));
    if (viaRtc.length && globalThis.RTCPeerConnection) {
      try {return await this.node.dial(viaRtc,{signal:AbortSignal.timeout(5500)});}
      catch { /* Relay-only paths also work through restrictive NATs. */ }
    }
    const rtc=addresses.filter(a=>a.toString().includes('/webrtc-direct/'));
    if (fast.length) {
      try {return await this.node.dial(fast,{signal:AbortSignal.timeout(8000)});}
      catch (error) {if (!rtc.length || this.busy || this.closed) throw error;}
    }
    return this.node.dial(rtc,{signal:AbortSignal.timeout(5500)});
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
      if (info && !this.busy && !this.closed) {
        const quality=previous===conn?this.records.get(id).quality:new Quality();
        quality.update(performance.now()-start);
        info.rtt=quality.ms;
        info.rank=quality.rank;
        this.records.set(id,{addresses,conn,misses:0,rtt:info.rtt,quality});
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
  async direct(id,record,localIP) {
    let peer;
    try {peer=await this.node.peerStore.get(record.conn.remotePeer);} catch {return;}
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
      return await this.node.dial(routes.slice(0,4),{force:true,signal:AbortSignal.timeout(localIP?3300:1800)});
    } catch {return;}
    finally {this.allowedLocal.clear();}
  }
  async bestConnection(id,record,localIP) {
    const current=record.conn;
    if (current.status==='open' && !current.limits) return current;
    const connected=this.node.getConnections(current.remotePeer).find(conn=>conn.status==='open'&&!conn.limits);
    if (connected) return connected;
    const direct=await this.direct(id,record,localIP);
    if (direct && !direct.limits && direct.status==='open') return direct;
    // A relay can impose a two-minute cap. Start on a fresh circuit if the
    // time remaining cannot cover the invitation and a complete 90 s round.
    const enough=conn=>conn.status==='open' && (conn.limits?.seconds??Infinity)>=115;
    if (enough(current) && record.rtt<115) return current;
    const relays=new Map();
    for (const addr of record.addresses) {
      const path=addr.toString();
      const relay=path.match(/\/p2p\/([^/]+)\/p2p-circuit\/p2p\//)?.[1];
      if (relay && !path.includes('/webrtc-direct/')) relays.set(relay,addr);
    }
    const choices=[];
    if (enough(current)) choices.push({conn:current,rtt:record.rtt});
    // Test independent relays concurrently. Waiting for a distant relay
    // must not delay a usable direct path or a fast response from a neighbor.
    const alternatives=[...relays.values()].filter(addr=>
      !enough(current)||addr.toString()!==current.remoteAddr.toString()).slice(0,2);
    const cancel=new AbortController();
    const budget=setTimeout(()=>cancel.abort(),choices.length?1900:5500);
    try {
      await Promise.all(alternatives.map(async addr=>{
        if (this.closed || this.outgoing!==id) return;
        let pipe;
        try {
          const conn=await this.node.dial(addr,{force:true,signal:cancel.signal});
          if (!enough(conn) || cancel.signal.aborted) return;
          pipe=new Lines(await conn.newStream(availability,{signal:cancel.signal,runOnLimitedConnection:true}));
          cancel.signal.addEventListener('abort',()=>pipe.first?.(null),{once:true});
          const start=performance.now();
          if (parsePeer(id,await pipe.ask('query',1950))) {
            const rtt=performance.now()-start;
            choices.push({conn,rtt});
            if (rtt<80) cancel.abort();
          }
        } catch { /* Another advertised relay may still be reachable. */ }
        finally {pipe?.close();}
      }));
    } finally {clearTimeout(budget);}
    if (choices.length) {
      const best=choices.sort((a,b)=>a.rtt-b.rtt)[0];
      record.rtt=Math.round(best.rtt);
      return best.conn;
    }
    if (current.status==='open' && (current.limits?.seconds??Infinity)>=100) return current;
    if (current.status==='open') await current.close(timeout(1000)).catch(()=>{});
    return this.connect(record.addresses);
  }
  async request(id,localIP) {
    if (this.busy || this.closed) return;
    const record=this.records.get(id);
    if (!record) return this.emit({kind:'unavailable',peer:id});
    this.busy=true;
    this.fetch?.abort();
    this.lookup?.abort();
    this.outgoing=id;
    this.emit({kind:'requesting',peer:id});
    let pipe,match;
    try {
      const conn=await this.bestConnection(id,record,localIP);
      if (this.closed || this.outgoing!==id) return;
      record.conn=conn;
      pipe=new Lines(await conn.newStream(challenge,timeout(5000)));
      const answer=await pipe.ask('challenge '+this.name,22000);
      if (answer==='crossed' && this.outgoing===id) {
        for (let i=0;i<25 && this.outgoing===id&&!this.closed;i++)
          await new Promise(resolve=>setTimeout(resolve,200));
      }
      if (this.closed || this.outgoing!==id) return;
      if (answer==='declined'||answer==='expired') {
        this.emit({kind:answer==='declined'?'rejected':'expired',peer:id});
        return;
      }
      const ticket=/^([a-f\d]{32})(?: (.*))?$/.exec(answer);
      if (!ticket) throw new Error('Unavailable');
      match=new Lines(await conn.newStream(game,timeout(6000)));
      const pending=[];
      let count=0,windowStart=performance.now();
      match.next=data=>{
        if (data==='ping'||data.length>32||this.closed) return;
        if (performance.now()-windowStart>=1000) {windowStart=performance.now();count=0;}
        if (++count>45) return;
        if (this.session===match) this.emit({kind:'command',data});
        else if (!this.session && pending.length<10) pending.push(data);
      };
      const reply=await match.ask(ticket[1],5000);
      if (this.closed || reply!=='accepted' || match.ended) throw new Error('Disconnected');
      this.outgoing=null;
      this.play(match,conn,'host',clean(ticket[2]||''));
      for (const data of pending) this.emit({kind:'command',data});
    } catch {
      if (!this.closed && this.outgoing===id) this.emit({kind:'unavailable',peer:id});
    } finally {
      pipe?.close();
      if (this.outgoing===id) {
        this.outgoing=null;
        match?.close();
        this.busy=false;
        if (!this.closed) this.scan();
      }
    }
  }
  get congested() {return (this.session?.stream.writeBufferLength??0)>2048;}
  send(data) {return this.session?.send(data)??false;}
  get seconds() {return this.connection?.limits?.seconds??Infinity;}
  lobby(record) {
    if (record) this.record=record;
    const match=this.session;
    clearInterval(this.monitor);
    this.session=null;
    this.connection=null;
    match?.close();
    this.busy=false;
    this.emit({kind:'lobby_ready'});
    this.scan();
  }
  close() {
    this.closed=true;
    this.answer?.('declined');
    this.advertising?.abort();
    clearTimeout(this.republish);
    clearTimeout(this.ticketTimer);
    clearTimeout(this.timer);
    this.fetch?.abort();
    this.lookup?.abort();
    clearInterval(this.monitor);
    const session=this.session;
    this.session=this.connection=null;
    // Let the final receipt or decline flush before closing the peer.
    Promise.resolve(session?.close())
      .then(()=>new Promise(resolve=>setTimeout(resolve,150)))
      .then(()=>this.node?.stop()).catch(()=>{});
  }
}
