'use strict';
// The screen. The choices about commits are made in notes.js; everything here can be corrected by hand.
const CAP = 500; // most commits to load, 100 per request; GitHub allows 60 requests an hour
let repo = null;      // { name, tags, releases, demo }
let from = '', to = ''; // tags; '' is the beginning, and now
let commits = [], entries = [], message = null, notice = null;
let notesLang = recall('notesLang', lang);

const api = async (path) => {
  const r = await fetch(`https://api.github.com/repos/${path}`, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
  if (r.ok) return r.json();
  if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') throw { say: ['limit', { time: new Date(r.headers.get('x-ratelimit-reset') * 1000).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) }] };
  throw { status: r.status };
};
const clean = (c) => ({ sha: c.sha, parents: c.parents.map((p) => p.sha), author: c.author?.login || c.commit.author.name, date: c.commit.author.date, message: c.commit.message });

async function loadCommits() {
  if (repo.demo) { commits = to || from !== Example.from ? [] : Example.commits; notice = null; return; }
  const head = encodeURIComponent(to || 'HEAD'), found = [];
  let total = Infinity, status = null;
  for (let page = 1; found.length < Math.min(total, CAP); page++) {
    if (from) {
      // The list of a comparison starts with the oldest, so begin at the last page to get the newest.
      const first = page === 1 ? await api(`${repo.name}/compare/${encodeURIComponent(from)}...${head}?per_page=1`) : null;
      if (first) { total = first.total_commits; status = first.status; if (!total) break; }
      const last = Math.ceil(total / 100);
      if (last - page + 1 < 1) break;
      const part = await api(`${repo.name}/compare/${encodeURIComponent(from)}...${head}?per_page=100&page=${last - page + 1}`);
      found.push(...part.commits.reverse());
    } else {
      const part = await api(`${repo.name}/commits?sha=${head}&per_page=100&page=${page}`);
      found.push(...part);
      if (part.length < 100) total = found.length;
    }
  }
  commits = found.map(clean);
  // notes.js follows the main line from the first commit, so the tip has to be in front.
  const parents = new Set(commits.flatMap((c) => c.parents)), tip = commits.findIndex((c) => !parents.has(c.sha));
  if (tip > 0) commits.unshift(...commits.splice(tip, 1));
  notice = total > found.length ? ['capped', { n: found.length }] : status === 'diverged' ? ['diverged'] : null;
}
let turn = 0;
async function busy(work) { // shows what went wrong; a slow answer to an older question is ignored
  const mine = ++turn;
  message = ['busy'];
  $('load').disabled = true;
  render();
  try { await work(() => mine === turn); if (mine === turn) message = ['loaded', { repo: repo.name }]; } catch (e) {
    if (mine !== turn) return;
    message = e.say || (e.status === 404 ? ['notFound', { repo: e.repo || repo?.name }] : ['fail']);
  }
  $('load').disabled = false;
  render();
}
function analyse(keep) {
  const edited = new Map(keep ? entries.filter((e) => e.edited).map((e) => [e.sha, e]) : []);
  entries = Notes.analyse(commits, notesLang).map((e) => edited.get(e.sha) || e);
}
function range() { return busy(async (current) => { const before = [from, to]; await loadCommits(); if (!current()) return; [from, to] = before; analyse(); $('version').value = Notes.next(from, entries); }); }
function openRepo(name) {
  return busy(async (current) => {
    let tags, releases;
    try { [tags, releases] = await Promise.all([api(`${name}/tags?per_page=100`), api(`${name}/releases?per_page=100`)]); } catch (e) { throw e.status ? { ...e, repo: name } : e; }
    if (!current()) return;
    repo = { name, tags: Notes.versions(tags.map((x) => x.name)), releases: releases.map((r) => r.tag_name) };
    remember('repo', name);
    [from, to, commits, entries] = [repo.tags[0] || '', '', [], []];
    await loadCommits();
    // Nothing since the newest version: show that version itself.
    if (current() && !commits.length && from) { [from, to] = [Notes.previous(repo.tags, from) || '', from]; await loadCommits(); }
    if (!current()) return;
    analyse();
    $('version').value = Notes.next(from, entries);
  });
}

const text = () => Notes.write(entries, { lang: notesLang, first: !from });
const kindSelect = (l, e) => { const s = el('select', { ariaLabel: t('kind') }, ...Notes.KINDS.map((k) => el('option', { value: k, selected: k === l.kind }, t('kind_' + k)))); s.className = l.kind; s.onchange = () => { l.kind = s.value; s.className = s.value; e.edited = true; renderNotes(); }; return s; };
function row(e) {
  const box = el('input', { type: 'checkbox', checked: e.use, ariaLabel: t('include', { s: e.subject }) });
  box.dataset.sha = e.sha;
  box.onchange = () => { e.use = box.checked; e.edited = true; renderList(); renderNotes(); document.querySelector(`[data-sha="${e.sha}"]`)?.focus(); };
  const lines = e.use ? e.lines.map((l) => {
    const area = el('textarea', { value: l.text, rows: 1, ariaLabel: t('line', { s: e.subject }) });
    area.oninput = () => { l.text = area.value.replace(/\s*\n\s*/g, ' '); e.edited = true; renderNotes(); };
    return el('div', { className: 'line' }, kindSelect(l, e), area);
  }) : [];
  const about = [new Date(e.date).toLocaleDateString(lang, { day: 'numeric', month: 'short' }), e.why && !e.use ? t('why_' + e.why) : e.use && e.lines[0].written ? t('written') : ''].filter(Boolean).join(' · ');
  return el('li', { className: e.use ? 'in' : 'out' }, box, el('div', {}, el('p', { className: 'subject' }, e.subject), el('p', { className: 'about' }, about), ...lines));
}
function renderList() {
  const used = entries.filter((e) => e.use), left = entries.filter((e) => !e.use);
  $('used').replaceChildren(...used.map(row));
  $('leftOut').replaceChildren(...left.map(row));
  $('leftBox').hidden = !left.length;
  $('leftCount').textContent = `${t('left')} (${left.length})`;
  $('count').textContent = entries.length ? t('count', { used: used.length, all: entries.length }) : message?.[0] === 'busy' ? '' : t('none');
}
function renderNotes() {
  $('out').textContent = text();
  const n = from ? Notes.sorted(entries).filter((l) => (Notes.language(l.text) || notesLang) !== notesLang).length : 0;
  $('foreign').textContent = n === 1 ? t('foreign1') : n ? t('foreign', { n }) : '';
  const edit = repo.releases.includes(to);
  $('open').textContent = t(edit ? 'openEdit' : 'openNew');
  $('openNote').textContent = t(edit ? 'openEditNote' : 'openNewNote');
  $('open').disabled = !!repo.demo;
  $('versionBox').hidden = !!to;
}
function render() {
  $('start').hidden = !!repo;
  $('work').hidden = !repo;
  $('clear').disabled = !repo;
  $('repo').placeholder = t('repoHint');
  $('status').textContent = message ? t(...message) : '';
  $('notice').textContent = notice ? t(...notice) : '';
  if (!repo) return;
  const option = (value, label, now) => el('option', { value, selected: value === now }, label);
  $('since').replaceChildren(...repo.tags.filter((x) => x !== to).map((x) => option(x, x, from)), option('', t('beginning'), from));
  $('upTo').replaceChildren(option('', t('unreleased'), to), ...repo.tags.map((x) => option(x, x, to)));
  $('notesLang').value = notesLang;
  renderList();
  renderNotes();
}

async function copy() {
  try { await navigator.clipboard.writeText(text()); message = ['copied']; } catch { message = ['copyFail']; }
  $('status').textContent = t(...message);
}
$('ask').onsubmit = (e) => {
  e.preventDefault();
  const m = /^(?:https:\/\/github\.com\/)?([\w.-]+)(?:\/([\w.-]+?))?(?:\.git)?\/?$/.exec($('repo').value.trim());
  if (!m) { message = ['badRepo']; return render(); }
  openRepo(m[2] ? `${m[1]}/${m[2]}` : `svgbml/${m[1]}`);
};
$('example').onclick = () => {
  turn++;
  repo = { name: Example.repo, tags: Example.tags, releases: Example.releases, demo: true };
  [from, to, commits, notice] = [Example.from, '', Example.commits, null];
  message = ['loaded', { repo: repo.name }];
  analyse();
  $('version').value = Notes.next(from, entries);
  render();
};
$('since').onchange = () => { from = $('since').value; range(); };
$('upTo').onchange = () => { to = $('upTo').value; from = Notes.previous(repo.tags, to) || ''; if (!to) from = repo.tags[0] || ''; range(); };
$('notesLang').onchange = () => { notesLang = $('notesLang').value; remember('notesLang', notesLang); analyse(true); render(); };
$('copy').onclick = copy;
$('open').onclick = async () => {
  const base = `https://github.com/${repo.name}/releases/`;
  if (repo.releases.includes(to)) { await copy(); open(`${base}edit/${encodeURIComponent(to)}`, '_blank', 'noopener'); return; }
  const tag = to || $('version').value.trim();
  open(`${base}new?${new URLSearchParams({ tag, title: tag, body: text() })}`, '_blank', 'noopener');
};
$('repo').value = recall('repo', '');
start();
