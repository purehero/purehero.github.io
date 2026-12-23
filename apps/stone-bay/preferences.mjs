import {language, read, write} from '../board-games/ui.mjs';
import {SIZES} from './rules.mjs';
import {validName} from './network.mjs';

export const locales = {ko: '한국어', en: 'English'};
export let lang = language('bay.language', Object.keys(locales));
export const t = (ko, en) => lang === 'ko' ? ko : en;
export function setLocale(value) {
  if (!Object.hasOwn(locales, value)) return;
  lang = document.documentElement.lang = value;
  write('bay.language', value);
}
document.documentElement.lang = lang;
const prev = read('bay.options', {});
export const options = {
  size: SIZES.includes(prev.size) ? prev.size : 9, level: [1,2,3].includes(prev.level) ? prev.level : 2,
  confirm: typeof prev.confirm === 'boolean' ? prev.confirm : matchMedia('(pointer: coarse)').matches,
  sound: prev.sound !== false, nickname: validName(prev.nickname) ? prev.nickname : ''
};
export const saveOptions = () => write('bay.options', options);
const old = read('bay.record', {});
export const record = Number.isSafeInteger(old.games) && Number.isSafeInteger(old.wins) &&
  old.games >= old.wins && old.wins >= 0 ? {games: old.games, wins: old.wins} : {games:0, wins:0};

export const counts = [300, 200, 120, 60];
export const levels = () => t(['초급','중급','고급','혼합 전술'], ['Easy','Medium','Hard','Mixed tactics']);
const progress = read('bay.progress.v1', {});
export const solved = counts.map((count, i) => new Set((Array.isArray(progress.solved?.[i]) ?
  progress.solved[i] : []).filter(n => Number.isInteger(n) && n >= 0 && n < count)));
export const positions = counts.map((count, i) => {
  const n = progress.positions?.[i];
  return Number.isInteger(n) && n >= 0 && n < count ? n : 0;
});
export const saveProgress = () => write('bay.progress.v1', {positions, solved: solved.map(s => [...s])});

let audio;
export function stoneSound(color = 1) {
  if (!options.sound || !globalThis.AudioContext || document.hidden) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  const t = audio.currentTime;
  for (const [frequency, level, duration] of [[480,.085,.074],[1230,.057,.043],[2180,.035,.023]]) {
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.setValueAtTime(frequency * (color === 1 ? 1 : 1.08), t);
    osc.frequency.exponentialRampToValueAtTime(frequency * .79, t + .02);
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + duration);
  }
}
