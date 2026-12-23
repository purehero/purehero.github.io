import {brand, icon, escape, picker, soundButton, $} from '../board-games/ui.mjs';
import {lang, locales, t} from './i18n.mjs';
import {sound} from './sound.mjs';
import {COLORS} from './match.mjs';

const names = ['토끼','곰','고양이','병아리','여우','판다','개구리','문어','남자','여자','로봇','외계인'];
export function avatar(index) {
  return `<span class="figure" aria-hidden="true" style="--x:${index % 4 * 100 / 3}%;--y:${Math.floor(index / 4) * 50}%"></span>`;
}
export function playerName(player, n) {
  const nick = player.nickname || player.name;
  return nick ? `<bdi>${escape(nick)}</bdi>` : player.bot ? t('컴퓨터') : t('{n}번 플레이어', {n: n + 1});
}
export function top(home) {
  $('top').innerHTML = (home ? brand : `<button class="back" data-action="back">${icon('back')}${t('홈')}</button>`) +
    `<div class="bar">${soundButton(sound, t('효과음'))}${picker(locales, lang, t('언어 선택'))}</div>`;
}

function homeButton(id, image, title, detail = '') {
  return `<button class="menu-button ${id}" data-action="${id}">
    <span class="badge">${image ? `<img src="./assets/${image}.svg" alt="">` : icon('play')}</span>
    <span>${t(title)}${detail ? `<small>${detail}</small>` : ''}</span>${icon('right')}</button>`;
}
export function homeMenu(saved) {
  return `<section class="home">
    <div class="picture" aria-hidden="true"></div>
    <div class="menu">
      <div class="logo"><div class="pips" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <h1>${t('루도 마루')}</h1><p>${t('귀여운 친구들과 주사위 한 판!')}</p></div>
      <div class="choices">
        ${saved ? homeButton('resume', '', '이어하기', t('{n}명',{n: saved.players.length})) : ''}
        ${homeButton('solo', 'computer', '컴퓨터와 바로 시작')}
        ${homeButton('local', 'together', '같이 하기')}
        ${homeButton('online', 'online', '온라인 대전')}
      </div>
      <div class="home-links"><button data-action="lesson" class="plain"><img src="./assets/guide.svg" alt="">${t('게임 방법')}</button>
        <a class="store" href="https://play.google.com/store/apps/details?id=com.purehero.ludomaru"
          target="_blank" rel="noopener noreferrer">${icon('android')}Android</a></div>
    </div></section>`;
}
export const boardCanvas = () => `<div class="board-case"><canvas id="board" width="856" height="856"
  aria-label="${t('루도 게임판')}"></canvas></div>`;
export function miniatures(selected) {
  return `<div class="figures">${names.map((name, i) => `<button data-action="pick" data-value="${i}"
    aria-pressed="${i === selected}">${avatar(i)}<span>${t(name)}</span></button>`).join('')}</div>`;
}
export function countSelector(count, key = '참가 인원') {
  return `<div class="count between"><b>${t(key)}</b>
    <div>${[2, 3, 4].map(n => `<button data-action="count" data-value="${n}"
      aria-pressed="${count === n}">${t('{n}명', {n})}</button>`).join('')}</div></div>`;
}
export function rules(options, disabled = false) {
  const items = [['quick', '한 말 출발'], ['assist', '출발 도움']];
  if ((options.count ?? options.capacity) > 2) items.push(['rankAll', '전체 순위 결정']);
  return `<div class="rules">${items.map(([id, title]) => `<button data-action="rule" data-value="${id}"
    aria-pressed="${options[id]}" ${disabled ? 'disabled' : ''}>${icon('tick')}${t(title)}</button>`).join('')}
    <button class="info" data-action="rules" aria-label="${t('게임 방법')}">${icon('help')}</button></div>`;
}
function seatIcon(p, seat, editable) {
  const label = t('{n}번 플레이어 아이콘', {n: seat + 1});
  return editable ? `<button class="figure-slot" data-action="avatar" data-value="${seat}"
    aria-label="${label}">${avatar(p.icon)}${icon('edit')}</button>` : avatar(p.icon);
}
function localSeats(options) {
  return options.players.slice(0, options.count).map((p, i) =>
    `<div class="seat c${COLORS[i]}">${seatIcon(p, i, true)}
      <b>${t('{n}번 플레이어', {n:i + 1})}</b>
      ${i ? `<button class="role" data-action="bot" data-value="${i}">${p.bot ? icon('computer') : ''}${t(p.bot ? '컴퓨터' : '플레이어')}${icon('replay')}</button>`
      : `<small>${t('나')}</small>`}</div>`).join('');
}
export function localMenu(opts) {
  return `<section class="table setup">${boardCanvas()}<div class="panel">
    <h1>${t('같이 하기')}</h1><p>${t('누가 할지, 어떤 말을 쓸지 골라 주세요.')}</p>
    ${countSelector(opts.count)}
    <div class="seats">${localSeats(opts)}</div>
    ${rules(opts)}
    <button class="primary" data-action="start">${icon('play')}${t('게임 시작')}</button>
    </div></section>`;
}
export function onlineMenu(opts, nickname) {
  return `<section class="panel center-panel">
    <h1>${t('온라인 대전 · 공개방')}</h1><p>${t('온라인 방은 공개되며 다른 참가자가 내 IP 주소를 볼 수 있어요.')}</p>
    <label class="field">${t('닉네임')}<input type="text" id="name" dir="auto" autocomplete="off" spellcheck="false"
      maxlength="32" placeholder="${t('닉네임을 입력하세요')}" value="${escape(nickname)}"></label>
    <button class="primary" data-action="browse">${icon('globe')}${t('상대 찾기')}</button>
    <hr>${countSelector(opts.count, '방 정원')}${rules(opts)}
    <button class="line" data-action="host">${icon('add')}${t('방 만들기')}</button>
    </section>`;
}
export function browseMenu(room) {
  const {net, mode, reason} = room;
  const joining = mode === 'joining' || mode === 'reconnecting';
  const status = net.error ? '연결할 수 없어요' : net.connecting || joining ? '연결 중' :
    reason ? reason === 'closed' ? '대전 종료' : '입장할 수 없는 방이에요' :
    net.rooms.size ? '빈자리가 있는 대기방에 참가해 주세요.' : net.offline ? '네트워크를 확인하세요' : '빈 방을 찾는 중';
  return `<section class="panel center-panel">
    <div class="between"><h1>${t('온라인 대전')}</h1>
    <button data-action="refresh" class="round" aria-label="${t('방 목록 새로고침')}" ${joining ? 'disabled' : ''}>${icon('replay')}</button></div>
    <div class="online-status" role="status">${t(status)}${status === '빈 방을 찾는 중' ?
      '<br>' + t('처음에는 1분 정도 걸릴 수 있어요.') : ''}</div>
    <div class="rooms">${[...net.rooms.values()].map(r =>
      `<button class="line" data-action="join" data-value="${escape(r.id)}"><bdi>${escape(r.name)}</bdi>
      <span>${r.count}/${r.capacity}</span>${t('참가하기')}${icon('right')}</button>`).join('')}</div>
    <button class="plain" data-action="leave">${t('돌아가기')}</button></section>`;
}
export function lobbyMenu(room) {
  const {host, players, capacity, seat, net} = room;
  const absent = players.find(p => !p.connected);
  const status = net.error ? '연결할 수 없어요' : net.connecting ? '연결 중' : room.mode === 'reconnecting' ?
    '재연결 중' : absent ? '{name}님의 연결을 기다리는 중' : !host ? '방장이 게임을 시작할 때까지 잠시 기다려 주세요.' :
    net.listing === 'publishing' ? '방을 공개하는 중' : net.listing === 'unlisted' ?
    '방을 공개하지 못했어요. 다시 시도 중이에요.' : '2명 이상 모이면 방장이 시작할 수 있어요.';
  let rows = '';
  for (let slot = 0; slot < capacity; slot++) {
    const i = players.findIndex(p => p.slot === slot), p = players[i];
    const mark = i === 0 ? t('방장') : i === seat ? t('나') : '';
    rows += `<div class="seat c${COLORS[slot]}">`;
    if (p) {
      rows += seatIcon(p, i, i === seat) + `<b>${playerName(p, i)}</b>`;
      rows += p.bot && host ? `<button class="role" data-action="bot" data-value="${slot}">${t('자리 비우기')}</button>`
        : `<small>${p.connected ? mark : t('재연결 중')}</small>`;
    } else rows += host ? `<button class="plain" data-action="bot" data-value="${slot}">${icon('add')}${t('컴퓨터 추가')}</button>`
      : `<small>${t('빈자리')}</small>`;
    rows += '</div>';
  }
  return `<section class="table setup">${boardCanvas()}<div class="panel">
    <h1>${t('대기방')} · ${players.length}/${capacity}</h1><p role="status">${t(status, {name: escape(absent?.name ?? '')})}</p>
    <div class="seats">${rows}</div>
    ${rules(room, !host)}
    ${host ? `<button data-action="start" class="primary" ${room.canStart ? '' : 'disabled'}>${t('게임 시작')}</button>` : ''}
    <button class="plain" data-action="back">${t('방 나가기')}</button></div></section>`;
}
