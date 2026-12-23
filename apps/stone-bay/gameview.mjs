import {$, icon, escape} from '../board-games/ui.mjs';
import {options, t, levels, solved, counts} from './preferences.mjs';
import {PASS, RESIGN, pointName} from './rules.mjs';
import {Goban} from './goban.mjs';
import {statusText} from './screens.mjs?v=2';

export const colorName = side => side === 1 ? t('흑','Black') : t('백','White');
const stone = side => `<img src="./assets/stone${side}.png" width="28" height="28" alt="">`;
const button = (id, label, glyph, disabled = false, style = 'line') =>
  `<button data-action="${id}" class="${style}" ${disabled ? 'disabled' : ''}>${glyph ? icon(glyph) : ''}${label}</button>`;
const progress = (group, index) => `${levels()[group]} · ${index + 1} / ${counts[group]}`;

export function mount(play) {
  $('main').innerHTML = `<section class="table">
    <div id="headline"></div>
    <div class="wood"><canvas id="board" aria-label="${t('바둑판','Go board')}" tabindex="0"></canvas></div>
    <div class="controls panel" id="controls"></div>
    <span id="cursor" class="sr" role="status"></span></section>`;
  return new Goban($('board'), play, (p, color) => {
    $('cursor').textContent = pointName(p, Number($('board').dataset.size)) + ' ' +
      (color ? colorName(color) : t('빈 곳','empty'));
  });
}

function clocks(ms) {
  const seconds = Math.ceil(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
export function updateClocks(session) {
  if (!$('time1')) return;
  for (const side of [1, 2]) {
    const node = $('time' + side), ms = session.remaining(side);
    const text = clocks(ms);
    if (node.textContent !== text) node.textContent = text;
    node.classList.toggle('warning', ms <= 10000);
  }
}
function player(board, session, side) {
  const name = session ? escape(side === 1 ? session.black : session.white) :
    side === 1 ? t('나','You') : t('컴퓨터','Computer');
  const score = board.score ? board.score[side] : null;
  const info = score != null ? t(`${score}집`, `${score} pts`) :
    t(`따낸 돌 ${board.taken[side]}`, `${board.taken[side]} captured`);
  return `<div class="player ${board.turn === side && !board.winner ? 'on' : ''}">
    ${stone(side)}<div><b>${name}</b><small>${colorName(side)} · ${info}</small></div>
    ${session ? `<time id="time${side}"></time>` : ''}</div>`;
}
function goal(problem) {
  if (!problem.task) return problem.kill ? t('백을 잡으세요','Capture White') : t('흑을 살리세요','Keep Black alive');
  const {kind, limit} = problem.task;
  return {
    ko: t('한 점을 따내 패를 만드세요','Capture one stone to start a ko'),
    fork: t('두 무리를 동시에 단수로 만드세요','Put two groups in atari at once'),
    take: t(`한 번에 ${limit}점 이상 따내세요`, `Capture at least ${limit} stones`),
    seki: t('표시된 두 무리를 빅으로 만드세요','Make seki for both × groups'),
    race: t('수상전 · 두 수로 ×를 잡으세요','Capturing race · Take × in two turns'),
    hunt: t('두 수로 ×를 잡으세요','Capture × in two turns')
  }[kind];
}
function source(task) {
  if (!task) return '';
  if (task.source === 'original') return t('돌마루 창작 ', 'Stone Bay study ') + task.num;
  const books = {guanzi: t('관자보','Guanzi Pu'), hatsuyoron:t('발양론','Hatsuyoron'),
    xxqj: t('현현기경','Xuanxuan Qijing'), gokyoshumyo:t('기경중묘','Gokyo Shumyo')};
  return `${books[task.source]} ${task.num}${t(' 응용',' · adapted')}`;
}
function quizHeader({problem, group, index}) {
  const side = problem.task?.color || 1;
  return `<div class="between"><b>${progress(group, index)}</b>
    ${button('list',t('문제 목록','All problems'),'grid',false,'plain')}</div>
    <div class="task">${stone(side)}<div><h2>${colorName(side)} · ${goal(problem)}</h2>
    <small>${source(problem.task)}</small></div></div>`;
}
function matchHeader({board, session}) {
  const watch = session && !session.color;
  const label = session ? watch ? t('실시간 관전','Watching live') : t('온라인 대국','Online game') :
    t('컴퓨터 대국','Computer') + ' · ' + levels()[options.level - 1];
  return `<div class="between"><b>${label}</b><small>${board.size} × ${board.size} · ${t('백 덤 6.5', 'White +6.5')}</small></div>
    <div class="players-row">${player(board, session, 1)}${player(board, session, 2)}</div>`;
}
function feedback({pending, hint, wrong, problem, board, session, thinking, loading}) {
  if (wrong >= 0) return problem ? t('다른 자리를 찾아보세요.', 'Try another point.') :
    t('이곳에는 둘 수 없습니다.', 'You cannot play there.');
  if (problem?.done) return t('정답입니다!', 'Solved!');
  if (session?.status) return statusText(session.status);
  if (pending >= 0) return pointName(pending, board.size) + ' · ' + t('이곳에 둘까요?', 'Play here?');
  if (hint >= 0) return t('표시된 자리에 두세요.', 'Play the marked point.');
  if (board.winner) {
    const margin = board.score ? Math.abs(board.score[1] - board.score[2]) : null;
    const result = margin != null ? t(`${margin}집 승`, `wins by ${margin}`) :
      session?.flagged ? t('시간승','wins on time') : t('불계승','wins by resignation');
    return colorName(board.winner) + ' ' + result;
  }
  if (thinking && loading) return t('AI를 불러오는 중입니다…','Loading AI…');
  if (thinking) return t('컴퓨터가 생각 중입니다…','Computer is thinking…');
  if (problem) return t('정답 수순을 찾아보세요.', 'Find the winning sequence.');
  if (session && !session.color) return t(`${colorName(board.turn)} 차례`, `${colorName(board.turn)} to play`);
  if (session && session.color !== board.turn) return t('상대 차례입니다.', 'Your opponent’s turn.');
  return t('내 차례입니다.', 'Your turn.');
}
function lastMove(board) {
  const p = board.moves.at(-1);
  if (p == null) return t('흑이 먼저 둡니다.', 'Black plays first.');
  const move = p === PASS ? t('한 수 쉼','Pass') : p === RESIGN ? t('기권','Resigned') : pointName(p, board.size);
  return t(`${board.moves.length}수 · ${colorName(3 - board.turn)} ${move}`,
    `Move ${board.moves.length} · ${colorName(3 - board.turn)} ${move}`);
}
function tools(state) {
  const {board, problem, session, enabled, pending, group} = state;
  const end = problem ? problem.done : board.winner;
  const watch = session && !session.color;
  const confirm = !watch && !end ? `<div class="confirmation">
    <button class="toggle" data-action="confirm-placement" aria-pressed="${options.confirm}">
      <i></i>${t('착수 확인','Confirm moves')}</button>
    ${options.confirm ? button('play', t('착수','Play stone'), 'tick', !enabled || pending < 0, 'primary') : ''}</div>` : '';
  if (problem) return confirm + `<div class="actions">
    ${button('retry', t('다시 풀기','Retry'), 'replay')}
    ${button('hint', t('힌트','Hint'), 'hint', end)}
    ${button('next', t('다음 문제','Next'), 'right', false, end ? 'primary' : 'line')}</div>
    <div class="quiz-footer">${button('prev', t('이전 문제','Previous'), 'back', false, 'plain')}
    <span>${t(`${solved[group].size}문제 완료`, `${solved[group].size} solved`)}</span></div>`;
  if (watch || end) {
    if (session) return button('back', session.mode === 'result' ? t('대기실로','Return to lobby') :
      watch ? t('관전 종료','Stop watching') : t('결과 확인 중…','Confirming result…'), '',
      end && session.mode !== 'result', 'primary');
    return `<div class="actions">${button('back',t('홈','Home'))}${button('again',t('다시 두기','Play again'),'replay',false,'primary')}</div>`;
  }
  return confirm + `<div class="actions">
    ${session ? '' : button('undo', t('무르기','Undo'), 'undo', !board.moves.length)}
    ${button('pass',t('한 수 쉼','Pass'),'',!enabled)}
    ${button('resign',t('기권','Resign'),'',!enabled)} </div>`;
}

export function renderGame(goban, state) {
  const {board, session, problem, enabled, pending, wrong, hint, saveError} = state;
  $('board').dataset.size = board.size;
  $('headline').innerHTML = problem ? quizHeader(state) : matchHeader(state);
  $('controls').innerHTML = `<div class="message" role="status">
    <strong class="${wrong >= 0 ? 'warning' : ''}">${feedback(state)}</strong>
    ${!problem ? `<small>${lastMove(board)}</small>` : ''}</div>
    ${tools(state)}
    ${state.basic ? `<p role="status">${t('신경망을 사용할 수 없어 기본 AI로 진행합니다.', 'Neural network unavailable. Playing with the basic AI.')}</p>` : ''}
    ${saveError ? `<p>${t('이 브라우저에는 저장할 수 없습니다.', 'Storage is unavailable.')}</p>` : ''}`;
  if (session) updateClocks(session);
  goban.update(board, {span: problem?.span, marks: problem?.task?.marks, pending, hint, wrong, enabled});
}
