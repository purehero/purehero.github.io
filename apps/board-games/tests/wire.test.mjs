import test from 'node:test';
import assert from 'node:assert/strict';
import {Wire, encode, decode} from '../wire.mjs';

class MockStream extends EventTarget {
  writes = [];
  send(data) { this.writes.push(data); }
  close() { this.halfClosed = true; }
  abort() { this.aborted = true; }
  data(value) { this.dispatchEvent(new MessageEvent('message', {data: value})); }
  end() { this.dispatchEvent(new Event('remoteCloseWrite')); }
}

test('Ludo reads fragmented UTF-8 names and multiple commands in the same chunk', async () => {
  const stream = new MockStream(), wire = new Wire(stream);
  const name = 'join 배고픈호랑이';
  const bytes = encode(name + '\nping\nroll:31\n');
  const line = wire.line(300);
  for (let i = 0; i < 14; i++) stream.data(bytes.slice(i, i + 1));
  stream.data(bytes.slice(14));
  stream.end();
  assert.equal(await line, name);
  assert.equal(await wire.line(), 'ping');
  assert.equal(await wire.line(), 'roll:31');
  await assert.rejects(wire.line());
  assert.throws(() => wire.writeLine('ping\nleave'));
});

test('A Go reply can finish while the stream is still negotiating', async () => {
  for (const pending of [0, 1]) {
    const stream = new MockStream();
    stream.remoteWriteStatus = 'closed';
    stream.readBufferLength = pending;
    const text = JSON.stringify({name: '바둑', rate: 75});
    const drain = () => {
      stream.data(encode(text));
      stream.readBufferLength = 0;
      stream.dispatchEvent(new Event('end'));
    };
    if (!pending) queueMicrotask(drain);
    const wire = new Wire(stream);
    if (pending) {
      stream.end();
      queueMicrotask(drain);
    }
    assert.equal(await wire.text(300), text);
  }
});

test('Closing the write half still permits a native peer to ACK', async () => {
  const stream = new MockStream(), wire = new Wire(stream);
  wire.send(encode('{"kind":"invite"}'));
  await wire.close();
  assert(stream.halfClosed);
  assert.throws(() => wire.writeLine('extra'));
  const ack = wire.take(1, 200);
  stream.data(Uint8Array.of(1));
  stream.end();
  assert.deepEqual(await ack, Uint8Array.of(1));
  assert.equal(stream.aborted, undefined);
});

test('Binary length prefixes, empty heartbeats and truncation are handled separately', async () => {
  const stream = new MockStream(), wire = new Wire(stream);
  const msg = encode('가'.repeat(124));
  wire.writeFrame(msg);
  wire.writeFrame(new Uint8Array());
  const [frame, beat] = stream.writes;
  assert.deepEqual([...frame.slice(0, 2)], [1, 116]);
  const reply = wire.frame(300);
  stream.data(frame.slice(0, 1));
  stream.data(frame.slice(1));
  stream.data(beat);
  assert.deepEqual(await reply, msg);
  assert.equal((await wire.frame()).length, 0);
  stream.data(Uint8Array.of(0, 3, 1, 2));
  stream.end();
  await assert.rejects(wire.frame());
  await assert.rejects(wire.take(-1), RangeError);
  assert.throws(() => wire.writeFrame(new Uint8Array(16385)), RangeError);
  assert.throws(() => decode(Uint8Array.of(0xfe)), TypeError);
});

test('Timeouts, aborts and oversized frames release pending readers', async () => {
  const stream = new MockStream(), wire = new Wire(stream);
  await assert.rejects(wire.line(5));
  stream.data(Uint8Array.of(255, 255));
  await assert.rejects(wire.frame(), RangeError);
  const p = wire.take(1, 1000);
  stream.data(new Uint8Array(65537));
  await assert.rejects(p);
  assert(stream.aborted);
  assert.equal(wire.wake, null);
});
