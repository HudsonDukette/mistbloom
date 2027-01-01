/*
 * Mistbloom test suite.
 * Drives headless Chromium with Playwright: real mouse moves, real taps, real keys, real localStorage.
 * Run: cd tests && npm install && npx playwright install chromium && node mistbloom.spec.mjs
 * The suite also writes screenshots/01-05.png at 1280x720.
 */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const KEY = 'mistbloom.save.v1';
const RESULTS = [];
let browser;

function check(name, ok, detail = '') {
  RESULTS.push({ name, ok: !!ok, detail: String(detail) });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  -- ' + detail : ''));
  return !!ok;
}

/* ---------- tiny static server ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.md': 'text/plain; charset=utf-8',
};

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/') p = '/index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}/` }));
  });
}

/* ---------- page helpers ---------- */
function watchErrors(page, bucket) {
  page.on('pageerror', (e) => bucket.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') bucket.push('console: ' + m.text());
  });
}

async function freshPage(context, url, errors) {
  const page = await context.newPage();
  watchErrors(page, errors);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.Mistbloom);
  return page;
}

async function stateOf(page) {
  return page.evaluate(() => window.Mistbloom.getState());
}

async function moteToScreen(page, m) {
  return page.evaluate(
    ([x, y]) => {
      const r = document.getElementById('game').getBoundingClientRect();
      return { x: r.left + (x * r.width) / 1280, y: r.top + (y * r.height) / 720 };
    },
    [m.x, m.y]
  );
}

/*
 * Sends the real mouse toward the nearest mote and waits for the cloud to gather it.
 * onTick receives the latest state before each move (used for milestones and screenshots).
 */
async function chase(page, { until, ms, onTick }) {
  const end = Date.now() + ms;
  let last = null;
  while (Date.now() < end) {
    const s = await stateOf(page);
    last = s;
    if (onTick) await onTick(s);
    if (until && until(s)) return { ok: true, state: s };
    if (s.mode !== 'playing') {
      await page.waitForTimeout(40);
      continue;
    }
    if (!s.motes.length) {
      await page.waitForTimeout(25);
      continue;
    }
    let best = null;
    let bd = Infinity;
    for (const m of s.motes) {
      const d = (m.x - s.cloud.x) ** 2 + (m.y - s.cloud.y) ** 2;
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    const p = await moteToScreen(page, best);
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(32);
  }
  return { ok: false, state: last };
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length };
}

/* ---------- colour helpers (palette scan) ---------- */
function hsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, l };
}

/* ================================================================== tests */

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) {
    if (/^0[1-5]-.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
  }

  const { srv, url } = await startServer();
  browser = await chromium.launch();

  /* ---------- 1. desktop: title, start, collection, bloom, flow, pause, keys, season ---------- */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  const requests = [];
  watchErrors(page, errors);
  page.on('request', (r) => requests.push(r.url()));

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.Mistbloom);
  await page.waitForTimeout(900);

  let s = await stateOf(page);
  check('page loads over HTTP with no console errors', errors.length === 0, errors.join(' | '));
  check('title screen shows at boot', s.mode === 'title');
  check('title screen is visible and pause screen is hidden', await page.evaluate(() => !document.getElementById('titleScreen').classList.contains('hidden') && document.getElementById('pauseScreen').classList.contains('hidden')));
  const logoText = await page.textContent('.logo');
  check('logo reads Mistbloom', logoText.trim() === 'Mistbloom', logoText);
  const hudOpacity = await page.evaluate(() => getComputedStyle(document.getElementById('hud')).opacity);
  check('HUD stays hidden on the title screen', hudOpacity === '0', 'opacity=' + hudOpacity);
  const attract = s.motes.length;
  check('title scene is alive with motes and showcase flowers', attract >= 5 && s.flowers.length === 12, `motes=${attract} flowers=${s.flowers.length}`);
  check('title shows the start button', await page.isVisible('#startBtn'));
  await page.screenshot({ path: path.join(SHOTS, '01-title.png') });

  // start with a real click
  await page.click('#startBtn');
  await page.waitForFunction(() => document.getElementById('stage').classList.contains('is-playing'));
  await page.waitForFunction(() => window.Mistbloom.getState().motes.length >= 2, null, { timeout: 3000 });
  s = await stateOf(page);
  check('start button begins a run', s.mode === 'playing' && s.season === 1 && s.score === 0 && s.blooms === 0 && s.flowers.length === 0, `mode=${s.mode} season=${s.season}`);
  check('first season is Moonmint with a 6 dew jar', s.seasonName === 'Moonmint' && s.dewNeed === 6 && s.seasonBlooms === 0);
  check('motes spawn right away', s.motes.length >= 2, 'motes=' + s.motes.length);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('hud')).opacity === '1', null, { timeout: 2500 });
  const hudVisible = await page.evaluate(() => getComputedStyle(document.getElementById('hud')).opacity);
  check('HUD appears during play', hudVisible === '1', 'opacity=' + hudVisible);

  // gather with the real mouse
  const early = await chase(page, {
    ms: 9000,
    until: (st) => st.score > 0 && st.dew >= 1,
  });
  s = early.state;
  check('moving the mouse over a mote gathers it', early.ok && s.score > 0 && s.dew >= 1, `score=${s.score} dew=${s.dew}`);
  check('gathering gives feedback (particles or floating text)', s.particles > 0 || s.texts.length > 0, `particles=${s.particles} texts=${s.texts.length}`);
  const jarWidth = await page.$eval('#jarFill', (el) => parseFloat(el.style.width));
  check('dew jar fill follows dew', jarWidth > 0 && jarWidth <= 100, 'width=' + jarWidth);

  // first bloom, with a mid-jar screenshot on the way
  let shot02 = false;
  let shot03 = false;
  const firstBloom = await chase(page, {
    ms: 25000,
    onTick: async (st) => {
      if (!shot02 && st.season === 1 && st.blooms === 0 && st.dew >= 3) {
        shot02 = true;
        await page.waitForTimeout(140);
        await page.screenshot({ path: path.join(SHOTS, '02-mid-jar.png') });
      }
    },
    until: (st) => st.blooms >= 1,
  });
  s = firstBloom.state;
  check('filling the jar blooms the first flower', firstBloom.ok && s.blooms >= 1 && s.flowers.length >= 1, `blooms=${s.blooms} flowers=${s.flowers.length}`);
  check('first bloom pays its bonus at once', s.score >= 40, 'score=' + s.score);
  await page.waitForTimeout(520);
  await page.screenshot({ path: path.join(SHOTS, '03-first-bloom.png') });
  shot03 = true;
  const hudAfter = await page.evaluate(() => ({
    garden: document.getElementById('bloomVal').textContent,
    dew: document.getElementById('dewText').textContent,
    score: document.getElementById('scoreVal').textContent,
    aria: document.getElementById('jarTrack').getAttribute('aria-valuenow'),
  }));
  check('HUD shows the bloom count and score', hudAfter.garden === '1 / 12' && hudAfter.score === String(s.score), JSON.stringify(hudAfter));
  check('HUD dew text matches the jar', /^\d+ \/ 6$/.test(hudAfter.dew));

  // flow chain: collect several in a row and watch the multiplier
  let sawFlow = false;
  let sawBadge = false;
  let flowText = '';
  const flowRun = await chase(page, {
    ms: 20000,
    onTick: async (st) => {
      if (!sawFlow && st.flowMult >= 2 && st.flowTimer > 0) {
        sawFlow = true;
        const b = await page.evaluate(() => {
          const el = document.getElementById('flowBadge');
          return { show: el.classList.contains('show'), text: el.textContent };
        });
        sawBadge = b.show;
        flowText = b.text;
      }
    },
    until: (st) => sawFlow && st.flowMult >= 3,
  });
  check('quick gathering raises the flow multiplier', sawFlow && flowRun.state.flowMult >= 2, `maxMult=${flowRun.state.flowMult}`);
  check('flow badge appears with the multiplier', sawBadge && /^Flow ×\d+$/.test(flowText), flowText);

  // let the flow lapse by parking the cloud in the top-left corner
  for (const [x, y] of [
    [78, 132],
    [78, 132],
  ]) {
    const p = await moteToScreen(page, { x, y });
    await page.mouse.move(p.x, p.y);
  }
  let lapsed = true;
  try {
    await page.waitForFunction(() => window.Mistbloom.getState().flowChain === 0, null, { timeout: 9000 });
  } catch (e) {
    lapsed = false;
  }
  s = await stateOf(page);
  const badgeHidden = await page.evaluate(() => !document.getElementById('flowBadge').classList.contains('show'));
  check('flow lapses when you stop gathering', lapsed && s.flowChain === 0 && badgeHidden, `flowChain=${s.flowChain}`);

  // keyboard steering
  const before = (await stateOf(page)).cloud;
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(420);
  await page.keyboard.up('ArrowRight');
  const afterRight = (await stateOf(page)).cloud;
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(420);
  await page.keyboard.up('ArrowLeft');
  const afterLeft = (await stateOf(page)).cloud;
  await page.keyboard.down('s');
  await page.waitForTimeout(380);
  await page.keyboard.up('s');
  const afterDown = (await stateOf(page)).cloud;
  await page.keyboard.down('w');
  await page.waitForTimeout(380);
  await page.keyboard.up('w');
  const afterUp = (await stateOf(page)).cloud;
  check('arrow keys steer the cloud', afterRight.x > before.x + 40 && afterLeft.x < afterRight.x - 40, `x ${before.x.toFixed(0)} -> ${afterRight.x.toFixed(0)} -> ${afterLeft.x.toFixed(0)}`);
  check('WASD steers the cloud', afterDown.y > afterLeft.y + 25 && afterUp.y < afterDown.y - 25, `y ${afterLeft.y.toFixed(0)} -> ${afterDown.y.toFixed(0)} -> ${afterUp.y.toFixed(0)}`);

  // pause with Escape and check the world freezes
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'paused');
  const paused1 = await stateOf(page);
  const pauseShown = await page.evaluate(() => !document.getElementById('pauseScreen').classList.contains('hidden'));
  await page.waitForTimeout(750);
  const paused2 = await stateOf(page);
  check('Esc pauses the game and shows the pause card', paused1.mode === 'paused' && pauseShown);
  check('the world freezes while paused', paused1.time === paused2.time && paused1.score === paused2.score && paused1.dew === paused2.dew, `t ${paused1.time.toFixed(2)} vs ${paused2.time.toFixed(2)}`);
  const summary = await page.textContent('#pauseSummary');
  check('pause card summarizes the run', summary.includes('Season 1') && summary.includes('of 12'), summary);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'playing');
  await page.waitForTimeout(350);
  const resumed = await stateOf(page);
  check('Esc resumes the game', resumed.mode === 'playing' && resumed.time > paused2.time, `t=${resumed.time.toFixed(2)}`);

  // pause and resume with real clicks
  await page.click('#pauseBtn');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'paused');
  check('pause button pauses the game', (await stateOf(page)).mode === 'paused');
  await page.click('#resumeBtn');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'playing');
  check('resume button resumes the game', (await stateOf(page)).mode === 'playing');

  // keyboard P also pauses
  await page.keyboard.press('p');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'paused');
  check('P pauses the game', (await stateOf(page)).mode === 'paused');
  await page.keyboard.press('p');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'playing');

  // sound toggle (button and M key)
  await page.click('#muteBtn');
  let muted = await stateOf(page);
  const muteAttrs = await page.evaluate(() => {
    const b = document.getElementById('muteBtn');
    return { pressed: b.getAttribute('aria-pressed'), off: b.classList.contains('is-off') };
  });
  const savedMuted = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').muted, KEY);
  check('mute button mutes and saves the setting', muted.muted === true && muteAttrs.pressed === 'true' && muteAttrs.off && savedMuted === true, JSON.stringify(muteAttrs));
  await page.keyboard.press('m');
  muted = await stateOf(page);
  const savedMuted2 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}').muted, KEY);
  check('M key unmutes and saves the setting', muted.muted === false && savedMuted2 === false);

  // new garden from the pause card keeps the best score
  const bestBeforeRestart = (await stateOf(page)).best;
  await page.click('#pauseBtn');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'paused');
  await page.click('#restartBtn');
  await page.waitForFunction(() => document.getElementById('stage').classList.contains('is-playing'));
  s = await stateOf(page);
  check('new garden resets the run but keeps the best score', s.mode === 'playing' && s.season === 1 && s.score === 0 && s.blooms === 0 && s.flowers.length === 0 && s.best >= bestBeforeRestart && bestBeforeRestart > 0, `best=${s.best} before=${bestBeforeRestart}`);

  // full season with real mouse movement, screenshots 04 and 05 on the way
  let shot04 = false;
  let shot05 = false;
  let bannerAtSeason = '';
  const seasonRun = await chase(page, {
    ms: 200000,
    onTick: async (st) => {
      if (!shot04 && st.season === 1 && st.seasonBlooms >= 9) {
        shot04 = true;
        await page.waitForTimeout(260);
        await page.screenshot({ path: path.join(SHOTS, '04-garden-growing.png') });
      }
      if (!shot05 && st.season >= 2) {
        shot05 = true;
        bannerAtSeason = await page.textContent('#banner');
        await page.waitForTimeout(320);
        await page.screenshot({ path: path.join(SHOTS, '05-season-two.png') });
      }
    },
    until: (st) => st.season >= 2,
  });
  s = seasonRun.state;
  check('growing 12 flowers finishes the season', seasonRun.ok && s.season === 2, `season=${s.season} score=${s.score}`);
  try {
    await page.waitForFunction(() => window.Mistbloom.getState().motes.length >= 1, null, { timeout: 4000 });
  } catch (e) {
    /* checked below */
  }
  s = await stateOf(page);
  check('the next season opens with Rosewater and an 8 dew jar', s.seasonName === 'Rosewater' && s.dewNeed === 8 && s.seasonBlooms === 0, `theme=${s.seasonName} need=${s.dewNeed}`);
  check('the season banner announces the new season', /Season 1 complete!/.test(bannerAtSeason) && /Rosewater opens/.test(bannerAtSeason), bannerAtSeason);
  check('the garden sweeps clean for the new season', s.flowers.length < 12, 'flowers=' + s.flowers.length);
  check('best season is saved', s.bestSeason >= 2, 'bestSeason=' + s.bestSeason);
  check('score keeps climbing across seasons', s.score > 700, 'score=' + s.score);
  const seasonHud = await page.evaluate(() => ({
    num: document.getElementById('seasonNum').textContent,
    name: document.getElementById('seasonName').textContent,
    garden: document.getElementById('bloomVal').textContent,
  }));
  check('HUD updates for season 2', seasonHud.num === 'Season 2' && seasonHud.name === 'Rosewater' && /^[0-2] \/ 12$/.test(seasonHud.garden), JSON.stringify(seasonHud));
  check('motes keep coming in season 2', s.motes.length >= 1, 'motes=' + s.motes.length);

  // persistence across a reload
  const beforeReload = await stateOf(page);
  await page.click('#pauseBtn');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'paused');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.Mistbloom);
  await page.waitForTimeout(400);
  const reloaded = await stateOf(page);
  const rawSave = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), KEY);
  const titleLine = await page.textContent('#titleBest');
  check('reload returns to the title screen', reloaded.mode === 'title');
  check('save keeps best score, best season and total blooms', rawSave.best >= beforeReload.best && rawSave.bestSeason >= 2 && rawSave.totalBlooms >= 12, JSON.stringify(rawSave));
  check('title screen shows the saved best', titleLine.includes('Best score') && titleLine.includes(String(rawSave.best)) && titleLine.includes('Best season · ' + rawSave.bestSeason), titleLine);

  // Enter starts from the title screen
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.Mistbloom.getState().mode === 'playing');
  check('Enter starts the run from the title', (await stateOf(page)).mode === 'playing');
  await page.keyboard.press('Escape');

  /* ---------- 2. bad save data falls back safely ---------- */
  async function pageWithRawSave(raw) {
    const c = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await c.addInitScript(
      ([k, value]) => {
        try {
          localStorage.setItem(k, value);
        } catch (e) {
          /* ignore */
        }
      },
      [KEY, raw]
    );
    const p = await c.newPage();
    const errs = [];
    watchErrors(p, errs);
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForFunction(() => !!window.Mistbloom);
    return { c, p, errs };
  }
  const broken = await pageWithRawSave('{not valid json');
  let bad = await stateOf(broken.p);
  check('broken save data falls back to a fresh save', bad.best === 0 && bad.bestSeason === 1 && bad.totalBlooms === 0 && bad.muted === false && broken.errs.length === 0, JSON.stringify({ best: bad.best, bestSeason: bad.bestSeason, total: bad.totalBlooms, errs: broken.errs }));
  await broken.c.close();
  const odd = await pageWithRawSave(JSON.stringify({ best: -50, bestSeason: 'x', totalBlooms: 3.7, muted: 'yes' }));
  bad = await stateOf(odd.p);
  check('odd save values are cleaned up', bad.best === 0 && bad.bestSeason === 1 && bad.totalBlooms === 3 && bad.muted === false, JSON.stringify({ best: bad.best, bestSeason: bad.bestSeason, total: bad.totalBlooms, muted: bad.muted }));
  await odd.c.close();

  /* ---------- 3. file:// works offline ---------- */
  const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p3 = await ctx3.newPage();
  const errors3 = [];
  watchErrors(p3, errors3);
  await p3.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
  await p3.waitForFunction(() => !!window.Mistbloom);
  await p3.click('#startBtn');
  await p3.waitForFunction(() => window.Mistbloom.getState().mode === 'playing' && window.Mistbloom.getState().motes.length >= 1, null, { timeout: 3000 });
  check('game runs from file:// with no errors', errors3.length === 0 && (await stateOf(p3)).mode === 'playing', errors3.join(' | '));
  await ctx3.close();

  /* ---------- 4. phone layout and touch ---------- */
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p4 = await freshPage(ctx4, url, []);
  const errors4 = [];
  watchErrors(p4, errors4);
  await p4.waitForTimeout(500);
  const mobile = await p4.evaluate(() => {
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const stage = r(document.getElementById('stage'));
    const card = r(document.querySelector('.title-card'));
    const start = r(document.getElementById('startBtn'));
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
      stage,
      card,
      start,
    };
  });
  check('no page overflow on a 390x844 phone', mobile.scrollW <= mobile.vw && mobile.scrollH <= mobile.vh, JSON.stringify({ scrollW: mobile.scrollW, scrollH: mobile.scrollH }));
  check('stage fits the phone viewport', mobile.stage.l >= -0.5 && mobile.stage.t >= -0.5 && mobile.stage.r <= mobile.vw + 0.5 && mobile.stage.b <= mobile.vh + 0.5, JSON.stringify(mobile.stage));
  check('title card fits inside the stage', mobile.card.l >= mobile.stage.l - 0.5 && mobile.card.r <= mobile.stage.r + 0.5 && mobile.card.t >= mobile.stage.t - 0.5 && mobile.card.b <= mobile.stage.b + 0.5, JSON.stringify({ card: mobile.card, stage: mobile.stage }));
  check('start button is big enough to tap', mobile.start.w >= 110 && mobile.start.h >= 32, `w=${mobile.start.w.toFixed(1)} h=${mobile.start.h.toFixed(1)}`);
  await p4.focus('#startBtn');
  await p4.keyboard.press('Enter');
  await p4.waitForFunction(() => window.Mistbloom.getState().mode === 'playing' && window.Mistbloom.getState().motes.length >= 1, null, { timeout: 3000 });
  const mobileHud = await p4.evaluate(() => {
    const r = (sel) => {
      const b = document.querySelector(sel).getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const stage = r('#stage');
    return { stage, mute: r('#muteBtn'), pause: r('#pauseBtn'), hud: r('#hud') };
  });
  check('HUD buttons stay on screen and tappable on a phone', mobileHud.mute.w >= 30 && mobileHud.mute.h >= 30 && mobileHud.pause.w >= 30 && mobileHud.pause.h >= 30 && mobileHud.mute.r <= mobileHud.stage.r + 0.5 && mobileHud.pause.r <= mobileHud.stage.r + 0.5 && mobileHud.hud.l >= -0.5, JSON.stringify(mobileHud));
  const ms = await stateOf(p4);
  let tapped = false;
  if (ms.motes.length) {
    const p = await moteToScreen(p4, ms.motes[0]);
    await p4.touchscreen.tap(p.x, p.y);
    try {
      await p4.waitForFunction(() => window.Mistbloom.getState().score > 0, null, { timeout: 5000 });
      tapped = true;
    } catch (e) {
      tapped = false;
    }
  }
  check('a touch tap gathers a mote', tapped);
  check('no errors on the phone layout', errors4.length === 0, errors4.join(' | '));
  await ctx4.close();

  /* ---------- 5. offline, self-contained and no yellow ---------- */
  const external = requests.filter((u) => !u.startsWith(url));
  check('no network requests leave the local server', external.length === 0, external.join(' | '));
  const files = ['index.html', 'style.css', 'js/game.js'].map((f) => ({ f, text: fs.readFileSync(path.join(ROOT, f), 'utf8') }));
  const urlHits = files.filter((x) => /https?:\/\//i.test(x.text)).map((x) => x.f);
  check('game files contain no external URLs', urlHits.length === 0, urlHits.join(','));
  const scriptHits = files.filter((x) => /<script[^>]+src=["']https?:/i.test(x.text) || /@import\s+url/i.test(x.text)).map((x) => x.f);
  check('game files load no external scripts or styles', scriptHits.length === 0 && !/url\(/i.test(files[1].text), scriptHits.join(','));
  const yellow = [];
  let colorCount = 0;
  for (const { f, text } of files) {
    for (const m of text.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
      colorCount++;
      const { h, s, l } = hsl(m[0]);
      if (h >= 38 && h <= 72 && s > 0.3 && l > 0.12 && l < 0.92) yellow.push(`${f}:${m[0]}`);
    }
  }
  check('palette scan finds no yellow, gold or amber', yellow.length === 0 && colorCount > 40, `colors=${colorCount} hits=${yellow.join(',')}`);
  const rgbYellow = [];
  for (const { f, text } of files) {
    for (const m of text.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
      const [r, g, b] = [m[1], m[2], m[3]].map((v) => Number(v) / 255);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const d = max - min;
      if (d === 0) continue;
      const l = (max + min) / 2;
      const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      let h = 0;
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
      if (h >= 38 && h <= 72 && s > 0.3 && l > 0.12 && l < 0.92) rgbYellow.push(`${f}:${m[0]}`);
    }
  }
  check('rgba colours are free of yellow, gold and amber', rgbYellow.length === 0, rgbYellow.join(','));

  /* ---------- 6. the five screenshots ---------- */
  const expected = ['01-title.png', '02-mid-jar.png', '03-first-bloom.png', '04-garden-growing.png', '05-season-two.png'];
  const dims = expected.map((f) => ({ f, size: fs.existsSync(path.join(SHOTS, f)) ? pngSize(path.join(SHOTS, f)) : null }));
  const badShots = dims.filter((d) => !d.size || d.size.width !== 1280 || d.size.height !== 720);
  check('five screenshots exist at 1280x720', badShots.length === 0, dims.map((d) => `${d.f}:${d.size ? d.size.width + 'x' + d.size.height : 'missing'}`).join(' '));
  const uniqueBytes = new Set(dims.map((d) => (d.size ? d.size.bytes : 0)));
  check('screenshots show different moments', uniqueBytes.size === 5 && dims.every((d) => d.size && d.size.bytes > 30000), dims.map((d) => d.size ? d.size.bytes : 0).join(','));

  /* ---------- report ---------- */
  const failed = RESULTS.filter((r) => !r.ok);
  const report = { when: new Date().toISOString(), passed: RESULTS.length - failed.length, failed: failed.length, results: RESULTS };
  fs.writeFileSync(path.join(HERE, 'last-run.json'), JSON.stringify(report, null, 2));
  console.log(`\n${RESULTS.length - failed.length} passed, ${failed.length} failed, ${RESULTS.length} total`);
  if (failed.length) {
    console.log('FAILED:');
    for (const f of failed) console.log('  - ' + f.name + (f.detail ? ' -- ' + f.detail : ''));
  }
  if (errors.length) console.log('page errors: ' + errors.join(' | '));

  await browser.close();
  srv.close();
  process.exit(failed.length ? 1 : 0);
}

main().catch(async (e) => {
  console.error('TEST RUN CRASHED:', e && e.stack ? e.stack : e);
  if (browser) await browser.close().catch(() => {});
  process.exit(2);
});
