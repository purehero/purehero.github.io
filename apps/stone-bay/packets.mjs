// Android's state/3 and watch/1 packets. Multi-byte fields are network order.
// Prefix length and ACK are handled by the stream, outside this codec.
const KINDS = ['state', 'watch', 'view'];
export const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g), s => parseInt(s, 16));
export const validMatch = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

export function pack(p) {
  const points = p.moves ?? p.tail ?? (p.p == null ? [] : [p.p]);
  const form = p.moves ? 1 : p.tail ? 4 : p.p != null ? 3 : p.n != null ? 2 : 0;
  const size = 18 + (p.ms ? 8 : 0) + (form >= 2 ? 10 : 0) + 2 * points.length;
  const data = new Uint8Array(size), view = new DataView(data.buffer);
  data[0] = KINDS.indexOf(p.kind);
  data[1] = form | (p.ms ? 64 : 0) | (p.sub ? 128 : 0);
  data.set(unhex(p.match), 2);
  let offset = 18;
  if (p.ms) {
    view.setUint32(offset, p.ms[0]);
    view.setUint32(offset + 4, p.ms[1]);
    offset += 8;
  }
  if (form >= 2) {
    view.setUint16(offset, p.n);
    data.set(unhex(p.h), offset + 2);
    offset += 10;
  }
  for (const point of points) {
    view.setUint16(offset, point + 2);
    offset += 2;
  }
  return data;
}

export function unpack(data, watching) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const kind = KINDS[data[0]], form = data[1] & 63;
  if (data.length < 18 || data.length > 8228 || data.length % 2 || !kind ||
      (kind !== 'state') !== watching || form > 4) throw new Error('Invalid packet');
  const p = {kind, v: 2, match: hex(data.subarray(2, 18))};
  if (data[1] & 128) p.sub = 1;
  let offset = 18;
  if (data[1] & 64) {
    if (kind === 'watch') throw new Error('Unexpected clock');
    p.ms = [view.getUint32(offset), view.getUint32(offset + 4)];
    offset += 8;
  }
  if (form >= 2) {
    p.n = view.getUint16(offset);
    if (p.n > 4096 || data.length < offset + 10) throw new Error('Invalid stamp');
    p.h = hex(data.subarray(offset + 2, offset + 10));
    offset += 10;
  }
  const points = [];
  for (; offset < data.length; offset += 2) {
    const point = view.getUint16(offset) - 2;
    if (point >= 361 || points.length >= 4096) throw new Error('Invalid move');
    points.push(point);
  }
  if (form === 1) p.moves = points;
  else if (form === 3 && points.length === 1) p.p = points[0];
  else if (form === 4 && points.length && points.length <= p.n) p.tail = points;
  else if (points.length || (form !== 2 && (form || kind !== 'watch'))) throw new Error('Invalid form');
  return p;
}
