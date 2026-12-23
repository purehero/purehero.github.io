import {Board} from './rules.mjs';
import {choose} from './computer.mjs?v=2';
import {loadNetwork} from './neural.mjs';

let network;
function ready() {
  return network ??= loadNetwork().catch(() => null);
}

self.onmessage = async ({data}) => {
  if (data === 'prepare') {
    self.postMessage({ready: Boolean(await ready())});
    return;
  }
  const {size, moves, level} = data;
  const board = Board.replay(size, moves);
  try {
    const evaluate = level > 1 ? await ready() : null;
    self.postMessage(choose(board, level, Math.random, {evaluate}));
  } catch {
    // Let the UI recover even when a module worker cannot run this model.
    self.postMessage(null);
  }
};
