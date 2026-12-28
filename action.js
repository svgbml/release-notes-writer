'use strict';
// The GitHub Action: fetches the missing history, writes the notes to a file and shows them on the page of the run.
const fs = require('node:fs');
const path = require('node:path');
const { run, git, WHY } = require('./cli.js');
const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] || '').trim();
try {
  const dir = path.resolve(process.env.GITHUB_WORKSPACE || '.', input('folder') || '.');
  const lang = input('language') || 'nl', max = Number(input('max') || 8);
  if (!['nl', 'en'].includes(lang)) throw new Error('language must be nl or en');
  if (!Number.isInteger(max) || max < 1) throw new Error('max must be a whole number from 1');
  // actions/checkout only brings the newest commit. File contents are not needed, so they are not fetched.
  const shallow = git(dir, 'rev-parse', '--is-shallow-repository').trim() === 'true';
  git(dir, 'fetch', '--quiet', '--tags', '--force', '--filter=blob:none', ...(shallow ? ['--unshallow'] : []), 'origin');
  const r = run(dir, { version: input('version'), lang, max });
  const file = path.join(process.env.RUNNER_TEMP || require('node:os').tmpdir(), 'release-notes.md');
  fs.writeFileSync(file, r.text);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `file=${file}\nprevious=${r.previous || ''}\n`);
  const code = (s) => '`' + s.replace(/`/g, "'") + '`';
  const out = r.entries.filter((e) => !e.use);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${r.text}\n${out.length ? `<details><summary>${out.length} commits left out</summary>\n\n${out.map((e) => `- ${code(e.subject)}: ${WHY[e.why]}`).join('\n')}\n</details>\n` : ''}`);
  console.log(r.text);
  if (r.foreign.length) console.log(`::notice::${r.foreign.length} line(s) seem to be in the other language. Add "${lang === 'nl' ? 'Nieuws' : 'News'}: ..." to a commit message to write the line yourself.`);
} catch (e) {
  console.log(`::error::${String(e.stderr || e.message).trim().replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
  process.exitCode = 1;
}
