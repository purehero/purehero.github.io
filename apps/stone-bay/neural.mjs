import {encode, symmetry} from './features.mjs';

const MODEL_BYTES = 3717536;
const MAX = 19 * 19;

// The model, WebAssembly module and game record all stay on the same origin.
// A worker keeps the transformed filters for the duration of a local game.
export async function loadNetwork() {
  const signal = AbortSignal.timeout?.(12000);
  const read = async (file, bytes) => {
    const response = await fetch(new URL('./assets/' + file, import.meta.url), {signal});
    if (!response.ok) throw new Error('Engine download failed');
    const data = await response.arrayBuffer();
    if (data.byteLength > bytes) throw new Error('Invalid engine asset');
    return new Uint8Array(data);
  };
  const [module, weights] = await Promise.all([
    read('infer.wasm', 64000), read('b10c128.bin', MODEL_BYTES)
  ]);
  return createNetwork(module, weights);
}

export async function createNetwork(module, weights) {
  if (weights.byteLength !== MODEL_BYTES) throw new Error('Incomplete model');
  const {instance: {exports: net}} = await WebAssembly.instantiate(module);
  const memory = net.memory.buffer;
  const bytes = new Uint8Array(weights.buffer ?? weights, weights.byteOffset ?? 0, MODEL_BYTES);
  new Uint8Array(memory, net.weights(), MODEL_BYTES).set(bytes);
  if (!net.prepare(MODEL_BYTES)) throw new Error('Wrong model format');
  const spatial = new Float32Array(memory, net.inputs(), MAX * 22);
  const globals = new Float32Array(memory, net.params(), 19);
  const output = new Float32Array(memory, net.outputs(), MAX * 2 + 8);

  return function evaluate(board, orientation = 0, history) {
    const n = board.cells.length, map = symmetry(board.size, orientation);
    const position = encode(board, spatial, globals, map, history);
    if (!net.run(board.size)) throw new Error('Engine shape mismatch');
    const policy = new Float32Array(n + 1), ownership = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      policy[p] = output[map[p]];
      ownership[p] = Math.tanh(output[n + 8 + map[p]]);
    }
    policy[n] = output[n]; // Pass
    // Positional superko excludes draws. Positive values favour the mover.
    const value = Math.tanh((output[n+1] - output[n+2]) * .5);
    const score = 20 * output[n+4];
    if (!Number.isFinite(value + score) || !policy.every(Number.isFinite) || !ownership.every(Number.isFinite)) {
      throw new Error('Invalid network output');
    }
    return {...position, policy, ownership, value, score};
  };
}
