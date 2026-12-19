import {shapes,W,H} from './game.mjs?v=20261219-2';

// Top, lit face, shadow face and bevel colors.
const palette=[
  null,
  ['#acfcff','#3edcff','#157cdf','#c7ffff'],
  ['#fff7aa','#ffc633','#ec7c12','#fffbd3'],
  ['#e3b6ff','#b477ff','#7036da','#f5deff'],
  ['#a7caff','#4c8dff','#2945c5','#c5e3ff'],
  ['#ffcf98','#ff944b','#e75025','#ffe7cf'],
  ['#efffab','#bcfa56','#58b92d','#f5ffc5'],
  ['#ffbacd','#ff5979','#d12653','#ffe5e8'],
  ['#ffffd3','#ffed82','#e8942c','#fff'],
  ['#aebad3','#7382a6','#414d6e','#cbd5ee']
];
function polygon(ctx,pts,fill,stroke,width=1.2) {
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  for (let i=1;i<pts.length;i++) ctx.lineTo(...pts[i]);
  ctx.closePath();
  ctx.fillStyle=fill;
  ctx.fill();
  if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
function gradient(ctx,x1,y1,x2,y2,a,b) {
  const g=ctx.createLinearGradient(x1,y1,x2,y2);
  g.addColorStop(0,a);
  g.addColorStop(1,b);
  return g;
}
function cube(ctx,id,x,y,r=21) {
  const h=r*.47, z=r*1.07;
  const [top,front,side,edge]=palette[id];
  ctx.save();
  ctx.translate(x,y);
  ctx.lineJoin='round';
  polygon(ctx,[[-r,0],[0,-h],[r,0],[r,z],[0,z+h],[-r,z]],side,'#0b1229',4.7);
  polygon(ctx,[[0,h],[r,0],[r,z],[0,h+z]],gradient(ctx,0,0,r,z,front,side));
  polygon(ctx,[[-r,0],[0,h],[0,h+z],[-r,z]],gradient(ctx,0,0,0,z+h,top,front));
  polygon(ctx,[[0,-h],[-r,0],[0,h],[r,0]],gradient(ctx,-r,0,r,h,top,front),edge,1.45);
  polygon(ctx,[[-r,z-4],[0,h+z-4],[r,z-4],[r,z],[0,h+z],[-r,z]],'#10214325');
  ctx.strokeStyle='#ffffff7a';ctx.lineWidth=1.3;
  ctx.beginPath();ctx.moveTo(0,h);ctx.lineTo(0,h+z-2);ctx.moveTo(-r+1,1);ctx.lineTo(-r+1,z-2);ctx.stroke();
  ctx.restore();
}
function star(ctx,x,y,size,color) {
  ctx.save();
  ctx.translate(x,y);ctx.scale(size,size);
  polygon(ctx,[[0,-1],[.21,-.2],[.82,0],[.21,.2],[0,1],[-.21,.2],[-.82,0],[-.21,-.2]],color);
  ctx.restore();
}
export function hero(canvas) {
  const ctx=canvas.getContext('2d');
  ctx.setTransform(2,0,0,2,0,0);
  const art=document.createElement('canvas');
  art.width=canvas.width;art.height=canvas.height;
  const c=art.getContext('2d');
  c.scale(2,2);
  const glow=c.createRadialGradient(282,216,8,282,216,211);
  glow.addColorStop(0,'#4146d789');glow.addColorStop(.7,'#1b59b049');glow.addColorStop(1,'#12265900');
  c.fillStyle=glow;c.fillRect(0,0,550,420);
  function ring(rx,ry,color,width) {
    c.beginPath();c.ellipse(277,305,rx,ry,0,0,2*Math.PI);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  ring(249,82,'#5762cd47',1);
  c.setLineDash([4,8]);ring(231,76,'#839afa60',1.25);c.setLineDash([]);
  c.shadowColor='#6176ff';c.shadowBlur=23;
  ring(209,70,'#6365ffaf',2.7);
  c.shadowBlur=0;
  c.fillStyle='#121e46';c.fill();
  ring(198,65,'#53dafe93',1);
  c.save();
  c.clip();
  for (let x=-14;x<15;x++) {
    for (const sign of [-1,1]) {
      c.beginPath();c.moveTo(296+x*46,163);c.lineTo(296+x*46+sign*640,463);
      c.strokeStyle='#708ded28';c.lineWidth=1;c.stroke();
    }
  }
  c.restore();
  const layers=[
    [[3,3,1,1,1,1],[7,3,2,2,4,4],[7,7,6,6,6,4]],
    [[3,3,0,0,2,2],[7,3,0,0,2,2],[7,0,0,6,0,4]],
    [[0,0,0,0,2,2],[0,0,0,0,2,2],[0,0,0,0,0,0]]
  ];
  const project=(x,y,z)=>[217+(x-y)*42,233+(x+y)*19.74-z*46];
  // A slightly tilted, free-standing pile on the orbital grid.
  const blocks=[];
  layers.forEach((plane,z)=>plane.forEach((row,y)=>row.forEach((id,x)=>{
    if (id) blocks.push({x,y,z,id});
  })));
  blocks.sort((a,b)=>a.z-b.z||a.x+a.y-b.x-b.y);
  c.save();c.translate(26,-17);c.scale(.9,.9);
  for (const {x,y,z,id} of blocks) cube(c,id,...project(x,y,z),41.6);
  c.restore();
  for (const [x,y,color] of [[91,239,'#6bd4fb'],[392,68,'#b790fc'],[463,222,'#77bbff'],[131,95,'#c4edff'],[45,305,'#9e82ed'],[323,38,'#eafe9e']]) {
    c.fillStyle=color;c.fillRect(x,y,4,4);
  }
  let last=-100;
  return (time=0)=>{
    if (time-last<33 && time>0) return;
    last=time;
    const t=time/1000;
    ctx.clearRect(0,0,550,420);
    ctx.drawImage(art,0,0,550,420);
    const bob=Math.sin(t*1.65)*7;
    ctx.save();
    ctx.translate(50,6+bob);ctx.scale(.87,.87);
    for (const x of [1,2,3]) {
      const [px,py]=project(x,1,4);
      ctx.strokeStyle='#c3ff653f';
      ctx.setLineDash([5,6]);
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px,py+139);ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const x of [1,2,3]) cube(ctx,6,...project(x,1,5),41.6);
    cube(ctx,6,...project(2,1,4),41.6);
    ctx.restore();
    for (const [x,y,size,col] of [[81,158,11,'#75dcff'],[416,124,10,'#cbff85'],[498,272,7,'#cec7ff'],[139,56,6,'#e0efff'],[111,373,6,'#c7a4ff']]) {
      star(ctx,x,y,size*(1+Math.sin(t*2.2+x)*.22),col);
    }
    cube(ctx,1,95,204-bob*.6,14);
    cube(ctx,3,447,165+bob*.5,17);
    cube(ctx,2,488,207-bob*.65,8);
  };
}

function tile(ctx,x,y,s,id,ghost=false) {
  const [top,body,side]=palette[id];
  const gap=Math.max(1,s*.034),w=s-gap*2;
  x+=gap;y+=gap;
  ctx.beginPath();ctx.roundRect(x,y,w,w,w*.13);
  if (ghost) {
    ctx.fillStyle=body+'1b';ctx.fill();
    ctx.lineWidth=Math.max(1.5,s*.044);ctx.strokeStyle=body+'8f';ctx.stroke();
    return;
  }
  ctx.fillStyle=side;ctx.fill();
  ctx.beginPath();ctx.roundRect(x,y,w,w*.89,w*.12);
  ctx.fillStyle=gradient(ctx,x,y,x+w*.1,y+w*.82,top,body);ctx.fill();
  ctx.lineWidth=Math.max(1,s*.016);ctx.strokeStyle='#ffffff72';ctx.stroke();
  ctx.fillStyle='#ffffff61';ctx.beginPath();ctx.roundRect(x+w*.11,y+w*.08,w*.48,w*.056,w*.024);ctx.fill();
  if (id===8) {
    polygon(ctx,[[x+w*.50,y+w*.14],[x+w*.83,y+w*.45],[x+w*.50,y+w*.78],[x+w*.17,y+w*.45]],'#7e5015');
    star(ctx,x+w*.5,y+w*.455,w*.235,'#fff7bb');
  } else if (id===9) {
    ctx.fillStyle='#344365';ctx.fillRect(x+w*.35,y+w*.30,w*.3,w*.3);
  }
}
function gridBackground(size) {
  const canvas=document.createElement('canvas');
  canvas.width=W*size;canvas.height=H*size;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#080d1e';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
    ctx.fillStyle=y<2?'#16172b':'#10192e';
    ctx.fillRect(x*size+1,y*size+1,size-2,size-2);
    ctx.fillStyle='#9dcaff15';ctx.fillRect(x*size-1.5,y*size-1.5,3,3);
  }
  return canvas;
}
export function boardRenderer(canvas) {
  const ctx=canvas.getContext('2d');
  const s=canvas.width/W, background=gridBackground(s);
  // A held direction changes the active piece and its shadow many times
  // without changing any of the settled tiles underneath.
  const stack=document.createElement('canvas');
  stack.width=canvas.width;stack.height=canvas.height;
  const layer=stack.getContext('2d');
  let cached='',previous='';
  return view=>{
    const e=view.clear;
    const blocks=JSON.stringify(view.board);
    const key=blocks+JSON.stringify([view.piece,view.ghost,view.tile,e?.id,e?.progress]);
    if (key===previous) return;
    previous=key;
    if (!e && blocks!==cached) {
      layer.drawImage(background,0,0);
      for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
        const id=view.board[y][x];
        if (id) tile(layer,x*s,y*s,s,id);
      }
      cached=blocks;
    }
    ctx.drawImage(e?background:stack,0,0);
    if (e) drawClear(e);
    if (view.tile) {
      for (const [x,y] of view.ghost) tile(ctx,x*s,y*s,s,view.tile,true);
      for (const [x,y] of view.piece) tile(ctx,x*s,y*s,s,view.tile);
    }
  };
  function drawClear(e) {
    const time=e.progress*(e.fall ? .784:.464);
    const progress=Math.max(0,(time-(e.fall ? .32:0))/.464);
    const grid=e.board;
    for (let y=0;y<H;y++) {
      for (let x=0;x<W;x++) {
        const id=grid[y][x];
        if (!id) continue;
        const falling=e.fall?.includes(y*W+x);
        let yPos=y;
        if (e.fall && time<.32) {
          if (falling) yPos-=1-Math.max(0,(time-.14)/.18)**2;
          yPos+=Math.max(0,1-time/.14);
        }
        if (e.rows.includes(y)) {
          const sweep=Math.max(0,progress*1.85-Math.abs(x-4.5)*.12);
          if (sweep>0) {
            if (sweep<.34) {
              ctx.fillStyle='#fff';ctx.fillRect(x*s,yPos*s,s,s);
            } else {
              ctx.globalAlpha=Math.max(0,1-(sweep-.34)*1.4);
              ctx.fillStyle=palette[id][0];
              for (let i=0;i<4;i++) {
                ctx.fillRect(s*(x+.5+Math.cos(i*3+x)*sweep),s*(y+.45-Math.sin(i*3+x)*sweep),s*.15,s*.15);
              }
              ctx.globalAlpha=1;
            }
            continue;
          }
        } else if (progress>.65) {
          yPos+=e.rows.filter(r=>r>y).length*((progress-.65)/.35)**2;
        }
        tile(ctx,x*s,yPos*s,s,id);
      }
    }
  }
}
export function nextRenderer(canvas) {
  const ctx=canvas.getContext('2d');
  let previous;
  return pieces=>{
    const key=pieces.join(',');
    if (previous===key) return;
    previous=key;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    pieces.forEach((id,i)=>{
      const blocks=shapes[id],s=i?33:44;
      const xs=blocks.map(([x])=>x),ys=blocks.map(([,y])=>y);
      const cx=(Math.min(...xs)+Math.max(...xs)+1)*.5;
      const cy=(Math.min(...ys)+Math.max(...ys)+1)*.5;
      ctx.globalAlpha=i ? .78:1;
      for (const [x,y] of blocks) tile(ctx,(i?286:96)+s*(x-cx),74+s*(y-cy),s,id+1);
      ctx.globalAlpha=1;
    });
  };
}
