import {$, bind, modal, read, write} from '../board-games/ui.mjs';
import {apply, load, t} from './i18n.mjs';
import {Match, int, validName} from './match.mjs';
import {Table} from './table.mjs';
import {Room} from './room.mjs';
import {board, dispose} from './renderer.mjs';
import {playView, updateTime} from './gameview.mjs';
import {playSound, toggleSound} from './sound.mjs';
import {top, homeMenu, localMenu, onlineMenu, lobbyMenu, browseMenu, miniatures} from './menu.mjs';

const storage = 'maru.match.v1';
const pref = read('maru.options', {});
const opts = {
  count: int(pref.count, 2, 4) ? pref.count : 2, quick: pref.quick === true,
  rankAll: pref.rankAll === true, assist: pref.assist !== false,
  players: [0, 10, 2, 6].map((icon, slot) => ({
    slot, icon: int(pref.players?.[slot]?.icon, 0, 11) ? pref.players[slot].icon : icon,
    bot: slot > 0 && (pref.players?.[slot]?.bot ?? (slot > 1)) === true
  }))
};
let nickname = read('maru.nickname', '');
if (!validName(nickname)) nickname = '';
let mode = 'home', room, table, lesson, selected, confirm, saved, saveError = false;
const active = () => room?.table ?? table;
const closeDialog = () => $('dialog').close();
function home() {
  closeDialog();
  room?.close();
  room = table = lesson = null;
  mode = 'home';
  saveError = false;
  saved = Match.restore(read(storage, null));
  dispose();
  render();
}
function render() {
  const game = active();
  document.body.dataset.page = game ? 'play' : mode;
  top(mode === 'home');
  if (game) {
    playView(game, room, lesson, action, saveError);
    return;
  }
  const main = $('main');
  dispose();
  if (mode === 'home') main.innerHTML = homeMenu(saved);
  else if (mode === 'local') {
    main.innerHTML = localMenu(opts);
    board($('board'), {game: new Match(opts.players.slice(0, opts.count), opts)}, false, null, true);
  } else if (mode === 'online') main.innerHTML = onlineMenu(opts, nickname);
  else if (room?.players.length) {
    main.innerHTML = lobbyMenu(room);
    board($('board'), {game: new Match(room.players, room)}, false, null, true);
  } else if (room) main.innerHTML = browseMenu(room);
}
function localChanged() {
  if (lesson) {
    if (lesson.step === 3 && lesson.attempt === 1 && !table.locked && !table.game.die) table.game.turn = 0;
    if (table.motion) lesson.done = true;
  } else {
    saveError = !write(storage, table.game.ended ? null : table.game.snapshot());
  }
  render();
}
function startLocal(game) {
  table = new Table(game, localChanged);
  mode = 'game';
  localChanged();
}
function startLesson(step) {
  const game = new Match([{icon: 0}, {icon: 10}], {assist: false});
  if (step === 1) { game.tokens[0][0] = 1; game.tokens[1][0] = 44; }
  if (step === 2) { game.tokens[0][0] = 4; game.tokens[1][0] = 47; }
  if (step === 3) game.tokens[0] = [54, 56, 56, 56];
  lesson = {step, attempt: 0, done: false};
  mode = 'lesson';
  table = new Table(game, localChanged, {
    lesson: true, roll: () => step === 3 ? (++lesson.attempt === 1 ? 3 : 2) : [6, 4, 4][step]
  });
  render();
}
function question(title, description, ok, run) {
  confirm = run;
  modal(t(title), `<p>${t(description)}</p><div class="options">
    <button class="line" data-action="dismiss">${t('취소')}</button>
    <button class="primary" data-action="confirm">${t(ok)}</button></div>`, t('닫기'));
}
function begin(solo) {
  const players = solo ? [{slot: 0, icon: opts.players[0].icon}, {slot: 1, icon: 10, bot: true}]
    : opts.players.slice(0, opts.count);
  const run = () => startLocal(new Match(players, solo ? {assist: opts.assist} : opts));
  if (Match.restore(read(storage, null))) question('새 판을 시작할까요?', '새 판을 시작하면 진행 중인 판은 사라져요.', '새 게임 시작', run);
  else run();
}
function readNickname() {
  const field = $('name');
  if (field) nickname = field.value.trim();
  return nickname && validName(nickname);
}
function openOnline(host) {
  if (!readNickname()) {
    $('name').setCustomValidity(t('닉네임을 입력하세요') + ' (1–16)');
    $('name').reportValidity();
    return;
  }
  write('maru.nickname', nickname);
  mode = 'room';
  const next = new Room(nickname, opts.players[0].icon, () => { if (room === next) render(); },
    {...opts, capacity:host ? opts.count : 0});
  room = next;
  room.start();
  render();
}
function leaveRoom() {
  room.close();
  room = null;
  mode = 'online';
  render();
}
function back() {
  if (mode === 'home') return;
  if (room) {
    if (!room.players.length || room.mode === 'finished') return leaveRoom();
    if (room.host) return question('방을 닫을까요?', '방을 닫으면 참가자도 나가요.', '방 닫기', leaveRoom);
    return question('방 나가기', room.table ? '나가면 컴퓨터가 내 자리를 이어서 플레이해요.' :
      '나가면 대기방에서 내 자리가 비어요.', '방 나가기', leaveRoom);
  }
  if (!lesson && table && !table.game.ended) {
    const message = saveError ? '이 브라우저에서는 판을 저장할 수 없어요.' : '홈으로 돌아가도 이 판을 이어서 할 수 있어요.';
    return question('홈으로', message, '홈으로', home);
  }
  home();
}
function action(kind, index) {
  if (lesson?.done || $('dialog').open) return;
  if (room) return room.action(kind, index);
  if (table) table.action(table.game.turn, table.revision, kind, index);
}
function onButton(id, value) {
  const n = Number(value);
  if (!['sound','roll','move'].includes(id)) playSound('tap');
  switch (id) {
    case 'back': return back();
    case 'confirm': closeDialog(); return confirm();
    case 'sound': toggleSound(); return top(mode === 'home');
    case 'local': case 'online': mode = id; break;
    case 'lesson': return startLesson(0);
    case 'next': return lesson.step === 3 ? home() : startLesson(lesson.step + 1);
    case 'resume': return startLocal(saved);
    case 'solo': return begin(true);
    case 'start': return room ? room.startGame() : begin(false);
    case 'count': readNickname(); opts.count = n; break;
    case 'avatar': {
      selected = n;
      const p = room ? room.players[n] : opts.players[n];
      return modal(t('미니어처를 선택하세요'), miniatures(p.icon), t('닫기'));
    }
    case 'pick':
      closeDialog();
      opts.players[room ? 0 : selected].icon = n;
      room?.selectIcon(n);
      break;
    case 'bot':
      if (room) return room.toggleBot(n);
      opts.players[n].bot = !opts.players[n].bot;
      break;
    case 'rule':
      if (room) {
        if (!room.host || room.table) return;
        room[value] = !room[value];
        return room.publish();
      }
      readNickname();
      opts[value] = !opts[value];
      break;
    case 'rules':
      return modal(t('게임 방법'), `<p>${t('말 네 개를 먼저 결승에 보내면 이겨요.')}</p>
        <p>${t('보드에 내 말이 없을 때, 내 차례에 세 번 연속 6이 안 나오면 다음 차례에 6이 나와요.')}</p>
        <p>${t('주사위를 굴릴 시간은 10초, 말을 고를 시간은 15초예요.')}</p>
        <p>${t('계속하면 나머지 플레이어의 순위를 정해요.')}</p>`, t('닫기'));
    case 'host': case 'browse': return openOnline(id === 'host');
    case 'refresh':
      if (room.net.error) { leaveRoom(); return openOnline(false); }
      room.reason = ''; room.net.scan(); break;
    case 'join': return room.join(room.net.rooms.get(value));
    case 'leave': return leaveRoom();
    case 'roll': case 'move': return action(id, n);
    case 'rematch': return active().rematch();
  }
  write('maru.options', opts);
  render();
}
document.addEventListener('input', e => {
  if (e.target.id === 'name') e.target.setCustomValidity('');
});
document.addEventListener('keydown', e => {
  if (!active() || $('dialog').open || e.repeat || e.target.matches('input,select,button')) return;
  if (e.key === ' ') { e.preventDefault(); action('roll'); }
  if (/^[1-4]$/.test(e.key)) action('move', Number(e.key) - 1);
});
window.addEventListener('pagehide', () => { if (room) home(); });

try {
  await load();
  bind(onButton, value => { readNickname(); apply(value); render(); }, back);
  home();
  setInterval(() => {
    if (table && (!$('dialog').open || table.timed)) table.tick();
    if (active()) updateTime(active());
  }, 80);
} catch (err) {
  console.error(err);
  $('main').innerHTML = '<div class="loading"><p>게임을 불러오지 못했습니다. Could not load the game.</p><a href="./">다시 시도 · Retry</a></div>';
}
