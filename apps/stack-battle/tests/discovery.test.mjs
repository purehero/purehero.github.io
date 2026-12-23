import test from 'node:test';
import assert from 'node:assert/strict';
import {Directory} from '../discovery.mjs';

const ticket='df'.repeat(16);
const remote='other';
const route='/dns/relay.test/tls/ws/p2p/relay/p2p-circuit/p2p/'+remote;
const availability='/stack-relay/availability/4';
const challenge='/stack-relay/challenge/2';
const legacyChallenge='/stack-relay/challenge/1';
const game='/stack-relay/game/2';
const encoder=new TextEncoder();

class Stream extends EventTarget {
  constructor(reply,protocol) {super();this.reply=reply;this.protocol=protocol;}
  send(bytes) {
    const line=new TextDecoder().decode(bytes).trimEnd();
    const response=this.reply(line);
    if (response===undefined) return;
    queueMicrotask(()=>{
      if (response===null) this.dispatchEvent(new Event('remoteCloseWrite'));
      else this.dispatchEvent(new MessageEvent('message',{data:encoder.encode(response+'\n')}));
    });
  }
  async close() {this.closed=true;}
}

function lobby(t,{legacy=false}={}) {
  const events=[],sent=[],tags=[],dials=[],connections=[],opened=[];
  const supported=new Set([availability,legacyChallenge,game]);
  if (!legacy) supported.add(challenge);
  const dir=new Directory(e=>events.push(e));
  dir.name='Tester';
  dir.node={
    peerId:'self',
    getConnections:id=>connections.filter(c=>!id||c.remotePeer===id),
    peerStore:{async merge(id,{tags:data}){tags.push([id,data['stack-battle']]);}},
    async dial(addrs,options) {dials.push({addrs,options});throw new Error('offline');},
    async stop(){}
  };
  dir.testLatency=()=>{};
  dir.scan=()=>{};
  const connection=(overrides={})=>({
    remotePeer:remote,status:'open',remoteAddr:route,
    async newStream(protocols,options) {
      assert.ok(options.runOnLimitedConnection);
      const protocol=[].concat(protocols).find(p=>supported.has(p));
      if (!protocol) throw new Error('No common protocol');
      opened.push(protocol);
      return new Stream(data=>{
        sent.push(data);
        if (protocol===availability) return 'available 2 3 Rival';
        if (protocol===challenge) return ticket+' Rival';
        if (protocol===legacyChallenge) return data==='challenge'?ticket:null;
        if (protocol===game) return 'accepted\nformat3\nclock180';
      },protocol);
    },
    ...overrides
  });
  const record={conn:connection(),addresses:[route],rtt:35};
  dir.records.set(remote,record);
  t.after(()=>{if(!dir.closed)dir.close();});
  return {dir,record,connection,connections,events,sent,tags,dials,opened,kinds:()=>events.map(e=>e.kind)};
}

for (const legacy of [true,false]) {
  test(legacy?'a PC bot with only challenge/1 receives one bare challenge and joins game/2':
    'a peer supporting both challenge versions receives one named challenge/2',async t=>{
    const {dir,record,events,opened,sent,dials}=lobby(t,{legacy});
    await dir.probe(remote,record.addresses);
    await dir.request(remote);
    assert.deepEqual(opened,[availability,legacy?legacyChallenge:challenge,game]);
    assert.deepEqual(sent,['query',legacy?'challenge':'challenge Tester',ticket]);
    assert.equal(dials.length,0);
    const host=events.find(e=>e.kind==='host');
    assert.equal(dir.legacyPeer,legacy);
    assert.equal(host.name,'Rival');
    assert.equal(host.confirmed,true);
    assert.deepEqual(events.slice(-2).map(e=>e.data),['format3','clock180']);
  });
}

test('a verified player and its relay are protected from discovery connection pruning',async t=>{
  const {dir,connections,connection,record,tags}=lobby(t);
  connections.push(connection({remotePeer:'relay'}));
  await dir.probe(remote,record.addresses);
  assert.deepEqual(tags.map(([id])=>id),[remote,'relay']);
  assert.ok(tags.every(([,tag])=>tag.ttl>=30000 && tag.value>0));
  await dir.request(remote);
  assert.ok(tags.some(([id,tag])=>id===remote && tag.ttl>180000));
  assert.ok(tags.some(([id,tag])=>id==='relay' && tag.ttl>180000));
});

test('a lobby connection lost at click is replaced before showing the acceptance wait',async t=>{
  const {dir,record,connection,events,sent,kinds}=lobby(t);
  record.conn.newStream=async()=>{throw new Error('closed after discovery');};
  dir.node.dial=async (routes,{force,priority})=>{
    assert.ok(force && priority>50);
    assert.deepEqual(kinds(),['linking']);
    return connection();
  };
  await dir.request(remote);
  assert.deepEqual(sent,['challenge Tester',ticket]);
  assert.deepEqual(kinds(),['linking','requesting','connecting','host','command','command']);
  assert.deepEqual(events.slice(-2).map(e=>e.data),['format3','clock180']);
});

test('a ticket can open a separate game stream to the same peer without another challenge',async t=>{
  const {dir,record,connection,connections,sent,dials,kinds}=lobby(t);
  const replacement=connection();
  record.conn.newStream=async()=>new Stream(data=>{
    sent.push(data);
    record.conn.status='closed';
    connections.push(connection({remotePeer:'stranger'}),replacement);
    return ticket+' Rival';
  });
  await dir.request(remote);
  assert.equal(dir.connection,replacement);
  assert.deepEqual(sent,['challenge Tester',ticket]);
  assert.ok(kinds().includes('host'));
  assert.equal(dials.length,0);
});

test('a short-lived relay can carry the invitation while a fresh circuit takes the game',async t=>{
  const {dir,connection,record,sent}=lobby(t);
  record.conn.limits={seconds:68};
  const fresh=connection({limits:{seconds:119}});
  dir.node.dial=async()=>{assert.deepEqual(sent,['challenge Tester']);return fresh;};
  await dir.request(remote);
  assert.equal(dir.connection,fresh);
  assert.deepEqual(sent,['challenge Tester',ticket]);
});

test('the foreground dial can fall back to WebRTC Direct even while matchmaking is busy',async t=>{
  const {dir,connection,record,sent}=lobby(t);
  record.conn.status='closed';
  record.addresses.push('/dns/relay.test/udp/1/webrtc-direct/certhash/test/p2p/'+remote);
  let count=0;
  dir.node.dial=async routes=>{
    count++;
    if (!routes[0].includes('/webrtc-direct/')) throw new Error('first route failed');
    return connection();
  };
  await dir.request(remote);
  assert.equal(count,2);
  assert.deepEqual(sent,['challenge Tester',ticket]);
});

for (const [answer,kind,protocol=challenge] of [
  ['declined','rejected'],['expired','expired'],['busy','busy'],[null,'replyError'],[null,'replyError',legacyChallenge]
]) {
  test('no duplicate invitation after '+kind+' on '+protocol,async t=>{
    const {dir,record,sent,kinds,dials}=lobby(t);
    record.conn.newStream=async()=>new Stream(data=>{sent.push(data);return answer;},protocol);
    await Promise.all([dir.request(remote),dir.request(remote)]);
    assert.deepEqual(kinds(),['linking','requesting',kind]);
    assert.deepEqual(sent,[protocol===challenge?'challenge Tester':'challenge']);
    assert.equal(dir.busy,false);
    assert.equal(dials.length,0);
  });
}

test('no route is distinct from an invitation already sent',async t=>{
  const {dir,record,kinds,sent}=lobby(t);
  record.conn.status='closed';
  await dir.request(remote);
  assert.deepEqual(kinds(),['linking','routeError']);
  assert.deepEqual(sent,[]);
  assert.equal(dir.busy,false);
});

test('a different peer cannot receive an accepted ticket after redial',async t=>{
  const {dir,record,kinds,connection,sent}=lobby(t);
  record.conn.newStream=async()=>new Stream(data=>{
    record.conn.status='closed';sent.push(data);return ticket+' Rival';
  });
  dir.node.dial=async()=>connection({remotePeer:'stranger'});
  await dir.request(remote);
  assert.deepEqual(sent,['challenge Tester']);
  assert.deepEqual(kinds(),['linking','requesting','connecting','joinError']);
  assert.equal(dir.busy,false);
});

test('leaving during an invitation cancels the wait without failure or follow-up game',async t=>{
  const {dir,record,kinds}=lobby(t);
  record.conn.newStream=async()=>new Stream(()=>{queueMicrotask(()=>dir.close());});
  await dir.request(remote);
  assert.deepEqual(kinds(),['linking','requesting']);
  assert.equal(dir.closed,true);
});

test('a broken game route resumes on another connection without replaying the invitation',async t=>{
  const {dir,record,connection,connections,sent,kinds}=lobby(t);
  record.conn.newStream=async()=>new Stream(data=>{
    sent.push(data);
    if (data==='challenge Tester') return ticket+' Rival';
    if (data===ticket) return 'accepted';
  });
  await dir.request(remote);
  dir.enableRecovery(()=>62);
  const key=dir.resumeKey;
  assert.match(key,/^resume:[a-f0-9]{32}$/);
  assert.notEqual(key,'resume:'+ticket);
  const second=connection({limits:{seconds:80},async newStream(){
    return new Stream(data=>{sent.push(data);return 'resumed';});
  }});
  connections.push(second);
  dir.session.stream.dispatchEvent(new Event('remoteCloseWrite'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(dir.connection,second);
  assert.deepEqual(sent,['challenge Tester',ticket,key,key]);
  assert.deepEqual(kinds().slice(-2),['reconnecting','restored']);
  assert.equal(dir.resumeKey,null);
  assert.equal(dir.recovery,null);
});

test('only the authenticated opponent can use a recovery key and only once',t=>{
  const {dir,connection,kinds}=lobby(t);
  const replies=[];
  const pipe=()=>({stream:new EventTarget(),send(line){replies.push(line);return true;},close(){}});
  const original=pipe();
  dir.play(original,connection(),'guest','Host');
  const key='resume:'+'12'.repeat(16);
  original.next(key);
  original.done();
  const replacement=pipe();
  dir.join(replacement,connection({remotePeer:'stranger'}),key);
  dir.join(replacement,connection(),key.slice(0,-1)+'3');
  assert.deepEqual(replies,[]);
  dir.join(replacement,connection(),key);
  dir.join(pipe(),connection(),key);
  assert.equal(dir.session,replacement);
  assert.deepEqual(replies,['resumed']);
  assert.deepEqual(kinds(),['guest','reconnecting','restored']);
});

test('a deliberate exit or a legacy client disconnect never triggers a second match',t=>{
  const {dir,connection,kinds}=lobby(t);
  const pipe={stream:new EventTarget(),close(){}};
  dir.play(pipe,connection(),'guest','Host');
  pipe.next('resume:'+'12'.repeat(16));
  pipe.next('quit');
  pipe.done();
  assert.deepEqual(kinds(),['guest','disconnected']);
  assert.equal(dir.recovery,null);
});

test('an idle legacy stream stays available and a heartbeat resumes it without another invitation',async t=>{
  const {dir,kinds,dials}=lobby(t,{legacy:true});
  await dir.request(remote);
  const original=dir.session;
  const start=dir.lastRead;
  dir.checkActivity(start+4499);
  assert.equal(dir.stalled,false);
  dir.checkActivity(start+4500);
  dir.checkActivity(start+30000);
  assert.equal(dir.session,original);
  assert.equal(dir.busy,true);
  assert.equal(kinds().filter(k=>k==='reconnecting').length,1);
  original.next('ping');
  assert.equal(dir.stalled,false);
  assert.equal(kinds().at(-1),'responsive');
  assert.equal(dials.length,0);
  original.done();
  assert.equal(kinds().at(-1),'disconnected');
  assert.equal(dir.busy,true);
  assert.equal(dir.recovery,null);
});

test('one-way silence asks a capable peer to pause without echoing the same wait signal',t=>{
  const {dir,connection,kinds}=lobby(t);
  const pipe={stream:new EventTarget(),close(){}};
  dir.play(pipe,connection(),'guest','Host');
  pipe.next('resume:'+'12'.repeat(16));
  pipe.next('wait');
  pipe.next('wait');
  assert.equal(dir.checkActivity(dir.lastRead+1500),undefined);
  assert.deepEqual(kinds(),['guest','reconnecting']);
  pipe.next('ping');
  assert.equal(kinds().at(-1),'responsive');
  assert.equal(dir.checkActivity(dir.lastRead+4500),'wait');
  assert.equal(dir.checkActivity(dir.lastRead+7500),'wait');
  assert.equal(kinds().at(-1),'reconnecting');
  dir.checkActivity(dir.lastRead+12500);
  assert.ok(dir.recovery);
  assert.equal(dir.session,null);
  assert.equal(kinds().filter(k=>k==='reconnecting').length,2);
});

test('silent web game retries a failed dial and uses a shorter relay without a second challenge',async t=>{
  const {dir,connection,record,sent,kinds}=lobby(t);
  record.conn.newStream=async()=>new Stream(data=>{
    sent.push(data);
    if (data==='challenge Tester') return ticket+' Rival';
    if (data===ticket) return 'accepted';
  });
  await dir.request(remote);
  dir.enableRecovery(()=>155);
  const original=dir.session,key=dir.resumeKey;
  let attempts=0;
  const next=connection({limits:{seconds:115},async newStream(){
    return new Stream(data=>{sent.push(data);return 'resumed';});
  }});
  dir.node.dial=async()=>{
    if (++attempts===1) throw new Error('temporarily offline');
    return next;
  };
  const restored=new Promise(resolve=>{
    const emit=dir.emit;
    dir.emit=e=>{emit(e);if (e.kind==='restored') resolve();};
  });
  dir.checkActivity(dir.lastRead+12500);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(dir.session,null);
  assert.equal(dir.busy,true);
  assert.equal(attempts,1);
  original.next('quit');original.done();
  await restored;
  assert.equal(attempts,2);
  assert.equal(dir.connection,next);
  assert.deepEqual(kinds().slice(-2),['reconnecting','restored']);
  assert.deepEqual(sent,['challenge Tester',ticket,key,key]);
  assert.equal(dir.recovery,null);
});

test('leaving during recovery cancels pending dials and ignores a late successful reply',async t=>{
  const {dir,connection,kinds}=lobby(t);
  await dir.request(remote);
  dir.enableRecovery(()=>80);
  let finish,signal,closed=false;
  dir.hostStream=(id,record,token,abort)=>{
    signal=abort;
    return new Promise(resolve=>{finish=resolve;});
  };
  dir.session.done();
  assert.equal(kinds().at(-1),'reconnecting');
  dir.lobby();
  assert.equal(signal.aborted,true);
  finish({pipe:{close(){closed=true;}},conn:connection(),pending:[]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(closed,true);
  assert.equal(dir.busy,false);
  assert.equal(dir.resumeKey,null);
  assert.equal(dir.session,null);
  assert.equal(kinds().at(-1),'lobby_ready');
});

test('two unresponsive WebRTC candidates leave time for a fresh recovery dial',async t=>{
  const {dir,record,connection,connections,sent}=lobby(t);
  dir.connection=record.conn;
  dir.recovery=new AbortController();
  const key='resume:'+'ab'.repeat(16);
  let failures=0;
  const ghost=()=>connection({async newStream(protocol,{signal}){
    failures++;
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  }});
  connections.push(ghost(),ghost());
  const fresh=connection({async newStream(){
    return new Stream(token=>{sent.push(token);return 'resumed';});
  }});
  dir.node.dial=async()=>fresh;
  const deadline=setTimeout(()=>dir.recovery?.abort(),2500);
  t.after(()=>clearTimeout(deadline));
  const joined=await dir.hostStream(remote,record,key,dir.recovery.signal,185);
  assert.equal(failures,2);
  assert.equal(joined.conn,fresh);
  assert.deepEqual(sent,[key]);
  await joined.pipe.close();
});
