// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'notes', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

const os = require('node:os');
const path = require('node:path');
const Notes = require('./notes.js');
const { run } = require('./cli.js');

let n = 0;
const commit = (message, more = {}) => ({ sha: `s${n++}`, parents: [], author: 'Sam', date: '2026-01-01T00:00:00Z', message, ...more });
const lines = (...messages) => Notes.write(Notes.analyse(messages.map((m) => commit(m))), { max: 99 });

test('the example gives the expected notes', () => {
  assert.equal(Notes.write(Notes.analyse(Example.commits, 'nl')), ['- Je krijgt per plant een herinnering om water te geven.', '- Export: sla het logboek op als CSV-bestand',
    '- Zoeken vindt nu ook Latijnse namen', "- Foto: foto's van een telefoon staan niet meer op hun kant", ''].join('\n'));
  assert.equal(Notes.next('v1.2.0', Notes.analyse(Example.commits)), 'v1.3.0');
});

test('written lines win, in the right language, and can continue on an indented line', () => {
  const c = commit('Refactor x\n\nNieuws: Eerste regel\n  loopt door.\nNews: First line.\nCo-Authored-By: X <x@example.org>');
  assert.equal(Notes.write(Notes.analyse([c], 'nl')), '- Eerste regel loopt door.\n');
  assert.equal(Notes.write(Notes.analyse([c], 'en'), { lang: 'en' }), '- First line.\n');
  assert.equal(lines('test: x\n\nNieuws: Toch nieuws'), '- Toch nieuws\n');
  assert.equal(lines('Add x\n\nNieuws: geen'), 'Kleine verbeteringen achter de schermen.\n');
  assert.equal(lines('Add x\n\nNews: Only English'), '- Only English\n');
});

test('commits that readers do not need are left out, with a reason', () => {
  const why = (message, more) => Notes.analyse([commit(message, more)])[0].why;
  assert.deepEqual(['Bump a from 1 to 2 (#3)', 'Add Dependabot for GitHub Actions [skip ci]', 'docs: x', 'README: y', 'chore(deps): z', 'MinePather 1.0.0', 'Merge branch \'a\' into b', 'Automatische scan 2026-12-28', 'Add a graph (#2)'].map((m) => why(m)),
    ['build', 'build', 'docs', 'docs', 'build', 'version', 'merge', 'bot', null]);
  assert.equal(why('Update pictures', { author: 'github-actions[bot]' }), 'bot');
});

test('a pull request speaks for its branch, unless the branch has written lines', () => {
  const make = (body) => [commit('Merge pull request #5 from a/b\n\nNew look', { sha: 'm', parents: ['a', 'y'] }), commit(`second${body}`, { sha: 'y', parents: ['x'] }), commit('first', { sha: 'x', parents: ['a'] }), commit('Add a', { sha: 'a', parents: ['0'] })];
  assert.equal(Notes.write(Notes.analyse(make(''))), '- New look\n- Add a\n');
  assert.equal(Notes.write(Notes.analyse(make('\n\nNieuws: Nieuwe kleuren'))), '- Nieuwe kleuren\n- Add a\n');
});

test('undone changes, repeats and order', () => {
  assert.equal(lines('Revert "Add x (#1)" (#2)', 'Add x (#1)', 'Zoeken is sneller'), '- Zoeken is sneller\n');
  assert.equal(lines('Revert "Add old thing"'), '- Teruggedraaid: Add old thing\n');
  assert.equal(lines('Add x (#2)', 'Add x (#1)'), '- Add x\n');
  assert.equal(lines('Fix a', 'Sneller b', 'Add c', 'feat!: weg met d'), '- Weg met d\n- Add c\n- Sneller b\n- Fix a\n');
});

test('lines are tidy and hold no addresses, mentions or hidden HTML', () => {
  assert.equal(lines('fix: thanks @someone and me@example.org for <details> (#7) [skip ci]'), '- Thanks `@someone` and for `<details>`\n');
  assert.equal(lines('S273 (deel 1): opslaan in bestanden', 'Minder verbruik (1.4.0)', 'v1.9.0: zoeken'), '- Opslaan in bestanden\n- Minder verbruik\n- Zoeken\n');
});

test('long lists are cut, and first or empty versions get one sentence', () => {
  const many = Notes.analyse(Array.from({ length: 6 }, (_, i) => commit(`Add ${i}`)));
  assert.equal(Notes.write(many, { max: 4 }).split('\n\n')[1], 'En nog 2 andere wijzigingen.\n');
  assert.equal(Notes.write(many, { max: 5, lang: 'en' }).split('\n\n')[1], 'And 1 other change.\n');
  assert.equal(Notes.write(many, { first: true }), 'Eerste versie.\n');
  assert.equal(Notes.write([]), 'Kleine verbeteringen achter de schermen.\n');
});

test('versions', () => {
  assert.deepEqual(Notes.versions(['v1.9.0', 'v1.10.0', 'v1', 'latest', 'v2.0.0-beta.1', 'v2.0.0']), ['v2.0.0', 'v2.0.0-beta.1', 'v1.10.0', 'v1.9.0']);
  assert.equal(Notes.previous(['v2.0.0-beta.1', 'v1.10.0', 'v1.9.0'], 'v2.0.0'), 'v1.10.0');
  assert.equal(Notes.previous(['v1.10.0', 'v1.9.0'], '1.10.0'), 'v1.9.0');
  assert.equal(Notes.previous(['v1.0.0'], 'v1.0.0'), null);
  const of = (m) => Notes.analyse([commit(m)]);
  assert.deepEqual(['Fix a', 'Add a', 'feat!: a'].map((m) => Notes.next('v1.2.3', of(m))), ['v1.2.4', 'v1.3.0', 'v2.0.0']);
});

test('the command and the Action read a real repository, also a shallow clone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-')), env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (at, ...a) => execFileSync('git', ['-C', at, '-c', 'user.name=Sam', '-c', 'user.email=sam@example.org', ...a], { env, stdio: 'pipe' });
  try {
    const src = path.join(dir, 'src');
    fs.mkdirSync(src);
    git(src, 'init', '-qb', 'main');
    git(src, 'commit', '-q', '--allow-empty', '-m', 'Start');
    assert.equal(run(src, { version: 'v1.0.0' }).text, 'Eerste versie.\n');
    git(src, 'tag', 'v1.0.0');
    git(src, 'commit', '-q', '--allow-empty', '-m', 'Add a', '-m', 'Nieuws: Nieuwe knop "Opslaan" & $(meer)');
    git(src, 'tag', 'v1.1.0');
    git(src, 'commit', '-q', '--allow-empty', '-m', 'Fix b');
    assert.equal(run(src, { version: 'v1.1.0' }).text, '- Nieuwe knop "Opslaan" & $(meer)\n'); // a version that already exists
    const r = run(src, { version: 'v1.2.0', lang: 'en' });
    assert.deepEqual([r.previous, r.text], ['v1.1.0', '- Fix b\n']);
    assert.throws(() => run(src, { from: '--output=x' }), /Not found/);

    git(dir, 'clone', '-q', '--depth', '1', '--no-tags', `file://${src}`, 'copy');
    assert.throws(() => run(path.join(dir, 'copy')), /whole history/);
    const out = path.join(dir, 'out'), summary = path.join(dir, 'summary');
    execFileSync(process.execPath, [`${__dirname}/action.js`], { env: { ...env, GITHUB_WORKSPACE: path.join(dir, 'copy'), RUNNER_TEMP: dir, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary, INPUT_VERSION: 'v1.2.0', INPUT_LANGUAGE: 'nl', INPUT_MAX: '8', INPUT_FOLDER: '.' } });
    assert.equal(fs.readFileSync(path.join(dir, 'release-notes.md'), 'utf8'), '- Fix b\n');
    assert.match(fs.readFileSync(out, 'utf8'), /previous=v1\.1\.0/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
