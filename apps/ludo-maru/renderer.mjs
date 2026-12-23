// Canvas artwork from the original Ludo Maru guest board, with the app's
// 12 different capture and victory effects. No game rules live in this layer.
import {route, layout, destinations} from './geometry.mjs';
import {playSound} from './sound.mjs';

const styles = [
	["kick", "#ff9fac", "#fff0cc", 1.00, 0.72],
	["quake", "#f19b59", "#ffe1a5", 0.77, 0.16],
	["claw", "#f6a76c", "#fff2d8", 1.10, 0.34],
	["feather", "#f5cd57", "#fff5ad", 0.75, 0.64],
	["flame", "#ff7454", "#ffe296", 1.22, 0.33],
	["bamboo", "#85cc81", "#eff8bc", 0.92, 0.23],
	["ripple", "#a5e669", "#e4ffbf", 0.90, 0.67],
	["splash", "#68cce8", "#ffc0cf", 0.83, 0.10],
	["wind", "#86e3dd", "#e5fff8", 1.12, 0.19],
	["star", "#d5a2ed", "#fff2c8", 0.91, 0.42],
	["bolt", "#77cffc", "#fff7a7", 1.10, 0.09],
	["orbit", "#b696ff", "#baf7df", 0.82, 0.50],
];
const marks = {
	"kick": [[-.92,.32],[-.08,-.14],[.73,-.78],[1,-.57],[.27,.58],[-.51,.81]],
	"quake": [[-.74,-.71],[.63,-.79],[.90,.35],[.40,.87],[-.88,.56]],
	"claw": [[-.96,.69],[-.37,-.20],[.93,-.76],[.23,-.22],[-.64,.82]],
	"feather": [[-.87,.57],[-.49,-.10],[.80,-.77],[.68,-.22],[.24,.34],[-.49,.70]],
	"flame": [[-.92,.61],[-.42,-.07],[-.13,.05],[.78,-.89],[.64,-.21],[.94,-.36],[.66,.50],[-.12,.80]],
	"bamboo": [[-.86,.62],[.57,-.82],[.81,-.65],[-.62,.79]],
	"ripple": [],
	"splash": [],
	"wind": [[-.90,.48],[-.39,-.33],[.76,-.66],[.95,-.48],[-.05,-.06],[-.57,.65]],
	"star": [[0,-1],[.23,-.24],[1,0],[.24,.23],[0,1],[-.23,.24],[-1,0],[-.24,-.23]],
	"bolt": [[.18,-1],[-.69,.07],[-.02,.06],[-.22,1],[.81,-.19],[.13,-.18]],
	"orbit": [],
};
const dances = [
	[2.30, .27, .92, false], [1.60, .22, .27, false], [2.55, .35, .53, true],
	[3.10, .26, .59, false], [2.20, .42, .36, true], [1.95, .36, .19, false],
	[2.05, .21, 1.10, false], [1.75, .48, .06, true], [2.35, .43, .04, true],
	[2.65, .48, .08, true], [2.95, .20, .15, true], [1.45, .40, .58, false],
];
function effect(icon) {
  const [motif,color,light,lunge,rise] = styles[icon];
  return {motif,color,light,lunge,rise,mark:marks[motif]};
}
function celebration(icon) {
  const [tempo,sway,rise,steps] = dances[icon];
  return {tempo,sway,rise,steps,duration:3.25,effect:effect(icon)};
}
let state, currentBoard, moveAnimation, ceremony, seenWinner = -1, displayedSeconds = 0;
let idleTimer, lastMotion;
const miniatures = new Image();
miniatures.onload = () => drawBoard();
miniatures.src = './assets/miniatures.webp';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export const colors = ['#ed907f','#efc46d','#73cbb4','#baa6ee'];
const points = [[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
const dim = (hex, factor) => '#' + hex.slice(1).match(/../g).map(x => Math.round(255+(parseInt(x,16)-255)*factor).toString(16).padStart(2,'0')).join('');
const shade = (hex, factor) => '#' + hex.slice(1).match(/../g).map(x => Math.round(parseInt(x,16)*factor).toString(16).padStart(2,'0')).join('');
const playerAreaColor = index => dim(colors[index],.55);
const idleCues = new Map();
let idleTime = 0, idleVisible = false;
// Lift, lean, foot movement, and beats in miniature atlas order.
const idleMoves = [
  [.44,.06,0,2],[0,.13,0,1],[.08,.18,.18,1],[.31,.08,.12,2],
  [0,.19,.22,1],[0,.15,0,2],[.51,.06,0,1],[.03,.17,0,3],
  [0,.09,.58,1],[.06,.12,.49,2],[0,.21,.08,2],[.27,.12,0,1]
];
function animateMove(now){
  if(!moveAnimation || state?.phase!=='game') return;
  const move=moveAnimation;
  move.elapsed=Math.max(0,(now-move.start)/1000);
  if(move.captured.length && move.elapsed>=move.duration+move.knock_duration*move.impact && !move.sounded){
    move.sounded=true;
    playSound('capture');
  }
  const duration=move.duration+(move.captured.length?move.knock_duration:0);
  if(move.elapsed>=duration){
    moveAnimation=null;
    maybeCelebrate();
  }
  drawBoard();
  if(moveAnimation) requestAnimationFrame(animateMove);
}
function maybeCelebrate(){
  const winner=state?.celebration_seat??state?.winner;
  if(!state?.celebration || winner<0 || moveAnimation || seenWinner===winner) return;
  seenWinner=winner;
  playSound('victory');
  if(reducedMotion.matches) return;
  ceremony={winner,show:state.celebration,start:performance.now(),elapsed:0};
  requestAnimationFrame(animateVictory);
}
function animateVictory(now){
  if(!ceremony || state?.phase!=='game') return;
  ceremony.elapsed=Math.max(0,(now-ceremony.start)/1000);
  if(ceremony.elapsed>=ceremony.show.duration) ceremony=null;
  drawBoard();
  if(ceremony) requestAnimationFrame(animateVictory);
}
function idleKey(token){
  return token.player*4+token.index;
}
function animateWaiting(){
  if(state?.phase!=='game' || state.paused || state.winner>=0 || moveAnimation || document.hidden) return;
  if(reducedMotion.matches){
    if(idleVisible){
      idleVisible=false;
      drawBoard();
    }
    return;
  }
  const now=performance.now()/1000;
  let visible=false;
  for(const token of state.tokens){
    const key=idleKey(token);
    if(!token.waiting){
      idleCues.delete(key);
      continue;
    }
    let cue=idleCues.get(key);
    if(!cue || now>=cue.start+cue.duration){
      const delay=cue ? 4+Math.random()*4 : .5+Math.random()*6.5;
      cue={start:now+delay,duration:.5+Math.random()*.35,direction:Math.random()<.5?-1:1};
      idleCues.set(key,cue);
    }
    visible=visible || now>=cue.start;
  }
  idleTime=now;
  const redraw=!state.ranking_pending || visible || idleVisible;
  idleVisible=visible;
  if(redraw && !ceremony) drawBoard();
}
function waitingPose(token){
  if(!idleVisible || !token.waiting || state.paused || state.winner>=0 || moveAnimation || reducedMotion.matches) return [0,0,0];
  const cue=idleCues.get(idleKey(token));
  if(!cue || idleTime<cue.start || idleTime>=cue.start+cue.duration) return [0,0,0];
  const phase=(idleTime-cue.start)/cue.duration;
  const [lift,tilt,stride,beats]=idleMoves[token.icon];
  const envelope=Math.sin(phase*Math.PI);
  const sway=Math.sin(phase*2*Math.PI*beats)*envelope*cue.direction;
  return [lift*Math.abs(Math.sin(phase*Math.PI*beats))*envelope,tilt*sway,stride*sway];
}
function drawCountdown(ctx,x,y,r,seconds){
  ctx.save();
  circle(ctx,x,y,r,'#30263a',seconds<=5?'#ffd18b':'#fff4df');
  ctx.fillStyle='white';ctx.font='bold '+Math.round(r*1.45)+'px system-ui';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(String(seconds),x,y);
  ctx.restore();
}
export function drawDie(canvas,value,angle,seconds=0){
  const context=canvas.getContext('2d');
  context.clearRect(0,0,40,40);
  context.save();
  context.translate(20,20);context.rotate(angle);
  round(context,-17,-17,34,34,8,'#f7e9ce');
  if(!value) circle(context,0,0,3,'#809286');
  for(const i of points[value]) circle(context,(i%3-1)*7,(Math.floor(i/3)-1)*7,2.2,'#0e2727');
  context.restore();
  if(seconds>0) drawCountdown(context,29,11,10,seconds);
}
function polygon(ctx,points,fill){
  ctx.beginPath();
  for(const [i,p] of points.entries()) i ? ctx.lineTo(...p) : ctx.moveTo(...p);
  ctx.closePath();ctx.fillStyle=fill;ctx.fill();
}
function star(ctx,x,y,r,fill){
  const points=Array.from({length:10},(_,i)=>{
    const angle=i*Math.PI/5-Math.PI/2, length=i%2?r*.44:r;
    return [x+Math.cos(angle)*length,y+Math.sin(angle)*length];
  });
  polygon(ctx,points,fill);
}
function circle(ctx,x,y,r,fill,stroke=''){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.6;ctx.stroke();}
}
function round(ctx,x,y,w,h,r,fill){
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
}
function ellipse(ctx,x,y,rx,ry,fill){
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
}
function figure(ctx,x,y,r,which,color,onBoard=false,stride=0,dx=0,dy=0,lift=0,tilt=0){
  ellipse(ctx,x+r*.07,y+r*.68,r*(.73-lift*.14),r*.21,`rgba(0,0,0,${.22-lift*.08})`);
  const heightOffset=r*lift;
  if(miniatures.naturalWidth){
    const width=128,height=164,legTop=125,scale=r*.0175;
    const sx=(which%4)*width,sy=Math.floor(which/4)*height;
    let tx=x-r*1.12,ty=y-r*2.02-heightOffset;
    if(tilt){
      const pivotY=y-heightOffset+r*.65;
      ctx.save();
      ctx.translate(x,pivotY);
      ctx.rotate(tilt);
      tx-=x;
      ty-=pivotY;
    }
    if(Math.abs(stride)<.00001){
      ctx.drawImage(miniatures,sx,sy,width,height,tx,ty,width*scale,height*scale);
    }else{
      ctx.drawImage(miniatures,sx,sy,width,legTop,tx,ty,width*scale,legTop*scale);
      const footWidth=width/2,footHeight=height-legTop,scaledHeight=footHeight*scale;
      for(const side of [0,1]){
        const swing=side===0?stride:-stride;
        const offsetX=dx*.24*swing*r;
        const offsetY=(dy*.24*swing-Math.max(0,swing)*.16)*r;
        ctx.save();
        ctx.translate(tx+side*footWidth*scale,ty+legTop*scale);
        ctx.transform(1,0,offsetX/scaledHeight,1+offsetY/scaledHeight,0,0);
        ctx.drawImage(miniatures,sx+side*footWidth,sy+legTop,footWidth,footHeight,
          0,0,footWidth*scale,scaledHeight);
        ctx.restore();
      }
    }
    if(tilt) ctx.restore();
  }
  if(onBoard){
    circle(ctx,x+r*.87,y+r*.39-heightOffset,r*.21,'#26352c');
    circle(ctx,x+r*.87,y+r*.39-heightOffset,r*.145,dim(color,.82));
  }
}
function smooth(start,end,value){
  const t=Math.min(1,Math.max(0,(value-start)/(end-start)));
  return t*t*(3-2*t);
}
function captureFlight(token,progress,impact,side,unit,spread){
  const t=smooth(impact,1,progress), u=1-t;
  return [
    token.x*(u*u*u+3*u*u*t)+3*u*u*t*side*3.5*unit+token.land_x*(3*u*t*t+t*t*t),
    u*u*u*token.y+3*u*u*t*(token.y+(-1.8+spread)*unit)
      +3*u*t*t*(token.land_y-(2.4+spread)*unit)+t*t*t*token.land_y
  ];
}
function captureBurst(ctx,x,y,r,progress,impact,effect,opacity=1){
  const burst=Math.min(1,Math.max(0,(progress-impact)/.42));
  const alpha=(1-burst)*opacity;
  ctx.save();
  for(const ring of [0,1]){
    ctx.globalAlpha=alpha*(ring===0 ? .37 : .18);
    ctx.lineWidth=r*(.085-ring*.021);ctx.strokeStyle=effect.color;
    ctx.beginPath();ctx.arc(x,y,r*(.49+burst*1.77+ring*.31),-.9*Math.PI+ring*.4,.82*Math.PI+ring*.4);
    ctx.stroke();
  }
  ctx.globalAlpha=alpha;
  for(let i=0;i<10;i++){
    const angle=2*Math.PI*i/10+.18, reach=r*(.55+burst*(1.45+i%3*.33));
    const px=x+Math.cos(angle)*reach, py=y+Math.sin(angle)*reach;
    const scale=r*(i%2 ? .19 : .26)*(1-burst*.48), ink=i%2 ? effect.color : effect.light;
    if(effect.mark.length){
      const tilt=angle*.55, cosine=Math.cos(tilt), sine=Math.sin(tilt);
      polygon(ctx,effect.mark.map(([u,v])=>[px+(u*cosine-v*sine)*scale,py+(u*sine+v*cosine)*scale]),ink);
    }else{
      if(effect.motif==='splash'){
        ctx.globalAlpha=alpha*.48;
        circle(ctx,px,py,scale*.8,effect.color);
        ctx.globalAlpha=alpha;
      }
      ctx.strokeStyle=ink;ctx.lineWidth=Math.max(1,r*.06);
      ctx.beginPath();ctx.arc(px,py,scale,0,Math.PI*2);ctx.stroke();
      if(effect.motif==='orbit'){
        ctx.beginPath();ctx.moveTo(px-scale*1.3,py+scale*.55);ctx.lineTo(px+scale*1.3,py-scale*.55);ctx.stroke();
      }
    }
  }
  ctx.restore();
}
function captureCenter(ctx,progress,move,mover){
  const opacity=smooth(.015,.13,progress)*(1-smooth(.49,.71,progress));
  if(!opacity) return;
  const width=428, height=428;
  const x=width/2,y=height/2,r=width*.112;
  const effect=move.effect,target=move.captured[0];
  const launch=smooth(move.impact,.61,progress), recoil=Math.sin(smooth(.08,.46,progress)*Math.PI);
  ctx.save();
  ctx.fillStyle=`rgba(12,19,17,${.82*opacity})`;ctx.fillRect(0,0,width,height);
  ctx.globalAlpha=.17*opacity;
  circle(ctx,x,y-r*.40,r*2.3,effect.color);
  ctx.globalAlpha=1;
  if(progress>=move.impact) captureBurst(ctx,x+r*.23,y-r*.25,r,progress,move.impact,effect,opacity);
  const feet=y+r*.84;
  ctx.globalAlpha=opacity*(1-launch*.35);
  figure(ctx,x+r*(1.14+launch*1.68),feet-r*(launch*.85+Math.sin(launch*Math.PI)*.42),
    r*(.86-launch*.29),target.icon,colors[state.players[target.player].color]);
  ctx.globalAlpha=opacity;
  figure(ctx,x+r*(-1.17+effect.lunge*recoil),feet,r,mover.icon,colors[state.players[mover.player].color],
    false,0,0,0,effect.rise*recoil);
  ctx.restore();
}
function drawVictory(ctx){
  const {winner,show,elapsed}=ceremony;
  const width=428, height=428, x=width/2, y=height/2, r=width*.119;
  const player=state.players[winner], team=colors[player.color];
  const opacity=smooth(0,.28,elapsed)*(1-smooth(2.72,show.duration,elapsed));
  if(!opacity) return;
  ctx.save();
  ctx.globalAlpha=.85*opacity;
  ctx.fillStyle='#0b1310';ctx.fillRect(0,0,width,height);
  ctx.globalAlpha=.20*opacity;
  circle(ctx,x,y,r*3.33,team);
  ctx.globalAlpha=.46*opacity;
  ctx.strokeStyle=dim(team,.40);ctx.lineWidth=2.0;
  ctx.beginPath();ctx.arc(x,y,r*3.35,0,2*Math.PI);ctx.stroke();
  const ink=[dim(team,.70),'#ffe8a6','#f8a6ae','#b0f0d4'];
  ctx.lineWidth=2.8;ctx.lineCap='round';
  for(let i=0;i<36;i++){
    const cx=width*(.05+(i*.173)%.90)+Math.sin(elapsed*3.1+i)*width*.031;
    const progress=(elapsed*(.35+i%4*.08)+i*.081)%1;
    const cy=height*(.03+progress*.90), angle=elapsed*4.2+i, length=width*(.007+i%3*.002);
    const dx=Math.cos(angle)*length,dy=Math.sin(angle)*length;
    ctx.globalAlpha=opacity*Math.sin(progress*Math.PI)*.88;ctx.strokeStyle=ink[i%ink.length];
    ctx.beginPath();ctx.moveTo(cx-dx,cy-dy);ctx.lineTo(cx+dx,cy+dy);ctx.stroke();
  }
  ctx.globalAlpha=1;
  for(let i=0;i<2;i++){
    const hit=elapsed-.20-i*.86;
    if(hit>=0 && hit<=.68)
      captureBurst(ctx,x+(i===0?-1.63:1.63)*r,y-1.66*r,r*.56,.19+hit*.62,.19,show.effect,opacity);
  }
  ctx.globalAlpha=opacity;
  for(let i=0;i<4;i++){
    const phase=(elapsed*show.tempo+i*.31)*2*Math.PI, step=Math.sin(phase);
    const cx=x+((i-1.5)*1.52+step*show.sway)*r,cy=y+(i===1||i===2?1.30:1.06)*r;
    figure(ctx,cx,cy,r,player.icon,team,false,show.steps?step:0,1,0,Math.abs(Math.sin(phase*.5))*show.rise);
  }
  ctx.restore();
}
const boardTrack=document.createElement('canvas');
boardTrack.width=boardTrack.height=856;
boardTrack.getContext('2d').scale(2,2);
const boardUnit=408/15;
const boardPixel=n=>10+n*boardUnit;
let paintedRoute;
function paintTrack(route){
  paintedRoute=route;
  const context=boardTrack.getContext('2d'), unit=boardUnit, px=boardPixel;
  const cell=(x,y,color='#fffaed')=>{
    context.fillStyle=shade(color,.8);context.fillRect(px(x)+.75,px(y)+.75,unit-1.5,unit-1.5);
    context.fillStyle=color;context.fillRect(px(x)+.75,px(y)+.75,unit-1.5,unit-3.5);
  };
  context.clearRect(0,0,428,428);
  round(context,7,7,414,414,6,'#9d8a94');
  round(context,8,8,412,412,5,'#30263a');
  for(let step=1;step<=5;step++){
    const lanes=[[step,7],[7,step],[14-step,7],[7,14-step]];
    for(const [color,[x,y]] of lanes.entries()) cell(x,y,playerAreaColor(color));
  }
  for(const [index,[x,y]] of route.entries()){
    const start=index%13===0, safe=index%13===8;
    const colorIndex=Math.floor(index/13);
    cell(x,y,start?playerAreaColor(colorIndex):undefined);
    if(safe){
      context.strokeStyle='#89788f';context.lineWidth=1;
      context.beginPath();context.arc(px(x+.5),px(y+.5),unit*.34,0,2*Math.PI);context.stroke();
      star(context,px(x+.5),px(y+.5),unit*.23,'#30263a');
    }
    if(start) {
      const [nextX,nextY]=route[(index+1)%52];
      context.save();context.translate(px(x+.5),px(y+.5));context.rotate(Math.atan2(nextY-y,nextX-x));
      context.lineJoin='round';
      context.beginPath();
      context.moveTo(-unit*.13,-unit*.17);
      context.lineTo(unit*.13,0);
      context.lineTo(-unit*.13,unit*.17);
      context.lineWidth=unit*.14;
      context.strokeStyle='#172720';
      context.stroke();
      context.lineWidth=unit*.08;
      context.strokeStyle=colors[colorIndex];
      context.stroke();
      context.restore();
    }
  }
  const corners=[[6,6],[9,6],[9,9],[6,9]];
  for(let i=0;i<4;i++) polygon(context,[corners[(i+3)%4],corners[i],[7.5,7.5]].map(([x,y])=>[px(x),px(y)]),shade(colors[i],.82));
  circle(context,px(7.5),px(7.5),10,'#172720','#bc9b62');
  star(context,px(7.5),px(7.5),6,'#f7e9ce');
}
function drawBoard(canvas=currentBoard){
  if(!canvas || !state) return;
  const context=canvas.getContext('2d'), unit=boardUnit, px=boardPixel;
  if(paintedRoute!==state.route) paintTrack(state.route);
  context.clearRect(0,0,428,428);
  context.drawImage(boardTrack,0,0,428,428);
  for(const [i,[x,y]] of [[0,0],[9,0],[9,9],[0,9]].entries()){
    const color=colors[i], active=state.phase==='game'&&state.winner<0&&!state.ranking_pending&&state.players[state.turn].color===i;
    const pulse=active&&!reducedMotion.matches ? .5+.5*Math.sin(performance.now()*2*Math.PI/2100) : .5;
    const left=px(x), top=px(y), right=px(x+6), bottom=px(y+6);
    context.fillStyle=dim(color,active?.50-.25*pulse:.82);
    context.fillRect(left,top,right-left,bottom-top);
    const margin=unit*.62;
    const insetX=left+margin, insetY=top+margin;
    const insetWidth=right-left-2*margin, insetHeight=bottom-top-2*margin;
    context.save();
    if(active){
      context.shadowColor=`rgba(255,255,255,${.45+.35*pulse})`;
      context.shadowBlur=unit*.38;
    }
    round(context,insetX,insetY,insetWidth,insetHeight,9,active?'white':shade(color,.82));
    context.restore();
    const rim=active?3:1;
    const fill=active?dim(color,.40-.22*pulse):playerAreaColor(i);
    round(context,insetX+rim,insetY+rim,insetWidth-2*rim,insetHeight-2*rim,8,fill);
    for(const [a,b] of [[2,2],[4,2],[2,4],[4,4]]) circle(context,px(x+a),px(y+b),unit*.49,shade(color,.83),dim(color,.31));
  }
  const move = moveAnimation;
  const isSame = (a,b)=>a.player===b.player && a.index===b.index;
  for(const token of state.tokens){
    if(move && (isSame(move,token) || move.captured.some(target=>isSame(target,token)))) continue;
    if(token.legal){
      context.fillStyle='#fff5dc';
      context.beginPath();context.ellipse(token.x,token.y+.43*token.r,token.r,.42*token.r,0,0,2*Math.PI);context.fill();
      for(const side of [-1,1]){
        const x=token.x+side*1.10*token.r,y=token.y+.43*token.r;
        context.beginPath();context.moveTo(x,y-.24*token.r);
        context.lineTo(x-side*.22*token.r,y);
        context.lineTo(x,y+.24*token.r);
        context.strokeStyle='#172720';context.lineWidth=3.8;context.stroke();
        context.strokeStyle=colors[state.players[token.player].color];context.lineWidth=2;context.stroke();
      }
    }
    const [lift,tilt,stride]=waitingPose(token);
    figure(context,token.x,token.y,token.r,token.icon,colors[state.players[token.player].color],true,stride,1,0,lift,tilt);
    if(token.legal){
      const x=token.x-.77*token.r,y=token.y+.58*token.r,r=Math.max(5.5,token.r*.49);
      circle(context,x,y,r,'#30263a');
      context.save();
      context.fillStyle='white';context.font=`bold ${Math.round(r*1.52)}px system-ui`;
      context.textAlign='center';context.textBaseline='middle';context.fillText(String(token.index+1),x,y);
      context.restore();
    }
  }
  if(move){
    const mover=state.tokens.find(token=>isSame(move,token));
    const segments=move.points.length-1;
    const progress=Math.min(segments,move.elapsed*segments/move.duration);
    const segment=Math.min(segments-1,Math.floor(progress));
    const step=progress-segment;
    const [a,b]=move.points.slice(segment,segment+2);
    const x=a[0]+(b[0]-a[0])*step, y=a[1]+(b[1]-a[1])*step;
    const phase=progress*move.cycles/segments;
    const knock=Math.max(0,Math.min(1,(move.elapsed-move.duration)/move.knock_duration));
    const side=x<214?1:-1;
    for(const [i,token] of move.captured.entries()){
      const spread=Math.min(.8,Math.max(-.8,(i-(move.captured.length-1)/2)*.18));
      const [tx,ty]=captureFlight(token,knock,move.impact,side,unit,spread);
      if(knock>move.impact && knock<.98){
        const [sx,sy]=captureFlight(token,knock-.11,move.impact,side,unit,spread);
        context.save();context.globalAlpha=Math.sin(smooth(move.impact,1,knock)*Math.PI)*.64;
        context.strokeStyle=move.effect.light;context.lineWidth=4.2;context.lineCap='round';
        context.beginPath();context.moveTo(sx,sy-token.r*.68);context.lineTo(tx,ty-token.r*.68);context.stroke();
        context.restore();
      }
      const radius=token.r+(token.land_r-token.r)*smooth(.42,1,knock);
      figure(context,tx,ty,radius,token.icon,colors[state.players[token.player].color],true);
    }
    if(mover){
      const rabbit=mover.icon===0;
      const lift=rabbit?Math.abs(Math.sin(phase*Math.PI))*.84:0;
      const stride=rabbit?0:Math.sin(phase*2*Math.PI);
      const length=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
      figure(context,x,y,mover.r,mover.icon,colors[state.players[mover.player].color],true,
        stride,(b[0]-a[0])/length,(b[1]-a[1])/length,lift);
      if(knock>0 && move.captured.length){
        if(knock>=move.impact) captureBurst(context,x,y-unit*.34,unit*.7,knock,move.impact,move.effect);
        captureCenter(context,knock,move,mover);
      }
    }
  }
  if(!move && canvas===currentBoard){
    for(const destination of state.destinations??[]){
      const x=destination.x+unit*.25,y=destination.y-unit*.25,r=unit*.21;
      context.fillStyle='#fff3ca';
      context.strokeStyle=destination.capture?'#8c2428':'#30263a';
      context.lineWidth=2;
      context.beginPath();context.arc(x,y,r,0,2*Math.PI);context.fill();context.stroke();
      if(destination.capture){
        const arm=r*.4;
        context.beginPath();context.moveTo(x-arm,y-arm);context.lineTo(x+arm,y+arm);
        context.moveTo(x-arm,y+arm);context.lineTo(x+arm,y-arm);context.stroke();
      }
    }
  }
  if(!move && displayedSeconds>0 && state.move_choices?.length){
    const badges=[];
    for(const token of state.tokens){
      if(token.player!==state.turn || !state.move_choices.includes(token.index)) continue;
      const x=token.x, y=Math.max(11,token.y-token.r*2-7);
      if(badges.some(([a,b])=>Math.hypot(a-x,b-y)<21)) continue;
      badges.push([x,y]);
      drawCountdown(context,x,y,10,displayedSeconds);
    }
  }
  if(ceremony) drawVictory(context);
}


export function dispose() {
  clearInterval(idleTimer);
  idleCues.clear();
  currentBoard = state = lastMotion = ceremony = moveAnimation = null;
  seenWinner = -1;
  idleVisible = false;
  displayedSeconds = 0;
}
export function board(canvas, table, interactive, onAction, preview = false) {
  if (currentBoard !== canvas) {
    dispose();
    currentBoard = canvas;
    canvas.width = canvas.height = 856;
    canvas.getContext('2d').scale(2, 2);
    if (!preview) idleTimer = setInterval(animateWaiting, 1000 / 24);
  }
  const {game, motion} = table;
  const active = interactive && !table.automatic;
  const winner = table.locked ? -1 : game.winner;
  state = {
    phase: preview ? 'lobby' : 'game', route, players: game.players, tokens: layout(game, active),
    winner, turn: motion?.player ?? game.turn, destinations: active && game.die ? destinations(game) : [],
    move_choices: game.die && active ? game.legal() : [], paused: false,
    celebration: winner >= 0 ? celebration(game.players[winner].icon) : null
  };
  if (motion && motion !== lastMotion) {
    lastMotion = motion;
    playSound('move');
    if (!reducedMotion.matches) {
      const running = !!moveAnimation;
      moveAnimation = {...motion, elapsed: 0, start: performance.now(), effect: effect(game.players[motion.player].icon)};
      if (!running) requestAnimationFrame(animateMove);
    } else if (motion.captured.length) playSound('capture');
  }
  if (winner < 0) { seenWinner = -1; ceremony = null; }
  maybeCelebrate();
  drawBoard();
  canvas.onclick = event => {
    if (!active || preview || moveAnimation) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * 428 / rect.width;
    const y = (event.clientY - rect.top) * 428 / rect.height;
    if (!game.die) {
      const color = game.players[game.turn].color;
      const left = boardPixel(color === 1 || color === 2 ? 9 : 0), top = boardPixel(color >= 2 ? 9 : 0);
      if (x >= left && x < left + 6 * boardUnit && y >= top && y < top + 6 * boardUnit) onAction('roll');
      return;
    }
    let nearest, distance = 22;
    for (const token of state.tokens.filter(t => t.legal)) {
      const center = Math.max(token.y - token.r * 1.55, Math.min(token.y + token.r * .45, y));
      const d = Math.hypot(token.x - x, center - y);
      if (d < distance) { nearest = token; distance = d; }
    }
    for (const dest of state.destinations) {
      const d = Math.hypot(dest.x - x, dest.y - y);
      if (d < distance) { nearest = dest; distance = d; }
    }
    if (nearest) onAction('move', nearest.index);
  };
}
export function updateCountdown(seconds) {
  if (displayedSeconds === seconds) return;
  displayedSeconds = seconds;
  drawBoard();
}
