// Regression candidate for the date and slug layout. Always pass the site root.
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

function datetime(value) {
  if (value instanceof Date) return Number.isFinite(value.valueOf());
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    !/T(?:2[5-9]|[3-9]\d):|:[6-9]\d:/.test(value);
}

// Hugo가 게시에서 빼는 날짜를 막는다. 머리말 이름은 대소문자를 가리지 않고 Hugo의 다른 이름도 받는다.
function unpublished(fm, now) {
  const errors = [];
  for (const [key, value] of Object.entries(fm)) {
    const name = key.toLowerCase();
    const expiry = ['expirydate', 'unpublishdate'].includes(name);
    if (!expiry && !['date', 'publishdate', 'pubdate', 'published'].includes(name)) continue;
    if (value == null || value === '') continue;
    if (name !== 'date' && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
      errors.push('`' + key + '` must be a datetime with a timezone offset');
      continue;
    }
    const time = Date.parse(value);
    if (!Number.isFinite(time)) errors.push('`' + key + '` must be a valid datetime');
    else if (!expiry && time > now) errors.push('`' + key + '` is in the future; Hugo would not publish this post');
    else if (expiry && time <= now) errors.push('`' + key + '` has passed; Hugo would not publish this post');
  }
  return errors;
}

// 검색용 별칭은 누구나 볼 수 있으므로 태그 주소와 이름 말고는 받지 않는다.
function searchNames(tagMap, source) {
  let data;
  try { data = JSON.parse(source); } catch (e) { return { errors: ['JSON parse error: ' + e.message], gone: [] }; }
  if (Object.keys(data ?? {}).sort().join() !== 'aliases,exclude' || !Array.isArray(data.exclude) || data.aliases?.constructor !== Object)
    return { errors: ['only `exclude` (array) and `aliases` (object) are allowed'], gone: [] };
  const key = name => name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}+]/gu, '');
  const errors = [], gone = [], owners = new Map(Object.entries(JSON.parse(tagMap)).map(([name, slug]) => [key(name), slug]));
  const known = new Set(owners.values());
  for (const slug of [...data.exclude, ...Object.keys(data.aliases)])
    if (!known.has(slug)) gone.push('unknown tag ' + JSON.stringify(slug) + ' is ignored; its slug may have changed');
  for (const [slug, names] of Object.entries(data.aliases)) {
    if (!Array.isArray(names) || !names.length) { errors.push(slug + ' must be a non-empty array'); continue; }
    for (const name of names) {
      if (typeof name !== 'string' || name !== name.trim() || name.length > 60 || key(name).length < 2 || /[@#\/\\<>{}"\n]/.test(name))
        errors.push(slug + ' has an invalid name ' + JSON.stringify(name));
      else if (owners.has(key(name))) errors.push(slug + ': ' + JSON.stringify(name) + ' is already used by ' + owners.get(key(name)));
      else owners.set(key(name), slug);
    }
  }
  return { errors, gone };
}

function validate(root) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const glob = pattern => fs.globSync(pattern, { cwd: root }).sort();
  const tags = new Set(Object.values(JSON.parse(read('scripts/tag-map.json'))));
  const errors = [], warnings = [], owners = new Map();
  let formatted = 0, links = 0;
  const { postFiles, frontMatter } = require('./post-files');
  const posts = postFiles(root).map(f=>path.relative(root,f));
  const now = Date.now();
  for (const file of posts) {
    const fail = msg => errors.push(file + ': ' + msg);
    const warn = msg => warnings.push(file + ': ' + msg);
    const src = read(file);
    const match = src.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
    if (!match) { fail('missing YAML front matter'); continue; }
    let fm;
    try {
      fm = YAML.parse(match[1], { schema: 'yaml-1.1', uniqueKeys: false, logLevel: 'error' }) ?? {};
    } catch (e) { fail('YAML parse error: ' + e.message.split('\n')[0]); continue; }
    if (fm.constructor !== Object) { fail('front matter root must be a mapping'); continue; }
    unpublished(frontMatter(src), now).forEach(fail);
    const has = k => Object.hasOwn(fm, k);
    const filled = v => typeof v === 'string' && v.trim();
    const offsets = [];
    for (const [i, ch] of [...src].entries()) {
      if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(ch))
        offsets.push('char ' + i + ' U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0'));
    }
    if (offsets.length) warn('contains control character(s): ' + offsets.slice(0,5).join(', '));
    for (const k of ['title','date','draft','slug','categories'])
      if (!has(k)) fail('missing required field `' + k + '`');
    for (const k of ['title','slug'])
      if (has(k) && !filled(fm[k])) fail('`' + k + '` must be a non-empty string');
    if (filled(fm.slug)) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fm.slug)) fail('`slug` may contain only lowercase letters, digits and hyphens');
      if (fm.slug === 'page') fail('`slug` cannot be `page`; `/posts/page/` is used by pagination');
      const url = '/posts/' + fm.slug + '/';
      if (owners.has(url)) fail('URL `' + url + '` is already used by ' + owners.get(url));
      else owners.set(url, file);
    }
    if (has('date') && !datetime(fm.date)) fail('`date` must be a valid datetime');
    if (fm.updated != null && String(fm.updated).trim() && !datetime(fm.updated))
      fail('`updated` must be a valid datetime when provided');
    // 시범기간 운영 동안 한시적으로 true도 허용한다 (ADR 006)
    if (has('draft') && typeof fm.draft !== 'boolean') fail('`draft` must be `true` or `false`');
    if (fm.draft === true) warn('`draft: true` is temporarily allowed during the trial period; the post is not published (ADR 006)');
    if (has('formats')) formatted++;
    const inspect = values => '[' + values.map(v => v === null ? 'nil' : JSON.stringify(v)).join(', ') + ']';
    for (const [key, label, allowed] of [['categories','category',['thoughts','entertainment','tech']],['formats','format',['link']]]) {
      if (!has(key)) continue;
      const values = fm[key];
      if (!Array.isArray(values)) { fail('`' + key + '` must be an array'); continue; }
      if (values.length !== 1) fail('`' + key + '` must contain exactly one item');
      const invalid = values.filter(v => !allowed.includes(v));
      if (invalid.length) fail('invalid ' + label + ' ' + inspect(invalid) + ' (allowed: ' + allowed.join(', ') + ')');
    }
    if (Array.isArray(fm.formats) && fm.formats.includes('link')) {
      links++;
      const url = fm.external_url;
      if (!filled(url) || !/^https?:\/\/[^/?#\s]/i.test(url) || /[^!-~]/.test(url) || !URL.canParse(url))
        fail('`external_url` is required for `formats: [\\"link\\"]` and must be a valid http/https URL');
    } else if (has('external_url')) warn('`external_url` is present without `formats: ["link"]`; confirm whether this is a source reference or a link-format post');
    if (has('tags')) {
      if (!Array.isArray(fm.tags)) fail('`tags` must be an array when provided');
      else {
        const unknown = fm.tags.filter(v => !tags.has(String(v)));
        if (unknown.length) fail('unknown tag ' + inspect(unknown) + ' (use a slug registered in scripts/tag-map.json)');
      }
    }
    for (const k of ['summary','subtitle'])
      if (fm[k] != null && typeof fm[k] !== 'string') fail('`' + k + '` must be a string when provided');
    if (filled(fm.subtitle) && filled(fm.summary)) fail('`subtitle` and `summary` cannot be used together (ADR 007)');
    if (has('url')) warn('`url` is discouraged by spec; prefer `slug` + permalinks policy');
  }
  // 파일이 아예 없으면 Hugo 빌드가 멈춘다
  if (fs.existsSync(path.join(root, 'data/search_names.json'))) {
    const names = searchNames(read('scripts/tag-map.json'), read('data/search_names.json'));
    names.errors.forEach(msg => errors.push('data/search_names.json: ' + msg));
    names.gone.forEach(msg => warnings.push('data/search_names.json: ' + msg));
  }
  let total = 0;
  const mb = size => (Math.round(size / 100000) / 10).toFixed(1);
  for (const file of glob('{content,static,assets}/**/*')) {
    if (!/\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(file)) continue;
    const size = fs.statSync(path.join(root,file)).size;
    total += size;
    if (!file.endsWith('.mp4')) errors.push(file + ': only .mp4 videos are allowed; convert with scripts/prepare_video.py (ADR 010)');
    if (size > 10000000) errors.push(file + ': video is ' + mb(size) + 'MB; the limit is 10MB (ADR 010)');
  }
  if (total > 300000000) errors.push('videos total ' + mb(total) + 'MB; the site limit is 300MB (ADR 010)');
  if (errors.length) {
    console.log('Content validation failed.\nChecked %d posts. Found %d error(s).\n', posts.length, errors.length);
    for (const msg of errors) console.log('- ' + msg);
  } else console.log('Content validation passed.\nChecked %d posts (formats: %d, link: %d).', posts.length, formatted, links);
  if (warnings.length) {
    console.log('\nWarnings (%d):', warnings.length);
    for (const msg of warnings) console.log('  - ' + msg);
  }
  return Number(errors.length > 0);
}
try {
  process.exitCode = validate(require('./post-files').siteRoot(process.argv));
} catch (error) {
  console.error('- '+error.message);
  process.exitCode = 1;
}
