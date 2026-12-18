import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const read=file=>readFileSync(file,'utf8');
const {metafile}=await build({
  entryPoints:['transport.mjs'], outfile:'../vendor/transport.mjs',
  bundle:true, format:'esm', minify:true, platform:'browser',target:'es2022',
  metafile:true, legalComments:'inline',
  banner:{js:'/*! StackBattle online transport · See NOTICE.txt for third-party licenses. */'}
});
const packages=new Map(), texts=new Map();
for (const path of Object.keys(metafile.inputs)) {
  const root=path.match(/^(.+\/)?node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
  if (!root) continue;
  const {name,version,license}=JSON.parse(read(root+'/package.json'));
  const id=name+'@'+version;
  if (packages.has(id)) continue;
  if (!['MIT','Apache-2.0 OR MIT','Apache-2.0'].includes(license)) throw Error('Check license for '+id);
  packages.set(id,id+' · '+license);
  const files=readdirSync(root).filter(s=>/^(licen[cs]e|notice|copying)(\.|$)/i.test(s));
  if (license==='MIT' && !files.length) throw Error('Missing MIT notice for '+id);
  for (const f of files) {
    const text=read(root+'/'+f).trim();
    if (!texts.has(text)) texts.set(text,[]);
    texts.get(text).push(id);
  }
}
const output=['StackBattle · browser peer transport', '',
  'Dependencies below are bundled and minified. Where a package offers',
  'Apache-2.0 OR MIT, the Apache-2.0 option is used for this distribution.',
  '', ...Array.from(packages.values()).sort(), '',read('Apache-2.0.txt')];
for (const [text,names] of texts) output.push('',names.sort().join(', '),'',text);
writeFileSync('../vendor/NOTICE.txt',output.join('\n').replace(/[ \t]+$/gm,'')+'\n');
