import {$, bind, modal, read, write} from '../board-games/ui.mjs';
import {Board, Problem, PASS, RESIGN, SIZES} from './rules.mjs';
import {Session} from './session.mjs';
import {validName} from './network.mjs';
import {t, options, saveOptions, record, positions, solved, counts, saveProgress, setLocale, stoneSound} from './preferences.mjs';
import {top, home, setup, online, chapters, puzzleList, help, credits, lobby} from './screens.mjs?v=2';
import {mount, renderGame, updateClocks} from './gameview.mjs?v=2';
import {choose} from './computer.mjs?v=2';

const storage = 'bay.computer.v1';
let page = 'home', data, play = null, session = null, live = false;
let worker, timer, pendingReply, goban, pendingAction, lastCount = 0;
const close = () => $('dialog').close();
function savedGame() {
  const save = read(storage, null);
  if (!SIZES.includes(save?.size) || ![1,2,3].includes(save.level) ||
      !Array.isArray(save.moves) || !save.moves.length || save.moves.length > 4096) return null;
  const board = Board.replay(save.size, save.moves);
  return board && !board.winner ? {...save, board} : null;
}
function question(title, description, ok, run) {
  pendingAction = run;
  modal(title, `<p>${description}</p><div class="options">
    <button class="line" data-action="dismiss">${t('취소','Cancel')}</button>
    <button class="primary" data-action="confirm">${ok}</button></div>`, t('닫기', 'Close'));
}
function stopWorker() {
  worker?.terminate();
  worker = null;
}
function stopCPU() {
  stopWorker();
  clearTimeout(timer);
  pendingReply = null;
}
function prepareCPU() {
  if (worker || options.level === 1 || play.basic) return;
  try {
    const next = new Worker(new URL('./think.mjs?v=2', import.meta.url), {type:'module'});
    worker = next;
    play.loading = true;
    next.onmessage = ({data}) => {
      if (worker !== next) return;
      if (typeof data?.ready === 'boolean') {
        play.loading = false;
        play.basic = !data.ready;
        if (play.thinking || play.basic) render();
      } else if (Number.isInteger(data) && data >= PASS) pendingReply?.(data);
      else useBasic();
    };
    next.onerror = e => { e.preventDefault(); if (worker === next) useBasic(); };
    next.onmessageerror = () => { if (worker === next) useBasic(); };
    next.postMessage('prepare');
  } catch { useBasic(); }
}
function useBasic() {
  // A valid move may already be queued for the end of the animation.
  stopWorker();
  play.loading = false;
  play.basic = true;
  if (pendingReply) pendingReply(null);
  else render();
}
function stopOnline() {
  const previous = session;
  session = null;
  previous?.close();
}
function open(next) {
  close();
  stopCPU();
  if (next !== 'lobby') stopOnline();
  page = next;
  play = goban = null;
  render();
}
function render() {
  document.body.dataset.page = page;
  const main = $('main');
  const back = page === 'quiz' ? t('사활과 전술','Go problems') :
    page === 'game' && session ? t('대기실','Lobby') : '';
  top(page === 'home', back);
  if (play) {
    if (!goban || !$('board')) goban = mount(place);
    play.enabled = session ? session.canMove : play.problem ? !play.problem.done :
      !play.board.winner && play.board.turn === 1 && !play.thinking;
    renderGame(goban, play);
    return;
  }
  if (page === 'home') main.innerHTML = home(savedGame());
  else if (page === 'setup') main.innerHTML = setup();
  else if (page === 'puzzles') main.innerHTML = chapters();
  else if (page === 'online') {
    main.innerHTML = online();
    $('connect').onsubmit = e => { e.preventDefault(); connect(); };
    $('name').oninput = () => $('name').setCustomValidity('');
  } else if (page === 'lobby') main.innerHTML = lobby(session, live);
}
function newPlay(board, extra = {}) {
  return {board, hint:-1, wrong:-1, pending:-1, ...extra};
}
function clearSelection() {
  play.hint = play.wrong = play.pending = -1;
}
function saveLocal() {
  const {size, moves, winner} = play.board;
  play.saveError = !write(storage, winner || !moves.length ? null : {size, moves, level: options.level});
}
function localTurn() {
  clearSelection();
  saveLocal();
  const {board} = play;
  play.thinking = board.turn === 2 && !board.winner;
  if (board.winner) stopCPU();
  else prepareCPU();
  render();
  if (!play.thinking) return;
  const start = performance.now(), level = options.level;
  // Compute during the short placement animation, and cancel both on undo.
  pendingReply = point => {
    clearTimeout(timer);
    pendingReply = null;
    timer = setTimeout(() => {
      if (play?.board !== board || !play.thinking) return;
      let p = point;
      if (p === null || !board.play(p)) {
        p = choose(board, Math.min(2, level));
        board.play(p);
      }
      if (p >= 0) stoneSound(2);
      localTurn();
    }, Math.max(0, 330 - (performance.now() - start)));
  };
  if (!worker) return pendingReply(null);
  timer = setTimeout(useBasic, play.loading ? 16000 : 5000);
  try { worker.postMessage({size: board.size, moves: board.moves, level}); }
  catch { useBasic(); }
}
function startLocal(save) {
  stopCPU();
  if (save) {
    Object.assign(options, {size: save.size, level: save.level});
    saveOptions();
  }
  page = 'game';
  play = newPlay(save?.board ?? new Board(options.size));
  localTurn();
}
async function puzzle(group, index) {
  close();
  if (!data) {
    if (page !== 'puzzles') return;
    const main = $('main');
    main.setAttribute('aria-busy','true');
    try {
      const response = await fetch('./assets/problems.json');
      if (!response.ok) throw new Error('Problems unavailable');
      data = await response.json();
    } catch {
      if (page === 'puzzles') modal(t('문제 불러오기','Go problems'),
        `<p>${t('연결을 확인하고 다시 시도해 주세요.', 'Check your connection and try again.')}</p>`,t('닫기','Close'));
      return;
    } finally { main.removeAttribute('aria-busy'); }
    if (page !== 'puzzles') return;
  }
  const n = positions[group] = (index + counts[group]) % counts[group];
  const problem = new Problem(data[group][n]);
  page = 'quiz';
  play = newPlay(problem.board, {problem, group, index:n, saveError: !saveProgress()});
  render();
}
function answer(p) {
  const {problem, board, group, index} = play;
  const color = board.turn;
  if (!problem.submit(p)) play.wrong = p;
  else {
    stoneSound(color);
    if (problem.done) {
      solved[group].add(index);
      if (solved[group].size < counts[group]) {
        let n = index;
        while (solved[group].has(n)) n = (n + 1) % counts[group];
        positions[group] = n;
      }
      play.saveError = !saveProgress();
    }
  }
  render();
}
function place(p, confirmed = false) {
  if (!play?.enabled || $('dialog').open) return;
  const {board} = play;
  const commit = p < 0 || confirmed || !options.confirm || play.pending === p;
  clearSelection();
  if (p >= 0 && board.cells[p]) { play.wrong = p; render(); return; }
  if (!commit) { play.pending = p; render(); return; }
  if (play.problem) return answer(p);
  if (session) {
    if (!session.move(p)) { play.wrong = p; render(); }
    return;
  }
  if (!board.play(p)) { play.wrong = p; render(); return; }
  if (p >= 0) stoneSound(1);
  localTurn();
}
function undo() {
  if (session || !play || play.problem) return;
  // The worker keeps no search state between moves. Reuse its loaded model
  // unless the undone position has a reply in flight.
  if (play.thinking) stopCPU();
  const {board} = play;
  const remove = board.turn === 1 ? 2 : 1;
  play.board = Board.replay(board.size, board.moves.slice(0, -remove));
  localTurn();
}
function connect() {
  const field = $('name');
  const name = field?.value.trim() ?? options.nickname;
  if (!validName(name)) {
    if (field) {
      field.setCustomValidity(t('한글, 영문, 숫자, 밑줄로 1~12자를 입력하세요.', 'Use 1–12 Korean or Latin letters, digits or underscores.'));
      field.reportValidity();
    }
    return;
  }
  stopOnline();
  options.nickname = name;
  saveOptions();
  const next = new Session(name, record, () => { if (session === next) onNetwork(); });
  session = next;
  live = false;
  open('lobby');
  session.start();
}
function onNetwork() {
  if (['play', 'watch', 'result'].includes(session.mode)) {
    if (!play) {
      play = newPlay(session.board, {session});
      lastCount = session.board.moves.length;
    }
    page = 'game';
    play.board = session.board;
    const moves = session.board.moves;
    if (moves.length !== lastCount) {
      clearSelection();
      lastCount = moves.length;
      if (moves.at(-1) >= 0) stoneSound(3 - session.board.turn);
    }
    if (session.mode === 'result') {
      if (session.color) write('bay.record', record);
      close();
    }
  } else {
    if (play || session.mode === 'incoming') close();
    page = 'lobby';
    play = goban = null;
  }
  render();
}
function back() {
  if (page === 'home') return;
  if (page === 'quiz') return open('puzzles');
  if (session) {
    if (session.mode === 'lobby') return open('home');
    if (session.mode === 'play' && session.synced && !session.board.winner) {
      const token = session.token;
      return question(t('대국을 나갈까요?', 'Leave this game?'),
        t('진행 중인 온라인 대국은 종료됩니다.', 'This ends the current online game.'),
        t('나가기','Leave'), () => { if (session?.token === token) session.cancel(); });
    }
    return session.cancel();
  }
  open('home');
}
function onButton(id, value, button) {
  const n = Number(value);
  switch (id) {
    case 'back': return back();
    case 'sound':
      options.sound = !options.sound; saveOptions(); stoneSound();
      return top(page === 'home', $('top').querySelector('.back')?.textContent.trim());
    case 'help': return help();
    case 'credits': return credits();
    case 'confirm': close(); return pendingAction();
    case 'setup': case 'puzzles': case 'online': return open(id);
    case 'size': case 'level': options[id] = n; saveOptions(); return render();
    case 'resume': return startLocal(savedGame());
    case 'start': case 'again':
      if (savedGame()) return question(t('새 대국을 시작할까요?', 'Start a new game?'),
        t('저장된 컴퓨터 대국이 새 판으로 바뀝니다.', 'This replaces your saved computer game.'),
        t('시작','Start'), () => startLocal());
      return startLocal();
    case 'confirm-placement': options.confirm = !options.confirm; saveOptions(); clearSelection(); return render();
    case 'play': if (play.pending >= 0) place(play.pending, true); return;
    case 'pass': return place(PASS);
    case 'resign': {
      const before = play;
      return question(t('기권할까요?', 'Resign?'), t('상대의 승리로 대국이 끝납니다.', 'Your opponent will win.'),
        t('기권','Resign'), () => { if (before === play) place(RESIGN); });
    }
    case 'undo': return undo();
    case 'chapter': return puzzle(n, positions[n]);
    case 'list': return puzzleList(play.group);
    case 'problem': return puzzle(play.group, n);
    case 'hint': clearSelection(); play.hint = play.problem.hint; return render();
    case 'next': case 'retry': case 'prev': return puzzle(play.group, play.index + ({next:1, retry:0, prev:-1})[id]);
    case 'players': case 'spectate': live = id === 'spectate'; return render();
    case 'refresh':
      if (session.net.error) return connect();
      session.status = ''; session.net.scan(); return render();
    case 'choose': {
      const room = session.net.rooms.get(value);
      if (room && room.match === button.dataset.match) session.choose(room);
      return;
    }
    case 'accept': return session.accept();
    case 'cancel': return session.cancel();
  }
}
bind(onButton, value => {
  const name = $('name')?.value;
  setLocale(value);
  render();
  if ($('name') && name) $('name').value = name;
}, back);
setInterval(() => { if (session && play) updateClocks(session); }, 200);
window.addEventListener('pagehide', () => { if (session) open('home'); });
render();
