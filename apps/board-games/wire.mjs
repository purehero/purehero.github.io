// Both Android protocols are byte streams. Frame on bytes before decoding UTF-8,
// including when a multibyte nickname is split between transport chunks.
export const encode = text => new TextEncoder().encode(text);
export const decode = bytes => new TextDecoder('utf-8', {fatal: true}).decode(bytes);
const LIMIT = 16384;

export class Wire {
  constructor(stream) {
    this.stream = stream;
    this.protocol = stream.protocol;
    this.bytes = new Uint8Array();
    this.eof = false;
    this.closed = false;
    stream.addEventListener('message', ({data}) => {
      const part = data.subarray();
      if (this.eof || this.bytes.length + part.length > LIMIT * 4) return this.abort();
      const buffer = new Uint8Array(this.bytes.length + part.length);
      buffer.set(this.bytes);
      buffer.set(part, this.bytes.length);
      this.bytes = buffer;
      this.wake?.();
    });
    const end = () => {
      this.eof = true;
      this.wake?.();
    };
    // A Go peer can finish its reply before multistream negotiation resolves.
    // libp2p drains those buffered bytes in a microtask and then emits "end".
    const finished = () => { if (!stream.readBufferLength) end(); };
    stream.addEventListener('end', end);
    stream.addEventListener('remoteCloseWrite', finished);
    stream.addEventListener('close', finished);
    if (stream.remoteWriteStatus === 'closed') queueMicrotask(finished);
  }
  async waitFor(predicate, timeout = 5000) {
    const end = Date.now() + timeout;
    while (!predicate()) {
      const ms = end - Date.now();
      if (this.eof || ms <= 0 || this.wake) throw new Error('Stream unavailable');
      await new Promise(resolve => {
        const timer = setTimeout(() => this.wake?.(), ms);
        this.wake = () => {
          clearTimeout(timer);
          this.wake = null;
          resolve();
        };
      });
    }
  }
  async take(n, ms) {
    if (!Number.isInteger(n) || n < 0 || n > LIMIT) throw new RangeError('Invalid frame length');
    await this.waitFor(() => this.bytes.length >= n, ms);
    const data = this.bytes.subarray(0, n);
    this.bytes = this.bytes.subarray(n);
    return data;
  }
  async text(ms) {
    await this.waitFor(() => this.eof || this.bytes.length > LIMIT, ms);
    return decode(await this.take(this.bytes.length, ms));
  }
  async line(ms) {
    await this.waitFor(() => this.bytes.includes(10) || this.bytes.length > LIMIT, ms);
    const length = this.bytes.indexOf(10);
    if (length < 0 || length > LIMIT) throw new RangeError('Invalid line');
    const value = await this.take(length);
    await this.take(1);
    return decode(value);
  }
  async frame(ms) {
    const [high, low] = await this.take(2, ms);
    return this.take(high * 256 + low, ms);
  }
  send(data) {
    if (this.closed || data.length > LIMIT + 2 || this.stream.writeBufferLength > LIMIT * 2) {
      throw new Error('Stream not writable');
    }
    this.stream.send(data);
  }
  writeLine(value) {
    if (/[\r\n]/.test(value)) throw new Error('Unexpected line break');
    this.send(encode(value + '\n'));
  }
  writeFrame(data) {
    if (data.length > LIMIT) throw new RangeError('Frame too large');
    const bytes = new Uint8Array(data.length + 2);
    bytes.set([data.length >> 8, data.length & 255]);
    bytes.set(data, 2);
    this.send(bytes);
  }
  // libp2p closes only the write half. Stone Bay v1 receives an ACK after EOF.
  async close() {
    if (this.closed) return;
    this.closed = true;
    try { await this.stream.close({signal: AbortSignal.timeout(1500)}); }
    catch { this.abort(); }
  }
  abort() {
    this.closed = this.eof = true;
    this.wake?.();
    try { this.stream.abort(new Error('Channel closed')); } catch { /* Already closed. */ }
  }
}
