'use strict';
// Commits in, release notes out. Used by the page, the command and the GitHub Action. No screen, no internet, no git.
// A commit is { sha, parents: [sha], author, date, message }, newest first.
(() => {
  const KINDS = ['breaking', 'new', 'change', 'fix']; // also the order in the notes
  const WORDS = {
    nl: { first: 'Eerste versie.', none: 'Kleine verbeteringen achter de schermen.', more: 'En nog {n} andere wijzigingen.', more1: 'En nog 1 andere wijziging.', reverted: 'Teruggedraaid: ' },
    en: { first: 'First version.', none: 'Small improvements behind the scenes.', more: 'And {n} other changes.', more1: 'And 1 other change.', reverted: 'Undone: ' },
  };
  const TYPES = { feat: 'new', feature: 'new', fix: 'fix', perf: 'change', i18n: 'change', a11y: 'change', revert: 'change',
    docs: 'docs', test: 'build', tests: 'build', build: 'build', ci: 'build', chore: 'build', refactor: 'build', style: 'build', release: 'version' };

  const subjectOf = (message) => message.trimStart().split(/\r?\n/, 1)[0].trim();
  const bare = (s) => s.replace(/(\s*\(#\d+(, #\d+)*\)|\s*\[(skip ci|ci skip)\])+\s*$/i, '').trim();
  // Without the marks people put around the actual text: "v1.4.0: ", "S273 (part 1): ", "ABC-12: " in front, "(1.4.0)" behind.
  const strip = (s) => s.replace(/^(?:v?\d+\.\d+(?:\.\d+)?|[A-Z]{1,6}-?\d+)(?:\s*\([^)]*\))?:\s+(?=\S)/, '').replace(/\s*\(v?\d+\.\d+(\.\d+)?\)$/, '');
  // Same change, different spelling: used to find repeats and reverted commits.
  const key = (s) => bare(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function kindOf(s) {
    if (/^(add(s|ed)?|introduces?|new|nieuwe?|voeg)\b/i.test(s) || /\btoegevoegd\b/i.test(s)) return 'new';
    if (/^(fix(es|ed)?|repair(s|ed)?|corrects?|resolves?|herstelt?|los|bugfix)\b/i.test(s) || /\b(opgelost|hersteld|gerepareerd|verholpen)\b/i.test(s)) return 'fix';
    return 'change';
  }
  // Makes a line safe and tidy: no addresses, no names that GitHub would notify, no HTML that GitHub would hide.
  function tidy(s) {
    s = s.replace(/\s+/g, ' ').replace(/<?[\w.+-]+@[\w-]+(\.[\w-]+)+>?/g, '').trim();
    s = s.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(/(^|[\s(])(@[\w-]+(?:\/[\w.-]+)?)/g, '$1`$2`').replace(/<[^<>\s]+>/g, '`$&`'))).join('');
    s = s.replace(/\s{2,}/g, ' ').trim();
    return s && s[0].toUpperCase() + s.slice(1);
  }
  // Lines that were written for the notes: "Nieuws: ..." (Dutch) and "News: ..." (English) in the body of a commit.
  function written(message) {
    const found = { nl: [], en: [], no: false };
    let last = null;
    for (const line of message.split(/\r?\n/).slice(1)) {
      const m = /^(?:[-*]\s+)?(nieuws|news):\s*(.*)$/i.exec(line);
      if (m) {
        last = null;
        if (/^(geen|nee|none|no|-)\.?$/i.test(m[2].trim())) { found.no = true; continue; }
        last = [m[2]];
        found[m[1].toLowerCase() === 'news' ? 'en' : 'nl'].push(last);
      } else if (last && /^\s+\S/.test(line)) last.push(line); // an indented line continues the previous one
      else last = null;
    }
    for (const l of ['nl', 'en']) found[l] = found[l].map((x) => tidy(x.join(' '))).filter(Boolean);
    return found;
  }

  // Why a commit does not belong in the notes, or what it says.
  function judge(c) {
    const subject = subjectOf(c.message), s = bare(subject);
    if (/^merge (branch|remote-tracking|tag|commit)\b/i.test(s)) return { why: 'merge' };
    if (/\[bot\]$/.test(c.author || '')) return { why: 'bot' };
    if (/^(bump|update dependency)\b/i.test(s) || /\bdependabot\b/i.test(s)) return { why: 'build' };
    if (/\breadme\b/i.test(s)) return { why: 'docs' };
    if (/^(automatische|wekelijkse) (scan|update)\b/i.test(s)) return { why: 'bot' };
    if (/^(\S+ ){0,3}v?\d+\.\d+(\.\d+)?$/i.test(s)) return { why: 'version' };
    const plain = strip(s), m = /^(\w+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/.exec(plain), type = m && TYPES[m[1].toLowerCase()];
    const breaking = /^BREAKING[ -]CHANGE:/m.test(c.message) || !!(type && m[3]);
    if (!type) return { kind: breaking ? 'breaking' : kindOf(plain), text: tidy(plain) };
    const kind = breaking ? 'breaking' : KINDS.includes(type) ? type : null;
    const text = tidy(m[2] ? `${m[2]}: ${m[4]}` : m[4]);
    return kind ? { kind, text } : { why: type, text };
  }

  // One entry per commit: { sha, date, subject, use, why, lines: [{ kind, text, written }] }.
  // Entries that are left out keep a suggested line, so that the page can still switch them on.
  function analyse(commits, lang = 'nl') {
    const bySha = new Map(commits.map((c) => [c.sha, c]));
    const other = lang === 'nl' ? 'en' : 'nl';
    // A merged pull request speaks for the commits of its branch.
    const partOf = new Map(), main = new Set();
    for (let c = commits[0]; c && !main.has(c.sha); c = bySha.get(c.parents?.[0])) main.add(c.sha);
    for (const m of commits) {
      if (!main.has(m.sha) || !(m.parents?.length > 1) || !prTitle(m)) continue;
      const todo = m.parents.slice(1);
      while (todo.length) {
        const c = bySha.get(todo.pop());
        if (!c || main.has(c.sha) || partOf.has(c.sha)) continue;
        partOf.set(c.sha, m.sha);
        todo.push(...(c.parents || []));
      }
    }
    const entries = commits.map((c) => {
      const title = prTitle(c), subject = title || subjectOf(c.message);
      const j = judge(title ? { ...c, message: title } : c);
      const own = written(c.message), kind = j.kind || kindOf(subject);
      const texts = own[lang].length ? own[lang] : own[other];
      const lines = texts.length ? texts.map((text) => ({ kind: kind === 'breaking' ? kind : kindOf(text) === 'change' ? kind : kindOf(text), text, written: true }))
        : [{ kind, text: j.text || tidy(bare(subject)), written: false }];
      let why = own.no ? 'no' : texts.length ? null : j.why || null;
      if (!why && !texts.length && partOf.has(c.sha)) why = 'part';
      return { sha: c.sha, date: c.date, subject, use: !why, why, lines };
    });
    // If a branch has its own written lines, those replace the title of the pull request.
    for (const e of entries) {
      if (e.use && !e.lines[0].written && entries.some((x) => partOf.get(x.sha) === e.sha && x.use && x.lines[0].written)) Object.assign(e, { use: false, why: 'part' });
    }
    // A change that was undone before the release is not news.
    entries.forEach((e, i) => {
      const m = /^revert "(.+)"$/i.exec(bare(e.subject));
      if (!m || !e.use) return;
      const undone = entries.slice(i + 1).find((x) => key(x.subject) === key(m[1]) && x.why !== 'reverted');
      if (undone) { for (const x of [e, undone]) Object.assign(x, { use: false, why: 'reverted' }); return; }
      if (!e.lines[0].written) e.lines = [{ kind: 'change', text: WORDS[lang].reverted + tidy(bare(m[1])), written: false }];
    });
    const seen = new Set();
    for (const e of entries) {
      if (!e.use) continue;
      if (e.lines.every((l) => seen.has(key(l.text)))) Object.assign(e, { use: false, why: 'repeat' });
      e.lines.forEach((l) => seen.add(key(l.text)));
    }
    return entries;
  }
  function prTitle(c) {
    if (!/^merge pull request #\d+/i.test(c.message)) return null;
    return c.message.split(/\r?\n/).slice(1).map((s) => s.trim()).find(Boolean) || null;
  }

  // Warnings first, then the lines somebody wrote for the notes, then the guesses. Many places show only the first few lines.
  function sorted(entries) {
    const lines = entries.filter((e) => e.use).flatMap((e) => e.lines).filter((l) => l.text.trim());
    const rank = (l) => (l.kind === 'breaking' ? 0 : l.written ? 10 : 20) + KINDS.indexOf(l.kind);
    return lines.sort((a, b) => rank(a) - rank(b));
  }
  function write(entries, { lang = 'nl', max = 8, first = false } = {}) {
    const W = WORDS[lang], lines = sorted(entries);
    if (first && !lines.some((l) => l.written)) return `${W.first}\n`; // a list of first commits tells a reader nothing
    if (!lines.length) return `${W.none}\n`;
    const rest = lines.length - max;
    const out = lines.slice(0, max).map((l) => `- ${l.text}`);
    if (rest > 0) out.push('', rest === 1 ? W.more1 : W.more.replace('{n}', rest));
    return `${out.join('\n')}\n`;
  }

  // Rough: counts common little words. Only used for a warning.
  function language(s) {
    const words = s.toLowerCase().match(/\p{L}+/gu) || [];
    const count = (list) => words.filter((w) => list.includes(w)).length;
    const nl = count(['de', 'het', 'een', 'en', 'van', 'voor', 'met', 'op', 'niet', 'bij', 'uit', 'naar', 'te', 'zijn', 'wordt', 'ook', 'weer', 'zelf', 'geen', 'je', 'nieuwe', 'als']);
    const en = count(['the', 'a', 'an', 'and', 'of', 'for', 'with', 'on', 'not', 'from', 'to', 'by', 'add', 'show', 'that', 'per', 'its', 'when', 'no', 'use', 'new', 'fix']);
    return nl === en ? null : nl > en ? 'nl' : 'en';
  }

  const parts = (tag) => { const m = /^\D*(\d+)\.(\d+)(?:\.(\d+))?(-.+)?$/.exec(tag); return m && [+m[1], +m[2], +(m[3] || 0), m[4] ? 0 : 1]; };
  function compare(a, b) { const [x, y] = [parts(a), parts(b)]; const i = x.findIndex((n, k) => n !== y[k]); return i < 0 ? 0 : x[i] - y[i]; }
  // Version tags, newest first. Other tags are ignored, and so are tags such as v1 that move along.
  const versions = (tags) => tags.filter(parts).sort((a, b) => compare(b, a));
  // The version before this one. Betas count only if the new version is a beta too.
  function previous(tags, version) {
    const stable = version && parts(version)?.[3] !== 0;
    return versions(tags).find((t) => (!version || !parts(version) || compare(t, version) < 0) && (!stable || parts(t)[3])) || null;
  }
  function next(tag, entries) {
    const p = tag && parts(tag);
    if (!p) return 'v1.0.0';
    const kinds = sorted(entries).map((l) => l.kind), pre = tag.match(/^\D*/)[0];
    if (kinds.includes('breaking')) return p[0] ? `${pre}${p[0] + 1}.0.0` : `${pre}0.${p[1] + 1}.0`;
    return kinds.includes('new') ? `${pre}${p[0]}.${p[1] + 1}.0` : `${pre}${p[0]}.${p[1]}.${p[2] + (p[3] ? 1 : 0)}`;
  }

  const Notes = { KINDS, analyse, write, sorted, language, versions, previous, next };
  globalThis.Notes = Notes;
  if (typeof module !== 'undefined') module.exports = Notes;
})();
