/*
 * Checks the deliverables in the repo root: cover.png at 630x500, five screenshots at
 * 1280x720, the itch zip with the game inside, and the required lines in PAGE.md.
 * Run: node tools/verify.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const problems = [];

function pngSize(file) {
  if (!fs.existsSync(file)) return null;
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function expectSize(file, w, h) {
  const s = pngSize(path.join(ROOT, file));
  if (!s) problems.push(`${file}: missing or not a PNG`);
  else if (s.width !== w || s.height !== h) problems.push(`${file}: ${s.width}x${s.height}, expected ${w}x${h}`);
  else console.log(`ok  ${file} ${s.width}x${s.height}`);
}

expectSize('cover.png', 630, 500);
for (const name of ['01-title.png', '02-mid-jar.png', '03-first-bloom.png', '04-garden-growing.png', '05-season-two.png']) {
  expectSize(path.join('screenshots', name), 1280, 720);
}

const zip = path.join(ROOT, 'mistbloom-itch.zip');
if (!fs.existsSync(zip)) {
  problems.push('mistbloom-itch.zip: missing');
} else {
  const list = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
  const want = ['index.html', 'js/game.js', 'style.css'];
  const ok = want.every((f) => list.includes(f)) && list.length === want.length;
  if (!ok) problems.push('mistbloom-itch.zip: unexpected contents: ' + list.join(', '));
  else console.log('ok  mistbloom-itch.zip holds ' + list.join(', '));
}

const page = fs.readFileSync(path.join(ROOT, 'PAGE.md'), 'utf8');
for (const line of [
  'Paid, $2.00 minimum / $2.99 suggested',
  'AI was used for code, graphics and text.',
  '**Genre:**',
  '**Tags:**',
]) {
  if (!page.includes(line)) problems.push('PAGE.md: missing "' + line + '"');
}
const tags = (page.match(/\*\*Tags:\*\*\s*(.+)/) || [])[1];
if (tags) {
  const n = tags.split(',').map((t) => t.trim()).filter(Boolean).length;
  if (n !== 8) problems.push('PAGE.md: expected 8 tags, found ' + n);
  else console.log('ok  PAGE.md has 8 tags');
}

if (problems.length) {
  console.error('\nverify failed:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('\nverify passed');
