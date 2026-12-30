// Regression candidate for the date and slug layout. Always pass the site root.
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

function datetime(value) {
  if (value instanceof Date) return Number.isFinite(value.valueOf());
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    !/T(?:2[5-9]|[3-9]\d):|:[6-9]\d:/.test(value);
}

function validate(root) {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const glob = pattern => fs.globSync(pattern, { cwd: root }).sort();
  const tags = new Set(Object.values(JSON.parse(read('scripts/tag-map.json'))));
  const errors = [], warnings = [], owners = new Map();
  let formatted = 0, links = 0;
  const posts = require('./post-files').postFiles(root).map(f=>path.relative(root,f));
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
    if (has('draft') && fm.draft !== false) fail('`draft` must be `false`; drafts stay outside the repository (ADR 006)');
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
