import {Run,Match,Computer} from './game.mjs?v=20261223-2';
import {missions} from './missions.mjs';
import {translate} from './i18n.mjs?v=20261223-2';
import {hero,boardRenderer,nextRenderer} from './renderer.mjs?v=20261223-2';
import {isLAN} from './discovery.mjs?v=20261223-2';
import {Online} from './online.mjs?v=20261223-2';
import {terminal} from './wire.mjs?v=20261223-2';

const $=id=>document.getElementById(id);
const modal=$('modal'), content=$('content');
const drawArt=hero($('art')), drawBoard=boardRenderer($('board'));
const drawNext=nextRenderer($('next')), drawRival=boardRenderer($('opponent'));
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const format=n=>n.toLocaleString(lang);
const pad2=n=>String(n).padStart(2,'0');
const time=n=>pad2(Math.floor(Math.ceil(n)/60))+':'+pad2(Math.ceil(n)%60);
const put=(id,text)=>{const el=$(id); if (el.textContent!==String(text)) el.textContent=text;};
const show=(id,visible)=>{const el=$(id),hidden=!visible;if (el.hidden!==hidden) el.hidden=hidden;};
const svg=(id,icon)=>$(id).querySelector('use').setAttribute('href','#'+icon);
const label=(el,value)=>{el.title=value;el.setAttribute('aria-label',value);};
function read(key,fallback) {
  try {return JSON.parse(localStorage.getItem('stackbattle.'+key))??fallback;} catch {return fallback;}
}
function save(key,value) {
  try {localStorage.setItem('stackbattle.'+key,JSON.stringify(value));return true;} catch {return false;}
}
let lang=read('language',navigator.language.toLowerCase().startsWith('ko')?'ko':'en');
const t=(key,values)=>translate(lang,key,values);
const profile=read('profile',{best:0,cleared:[],online:{wins:0,losses:0},cpu:{wins:0,losses:0},history:[]});
let saved=Run.restore(read('save',null));
let sound=read('sound',true),audio=null;
const chime=new Audio('./assets/clear-chime.wav');
chime.volume=.3;
function tone(frequency=450,length=.06,end=frequency) {
  if (!sound || !globalThis.AudioContext) return;
  audio??=new AudioContext();
  if (audio.state==='suspended') audio.resume().catch(()=>{});
  const osc=audio.createOscillator(),volume=audio.createGain(),now=audio.currentTime;
  osc.type='sine';osc.frequency.value=frequency;osc.frequency.exponentialRampToValueAtTime(end,now+length);
  volume.gain.setValueAtTime(.045,now);volume.gain.exponentialRampToValueAtTime(.001,now+length);
  osc.connect(volume).connect(audio.destination);osc.start();osc.stop(now+length);
}
function soundLabel() {
  svg('soundButton',sound?'speaker':'mute');
  label($('soundButton'),t(sound?'mute':'sound'));
  $('soundButton').setAttribute('aria-pressed',sound);
}
function updateLanguage() {
  document.documentElement.lang=lang;
  document.title=t('title');
  document.querySelector('meta[name="description"]').content=t('description');
  document.querySelectorAll('[data-text]').forEach(el=>el.textContent=t(el.dataset.text));
  document.querySelectorAll('[data-label]').forEach(el=>label(el,t(el.dataset.label)));
  document.querySelectorAll('[data-action]').forEach(el=>label(el,t(el.dataset.action)));
  $('langButton').lang=lang==='ko'?'en':'ko';
  soundLabel();
}
function element(tag,text='',cls='') {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (text!=='') el.textContent=text;
  return el;
}
function button(text,handler,cls='secondary',info='') {
  const b=element('button',text,cls);
  if (info) b.append(element('small',info));
  b.onclick=handler;
  return b;
}
function line(key,value) {
  const el=element('div','','line');
  el.append(element('span',key,'muted'),element('strong',value));
  return el;
}
function box(...children) {
  const el=element('div','','detail');
  el.append(...children);
  return el;
}
const add=(...children)=>content.append(...children);
const text=(key,values)=>element('p',t(key,values));
const heading=key=>element('h3',t(key));
const total=record=>t('wins',{w:record.wins,l:record.losses});
let game=null,online=null,popup='',onCancel=null,touch=null;
const held=new Map();
function releaseAll() {
  held.clear();
  touch=null;
  document.querySelectorAll('.pressed').forEach(el=>el.classList.remove('pressed'));
}
function closeModal() {
  modal.close();popup='';onCancel=null;
}
function dialog(type,title,back=closeModal) {
  releaseAll();
  popup=type;
  put('modalTitle',title);
  content.replaceChildren();
  onCancel=back;
  show('closeButton',Boolean(back));
  if (!modal.open) modal.showModal();
  modal.scrollTop=0;
  $(back?'closeButton':'modalTitle').focus({preventScroll:true});
}
function controls() {
  const el=element('div','','help-list');
  for (const [key,buttons] of [['move',['←','→']],['down',['↓']],['turn',['↑','X']],['reverse',['Z']],['drop',['Space']],['pause',['Esc']]]) {
    const row=line(t(key==='pause'&&game?.net?'leave':key),'');
    for (const k of buttons) row.lastChild.append(element('kbd',k),' ');
    el.append(row);
  }
  return el;
}
function help() {
  dialog('help',t('help'));
  const scores=element('dl','','help-scores');
  for (const [i,points] of [120,320,620,1000].entries()) {
    const column=element('div');
    column.append(element('dt',t(i?'lineCount':'singleLine',{n:i+1})),element('dd',t('points',{n:format(points)})));
    scores.append(column);
  }
  const license=element('a',t('license'),'navlink');
  license.href='./vendor/NOTICE.txt';license.target='_blank';license.rel='noopener';
  const keys=[heading('keyboard'),box(controls())],touch=[heading('touch'),text('howTouch')];
  const useTouch=matchMedia('(pointer: coarse)').matches;
  add(...(useTouch?touch:keys),heading('basics'),text('howSolo'),scores,heading('missions'),text('missionTip'),
    heading('battleRules'),text('matchGoal'),text('howBattle'),heading('online'),text('settled'),text('timing'),text('connectionHelp'),
    ...(useTouch?keys:touch),license);
}
function records() {
  dialog('records',t('records'));
  add(box(line(t('endless'),format(profile.best)),line(t('missions'),profile.cleared.length+' / 30'),
    line(t('cpu'),total(profile.cpu)),line(t('online'),total(profile.online))),heading('recent'));
  if (!profile.history.length) add(text('noRecords'));
  else add(box(...profile.history.slice(0,6).map(h=>line(h.mode==='mission'?t('mission',{n:h.mission+1}):t(h.mode),
    (h.outcome?t(h.outcome)+' · ':'')+format(h.score)))));
  add(text('savedLocal'));
}
function soloMenu() {
  dialog('solo',t('solo'));
  if (saved) add(button(t('continue'),()=>startSolo(saved),'primary',
    saved.mission>=0?t('mission',{n:saved.mission+1}):t('endless')+' · '+format(saved.score)));
  add(button(t('endless'),()=>newSolo(-1),saved?'secondary':'primary',t('best')+' '+format(profile.best)),
    line(t('missions'),profile.cleared.length+' / '+missions.length),text('missionTip'));
  const grid=element('div','','mission-grid');
  const next=missions.findIndex((_,i)=>!profile.cleared.includes(i));
  missions.forEach((m,i)=>{
    const done=profile.cleared.includes(i);
    const b=button(pad2(i+1),()=>newSolo(i),'mission'+(done?' done':i===next?' current':''));
    label(b,t('mission',{n:i+1})+' · '+m.title[lang]+(done?' ✓':''));
    grid.append(b);
  });
  add(grid);
}
function newSolo(index) {
  const start=()=>startSolo(new Run(index));
  if (!saved) return start();
  dialog('replace',t('replace'),soloMenu);
  add(text('replaceBody'),button(t('start'),start,'primary'),button(t('back'),soloMenu));
}
function cpuMenu() {
  dialog('cpu',t('cpu'));
  add(text('cpuRule'));
  for (const level of ['easy','normal','hard']) {
    const style=level==='normal'?'primary':'secondary';
    add(button(t(level),()=>startCPU(level),style+' difficulty',t(level+'Info')));
  }
  add(line(t('records'),total(profile.cpu)));
}

$('soloButton').onclick=soloMenu;
$('cpuButton').onclick=cpuMenu;
$('onlineButton').onclick=()=>openLobby();
$('recordsButton').onclick=records;
$('helpButton').onclick=help;
$('homeButton').onclick=()=>{if (game) pause();};
$('pauseButton').onclick=()=>pause();
$('langButton').onclick=()=>{lang=lang==='ko'?'en':'ko';save('language',lang);updateLanguage();};
$('soundButton').onclick=()=>{sound=!sound;save('sound',sound);soundLabel();if(sound) tone();};
$('closeButton').onclick=()=>onCancel?.();
modal.oncancel=e=>{e.preventDefault();onCancel?.();};
modal.onclick=e=>{
  if (e.target!==modal) return;
  const r=modal.getBoundingClientRect();
  if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) onCancel?.();
};
document.addEventListener('click',e=>{if (e.target.closest('button:not([data-action])') && !e.target.closest('#soundButton')) tone(485,.08,635);});
for (let i=0;i<76;i++) {
  const dot=element('i');
  dot.style.cssText='left:'+((i*71.83)%100)+'%;top:'+((i*i*11.71)%100)+'%;opacity:'+(.15+(i%6)*.055);
  document.querySelector('.stars').append(dot);
}
updateLanguage();
drawArt();

function saveSolo() {
  if (!game?.solo || game.practice) return;
  const data=game.solo.save();
  saved=Run.restore(data);
  save('save',data);
  if (game.solo.mission<0 && game.solo.score>profile.best) {
    profile.best=game.solo.score;
    save('profile',profile);
  }
}
function record(mode,score,outcome,mission=-1) {
  if (profile[mode] && outcome!=='draw') {
    if (outcome==='resultWin') profile[mode].wins++;
    if (outcome==='resultLoss') profile[mode].losses++;
  }
  if (mode==='endless') profile.best=Math.max(profile.best,score);
  if (mode==='mission' && outcome==='complete' && !profile.cleared.includes(mission)) profile.cleared.push(mission);
  profile.history.unshift({mode,score,outcome,mission});
  profile.history.length=Math.min(profile.history.length,6);
  save('profile',profile);
}
const outcome=(state,seat)=>state.winner<0?'draw':state.winner===seat?'resultWin':'resultLoss';
function startGame(options) {
  releaseAll();
  closeModal();
  game={...options,last:performance.now(),lastScore:0,round:0,paused:false,finished:false,played:0};
  document.body.classList.add('playing');
  show('home',false);show('play',true);
  show('rivalBox',!game.solo);show('objective',!!game.solo);
  put('modeTitle',game.title);
  show('latency',Boolean(game.net||game.practice));
  put('latency','');
  put('rival',game.rival||'');
  const key=game.net?'leave':'pause';
  svg('pauseButton',game.net?'exit':'pause');
  label($('pauseButton'),t(key));
  $('pauseButton').querySelector('span').textContent=t(key);
  $('keys').replaceChildren(controls());
  if (game.solo) {
    const mission=game.solo.mission>=0;
    put('goalLabel',t(game.practice?'practicePoints':mission?'targets':'best'));
    put('goalTip',t(game.practice?'practiceNote':mission?'missionTip':'endlessTip'));
    put('extraTitle',t(mission?'pieces':'level'));
    saveSolo();
  } else put('extraTitle',t('incoming'));
  show('notice',false);
  show('countdown',false);
  $('extraRow').classList.remove('warning');
  document.activeElement?.blur();
  window.scrollTo(0,0);
  draw(0,performance.now());
}
function startSolo(run) {
  const id=run.mission;
  startGame({solo:run,title:id<0?t('endless'):pad2(id+1)+' · '+missions[id].title[lang]});
}
function startCPU(level) {
  startGame({match:new Match(),bot:new Computer(level),level,title:t('cpu'),rival:'CPU · '+t(level)});
}
function startPractice(solo) {
  if (solo && online?.pausedAt!=null) startGame({practice:true,solo,initialScore:solo.score,title:t('practice')});
}
function connectionDialog() {
  const waiting=!online.dead, type=waiting?'reconnecting':'lost';
  if (popup===type) return;
  const practice=online.practice();
  // Keep focus off action buttons so a hard drop cannot dismiss the pause.
  dialog(type,t(waiting?'reconnecting':'disconnected'),null);
  if (waiting) {
    const status=element('div',t('waitTime',{n:time(0)}),'status');
    status.id='waitTime';
    add(status,text('waitingTip'));
  } else add(text('interrupted'));
  if (practice) {
    add(button(t(waiting?'tryPractice':'continueAlone'),()=>startPractice(practice),'primary'),
      text(waiting?'practiceWhileWaiting':'practiceNote'));
  }
  add(button(t('lobby'),backToLobby,practice?'secondary':'primary'));
  if (!waiting) add(button(t('home'),goHome));
}
function practiceOptions() {
  const info=text(online.dead?'practiceNote':'practiceWhileWaiting');
  info.id='practiceInfo';
  add(info,button(t('lobby'),backToLobby),button(t('home'),goHome));
}
function goHome() {
  saveSolo();
  online?.close();online=null;
  stopGame();
}
function stopGame() {
  game=null;
  releaseAll();closeModal();
  document.body.classList.remove('playing');
  show('play',false);show('home',true);
  drawArt();
}
function resume() {
  closeModal();
  game.paused=false;
  game.last=performance.now();
}
function pause() {
  if (!game||game.finished) return;
  if (game.paused||popup==='exit') return resume();
  if (game.net) {
    dialog('exit',t('exitTitle'),resume);
    add(text('exitBody'),button(t('resume'),resume,'primary'),button(t('leave'),goHome));
    return;
  }
  game.paused=true;
  saveSolo();
  dialog('pause',t('paused'),resume);
  if (game.practice) {
    add(button(t('resume'),resume,'primary'));
    return practiceOptions();
  }
  if (game.solo) add(text('autoSave'));
  add(button(t('resume'),resume,'primary'),button(t('restart'),()=>game.solo?
    startSolo(new Run(game.solo.mission)):startCPU(game.level)),button(t('home'),goHome));
}
function soloResult(run) {
  game.finished=true;
  if (game.practice) {
    dialog('practiceResult',t('practiceOver'),null);
    add(box(line(t('score'),format(run.score)),line(t('practicePoints'),format(run.score-game.initialScore))),
      button(t('retryGame'),()=>startPractice(online.practice()),'primary'));
    return practiceOptions();
  }
  const mission=run.mission>=0;
  const result=mission?(run.won?'complete':'failed'):'over';
  record(mission?'mission':'endless',run.score,mission?result:'',run.mission);
  saveSolo();
  dialog('result',t(result),goHome);
  add(box(line(t('score'),format(run.score)),line(t('lines'),run.lines),
    mission?line(t('missions'),profile.cleared.length+' / 30'):line(t('best'),format(profile.best))));
  const next=run.won&&run.mission<missions.length-1;
  if (next) add(button(t('nextMission'),()=>startSolo(new Run(run.mission+1)),'primary'));
  add(button(t('retryGame'),()=>startSolo(new Run(run.mission)),next?'secondary':'primary'),button(t('home'),goHome));
}
function battleResult(s) {
  const disconnected=game.net&&online.dead, seat=game.net?online.seat:0;
  if (game.net && (s?.interrupted||!terminal(s?.phase))) return connectionDialog();
  const confirmed=!game.net || online.confirmed;
  const signature=[s.round,disconnected,confirmed,s.ready,online?.replay,online?.canReplay].join(':');
  if (game.resultKey===signature) return;
  game.resultKey=signature;
  const result=outcome(s,seat);
  if (!game.finished && !game.net) record('cpu',s.you.score,result);
  game.finished=true;
  dialog('result',t(result),goHome);
  add(box(line(t('me'),format(s.you.score)),line(game.rival,format(s.opponent.score))));
  if (game.net) {
    if (!confirmed) add(text(disconnected?'unconfirmed':'confirming'));
    if (disconnected && confirmed) add(text('disconnected'));
    if (online.canReplay) {
      if (!seat && s.ready) add(text('ready'));
      const btn=button(t(online.replay?'waiting':'rematch'),()=>online.rematch(),'primary');
      btn.disabled=online.replay;
      add(btn);
    } else if (!disconnected && confirmed) add(text('limited'));
    add(button(t('lobby'),backToLobby,online.canReplay?'secondary':'primary'));
  } else add(button(t('playAgain'),()=>startCPU(game.level),'primary'));
  add(button(t('home'),goHome));
}
function stateNow(now) {
  if (game.solo) return {phase:'play',you:game.solo.view(),combo:game.solo.combo,round:1};
  return game.match?game.match.view():online.view(now,true);
}
function draw(dt,now) {
  if (!game || game.paused) return;
  if (game.solo) {
    if (!game.finished) {
      game.played+=dt;
      game.solo.tick(dt);
      if (game.savedPlaced!==game.solo.placed) {game.savedPlaced=game.solo.placed;saveSolo();}
    }
  } else if (game.match) {
    game.match.tick(dt);
    game.bot.tick(game.match,dt);
  } else online.update(now);
  const s=stateNow(now);
  if (game.net && online.dead) {battleResult(s);return;}
  if (popup==='reconnecting') {
    put('waitTime',t('waitTime',{n:time(Math.max(0,Math.floor((now-online.pausedAt)/1000)))}));
    return;
  }
  if (!s) {
    show('countdown',true);put('countdown','···');
    put('timer','--:--');put('score','0');put('rivalScore','0');
    return;
  }
  if (game.round!==s.round) {
    if (game.finished) closeModal();
    game.round=s.round;
    game.finished=false;game.resultKey=null;game.lastScore=s.you.score;game.count=0;
    game.maxTime=undefined;
  }
  if (game.net) {
    const rtt=online.link.rtt;
    put('latency',t(online.path)+(rtt!=null?' · '+Math.max(1,rtt)+' ms':''));
    $('latency').classList.toggle('slow',rtt>180);
  } else if (game.practice) {
    put('latency',t(online.dead?'unranked':'reconnecting'));
    $('latency').classList.toggle('slow',!online.dead);
  }
  const mine=s.you, solo=game.solo;
  const remaining=Math.ceil(s.remaining);
  drawBoard(mine);drawNext(mine.next);
  put('score',format(mine.score));
  show('linesRow',Boolean(solo||game.match||online?.match||s.lines));
  put('lines',solo?.lines??game.match?.players[0].lines??online?.match?.players[0].lines??s.lines?.[1]??'');
  if (solo) {
    const mission=solo.mission>=0;
    put('goalValue',game.practice?'+'+format(mine.score-game.initialScore):mission?solo.targets:format(Math.max(profile.best,mine.score)));
    put('extra',mission?solo.queue.length+(solo.ended?0:1):1+Math.min(36,solo.lines));
    put('timer',time(Math.floor(game.played)));
  } else {
    put('extra',mine.incoming);
    $('extraRow').classList.toggle('warning',mine.incoming>0);
    drawRival(s.opponent);
    put('rivalScore',format(s.opponent.score));
    put('timer',time(s.phase==='countdown'?(game.match?.duration??online?.cap??180):remaining));
  }
  $('timer').classList.toggle('urgent',!solo&&s.phase==='play'&&remaining<=15);
  show('countdown',s.phase==='countdown');
  if (s.phase==='countdown' && game.count!==remaining) {
    game.count=remaining;put('countdown',Math.max(1,remaining));tone(460,.16);
  } else if (s.phase==='play' && game.count) {game.count=0;tone(690,.18,920);}
  if (mine.score>game.lastScore) {
    const delta=mine.score-game.lastScore;
    const msg=['+'+format(delta)];
    if (s.combo>=2) msg.push(t('combo',{n:s.combo}));
    if (mine.sent) msg.push(t('attack',{n:mine.sent}));
    if (mine.cancelled) msg.push(t('cancelled',{n:mine.cancelled}));
    put('notice',msg.join(' · '));
    game.noticeUntil=now+1050;
    game.lastScore=mine.score;
    if (sound) {chime.currentTime=0;chime.play().catch(()=>{});}
  }
  show('notice',now<game.noticeUntil);
  if (solo?.ended && !solo.clearing && !game.finished) soloResult(solo);
  if (s.phase==='result') battleResult(s);
}

function act(action) {
  if (!game || game.paused || game.finished || modal.open) return;
  const result=game.solo?game.solo.act(action):game.match?game.match.act(0,action):online.input(action);
  if (!result) return;
  if (action==='drop') tone(180,.115,64);
  else if (action.startsWith('rotate')) tone(480,.055,730);
}
const keyMap={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowDown:'down',KeyS:'down',
  ArrowUp:'rotate',KeyW:'rotate',KeyX:'rotate',KeyZ:'rotate_counterclockwise',Space:'drop'};
function highlight(action,value) {
  document.querySelector('[data-action="'+action+'"]')?.classList.toggle('pressed',value);
}
function press(id,action) {
  if (modal.open || !game || game.finished) return;
  act(action);highlight(action,true);
  const repeat=['left','right','down'].includes(action);
  const down=action==='down';
  const delay=game.net?(down?80:125):(down?95:175);
  held.set(id,{action,at:repeat?performance.now()+delay:Infinity,interval:game.net?(down?45:50):(down?48:70)});
}
function release(id) {
  const h=held.get(id);
  if (h) {held.delete(id);highlight(h.action,false);}
}
document.addEventListener('keydown',e=>{
  if (e.altKey||e.ctrlKey||e.metaKey||!game) return;
  if (modal.open) {
    if (e.code==='KeyP' && game.paused && !e.repeat) resume();
    return;
  }
  if (e.code==='Escape'||e.code==='KeyP') {
    e.preventDefault();if (!e.repeat) pause();return;
  }
  if (!keyMap[e.code]) return;
  e.preventDefault();
  if (!e.repeat) press(e.code,keyMap[e.code]);
});
document.addEventListener('keyup',e=>release(e.code));
for (const b of document.querySelectorAll('[data-action]')) {
  b.addEventListener('pointerdown',e=>{
    if (e.button!==0) return;
    e.preventDefault();b.setPointerCapture(e.pointerId);
    press(e.pointerId,b.dataset.action);
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) b.addEventListener(event,e=>release(e.pointerId));
  b.onclick=e=>{if (e.detail===0) act(b.dataset.action);};
  b.oncontextmenu=e=>e.preventDefault();
}
const board=$('board');
board.onpointerdown=e=>{
  if (touch || e.button!==0) return;
  e.preventDefault();board.setPointerCapture(e.pointerId);
  touch={id:e.pointerId,x:e.clientX,y:e.clientY,start:e.clientY,at:performance.now(),moved:false};
};
board.onpointermove=e=>{
  if (touch?.id!==e.pointerId) return;
  const unit=board.clientWidth/10, dx=e.clientX-touch.x,dy=e.clientY-touch.y;
  if (Math.abs(dx)>unit*(game.net ? .6 : .8)) {
    const dir=Math.sign(dx),steps=Math.min(10,Math.round(Math.abs(dx)/unit));
    for (let i=0;i<steps;i++) act(dir<0?'left':'right');
    touch.x+=steps*dir*unit;touch.moved=true;
  } else if (dy>=unit) {
    if (e.clientY-touch.start>unit*2.5 && performance.now()-touch.at<330) {
      act('drop');touch=null;return;
    }
    const steps=Math.min(12,Math.floor(dy/unit));
    for (let i=0;i<steps;i++) act('down');
    touch.y+=steps*unit;touch.moved=true;
  }
};
board.onpointerup=e=>{
  if (touch?.id!==e.pointerId) return;
  if (!touch.moved) act('rotate');
  touch=null;
};
board.onlostpointercapture=board.onpointercancel=()=>{touch=null;};
function blurGame() {
  releaseAll();
  if (game && !game.net && !game.paused && !game.finished) pause();
}
window.addEventListener('blur',blurGame);
document.addEventListener('visibilitychange',()=>{if(document.hidden) blurGame();});
window.addEventListener('pagehide',()=>{saveSolo();online?.close();});
window.addEventListener('pageshow',event=>{if(event.persisted && online?.closed) goHome();});
function animate(now) {
  if (!game) {
    if (!modal.open && !reduced.matches) drawArt(now);
  } else if (!game.paused && (!game.finished || game.net)) {
    const dt=Math.max(0,Math.min(.25,(now-game.last)/1000));
    game.last=now;
    for (const h of held.values()) if (now>=h.at) {
      // Keep repeat timing independent of the display refresh rate. Never
      // replay a backlog of missed key repeats after a stalled frame.
      act(h.action);
      h.at=game.net?Math.max(h.at+h.interval,now+h.interval/2):now+h.interval;
    }
    draw(dt,now);
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

// Lobby content is built with text nodes. No remote nickname is parsed as HTML.
let lobby;
function openLobby() {
  online?.close();online=null;
  dialog('online',t('online'),goHome);
  const field=element('input');
  field.id='nickname';field.type='text';field.maxLength=24;field.autocomplete='nickname';
  field.value=read('name','Player-'+Math.random().toString(36).slice(2,8).toUpperCase());
  const nameLabel=element('label',t('nickname'));
  nameLabel.htmlFor=field.id;
  const allow=element('input');
  allow.type='checkbox';allow.id='receive';allow.checked=read('receive',true);
  const toggle=element('label','','toggle');
  toggle.append(allow,t('acceptInvites'));
  const details=element('details','','local-connect');
  const ip=element('input');
  ip.type='text';ip.placeholder='192.168.0.10';ip.id='wifiIP';ip.autocomplete='off';ip.maxLength=15;
  const ipLabel=element('label',t('ipLabel'));
  ipLabel.htmlFor=ip.id;
  ip.oninput=()=>ip.setCustomValidity('');
  const appLink=element('a',t('install'),'navlink');
  appLink.href=$('androidCTA').href;appLink.target='_blank';appLink.rel='noopener noreferrer';
  details.append(element('summary',t('wifi')),text('allowTip'),appLink,text('wifiHint'),ipLabel,ip);
  const find=button(t('find'),()=>{
    const localIP=ip.value.trim();
    if (localIP && !isLAN(localIP)) {details.open=true;ip.setCustomValidity(t('invalidIP'));ip.reportValidity();return;}
    const name=field.value.replace(/[\x00-\x1F\x7F-\x9F\u202a-\u202e\u2066-\u2069]/g,'').trim();
    if (!name) {field.focus();return;}
    save('name',name);save('receive',allow.checked);
    lobby={name,localIP,allow:allow.checked,peers:new Map(),status:'opening',pending:false,listing:''};
    online=new Online(onNetwork,(state,seat)=>record('online',state.you.score,outcome(state,seat)));
    lobbyView();
    online.start(name,profile.online,lobby.allow);
  },'primary');
  find.id='find';
  field.addEventListener('keydown',e=>{if (e.key==='Enter'&&!e.isComposing) find.click();});
  add(nameLabel,field,toggle,details,find,text('timing'),element('div',t('privacy'),'notice-text'));
}
function lobbyView() {
  dialog('lobby',t('online'),goHome);
  const info=line(lobby.name,total(profile.online));
  const message=element('div','','status');
  message.id='lobbyStatus';message.setAttribute('role','status');
  const listing=element('div','','notice-text');listing.id='listing';
  const peers=element('div');peers.id='peers';
  const ranked=element('div',t('ranked'),'notice-text');ranked.id='ranked';
  const quick=button(t('quick'),()=>{if (!lobby.pending) $('peers').firstElementChild?.click();},'primary');
  quick.id='quick';
  const edit=button(t('back'),openLobby,'navlink');edit.id='editLobby';
  add(info,message,listing,quick,ranked,peers,edit);
  updateLobby();
}
function updateLobby() {
  if (popup!=='lobby') return;
  const {peers,pending,status,listing}=lobby;
  const visible=peers.size && ['searching','empty','offline'].includes(status)?'found':status;
  const message=visible==='error'&&!globalThis.isSecureContext?'insecure':visible;
  put('lobbyStatus',t(message,{n:peers.size,name:lobby.target}));
  $('lobbyStatus').classList.toggle('error',['error','unavailable','offline','expired','rejected',
    'busy','routeError','replyError','joinError'].includes(status));
  put('listing',listing?t(listing):'');
  show('listing',Boolean(listing));
  const list=$('peers');
  show('quick',peers.size>1);show('ranked',peers.size>1);
  $('quick').disabled=pending;
  for (const el of Array.from(list.children)) if (!peers.has(el.dataset.peer)) el.remove();
  const order=[...peers].sort((a,b)=>a[1].rank-b[1].rank);
  const stable=list.matches(':focus-within,:active')||pending;
  for (const [index,[id,peer]] of order.entries()) {
    let entry=Array.from(list.children).find(el=>el.dataset.peer===id);
    if (!entry) {
      entry=button('',()=>{
        if (!lobby.pending) online.link.request(id,lobby.localIP);
      },'peer secondary');
      entry.dataset.peer=id;
      entry.append(element('span'),element('small'),element('b',t('request')));
      list.append(entry);
    }
    if (!stable && list.children[index]!==entry) list.insertBefore(entry,list.children[index]??null);
    entry.disabled=pending;
    entry.firstChild.textContent=peer.name;
    const stats=entry.querySelector('small');
    stats.textContent=total(peer.record);
    if (peer.rtt) stats.append(element('em',peer.rtt+' ms',peer.rtt>180?'slow':peer.rtt>100?'medium':'fast'));
    entry.title=peer.name+' · '+t('request');
  }
}
function onNetwork(event) {
  if (!online) return;
  const {kind,peer}=event;
  switch (kind) {
    case 'identity':lobby.status='searching';break;
    case 'advertise':case 'listed':case 'listenError':lobby.listing=kind;break;
    case 'peer':
      if (event.request_blocked) lobby.peers.delete(peer);
      else if (event.record) lobby.peers.set(peer,{name:event.data||'Player '+peer.slice(-8),record:event.record,rtt:event.rtt,rank:event.rank??Infinity});
      break;
    case 'peer_left':lobby.peers.delete(peer);break;
    case 'searching':case 'scanned':case 'offline':
      if (!lobby.pending && performance.now()>=(lobby.statusUntil??0)) lobby.status=kind==='scanned'?'empty':kind;
      break;
    case 'linking':case 'requesting':case 'connecting':
      lobby.pending=true;lobby.status=kind;lobby.target=lobby.peers.get(peer)?.name||'Player';
      break;
    case 'invite': {
      lobby.pending=true;
      const reply=accepted=>{
        lobby.status=accepted?'connecting':'searching';
        lobbyView();
        online.link.reply(accepted);
      };
      dialog('invite',t('online'),()=>reply(false));
      const actions=element('div','','actions');
      actions.append(button(t('decline'),()=>reply(false)),button(t('accept'),()=>reply(true),'primary'));
      add(element('h3',t('invite',{name:event.name||'Player '+peer.slice(-8)})),text('timing'),actions);
      tone(460,.3,850);
      return;
    }
    case 'busy':case 'routeError':case 'replyError':case 'joinError':
    case 'rejected':case 'declined':case 'expired':case 'unavailable':case 'error':
      lobby.pending=false;
      if (kind==='error') {lobby.peers.clear();lobby.listing='';}
      if (kind==='unavailable'||kind==='busy') lobby.peers.delete(peer);
      lobby.status=kind==='declined'?'searching':kind;
      lobby.statusUntil=performance.now()+4500;
      if (popup==='invite') lobbyView();
      break;
    case 'reconnecting':
      if (game?.net) connectionDialog();
      return;
    case 'restored':
      if (popup==='reconnecting') closeModal();
      if (game?.practice) startGame({net:true,title:t('online'),rival:online.name});
      if (game?.net) {
        releaseAll();
        put('notice',t('reconnected'));
        game.noticeUntil=performance.now()+1400;
      }
      return;
    case 'host':case 'guest':
      lobby.pending=false;
      startGame({net:true,title:t('online'),rival:online.name});
      return;
    case 'disconnected':
      if (game?.net) battleResult(online.view());
      if (game?.practice) {
        put('latency',t('unranked'));
        $('latency').classList.remove('slow');
        if ($('practiceInfo')) put('practiceInfo',t('practiceNote'));
      }
      return;
    case 'lobby_ready':
      lobby.pending=false;
      lobby.status='searching';
      break;
  }
  updateLobby();
}
function backToLobby() {
  stopGame();
  lobby.pending=false;lobby.status='searching';
  lobbyView();online.lobby(profile.online);
}
