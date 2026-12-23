import {read, write} from '../board-games/ui.mjs';
export let sound = read('maru.sound', true);
const files = {dice: 'dice', move: 'move', tap: 'tap', capture: 'capture-knock', victory: 'victory'};
const clips = {};
export function toggleSound() {
  sound = !sound;
  write('maru.sound', sound);
  if (sound) playSound('tap');
  else for (const clip of Object.values(clips)) clip.pause();
}
export function playSound(effect) {
  if (!sound || document.hidden) return;
  const clip = clips[effect] ??= new Audio('./assets/' + files[effect] + '.wav');
  clip.volume = effect === 'tap' ? .4 : .7;
  clip.currentTime = 0;
  clip.play().catch(() => {});
}
