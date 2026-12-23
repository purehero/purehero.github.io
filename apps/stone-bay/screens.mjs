import {$, brand, escape, icon, modal, picker, soundButton} from '../board-games/ui.mjs';
import {t, lang, locales, options, record, counts, solved, levels, positions} from './preferences.mjs';
import {SIZES} from './rules.mjs';

const arrow = icon('right');
const close = () => t('닫기', 'Close');
const heading = () => t('돌마루 바둑', 'Stone Bay Go');
const seal = `<svg viewBox="0 0 46 52" class="seal" aria-hidden="true">
  <rect width="46" height="52" rx="6" fill="#bd4829"/>
  <path d="m6 34 11-18 11 18m-5-8 7-5 9 13M7 40h32" fill="none" stroke="#fff6df"
   stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="12" r="5" fill="#fff6df"/></svg>`;
export function top(home, title = '') {
  const back = `<button class="back" data-action="back">${icon('back')}${title || heading()}</button>`;
  const help = t('게임 방법', 'How to play');
  $('top').innerHTML = `${home ? brand : back}<div class="bar">
    ${soundButton(options.sound, t('효과음','Sound effects'))}
    <button data-action="help" class="round" title="${help}" aria-label="${help}">${icon('help')}</button>
    ${picker(locales, lang, t('언어','Language'))}</div>`;
}
function entry(action, glyph, name, desc) {
  return `<button class="entry" data-action="${action}">${icon(glyph)}
    <span>${name}</span><small>${desc}</small>${arrow}</button>`;
}
export function home(saved) {
  const count = solved.reduce((sum, set) => sum + set.size, 0);
  return `<section class="home">
    <div class="home-art" aria-hidden="true"></div>
    <div class="menu">
      <div class="mast"><h1>${heading()}</h1>${seal}</div>
      <p class="subtitle" lang="${t('en','ko')}">${t('Stone Bay Go','돌마루 바둑')}</p>
      <div class="entries">
        ${saved ? entry('resume', 'play', t('이어서 두기','Resume'), t(`${saved.size}줄 · ${saved.moves.length}수`, `${saved.size}×${saved.size} · ${saved.moves.length} moves`)) : ''}
        ${entry('setup','goban', t('컴퓨터 대국','Play computer'), t('9 · 13 · 19줄','9 · 13 · 19'))}
        ${entry('puzzles','book', t('사활과 전술','Go problems'), `${count} / 680`)}
        ${entry('online','globe', t('온라인 대국','Online play'), t('19줄 · 관전','19×19 · Watch'))}
      </div>
      <a class="store" href="https://play.google.com/store/apps/details?id=com.purehero.stonebay" target="_blank" rel="noopener noreferrer">
        ${icon('android')}${t('Android 앱','Android app')}</a>
    </div>
  </section>`;
}
export function setup() {
  const {size, level} = options;
  const descriptions = t(['위험한 돌을 살리고 상대 돌을 잡는 연습에 좋습니다.',
    'AI가 형세를 판단하고 상대의 응수를 읽습니다.', 'AI가 여러 갈래의 수순을 더 깊이 읽습니다.'],
    ['Practise saving and capturing stones.', 'The AI evaluates the board and reads possible replies.',
      'The AI explores more variations and reads further ahead.']);
  return `<section class="panel center">
    <h1>${t('컴퓨터 대국','Play computer')}</h1>
    <h3>${t('바둑판 크기','Board size')}</h3>
    <div class="row sizes">${SIZES.map(n => `<button data-action="size" data-value="${n}" aria-pressed="${n === size}">
      <span class="mini-board" style="--lines:${n-1}"></span>${n} × ${n}</button>`).join('')}</div>
    <h3>${t('난이도','Difficulty')}</h3>
    <div class="row">${levels().slice(0,3).map((text, i) =>
      `<button data-action="level" data-value="${i+1}" aria-pressed="${i + 1 === level}">${text}</button>`).join('')}</div>
    <p class="description">${descriptions[level - 1]}</p>
    <div class="rule">${t('내가 흑으로 먼저 둡니다 · 백 덤 6.5집','You play Black first · White +6.5')}
      ${level > 1 ? '<br><small>' + t('KataGo 신경망 · 첫 실행 시 약 3.7 MB', 'KataGo network · 3.7 MB on first use') + '</small>' : ''}</div>
    <button class="primary" data-action="start">${icon('play')}${t('대국 시작','Start game')}</button></section>`;
}
export function chapters() {
  return `<section class="panel center chapters"><h1>${t('사활과 전술','Go problems')}</h1>
    <p>${t('사활 620문제 · 혼합 전술 60문제','620 life & death problems · 60 tactics')}</p>
    ${[3,0,1,2].map(i => {
      const n = solved[i].size;
      return `<button class="chapter" data-action="chapter" data-value="${i}">
        <span>${i === 3 ? icon('goban') : '0' + (i + 1)}</span>
        <div><div class="between"><b>${levels()[i]}</b><small>${n} / ${counts[i]}</small></div>
          <p>${i === 3 ? t('패 · 빅 · 수상전', 'Ko · Seki · Capturing races') :
            t(`${positions[i]+1}번부터 이어 풀기`, `Continue at #${positions[i]+1}`)}</p>
          <progress value="${n}" max="${counts[i]}"></progress></div>${arrow}</button>`;
    }).join('')}
    <button class="plain" data-action="credits">${t('문제 출처','Puzzle credits')}</button></section>`;
}
export function puzzleList(group) {
  const current = positions[group];
  modal(levels()[group] + ` · ${solved[group].size} / ${counts[group]}`,
    `<div class="puzzle-list">${Array.from({length: counts[group]}, (_, i) =>
      `<button data-action="problem" data-value="${i}" aria-current="${i === current}" class="${solved[group].has(i) ? 'solved' : ''}"
       aria-label="${i + 1} ${solved[group].has(i) ? t('완료', 'Solved') : ''}">${i + 1}</button>`).join('')}</div>`, close());
  $('dialog').querySelector('[aria-current=true]')?.scrollIntoView({block:'center'});
}
export function credits() {
  modal(t('문제 출처', 'Puzzle credits'), `<p><b>${t('사활 620문제','620 life & death problems')}</b><br>
    <a href="https://github.com/omer-faruq-xteink/touch-licorice-apps/tree/779680b4a283f2bc16afc0da58b37e32b54c9d40/apps/tsumego"
    target="_blank" rel="noopener noreferrer">Go problems · omer-faruq</a><br>© 2026 Omer Faruk Inel ·
    <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p>
    <p>${t('원문 좌표를 좌상귀 기준으로 바꾸고 정답 분기를 JSON으로 옮겼습니다.',
      'Coordinates adapted to the upper left and solution branches converted to JSON.')}</p>
    <p><b>${t('혼합 전술 60문제','60 mixed tactics')}</b><br>
    ${t('현현기경 · 관자보 · 기경중묘 · 발양론의 배치에 새로운 목표를 붙인 응용 문제와 돌마루 창작 문제입니다.',
      'Adapted diagrams from Xuanxuan Qijing, Guanzi Pu, Gokyo Shumyo and Hatsuyoron with new goals, plus original Stone Bay studies.')}</p>
    <p>${t('배치 자료', 'Diagram transcriptions')} · Vít Brunner · Seon82 · 飞扬围棋网</p>`, close());
}
export function help() {
  modal(t('게임 방법','How to play'), `<p>${t('흑부터 번갈아 교차점에 돌을 놓습니다. 가로와 세로로 이어진 돌의 빈 이웃이 모두 막히면 잡힙니다. 자살수와 이전과 같은 판을 만드는 수는 둘 수 없습니다.',
    'Black moves first. Play on intersections and surround connected stones to capture them. Suicide and repeated positions are illegal.')}</p>
    <p>${t('두 사람이 연속으로 한 수 쉬면 계가합니다. 돌과 둘러싼 빈 집을 더하고 백에게 덤 6.5집을 줍니다. 죽은 돌은 계가 전에 직접 잡아 주세요.',
    'Two passes end the game. Your stones and the empty territory you surround count toward your area. White gets 6.5 komi. Capture dead stones before passing.')}</p>
    <p>${t('착수 확인을 켜면 위치를 고른 뒤 같은 곳을 다시 누르거나 착수 버튼을 눌러 확정합니다. 방향키와 Enter로도 둘 수 있습니다.',
    'With confirmation on, tap the same point twice or press Play stone to confirm. You can also use the arrow keys and Enter.')}</p>
    <p>${t('중급과 고급은 브라우저에서 직접 수를 읽습니다. 모델을 불러오지 못하면 기본 AI가 대신 둡니다.',
    'Medium and Hard run locally in your browser. If the model is unavailable, the basic AI takes over.')}<br>
    <a href="https://katagotraining.org/network_license/" target="_blank" rel="noopener noreferrer">KataGo g170 · b10c128 · CC0</a></p>
    <p>${t('온라인은 19줄, 각자 1분에 한 수마다 10초를 더합니다. 연결을 다시 시도하는 동안에도 시계는 흐릅니다.',
    'Online games use 19×19 boards and one minute per player, plus 10 seconds per move. Clocks continue during reconnection.')}</p>
    <div class="options"><button class="line" data-action="credits">${t('문제 출처','Puzzle credits')}</button>
    <button class="primary" data-action="dismiss">${t('확인','OK')}</button></div>`, close());
}
export const statusText = code => ({
  waiting: t('응답을 기다리고 있습니다.','Waiting for a reply…'), reconnecting: t('다시 연결하는 중입니다.','Reconnecting…'),
  disconnected: t('연결이 끊겼습니다.','Connection lost.'), declined: t('상대가 대국을 거절했습니다.','Challenge declined.'),
  network: t('연결할 수 없습니다. 다시 시도해 주세요.','Unable to connect. Try again.'),
  timeout: t('응답 시간이 지났습니다.','No reply in time.')
})[code] || '';
export function online() {
  return `<section class="panel center"><h1>${t('온라인 대국','Online play')}</h1>
    <p>${t('19줄 바둑 · 각자 1분 + 한 수마다 10초','19×19 · 1 min + 10 seconds per move')}</p>
    <form id="connect">
      <label>${t('닉네임','Nickname')}
        <input type="text" id="name" maxlength="12" required spellcheck="false" autocomplete="off" value="${escape(options.nickname)}">
      </label>
      <p>${t('한글, 영문, 숫자, 밑줄로 1~12자','1–12 Korean or Latin letters, digits or underscores')}</p>
      <div class="rule">${t('전적','Online record')} · ${t(`${record.games}전 ${record.wins}승`, `${record.games} played · ${record.wins} won`)}</div>
      <p>${t('대국은 공개되며 다른 참가자가 IP 주소와 닉네임, 승률을 볼 수 있습니다.',
        'Games are public. Other peers may see your IP address, nickname and win rate.')}</p>
      <button type="submit" class="primary">${icon('globe')}${t('접속하기','Connect')}</button>
    </form></section>`;
}
const ratio = n => n < 0 ? t('전적 없음','Unrated') : t(`승률 ${n}%`, `${n}% wins`);
export function lobby(s, live) {
  const {mode, net} = s;
  if (mode !== 'lobby') {
    const ask = mode === 'incoming';
    return `<section class="panel center invite">
      <h1>${ask ? t('대국 신청','Incoming challenge') : mode === 'joining' ? t('관전 연결 중','Joining as spectator') : t('대국 신청 중','Challenging')}</h1>
      <b>${escape(s.other)}</b><p>${ratio(s.rivalRate)}</p>
      <p>${ask ? t('백으로 대국하시겠습니까?', 'Play as White?') : statusText(s.status)}</p>
      ${ask ? `<button class="primary" data-action="accept">${t('수락','Accept')}</button>` : ''}
      <button class="plain" data-action="cancel">${ask ? t('거절','Decline') : t('취소','Cancel')}</button></section>`;
  }
  const all = [...net.rooms.values()], rooms = all.filter(r => !!r.match === live);
  const playing = all.filter(r => r.match).length;
  const status = net.error ? t('접속할 수 없습니다. 다시 시도해 주세요.', 'Could not connect. Please retry.') :
    net.connecting ? t('연결 중…','Connecting…') : net.listing === 'unlisted' ?
      t('내 정보 등록을 재시도합니다. 상대 검색은 계속됩니다.', 'Retrying your listing. You can still search.') :
      net.listing === 'listed' ? t('대국 신청을 받을 수 있습니다.', 'Open to challenges.') : t('내 정보를 등록하는 중입니다.', 'Publishing your profile…');
  return `<section class="panel center lobby">
    <div class="between"><h1>${escape(s.name)}</h1>
    <button class="round" data-action="refresh" aria-label="${t('새로고침','Refresh')}">${icon('replay')}</button></div>
    <p role="status">${statusText(s.status) || status}</p>
    <div class="row">
      <button data-action="players" aria-pressed="${!live}">${t('대국 상대','Players')} · ${all.length - playing}</button>
      <button data-action="spectate" aria-pressed="${live}">${t('실시간 관전','Watch live')} · ${playing}</button>
    </div>
    <div class="players">${rooms.map(r => `<button class="line" data-action="choose"
      data-value="${escape(r.id)}" data-match="${r.match}">
      <span>${escape(r.name)}${live ? ' · ' + escape(r.white) : ''}<small>${ratio(r.rate)}</small></span>
      ${live ? icon('eye') + t('관전','Watch') : t('신청','Challenge')}${arrow}</button>`).join('') ||
      `<p>${live ? t('진행 중인 대국을 찾고 있습니다.', 'Looking for live games…') :
        t('상대를 찾고 있습니다. 처음에는 1분 정도 걸릴 수 있습니다.', 'Finding players. First discovery can take about a minute.')}</p>`}</div>
    <button class="plain" data-action="back">${t('접속 종료','Disconnect')}</button></section>`;
}
