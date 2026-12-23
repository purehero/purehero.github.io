import test from 'node:test';
import assert from 'node:assert/strict';
import {Peers, routes} from '../peers.mjs';

const id = '12D3KooW' + 'a'.repeat(44);
const lobby = probe => new Peers('test', {searching: () => true, changed() {}, probe});
const flushed = () => new Promise(resolve => setImmediate(resolve));

test('Browser discovery filters malformed and unsupported provider routes', () => {
  const a = '/dns4/peer.example/tcp/443/wss';
  const b = a + '/p2p/' + id;
  const addrs = [a, '/ip4/192.0.2.1/tcp/4001', 1, '/dns/example.org/tcp/80/ws', b, 'malformed'];
  assert.deepEqual(routes({ID: id, Addrs: addrs}, value => value), [b]);
  assert.deepEqual(routes({ID: 'invalid', Addrs: [a]}, value => value), []);
});

test('Stale listings back off even as the directory refreshes, then recover', async () => {
  let fail = true;
  const net = lobby(async () => {
    if (fail) throw new Error('station offline');
    return {name: 'active'};
  });
  net.found(id, ['route']);
  await flushed();
  const entry = net.records.get(id);
  assert.equal(entry.failures, 1);
  entry.next = 0;
  net.found(id, ['updated']);
  await flushed();
  assert.equal(entry.failures, 2);
  assert(entry.next - Date.now() > 12000);
  assert.equal(net.rooms.size, 0);
  fail = false;
  entry.next = 0;
  net.poll();
  await flushed();
  assert.equal(net.rooms.get(id).name, 'active');
  assert.equal(entry.failures, 0);
  fail = true;
  entry.next = 0;
  net.poll();
  await flushed();
  assert(net.rooms.has(id), 'one lost packet must not drop a verified room');
  net.close();
});

test('A stale public probe cannot overwrite a newer same-browser listing', async () => {
  let finish;
  const net = lobby(remote => remote === id ? new Promise(resolve => { finish = resolve; }) : {name: 'local'});
  net.found(id, ['route']);
  net.local.set('tab-1', id);
  net.remove(id);
  net.found('tab-1', []);
  finish({name: 'duplicate'});
  await flushed();
  net.found(id, ['public']);
  assert.deepEqual([...net.rooms.keys()], ['tab-1']);
  assert.equal(net.records.size, 1);
  net.close();
});

test('A peer that initiated the game can be redialed without a directory record', async () => {
  const net = lobby(async () => null);
  const peer = {toString: () => id};
  net.node = {
    getConnections: () => [],
    peerStore: {merge: async () => {}},
    dial: async target => target,
    stop: async () => {}
  };
  net.protect({remotePeer: peer});
  assert.equal(await net.connect(id), peer);
  await assert.rejects(net.connect('unknown'));
  net.close();
});

test('A closing relay is replaced before writing a challenge, with no duplicate payload', async () => {
  const net = lobby(async () => null);
  const sent = [];
  const fresh = Object.assign(new EventTarget(), {send: data => sent.push(data)});
  const stale = {status: 'open', async newStream() {
    this.status = 'closing';
    throw new Error('Relay lost');
  }};
  const next = {status: 'open', async newStream() { return fresh; }};
  const links = [stale, next];
  net.connection = async () => links.shift();
  const wire = await net.open(id, '/example/1');
  wire.writeLine('join player');
  assert.equal(sent.length, 1);
  assert.equal(links.length, 0);
  net.close();
});
