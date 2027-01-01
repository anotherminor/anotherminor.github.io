const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');

function check(dir,valid) {
  const result = spawnSync(process.execPath,[path.join(__dirname,'validate-content.js'),'--root',dir],{encoding:'utf8'});
  assert.ifError(result.error);
  assert.equal(result.status,valid?0:1,result.stdout+result.stderr);
  if(!valid) assert.match(result.stdout+result.stderr,/^- /m);
}
test('repository',()=>check(path.resolve(__dirname,'..'),true));
const base = {title:'한글😀',date:'2025-01-01T00:00:00+09:00',draft:'false',slug:'sample',categories:'[tech]'};
const cases = [
  {},{formats:'[link]',external_url:'https://example.org/'},{updated:'""'},{updated:''},
  {updated:'invalid'}, {date:'2025-01-01'}, {date:'"2025-01-01T12:00:00+09:00"'},
  {date:'"2025-01-01T25:61:00+09:00"'},{date:'invalid'},{date:'123'},
  {title:'&word sample',slug:'*word'}, {title:'"true"'},{title:'[oops'},
  {formats:'link'},{formats:'[]'},{formats:'[video]'},{formats:'[link]'},{formats:'[link]',external_url:'ftp://example.org'},
  {external_url:'https://example.org'},{categories:'tech'},{categories:'[]'},{categories:'[x]'},
  {tags:'wrong'},{tags:'[not-registered-xyz]'},{summary:'hi',subtitle:'hi'},{summary:'[]'},{subtitle:'1'},
  {url:'/override/'},{draft:'true'},{draft:'"false"'},{slug:'page'},{slug:'Bad--slug'},
  ...Object.keys(base).flatMap(k=>[undefined,'""','{}'].map(v=>({[k]:v}))),
  'control','duplicate','bad-folder','root','empty','root-only','bad-header','sequence',
  'mov','size-limit','size-over','total-limit','total-over','orphan','missing','poster','case','unicode','sibling','invalid-day','pair','legacy','empty-day','empty-owner'
];
for(const [i,c] of cases.entries()) test(i+' '+JSON.stringify(c), t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'post-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'scripts'));
  for(const f of ['tag-map.json']) fs.copyFileSync(path.join(__dirname,f),path.join(dir,'scripts',f));
  const posts=path.join(dir,'content/posts');
  fs.mkdirSync(posts,{recursive:true});
  const fields={...base,...(typeof c==='object'?c:{})};
  const fm=Object.entries(fields).filter(([,v])=>v!==undefined).map(([k,v])=>k+': '+v).join('\n');
  const src=c==='bad-header'?'bad':'---\n'+(c==='sequence'?'[1]':fm)+'\n---\n한😀'+(c==='control'?'\x01\x7f':'');
  const day = path.join(posts,'2025/01-01');
  fs.mkdirSync(day,{recursive:true});
  const write=(file,text)=>{
    const target=path.join(day,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,text);
  };
  if(!['empty','root-only'].includes(c)) write(c==='bad-folder'?'bad/sample.md':'sample.md',src);
  if(c==='duplicate') write('other.md',src);
  if(c==='legacy') write('../../20250101-0001/index.md',src);
  if(c==='invalid-day') write('../02-30/bad.md',src.replace('2025-01-01','2025-02-30').replace('sample','bad'));
  if(c==='empty-day') fs.mkdirSync(path.join(day,'../01-02'));
  if(c==='empty-owner') fs.mkdirSync(path.join(day,'empty'));
  if(c==='orphan') write('sample/images/unlinked.webp','');
  if(c==='missing') write('sample.md',src+'![](images/missing.webp)');
  if(['pair','poster'].includes(c)){
    write('sample.md',src+'{{< video src="videos/demo.mp4" label="test" >}}');
    write('sample/videos/demo.mp4','');
    if(c==='pair')write('sample/videos/demo.webp','');
  }
  if(['case','unicode','sibling'].includes(c)){
    const a='café.webp', b=c==='unicode'?'cafe\u0301.webp':'CAFÉ.webp';
    write('sample.md',src+'![](images/'+a+')');
    write('other.md',src.replace('sample','other')+'![](images/'+b+')');
    if(c!=='sibling') write('sample/images/'+a,'');
    write('other/images/'+b,'');
  }
  if(['root','root-only'].includes(c)) fs.writeFileSync(path.join(posts,'bad.md'),src);
  if(c==='mov') fs.writeFileSync(path.join(dir,'content/v.mov'),'x');
  if(/^(size|total)-/.test(c)) {
    for(let n=0;n<(c.startsWith('size')?1:30);n++) {
      const f=path.join(dir,'content',n+'.mp4');
      fs.writeFileSync(f,'');
      fs.truncateSync(f,10000000+Number(n===0 && c.endsWith('over')));
    }
  }
  check(dir,[0,1,2,3,6,10,11,18,27,28].includes(i)||['control','empty-day','size-limit','total-limit','pair'].includes(c));
});

function site(t, date, extra, body='') {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'post-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'scripts'));
  fs.writeFileSync(path.join(dir,'scripts/tag-map.json'),JSON.stringify({'영화':'film','음악':'music'}));
  const day=path.join(dir,'content/posts',date.slice(0,4),date.slice(5,10));
  fs.mkdirSync(day,{recursive:true});
  fs.writeFileSync(path.join(day,'sample.md'),`---\ntitle: t\ndate: ${date}\ndraft: false\nslug: sample\ncategories: [tech]\n${extra}\n---\n${body}`);
  return dir;
}
const past='2025-01-01T00:00:00+09:00', future='2999-01-01T00:00:00+09:00';
for (const [name,date,extra,valid] of [
  ['future date',future,'',false],
  ['future publishDate',past,`publishDate: ${future}`,false],
  ['past publishDate',past,`publishDate: ${past}`,true],
  ['past expiryDate',past,`expiryDate: ${past}`,false],
  ['past unpublishDate',past,`unpublishdate: ${past}`,false],
  ['mixed case ExpiryDate',past,`ExpiryDate: ${past}`,false],
  ['future expiryDate',past,`expiryDate: ${future}`,true],
  ['empty expiryDate',past,'expiryDate:',true],
  ['expiryDate without offset',past,'expiryDate: 2999-01-01',false],
]) test(name, t=>check(site(t,date,extra),valid));

const names=(aliases,extra)=>JSON.stringify({exclude:['music'],aliases,...extra});
for (const [name,source,valid] of [
  ['valid',names({film:['Movie','무비+']}),true],
  ['broken JSON','{',false],
  ['extra field',names({},{posts:{sample:['x']}}),false],
  ['renamed tag',names({nope:['Movie']}),true],
  ['same as a tag name',names({film:['음 악']}),false],
  ['used twice',names({film:['Movie'],music:['MOVIE']}),false],
  ['account',names({film:['@movie']}),false],
  ['one letter',names({film:['M']}),false],
  ['not a string',names({film:[{name:'Movie'}]}),false],
]) test('search names: '+name, t=>{
  const dir=site(t,past,'');
  fs.mkdirSync(path.join(dir,'data'));
  fs.writeFileSync(path.join(dir,'data/search_names.json'),source);
  check(dir,valid);
});

for (const [name,tags] of [
  ['inline','tags: [film, music]'],
  ['indented block','tags:\n  - film\n  - music'],
  ['unindented block','tags:\n- film\n- music'],
  ['comments and quotes','tags:\n# note\n- "film" # note\n- \'music\''],
]) test('tag pages: '+name, t=>{
  const dir=site(t,past,tags);
  const result=spawnSync(process.execPath,[path.join(__dirname,'generate-tag-pages.js'),'--root',dir],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,'');
  assert.deepEqual(fs.readdirSync(path.join(dir,'content/tags')).sort(),['film','music']);
});
