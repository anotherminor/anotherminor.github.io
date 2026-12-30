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
  check(dir,[0,1,2,3,6,10,11,18,27].includes(i)||['control','empty-day','size-limit','total-limit','pair'].includes(c));
});
