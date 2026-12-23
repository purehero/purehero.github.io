import {Board} from './rules.mjs';
import {choose} from './computer.mjs';

self.onmessage = ({data: {size, moves, level}}) => {
  const board = Board.replay(size, moves);
  self.postMessage(choose(board, level));
};
