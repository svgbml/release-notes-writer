#!/usr/bin/env node
'use strict';
// node cli.js [folder] [options]    Writes release notes from the commits since the previous version. Needs only Node and git.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const Notes = require('./notes.js');

const HELP = `node cli.js [folder] [options]

  --version <v1.2.0>  the version you are about to release; default: everything after the newest version
  --from <tag>        start after this tag or commit instead of the previous version
  --to <commit>       stop here (default: --version if that tag exists, otherwise HEAD)
  --lang <nl|en>      language of the notes (default: nl)
  --max <8>           most lines before the rest is only counted
  --out <file>        write to a file instead of the screen
  --why               also show which commits were left out, and why`;

const WHY = { merge: 'merge', bot: 'automatic commit', build: 'build, tests or dependencies', docs: 'documentation', version: 'only a version number',
  no: 'marked "Nieuws: geen"', part: 'covered by its pull request', reverted: 'undone again', repeat: 'same as another line' };

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
function exists(dir, ref) { try { git(dir, 'rev-parse', '-q', '--verify', '--end-of-options', `${ref}^{commit}`); return true; } catch { return false; } }

function collect(dir, { version, from, to } = {}) {
  if (git(dir, 'rev-parse', '--is-shallow-repository').trim() === 'true') throw new Error('This clone does not have the whole history. Run "git fetch --unshallow --tags" first.');
  for (const ref of [from, to]) if (ref && !exists(dir, ref)) throw new Error(`Not found in this repository: ${ref}`);
  const end = to || (version && exists(dir, `refs/tags/${version}`) ? `refs/tags/${version}` : 'HEAD');
  const tags = git(dir, 'tag', '--merged', end).split('\n').filter(Boolean);
  const start = from || Notes.previous(tags, version || to);
  const range = start ? [from ? start : `refs/tags/${start}`, end].map((r) => git(dir, 'rev-parse', '--verify', '--end-of-options', `${r}^{commit}`).trim()).join('..') : end;
  // No e-mail addresses are read: %an is the name only.
  const log = git(dir, 'log', '--topo-order', '--format=%H%x1f%P%x1f%an%x1f%aI%x1f%B%x1e', range, '--');
  const commits = log.split('\x1e').map((s) => s.replace(/^\n/, '')).filter(Boolean).map((s) => {
    const [sha, parents, author, date, message] = s.split('\x1f');
    return { sha, parents: parents.split(' ').filter(Boolean), author, date, message };
  });
  return { commits, previous: start };
}
function run(dir, { lang = 'nl', max = 8, ...range } = {}) {
  const { commits, previous } = collect(dir, range);
  const entries = Notes.analyse(commits, lang);
  const text = Notes.write(entries, { lang, max, first: !previous });
  const foreign = previous ? Notes.sorted(entries).slice(0, max).filter((l) => (Notes.language(l.text) || lang) !== lang) : [];
  return { text, entries, previous, foreign };
}
module.exports = { run, collect, git, WHY };

if (require.main === module) {
  try {
    const { values: v, positionals: [dir = '.'] } = parseArgs({ allowPositionals: true, options: { version: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
      lang: { type: 'string', default: 'nl' }, max: { type: 'string', default: '8' }, out: { type: 'string' }, why: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
    if (v.help) { console.log(HELP); process.exit(0); }
    if (!['nl', 'en'].includes(v.lang)) throw new Error('--lang must be nl or en');
    if (!/^[1-9]\d*$/.test(v.max)) throw new Error('--max must be a whole number from 1');
    const r = run(dir, { version: v.version, from: v.from, to: v.to, lang: v.lang, max: Number(v.max) });
    if (v.out) fs.writeFileSync(v.out, r.text); else process.stdout.write(r.text);
    console.error(`\n${r.entries.length} commits since ${r.previous || 'the start'}`);
    if (r.foreign.length) console.error(`${r.foreign.length} line(s) seem to be in the other language. Add a line "${v.lang === 'nl' ? 'Nieuws' : 'News'}: ..." to the commit message to write it yourself.`);
    if (v.why) for (const e of r.entries.filter((x) => !x.use)) console.error(`  left out: ${e.subject}  (${WHY[e.why]})`);
  } catch (e) { console.error(String(e.stderr || e.message).trim()); process.exit(1); }
}
