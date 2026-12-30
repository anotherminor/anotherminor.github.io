const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

function siteRoot(args) {
  const root = args[args.indexOf('--root')+1];
  if (!args.includes('--root') || !root || !path.isAbsolute(root)) throw Error('Expected --root <absolute site root>');
  return root;
}
const fold = s => s.normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');

// 본문 파일의 front matter를 읽는 공통 YAML 해석기. 머리말이 없으면 null이다.
function frontMatter(src) {
  const head = src.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
  return head ? YAML.parse(head[1],{schema:'core'}) ?? {} : null;
}

function postFiles(root) {
  const base = path.join(root,'content/posts');
  const files = [], dirs = [], media = new Map(), references = new Set(), names = new Set();
  function walk(dir) {
    for (const item of fs.readdirSync(dir,{withFileTypes:true})) {
      if (['.DS_Store','.obsidian'].includes(item.name)) continue;
      const file = path.join(dir,item.name);
      const rel = path.relative(base,file);
      if (item.isSymbolicLink()) throw Error('symlink: '+file);
      if (item.isDirectory()) { dirs.push(rel); walk(file); continue; }
      if (/^\d{4}\/\d\d-\d\d\/[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(rel)) files.push(rel);
      else if (/^\d{4}\/\d\d-\d\d\/[a-z0-9-]+\/(images|videos)\/[^/]+\.(webp|png|jpg|jpeg|mp4)$/i.test(rel)) {
        const name = fold(rel.slice(0,11)+item.name);
        if (names.has(name)) throw Error('same-day attachment collision: '+file);
        names.add(name);
        media.set(rel.normalize('NFC'),file);
      } else throw Error('invalid post path: '+file);
    }
  }
  walk(base);
  if (!files.length) throw Error('No post files matched: '+base);
  const validDirs = new Set();
  for (const rel of [...files,...media.keys()]) {
    for (let p=path.dirname(rel);p!=='.';p=path.dirname(p)) validDirs.add(p);
  }
  for (const dir of dirs) if (!validDirs.has(dir) && !/^\d{4}(?:\/\d\d-\d\d)?$/.test(dir)) throw Error('empty directory: '+dir);
  for (const rel of files) {
    const src=fs.readFileSync(path.join(base,rel),'utf8');
    const head=src.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
    if (!head) throw Error(rel+': missing YAML front matter');
    const {slug,date}=YAML.parse(head[1],{schema:'core'});
    if (typeof date!=='string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?\+09:00$/.test(date)
        || !Number.isFinite(Date.parse(date)) || new Date(Date.parse(date)+32400000).toISOString().slice(0,10)!==date.slice(0,10)
        || rel!==date.slice(0,4)+'/'+date.slice(5,10)+'/'+slug+'.md' || ['index','page'].includes(slug))
      throw Error('slug/date mismatch: content/posts/'+rel);
    const body=src.slice(head[0].length).replace(/^```[^\n]*\n[\s\S]*?^```.*$|^~~~[^\n]*\n[\s\S]*?^~~~.*$|`[^`\n]+`/gm,'');
    for (const m of body.matchAll(/(?:\]\(\s*<?|^\s*\[[^\]\n]+\]:\s*<?|\{\{<\s*video\s+(?:[^>]*?\bsrc\s*=\s*)?["']?|(?:src|poster)=["'])((?:images|videos)\/[^\s"'<>?#)]+)/gm)) {
      const ref=rel.slice(0,-3)+'/'+decodeURIComponent(m[1]).normalize('NFC');
      references.add(ref);
      if (ref.endsWith('.mp4')) references.add(ref.slice(0,-4)+'.webp');
    }
  }
  for (const ref of references) if (!media.has(ref)) throw Error('missing attachment: content/posts/'+ref);
  for (const ref of media.keys()) if (!references.has(ref)) throw Error('orphan attachment: content/posts/'+ref);
  return files.sort().map(f=>path.join(base,f));
}
module.exports={siteRoot,postFiles,frontMatter};
