const $ = id => document.getElementById(id)
const icon = path => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
const heart = icon('M12 21 3.7 13C-2 6 6 0 12 6.5 18 0 26 6 20.3 13Z')
const tools = {
  compress: {category: 'compression', color: '7541ef', path: 'M3 9h6V3M3 3l6 6m12 6h-6v6m6 0-6-6M3 15h6v6m-6 0 6-6M21 9h-6V3m6 0-6 6', keywords: 'jpg webp shrink 용량 줄이기'},
  resize: {category: 'editing', color: '2778ec', path: 'M14 3h7v7m0-7-9 9M9 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4', keywords: '리사이즈 해상도 dimensions resolution scale'},
  crop: {category: 'editing', color: 'f07920', path: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14', keywords: '크롭 비율 trim aspect ratio'},
  convert: {category: 'conversion', color: '009e81', path: 'M3 10a9 9 0 0 1 15-5l3 3m0-6v6h-6m6 6a9 9 0 0 1-15 5l-3-3m0 6v-6h6', keywords: '확장자 형식 jpeg format'},
  rotate: {category: 'editing', color: 'e14b87', path: 'M3 10a9 9 0 1 1 2 9M3 4v6h6M10 10h6v6h-6z', keywords: '좌우 상하 horizontal vertical'},
  mark: {category: 'editing', color: '5957e9', path: 'M4 7V4h16v3M12 4v16m-4 0h8', keywords: '텍스트 글씨 text'},
  filter: {category: 'editing', color: 'd99100', path: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1', keywords: '필터 흑백 colour'},
  mono: {category: 'conversion', color: '168fae', path: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 3v18m3-16v14m3-12v10', keywords: '그레이스케일 greyscale monochrome black & white'}
}
const language = $('language')
const dialog = $('editor'), box = $('content')
let t, category = 'all', favorites = false, likes = new Set()
try {
  const saved = localStorage.getItem('pictoolLanguage')
  if (Object.hasOwn(locales, saved)) language.value = saved
} catch {}
try { likes = new Set(JSON.parse(localStorage.pictoolLikes || '[]')) } catch {}

function translate(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t[el.dataset.i18n]
  }
  const preview = $('preview')
  if (preview) preview.alt = t[preview.dataset.alt]
}

function label(key) {
  return `<span data-i18n="${key}">${t[key]}</span>`
}

function setLabel(el, key) {
  el.dataset.i18n = key
  el.textContent = t[key]
}

function notice(...keys) {
  $('notice').innerHTML = keys.filter(Boolean).map(label).join(' ')
}

function applyLanguage() {
  const code = language.value === 'auto' ? browserLanguage() : language.value
  t = locales[code]
  document.documentElement.lang = code
  document.title = t.title
  document.querySelector('meta[name="description"]').content = t.description
  $('languageCode').textContent = code.toUpperCase()
  language.setAttribute('aria-label', t.language)
  language.title = t.language
  $('query').placeholder = t.placeholder
  $('query').setAttribute('aria-label', t.search)
  dialog.querySelector('.close').setAttribute('aria-label', t.close)
  translate(document)
  renderLearning(code)
  list()
}

language.onchange = () => {
  try {
    if (language.value === 'auto') localStorage.removeItem('pictoolLanguage')
    else localStorage.setItem('pictoolLanguage', language.value)
  } catch {}
  applyLanguage()
}
window.addEventListener('languagechange', () => {
  if (language.value === 'auto') applyLanguage()
})

const normalize = text => text.toLowerCase().replace(/\s+/g, '')
// Both names remain searchable when switching the UI language.
const searchIndex = Object.fromEntries(Object.entries(tools).map(([id, tool]) => {
  const terms = [id, tool.keywords]
  for (const copy of Object.values(locales)) {
    terms.push(copy[id], copy[id + 'Desc'], copy[tool.category])
  }
  return [id, terms.map(normalize)]
}))

function list() {
  $('saved').innerHTML = heart + (favorites ? t.showAll : t.favorites)
  $('saved').classList.toggle('liked', favorites)
  $('tabs').innerHTML = ['all', 'compression', 'editing', 'conversion'].map(key =>
    `<button data-category="${key}" class="${category === key ? 'active' : ''}" aria-pressed="${category === key}">${t[key]}</button>`
  ).join('')
  const query = normalize($('query').value)
  const items = Object.entries(tools).filter(([id, tool]) =>
    (!favorites || likes.has(id)) &&
    (category === 'all' || category === tool.category) &&
    searchIndex[id].some(term => term.includes(query))
  )
  $('count').textContent = items.length
  $('grid').innerHTML = items.map(([id, {color, path}]) =>
    `<div class="card">
      <a href="#${id}"><span style="color:#${color};background:#${color}18">${icon(path)}</span><strong>${t[id]}</strong><p>${t[id+'Desc']}</p></a>
      <button class="heart ${likes.has(id) ? 'liked' : ''}" aria-label="${t.favorite(t[id])}" aria-pressed="${likes.has(id)}" data-id="${id}">${heart}</button>
    </div>`
  ).join('') || `<div class="empty">${t.empty} <button class="btn" id="all">${t.showAll}</button></div>`
}
$('grid').onclick=e=>{
 const id=e.target.closest('button')?.dataset.id
 if(id){
  if(likes.has(id)) likes.delete(id)
  else likes.add(id)
  try{localStorage.pictoolLikes=JSON.stringify([...likes])}catch{}
  list()
 }else if(e.target.id==='all') reset(false)
}
function reset(saved){
 favorites=saved; category='all'; $('query').value=''; list()
}
$('saved').onclick=()=>{reset(!favorites);$('tools').scrollIntoView()}
$('tabs').onclick=e=>{if(e.target.tagName==='BUTTON'){category=e.target.dataset.category;list()}}
$('query').oninput=list
document.onkeydown=e=>{
 if(e.key==='/'&&!dialog.open&&!e.target.matches('input,textarea,select')){
  e.preventDefault()
  $('query').focus()
 }
}
applyLanguage()

let tool, source, result, revision=0, timer
const url=blob=>URL.createObjectURL(blob)
function clear(){
 revision++; clearTimeout(timer)
 if(source) URL.revokeObjectURL(source.img.src)
 if(result) URL.revokeObjectURL(result.href)
 source=result=null
 box.replaceChildren()
}
function openTool(){
 const id=location.hash.slice(1)
 if(!Object.hasOwn(tools,id)){if(dialog.open)dialog.close();return}
 clear(); tool=id
 setLabel($('title'),id)
 box.innerHTML=`<div class="drop"><button class="btn primary" id="choose" data-i18n="choose"></button>
 <input hidden type="file" accept="image/png,image/jpeg,image/webp" id="file">
 <p>${label('drop')}<br>${label('limits')}</p>
 <button class="btn" id="demo" data-i18n="${tool === 'convert' ? 'stickerDemo' : 'demo'}"></button></div><p id="notice" role="alert"></p><p data-i18n="privacy"></p>`
 translate(box)
 dialog.showModal()
 $('choose').onclick=()=>$('file').click()
 $('file').onchange=e=>load(e.target.files[0])
 const drop=box.querySelector('.drop')
 drop.ondragover=e=>e.preventDefault()
 drop.ondrop=e=>{e.preventDefault();load(e.dataTransfer.files[0])}
 $('demo').onclick=async()=>{
  const token=revision
  try{
   const response=await fetch(tool==='convert' ? './pictool/lessons.svg' : './pictool/landscape.svg')
   if(!response.ok)throw Error()
   const file=await response.blob()
   if(token===revision)load(file,true)
  }catch{if(token===revision)notice('demoError')}
 }
}
window.onhashchange=openTool
dialog.querySelector('.close').onclick=()=>dialog.close()
dialog.onclose=()=>{
 clear()
 if(Object.hasOwn(tools,location.hash.slice(1)))history.replaceState(null,'',location.pathname+location.search)
}
openTool()
async function load(file,demo=false){
 if(!file)return
 const token=++revision
 const img=new Image()
 try{
  if(!demo&&!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>25000000)throw Error()
  img.src=url(file)
  await img.decode()
  if(img.width*img.height>24000000||Math.max(img.width,img.height)>16384||token!==revision)throw Error()
  if(demo){
   const canvas=document.createElement('canvas')
   canvas.width=img.width;canvas.height=img.height
   canvas.getContext('2d').drawImage(img,0,0)
   const sample=await new Promise(resolve=>canvas.toBlob(resolve))
   URL.revokeObjectURL(img.src)
   if(token===revision)load(sample)
   return
  }
  clear()
  source={img,file}
  edit()
 }catch(err){console.error(err)
  URL.revokeObjectURL(img.src)
  if(token===revision)notice('fileError')
 }
}
// Option values are stable across languages, including for chained edits.
function field(id, values) {
  const options = values.map(value => Object.hasOwn(t, value)
    ? `<option value="${value}" data-i18n="${value}">${t[value]}</option>`
    : `<option value="${value}">${value}</option>`
  )
  return `<label>${label(id)}<select id="${id}">${options.join('')}</select></label>`
}
const range = (id, value, max = 100) =>
  `<label>${label(id)} <output>${value}</output>%<input type="range" id="${id}" value="${value}" max="${max}"></label>`
const size = n => n >= 1000000 ? (n/1000000).toFixed(2)+' MB' : (n/1000).toFixed(1)+' KB'

function edit() {
 const {width:w,height:h}=source.img
 const quality = range('quality', 80)
 const controls = {
   compress: field('format', ['JPG', 'WebP']) + quality,
   convert: field('format', ['PNG', 'JPG', 'WebP']) + quality,
   resize: `<label>${label('width')}<input id="width" type="number" value="${w}" min="1" max="16384"></label>
     <label>${label('height')}<input id="height" type="number" min="1" max="16384" value="${h}"></label>
     <label class="lock"><input type="checkbox" checked id="lock"> ${label('lock')}</label>`,
   crop: field('ratio', ['1:1', '4:3', '3:4', '16:9', '9:16']) + range('x', 50) + range('y', 50),
   rotate: field('angle', ['90°', '180°', '270°', '0°']) + field('flip', ['none', 'horizontal', 'vertical']),
   mark: `<label>${label('text')}<input id="text" value="© PicTool" maxlength="60"></label>`
     + field('position', ['bottomRight', 'bottomLeft', 'center', 'topRight', 'topLeft']) + range('opacity', 60),
   filter: range('light', 100, 200) + range('contrast', 100, 200) + range('saturation', 100, 200),
   mono: range('gray', 100)
 }
 box.innerHTML = `<div class="row" id="settings">${controls[tool]}</div>
   <div class="preview-frame"><img id="preview" data-alt="preview" alt="${t.preview}"></div>
   ${tool === 'convert' ? '<button id="backdrop" aria-controls="preview"></button>' : ''}
   <p id="stats" aria-live="polite"></p><p id="notice" role="alert"></p>
   <div class="row actions">
     <button id="compare" class="btn" data-i18n="showOriginal">${t.showOriginal}</button>
     <button id="again" class="btn" data-i18n="again">${t.again}</button>
     <a id="download" class="btn primary" data-i18n="download" download>${t.download}</a>
   </div>
   <div class="row">${field('next', Object.keys(tools).filter(id => id !== tool))}
     <button class="btn" id="apply" data-i18n="apply">${t.apply}</button>
   </div>`
 $('again').onclick=openTool
 if (tool === 'convert') {
  const backdrop = $('backdrop')
  setLabel(backdrop, 'darkPreview')
  backdrop.onclick = () => {
   const dark = $('preview').classList.toggle('on-dark')
   setLabel(backdrop, dark ? 'gridPreview' : 'darkPreview')
  }
 }
 $('compare').onclick=()=>{
  const original=$('preview').src!==source.img.src
  $('preview').src=original?source.img.src:result.href
  $('preview').dataset.alt = original ? 'original' : 'preview'
  $('preview').alt = t[$('preview').dataset.alt]
  setLabel($('compare'), original ? 'showResult' : 'showOriginal')
 }
 $('apply').onclick=()=>{
  tool=$('next').value
  history.replaceState(null,'','#'+tool)
  setLabel($('title'),tool)
  load(result.blob)
 }
 $('settings').oninput=e=>{
  const input=e.target
  if(input.type==='range')input.previousElementSibling.value=input.value
  if(input.type==='number'&&$('lock').checked){
   if(input.id==='width')$('height').value=Math.max(1,Math.round(input.value*h/w))
   else $('width').value=Math.max(1,Math.round(input.value*w/h))
  }
  if(input.id==='lock'&&input.checked)$('height').value=Math.max(1,Math.round($('width').value*h/w))
  schedule()
 }
 schedule()
}
function schedule(){
 const token=++revision
 clearTimeout(timer)
 $('apply').disabled=$('compare').disabled=true
 $('download').hidden=true
 $('notice').textContent=''
 $('stats').innerHTML=label('processing')
 if($('quality'))$('quality').parentElement.hidden=$('format').value==='PNG'
 timer=setTimeout(()=>render(token),90)
}
function render(token){
 const {img,file}=source
 const num=id=>Number($(id).value)
 let w=img.width,h=img.height,sx=0,sy=0,sw=w,sh=h
 const canvas=document.createElement('canvas')
 const format=$('format')?.value||'PNG'
 const type='image/'+(format==='JPG'?'jpeg':format.toLowerCase())
 const angle=tool==='rotate'?parseInt($('angle').value):0
 function fail(key){
  notice(key)
  $('stats').textContent=''
  $('preview').removeAttribute('src')
 }
 if(tool==='resize'){
  w=num('width');h=num('height')
  if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<1||Math.max(w,h)>16384||w*h>24000000)return fail('sizeError')
 }
 if(tool==='crop'){
  const [a,b]=$('ratio').value.split(':').map(Number)
  sw=Math.max(1,Math.round(Math.min(w,h*a/b)))
  sh=Math.max(1,Math.round(Math.min(h,w*b/a)))
  $('x').disabled=w===sw
  $('y').disabled=h===sh
  sx=Math.round((w-sw)*num('x')/100)
  sy=Math.round((h-sh)*num('y')/100)
  w=sw;h=sh
 }
 if(angle%180)[w,h]=[h,w]
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d')
 if(!ctx)return fail('canvasError')
 ctx.imageSmoothingQuality='high'
 if(format==='JPG'){ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h)}
 if(tool==='rotate'){
  ctx.translate(w/2,h/2)
  ctx.scale($('flip').value==='horizontal'?-1:1,$('flip').value==='vertical'?-1:1)
  ctx.rotate(angle*Math.PI/180)
  ctx.drawImage(img,-sw/2,-sh/2)
 }else{
  ctx.drawImage(img,sx,sy,sw,sh,0,0,w,h)
 }
 if(tool==='filter'||tool==='mono'){
  const light=tool==='filter'?num('light')/100:1
  const contrast=tool==='filter'?num('contrast')/100:1
  const sat=tool==='filter'?num('saturation')/100:1-num('gray')/100
  const pixels=ctx.getImageData(0,0,w,h), p=pixels.data
  for(let i=0;i<p.length;i+=4){
   const avg=.2126*p[i]+.7152*p[i+1]+.0722*p[i+2]
   for(let k=i;k<i+3;k++)p[k]=((avg+(p[k]-avg)*sat)*light-128)*contrast+128
  }
  ctx.putImageData(pixels,0,0)
 }
 if(tool==='mark'){
  const position=$('position').value
  const pad=Math.min(w,h)*.05
  ctx.font='bold '+pad+'px sans-serif'
  ctx.globalAlpha=num('opacity')/100
  ctx.fillStyle='white'
  ctx.shadowColor='#111';ctx.shadowBlur=pad/6
  ctx.textBaseline='middle'
  ctx.textAlign=position.endsWith('Right')?'right':position.endsWith('Left')?'left':'center'
  ctx.fillText($('text').value,ctx.textAlign==='center'?w/2:ctx.textAlign==='left'?pad:w-pad,position==='center'?h/2:position.startsWith('top')?pad:h-pad,w-2*pad)
 }
 canvas.toBlob(blob=>{
  if(token!==revision)return
  if(!blob||blob.type!==type)return fail('saveError')
  if(result)URL.revokeObjectURL(result.href)
  result={blob,href:url(blob)}
  setLabel($('compare'), 'showOriginal')
  $('preview').dataset.alt = 'preview'
  $('preview').alt = t.preview
  $('compare').disabled=$('apply').disabled=false
  $('download').hidden=false
  $('preview').src=$('download').href=result.href
  $('download').download='pictool-'+tool+'.'+format.toLowerCase()
  $('stats').innerHTML=`${label('original')} ${img.width}×${img.height} · ${size(file.size)} → ${format} ${w}×${h} · ${size(blob.size)}`
  notice(format==='JPG' && 'jpgNote', tool==='compress' && blob.size>=file.size && 'compressionNote')
 },type,$('quality')?num('quality')/100:undefined)
}
