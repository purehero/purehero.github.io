import {$, icon, escape} from '../board-games/ui.mjs';
import {t, notice} from './i18n.mjs';
import {avatar, playerName, boardCanvas} from './menu.mjs';
import {HOME} from './match.mjs';
import {board, drawDie, updateCountdown} from './renderer.mjs';
import {playSound} from './sound.mjs';

const lessons = [
  '주사위에서 6이 나오면 말을 출발시킬 수 있어요. 그 뒤에는 한 번 더 굴려요.',
  '일반 칸에 있는 상대 말은 같은 칸에 도착하면 잡을 수 있어요.',
  '별표 칸은 안전 칸이에요. 상대 말과 같은 칸에 있어도 괜찮아요.',
  '결승까지 남은 칸 수와 주사위 눈이 같아야 해요. 말 네 개를 모두 결승에 보내면 이겨요.'
];
function lessonMessage(lesson, game) {
  if (lesson.done && lesson.step === 2) return t('안전 칸이라 두 말이 같은 칸에 있어도 괜찮아요!');
  if (lesson.step === 3 && lesson.attempt) {
    if (game.ended) return t('딱 맞는 숫자가 나와서 결승에 도착했어요!');
    return t(game.die ? '2가 나왔어요. 남은 칸 수와 같아요. 말을 눌러 결승에 들어가세요!' :
      '3이 나왔어요. 결승까지 두 칸만 남아서 움직일 수 없어요. 다시 굴려 보세요.');
  }
  return t(lessons[lesson.step]);
}
function scores(game, turn, room) {
  return game.players.map((p, i) => {
    const rank = game.finish_order.indexOf(i) + 1;
    const score = game.tokens[i].filter(n => n === HOME).length;
    const meta = rank ? t('{rank}위', {rank}) : `${score} / 4`;
    return `<div class="score c${p.color} ${turn === i ? 'active' : ''}">
      ${avatar(p.icon)}<div><b>${playerName(p, i)}</b>
      <span>${room?.seat === i ? t('나') + ' · ' : ''}${meta}</span></div>
      <canvas class="small-die" id="die${i}" width="80" height="80" aria-label="${t('주사위')} ${game.player_dice[i]}"></canvas>
      </div>`;
  }).join('');
}

let spin = null, current, lastSecond, lastRoll;
export function updateTime(table) {
  if (!current || !$('clock')) return;
  const seconds = Math.ceil(table.remaining / 1000);
  if (seconds === lastSecond) return;
  lastSecond = seconds;
  $('clock').textContent = seconds ? t('자동 진행까지 {n}초', {n: seconds}) : '';
  $('clock').classList.toggle('warning', seconds > 0 && seconds <= 5);
  updateCountdown(seconds);
}

function die(canvas, value, angle) {
  if (!canvas) return;
  canvas.getContext('2d').setTransform(canvas.width / 40, 0, 0, canvas.height / 40, 0, 0);
  drawDie(canvas, value, angle);
}
function animateDie(now) {
  if (!current || current.rolling < 0 || !$('big-die')) return;
  const progress = Math.min(1, Math.max(0, now - spin) / 720);
  const face = [2, 6, 3, 1, 4, 5, 2, 6][Math.floor(progress * 7)];
  const angle = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : progress * Math.PI * 2;
  die($('die' + current.rolling), face, angle);
  die($('big-die'), face, angle);
  if (progress < 1) requestAnimationFrame(animateDie);
}

export function playView(table, room, lesson, onAction, saveError) {
  const {game, motion, rolling, locked, automatic} = table;
  const moving = locked && rolling < 0;
  const turn = moving && motion ? motion.player : game.turn;
  const active = game.players[turn];
  const ended = game.ended && !locked;
  const reconnecting = room?.mode === 'reconnecting';
  const controlled = !ended && !locked && !active.bot && !room?.pending &&
    (!room || room.mode === 'game' && room.seat === turn) && !lesson?.done;
  const label = i => game.players[i].bot || game.players[i].nickname
    ? playerName(game.players[i], i) : t('플레이어');
  const name = label(turn);
  const headline = lesson ? t('게임 방법  {step} / {total}', {step:lesson.step + 1, total:4}) :
    ended ? t('{n}번 {name} 승리!', {n: game.winner + 1, name: label(game.winner)}) :
    reconnecting ? t('재연결 중') : t('{n}번 {name} 차례', {n: turn + 1, name});
  const message = lesson ? lessonMessage(lesson, game) :
    room?.mode === 'finished' ? t('대전 종료') :
    reconnecting ? t('연결이 끊겼어요') :
    rolling >= 0 ? t('주사위를 굴리고 있어요.') : moving ? t('말이 이동 중이에요.') :
    game.assistDue ? t('{n}번 플레이어는 이번 차례에 6이 나와요!', {n: turn + 1}) :
    game.message ? escape(notice(game.message)).replace('{n}', game.nextSeat(-1) + 1) : t('말 네 개를 먼저 결승에 보내면 이겨요.');
  const choices = controlled && game.die && !automatic;
  let controls;
  if (lesson?.done && !locked) {
    controls = `<button class="primary" data-action="next">${t(lesson.step === 3 ? '홈으로' : '다음 단계')}${icon('right')}</button>`;
  } else if (ended) {
    controls = !room || room.host ?
      `<button class="primary" data-action="rematch">${icon('replay')}${t('같은 구성으로 다시 하기')}</button>` :
      `<button class="line" data-action="leave">${t('홈으로')}</button>`;
  } else if (choices) {
    controls = `<div class="moves" role="group" aria-label="${t('말 고르기')}">
      ${game.legal().map(i => `<button data-action="move" data-value="${i}" class="primary"
        aria-label="${t('{n}번 말', {n:i+1})}">${avatar(active.icon)}${i+1}</button>`).join('')}</div>`;
  } else {
    const label = reconnecting ? '재연결 중' : moving ? '말 이동 중' : rolling >= 0 ? '굴리는 중' :
      automatic ? '자동으로 말을 옮겨요.' : active.bot ? '컴퓨터 차례' :
      controlled ? (game.sixes ? '다시 굴리기' : '주사위 굴리기') : '차례를 기다려 주세요.';
    controls = `<button class="primary roll" data-action="roll" ${!controlled || game.die ? 'disabled' : ''}>${t(label)}</button>`;
  }
  if (!$('live-board')) {
    $('main').innerHTML = `<section class="table playing" id="live-board">${boardCanvas()}
      <div id="scores" class="scores"></div><div id="control" class="panel"></div></section>`;
    lastRoll = -1;
  }
  $('scores').innerHTML = scores(game, ended ? game.winner : turn, room);
  $('control').innerHTML = `<div class="between"><h1 aria-live="polite">${headline}</h1>
    <span id="clock" dir="auto"></span></div>
    <p role="status">${message}</p>
    <div class="handle"><canvas width="160" height="160" id="big-die" aria-label="${t('주사위 결과')} ${game.shown_die}"></canvas>
    ${controls}</div>
    ${saveError ? `<p>${t('이 브라우저에서는 판을 저장할 수 없어요.')}</p>` : ''}`;
  board($('board'), table, controlled, onAction);
  game.player_dice.forEach((face, i) => die($('die' + i), face, 0));
  die($('big-die'), game.shown_die, 0);
  current = table;
  lastSecond = null;
  updateTime(table);
  if (rolling >= 0) {
    if (lastRoll !== rolling) {
      spin = performance.now();
      playSound('dice');
      requestAnimationFrame(animateDie);
    }
  }
  lastRoll = rolling;
}
