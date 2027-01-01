/*
 * Mistbloom — a calm moonlit garden game.
 * Plain JavaScript, no libraries, no external files. All art is drawn in code on one canvas.
 *
 * Loop: drift your cloud through floating motes -> they lean in and follow -> fill the dew jar
 * -> a flower blooms in the garden -> grow 12 flowers to finish a season and open the next.
 * There is no timer and no losing. Best score, best season and sound setting save in localStorage.
 */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ constants */

  const W = 1280;
  const H = 720;
  const SEASON_SIZE = 12;
  const KEY = 'mistbloom.save.v1';
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(4)})`;
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------ palette */

  // Every colour lives in indigo, teal, mint, lavender, rose, coral or cyan. No yellow, gold or amber.
  const FLOWERS = {
    rose: { a: '#ff6f91', b: '#ffb0c4', c: '#ffe3ec' },
    coral: { a: '#ff8a7a', b: '#ffb8ab', c: '#ffe6e0' },
    mint: { a: '#6ff0c8', b: '#b3f8e3', c: '#e6fff7' },
    lavender: { a: '#b08cff', b: '#d5c3ff', c: '#f0e9ff' },
    cyan: { a: '#5ad8ff', b: '#a6ebff', c: '#e4f9ff' },
    white: { a: '#e9e5ff', b: '#f6f4ff', c: '#ffffff' },
  };

  const THEMES = [
    {
      name: 'Moonmint',
      sky: ['#070b24', '#0d1b3f', '#123c50'],
      moon: '#eaf6ff',
      halo: '#9be9ff',
      hillFar: '#103647',
      hillNear: '#0c2838',
      soil: ['#142540', '#0e1c33'],
      grass: '#2c8f8a',
      rim: '#8ef0e0',
      accent: '#ff6f91',
      kinds: ['mint', 'cyan', 'rose', 'white'],
    },
    {
      name: 'Rosewater',
      sky: ['#120a2b', '#251241', '#3b1e52'],
      moon: '#ffeef6',
      halo: '#ff9ab5',
      hillFar: '#3a2152',
      hillNear: '#2a1740',
      soil: ['#241a40', '#1a1232'],
      grass: '#b05a8f',
      rim: '#ffb0c4',
      accent: '#6ff0c8',
      kinds: ['rose', 'coral', 'white', 'lavender'],
    },
    {
      name: 'Lavender Dusk',
      sky: ['#0a0a2a', '#1a1550', '#2f2a78'],
      moon: '#f3efff',
      halo: '#b08cff',
      hillFar: '#2a2670',
      hillNear: '#1e1b56',
      soil: ['#1d1a48', '#141238'],
      grass: '#7a6ee0',
      rim: '#d5c3ff',
      accent: '#5ad8ff',
      kinds: ['lavender', 'white', 'cyan', 'rose'],
    },
    {
      name: 'Blue Hour',
      sky: ['#041020', '#082a44', '#0c4a5e'],
      moon: '#e9fbff',
      halo: '#5ad8ff',
      hillFar: '#0b3a4d',
      hillNear: '#082c3d',
      soil: ['#0f2c3e', '#0a2131'],
      grass: '#2aa7b8',
      rim: '#a6ebff',
      accent: '#ff8a7a',
      kinds: ['cyan', 'mint', 'coral', 'white'],
    },
  ];

  /* ------------------------------------------------------------------ dom */

  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const titleScreen = $('titleScreen');
  const pauseScreen = $('pauseScreen');
  const startBtn = $('startBtn');
  const resumeBtn = $('resumeBtn');
  const restartBtn = $('restartBtn');
  const muteBtn = $('muteBtn');
  const pauseBtn = $('pauseBtn');
  const jarFill = $('jarFill');
  const jarTrack = $('jarTrack');
  const flowBadge = $('flowBadge');
  const bannerEl = $('banner');
  const titleBest = $('titleBest');
  const pauseSummary = $('pauseSummary');

  /* ------------------------------------------------------------------ save */

  function defaultSave() {
    return { best: 0, bestSeason: 1, totalBlooms: 0, muted: false };
  }

  function loadSave() {
    const out = defaultSave();
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return out;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return out;
      if (Number.isFinite(d.best) && d.best >= 0) out.best = Math.floor(Math.min(d.best, 1e12));
      if (Number.isFinite(d.bestSeason) && d.bestSeason >= 1) out.bestSeason = Math.floor(Math.min(d.bestSeason, 9999));
      if (Number.isFinite(d.totalBlooms) && d.totalBlooms >= 0) out.totalBlooms = Math.floor(Math.min(d.totalBlooms, 1e9));
      out.muted = d.muted === true;
    } catch (e) {
      /* bad save data falls back to defaults */
    }
    return out;
  }

  let save = loadSave();
  let saveDirty = false;
  let saveTimer = 0;

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
      saveDirty = false;
    } catch (e) {
      /* storage may be blocked; the game still plays */
    }
  }

  /* ------------------------------------------------------------------ sound (WebAudio only) */

  const Sound = (() => {
    let actx = null;
    let master = null;

    function ensure() {
      if (actx) return actx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        actx = new AC();
        master = actx.createGain();
        master.gain.value = 0.5;
        master.connect(actx.destination);
      } catch (e) {
        actx = null;
      }
      return actx;
    }

    function resume() {
      if (actx && actx.state === 'suspended') {
        try {
          const p = actx.resume();
          if (p && p.catch) p.catch(() => {});
        } catch (e) {
          /* ignore */
        }
      }
    }

    function note(freq, when, dur, vol, type) {
      if (!actx || save.muted) return;
      try {
        const t0 = actx.currentTime + when;
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(vol, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g);
        g.connect(master);
        o.start(t0);
        o.stop(t0 + dur + 0.06);
      } catch (e) {
        /* ignore audio glitches */
      }
    }

    const SCALE = [0, 2, 4, 7, 9];

    return {
      wake() {
        if (ensure()) resume();
      },
      ui() {
        if (save.muted || !ensure()) return;
        resume();
        note(587.33, 0, 0.22, 0.08, 'sine');
        note(783.99, 0.05, 0.28, 0.06, 'sine');
      },
      collect(chain) {
        if (save.muted || !ensure()) return;
        resume();
        const step = Math.min(11, Math.max(0, chain - 1));
        const semis = SCALE[step % 5] + 12 * Math.floor(step / 5);
        const freq = 392 * Math.pow(2, semis / 12);
        note(freq, 0, 0.34, 0.11, 'sine');
        note(freq * 2, 0.01, 0.2, 0.03, 'sine');
      },
      bloom() {
        if (save.muted || !ensure()) return;
        resume();
        const arp = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        arp.forEach((f, i) => note(f, i * 0.075, 0.75, 0.11, 'sine'));
        note(261.63, 0, 0.7, 0.07, 'triangle');
      },
      season() {
        if (save.muted || !ensure()) return;
        resume();
        const arp = [392, 523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
        arp.forEach((f, i) => note(f, i * 0.095, 1.05, 0.1, 'sine'));
        note(196, 0, 1.2, 0.08, 'triangle');
        note(293.66, 0.1, 1.2, 0.05, 'triangle');
      },
    };
  })();

  /* ------------------------------------------------------------------ state */

  let mode = 'title'; // 'title' | 'playing' | 'paused'
  let time = 0;
  let lastTs = 0;
  let dpr = 1;

  let season = 1;
  let seasonBlooms = 0;
  let blooms = 0;
  let score = 0;
  let dew = 0;
  let flowChain = 0;
  let flowTimer = 0;
  let flowBestMult = 1;

  let motes = [];
  let particles = [];
  let texts = [];
  let flowers = [];
  let trail = [];
  let cloud = { x: 560, y: 300, r: 58, trailT: 0 };
  let pointer = { x: 560, y: 300 };
  let pointerActive = false;
  let keys = { left: false, right: false, up: false, down: false };

  let spawnTimer = 0.15;
  let jarPulse = 0;
  let bloomFlash = 0;
  let bannerTimer = 0;
  let uiCache = {};

  const dewNeedNow = () => 6 + Math.min(8, (season - 1) * 2);
  const currentTheme = () => THEMES[(season - 1) % THEMES.length];
  const currentMult = () => 1 + Math.min(9, Math.floor(flowChain / 2));

  function spotFor(i) {
    const row = i % 2;
    const col = Math.floor(i / 2);
    return { x: (row ? 242 : 152) + col * 184, y: row ? 678 : 636, front: row === 1 };
  }

  /* ------------------------------------------------------------------ static scene data */

  const stars = (() => {
    const r = mulberry32(20270101);
    const arr = [];
    for (let i = 0; i < 118; i++) {
      arr.push({
        x: r() * W,
        y: Math.pow(r(), 1.35) * 480,
        s: 0.6 + r() * 1.5,
        ph: r() * TAU,
        sp: 0.6 + r() * 1.9,
        tone: r() < 0.5 ? '#ffffff' : r() < 0.5 ? '#c9c2ff' : '#9be9ff',
        big: r() < 0.09,
      });
    }
    return arr;
  })();

  const grass = (() => {
    const r = mulberry32(77001);
    const arr = [];
    for (let i = 0; i < 132; i++) {
      arr.push({ x: r() * W, h: 7 + r() * 13, lean: r() * 2 - 1 });
    }
    return arr;
  })();

  const lichen = (() => {
    const r = mulberry32(55002);
    const arr = [];
    for (let i = 0; i < 30; i++) {
      arr.push({ x: r() * W, y: 640 + r() * 74, r: 1.5 + r() * 3.5, ph: r() * TAU });
    }
    return arr;
  })();

  const wisps = (() => {
    const r = mulberry32(99003);
    const arr = [];
    for (let i = 0; i < 16; i++) {
      arr.push({ x: r() * W, y: r() * H, s: 1 + r() * 2.2, spd: 5 + r() * 12, ph: r() * TAU, tone: r() < 0.5 ? '#a6f7de' : '#9be9ff' });
    }
    return arr;
  })();

  /* ------------------------------------------------------------------ fx helpers */

  function addSpark(x, y, color, speed) {
    if (particles.length > 420) return;
    const a = rand(0, TAU);
    const s = rand(0.3, 1) * (speed || 80);
    const life = rand(0.35, 0.8);
    particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 12, life, max: life, size: rand(1.5, 3.1), color, rot: 0, vr: 0 });
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) addSpark(x, y, color);
  }

  function addRing(x, y, color, size) {
    if (particles.length > 420) return;
    particles.push({ kind: 'ring', x, y, vx: 0, vy: 0, life: 0.5, max: 0.5, size, color, rot: 0, vr: 0 });
  }

  function addPetal(x, y, color) {
    if (particles.length > 420) return;
    const life = rand(1.3, 2.3);
    particles.push({ kind: 'petal', x, y, vx: rand(-34, 34), vy: rand(8, 38), life, max: life, size: rand(4.5, 8), color, rot: rand(0, TAU), vr: rand(-2.6, 2.6) });
  }

  function petalBurst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      addPetal(x + rand(-16, 16), y + rand(-16, 16), Math.random() < 0.3 ? '#ffffff' : color);
    }
  }

  function addText(x, y, text, color, size) {
    const life = 1.35;
    texts.push({ x: clamp(x, 90, W - 90), y, text, color, size: size || 18, life, max: life });
  }

  function showBanner(text, dur) {
    bannerEl.textContent = text;
    bannerEl.classList.add('show');
    bannerTimer = dur || 2.8;
  }

  /* ------------------------------------------------------------------ motes */

  // Both mote kinds add dew and score at once. Prisms are rarer and worth more.
  function spawnMote(initial) {
    const prismChance = Math.min(0.24, 0.14 + (season - 1) * 0.012);
    const prism = Math.random() < prismChance;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const speed = rand(24, 46) + Math.min(20, (season - 1) * 3);
    let x;
    let y;
    if (initial) {
      x = rand(120, W - 120);
      y = rand(140, 445);
    } else {
      x = rand(95, W - 95);
      y = rand(135, 455);
    }
    motes.push({
      type: prism ? 'prism' : 'dew',
      x,
      y,
      vx: dir * speed,
      vy: rand(-9, 9),
      r: prism ? 15 : 11,
      dew: prism ? 3 : 1,
      pts: prism ? 35 : 10,
      wob: rand(0, TAU),
      wobAmp: rand(5, 16),
      wobSpd: rand(0.5, 1.3),
      spin: rand(0, TAU),
      age: 0,
      magnet: false,
      dead: false,
      ghost: !!initial,
    });
  }

  function spawnInitialMote(x, y, prism) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    motes.push({
      type: prism ? 'prism' : 'dew',
      x,
      y,
      vx: dir * rand(22, 38),
      vy: rand(-8, 8),
      r: prism ? 15 : 11,
      dew: prism ? 3 : 1,
      pts: prism ? 35 : 10,
      wob: rand(0, TAU),
      wobAmp: rand(5, 14),
      wobSpd: rand(0.5, 1.2),
      spin: rand(0, TAU),
      age: 0,
      magnet: false,
      dead: false,
      ghost: false,
    });
  }

  /* ------------------------------------------------------------------ game actions */

  function collectMote(m) {
    flowChain = flowTimer > 0 ? flowChain + 1 : 1;
    flowTimer = 2.4;
    const mult = currentMult();
    if (mult > flowBestMult) flowBestMult = mult;
    const pts = Math.round(m.pts * mult);
    const prism = m.type === 'prism';
    score += pts;
    dew += m.dew;
    if (score > save.best) {
      save.best = score;
      saveDirty = true;
    }
    Sound.collect(flowChain);
    burst(m.x, m.y, prism ? '#ffb0c4' : '#9be9ff', prism ? 11 : 7);
    addRing(m.x, m.y, prism ? '#ff9ab5' : '#5ad8ff', prism ? 13 : 9);
    addText(m.x, m.y - 16, '+' + pts, prism ? '#ffd9e3' : '#cdf5ff', 17 + Math.min(6, mult));
    jarPulse = Math.min(1, jarPulse + 0.5);
    while (dew >= dewNeedNow()) {
      dew -= dewNeedNow();
      bloom();
    }
  }

  function bloom() {
    const idx = seasonBlooms;
    const spot = spotFor(idx);
    const theme = currentTheme();
    const kinds = theme.kinds;
    const kind = kinds[(idx + (idx >> 1) + season) % kinds.length];
    const bonus = 30 + (season - 1) * 20;
    blooms++;
    seasonBlooms++;
    score += bonus;
    save.totalBlooms++;
    if (score > save.best) save.best = score;
    saveDirty = true;

    const f = {
      x: spot.x,
      y: spot.y,
      kind,
      age: 0,
      height: rand(84, 112),
      r: rand(15, 20) * (spot.front ? 1.08 : 1),
      phase: rand(0, TAU),
      petals: 5 + ((Math.random() * 3) | 0),
      leaving: 0,
    };
    flowers.push(f);

    const headX = f.x;
    const headY = f.y - f.height;
    petalBurst(headX, headY, FLOWERS[kind].a, 14);
    addRing(headX, headY, FLOWERS[kind].b, 15);
    addText(headX, headY - 28, 'Bloom! +' + bonus, '#ffffff', 20);
    for (let i = 0; i < 6; i++) addSpark(f.x + rand(-28, 28), f.y - rand(0, 16), '#a6f7de');
    bloomFlash = 1;
    jarPulse = 1;
    Sound.bloom();

    if (seasonBlooms >= SEASON_SIZE) seasonUp();
  }

  function seasonUp() {
    const finished = season;
    const bonus = 120 * finished;
    score += bonus;
    if (score > save.best) save.best = score;
    if (season + 1 > save.bestSeason) save.bestSeason = season + 1;
    saveDirty = true;

    for (const f of flowers) {
      petalBurst(f.x, f.y - f.height, FLOWERS[f.kind].a, 8);
      addRing(f.x, f.y - f.height, FLOWERS[f.kind].b, 16);
    }
    flowers = [];
    season += 1;
    seasonBlooms = 0;
    dew = 0;
    persist();

    const theme = currentTheme();
    showBanner(`Season ${finished} complete! +${bonus} bonus · ${theme.name} opens`, 3.6);
    bloomFlash = 1;
    Sound.season();
    const tones = ['#ff9ab5', '#d5c3ff', '#a6f7de', '#9be9ff', '#ffffff'];
    for (let i = 0; i < 44; i++) addPetal(rand(0, W), rand(110, 430), pick(tones));
  }

  /* ------------------------------------------------------------------ fx update */

  function updateFx(dt) {
    jarPulse = Math.max(0, jarPulse - dt * 2.8);
    bloomFlash = Math.max(0, bloomFlash - dt * 1.7);
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) bannerEl.classList.remove('show');
    }
    for (const p of trail) p.life -= dt;
    trail = trail.filter((p) => p.life > 0);

    for (const p of particles) {
      p.life -= dt;
      if (p.kind === 'spark') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 46 * dt;
        p.vx *= 1 - Math.min(1, 1.6 * dt);
      } else if (p.kind === 'petal') {
        p.x += (p.vx + Math.sin(time * 2 + p.rot) * 16) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }
    }
    particles = particles.filter((p) => p.life > 0);

    for (const t of texts) {
      t.life -= dt;
      t.y -= 30 * dt;
    }
    texts = texts.filter((t) => t.life > 0);
  }

  function updateTrail(dt) {
    cloud.trailT -= dt;
    if (cloud.trailT <= 0) {
      cloud.trailT = 0.05;
      trail.push({ x: cloud.x, y: cloud.y, life: 0.55, max: 0.55 });
      if (trail.length > 14) trail.shift();
    }
  }

  /* ------------------------------------------------------------------ update: playing */

  function updatePlaying(dt) {
    time += dt;

    // cloud control: keys win while held, otherwise the cloud eases after the pointer
    const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (kx || ky) {
      const len = Math.hypot(kx, ky) || 1;
      cloud.x += (kx / len) * 540 * dt;
      cloud.y += (ky / len) * 540 * dt;
      pointerActive = false;
    } else if (pointerActive) {
      const k = 1 - Math.exp(-dt * 14);
      cloud.x = lerp(cloud.x, pointer.x, k);
      cloud.y = lerp(cloud.y, pointer.y, k);
    }
    cloud.x = clamp(cloud.x, 70, W - 70);
    cloud.y = clamp(cloud.y, 125, 470);
    updateTrail(dt);

    // spawn motes
    const maxMotes = Math.min(16, 7 + season * 2);
    spawnTimer -= dt;
    if (spawnTimer <= 0 && motes.length < maxMotes) {
      spawnMote(false);
      const base = Math.max(0.3, 0.62 - (season - 1) * 0.035);
      spawnTimer = base * rand(0.78, 1.22);
    }

    // motes: drift, lean in, follow, collect
    const pullR = cloud.r + 10;
    for (const m of motes) {
      m.age += dt;
      const dx = cloud.x - m.x;
      const dy = cloud.y - m.y;
      const d2 = dx * dx + dy * dy;
      if (!m.magnet && d2 < (pullR + m.r) * (pullR + m.r)) m.magnet = true;
      if (m.magnet) {
        const k = Math.min(1, dt * 8.5);
        m.x += dx * k;
        m.y += dy * k;
        if (d2 < 26 * 26) {
          collectMote(m);
          m.dead = true;
        }
      } else {
        m.x += m.vx * dt;
        m.y += m.vy * dt + Math.sin(time * m.wobSpd + m.wob) * m.wobAmp * dt;
        if (m.x < -80 || m.x > W + 80 || m.y < 60 || m.y > 560) m.dead = true;
        if (m.y < 125) m.vy = Math.abs(m.vy) + 5;
        if (m.y > 470) m.vy = -Math.abs(m.vy) - 5;
      }
    }
    motes = motes.filter((m) => !m.dead);

    // flow decays when you slow down
    if (flowTimer > 0) {
      flowTimer -= dt;
      if (flowTimer <= 0) {
        flowTimer = 0;
        flowChain = 0;
      }
    }

    // flowers settle in
    for (const f of flowers) f.age += dt;

    updateFx(dt);

    if (saveDirty) {
      saveTimer += dt;
      if (saveTimer > 2) {
        saveTimer = 0;
        persist();
      }
    }
  }

  /* ------------------------------------------------------------------ update: title (attract mode) */

  function updateTitle(dt) {
    time += dt;
    cloud.x = 640 + Math.sin(time * 0.32) * 250;
    cloud.y = 296 + Math.sin(time * 0.66) * 62;
    updateTrail(dt);

    for (const m of motes) {
      m.age += dt;
      m.x += m.vx * 0.4 * dt + Math.sin(time * 0.5 + m.wob) * 10 * dt;
      m.y += m.vy * dt - 4 * dt + Math.cos(time * m.wobSpd + m.wob) * 8 * dt;
      if (m.x < -60 || m.x > W + 60 || m.y < 80 || m.y > 500) m.dead = true;
    }
    motes = motes.filter((m) => !m.dead);
    if (motes.length < 9) spawnMote(true);
    if (motes.length > 12) motes.length = 12;

    for (const f of flowers) f.age = Math.min(1.2, f.age + dt);
    updateFx(dt);
  }

  /* ------------------------------------------------------------------ mode changes */

  function syncStageClass() {
    stage.className = mode === 'playing' ? 'is-playing' : mode === 'paused' ? 'is-paused' : 'is-title';
  }

  function updateMuteBtn() {
    muteBtn.classList.toggle('is-off', save.muted);
    muteBtn.setAttribute('aria-pressed', save.muted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', save.muted ? 'Unmute sound' : 'Mute sound');
  }

  function updateTitleText() {
    if (save.best > 0) {
      titleBest.textContent = `Best score · ${save.best} · Best season · ${save.bestSeason} · Blooms grown · ${save.totalBlooms}`;
    } else {
      titleBest.textContent = 'Your first bloom is a few seconds away.';
    }
  }

  function resetAttract() {
    season = 1;
    seasonBlooms = 0;
    blooms = 0;
    score = 0;
    dew = 0;
    flowChain = 0;
    flowTimer = 0;
    flowBestMult = 1;
    motes = [];
    particles = [];
    texts = [];
    trail = [];
    bannersOff();
    cloud.x = 560;
    cloud.y = 300;
    cloud.trailT = 0;

    // showcase garden so the title screen shows what blooms look like
    flowers = [];
    const theme = THEMES[0];
    for (let i = 0; i < SEASON_SIZE; i++) {
      const spot = spotFor(i);
      flowers.push({
        x: spot.x,
        y: spot.y,
        kind: theme.kinds[(i + (i >> 1) + 1) % theme.kinds.length],
        age: 1.2,
        height: 84 + ((i * 37) % 26),
        r: (15 + ((i * 13) % 6)) * (spot.front ? 1.08 : 1),
        phase: i * 1.7,
        petals: 5 + (i % 3),
        leaving: 0,
      });
    }
    for (let i = 0; i < 9; i++) spawnMote(true);
  }

  function bannersOff() {
    bannerEl.classList.remove('show');
    bannerTimer = 0;
    flowBadge.classList.remove('show');
  }

  function enterTitle() {
    mode = 'title';
    syncStageClass();
    titleScreen.classList.remove('hidden');
    pauseScreen.classList.add('hidden');
    pauseScreen.setAttribute('aria-hidden', 'true');
    resetAttract();
    updateTitleText();
    updateMuteBtn();
  }

  function startRun() {
    Sound.wake();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    mode = 'playing';
    syncStageClass();
    titleScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    pauseScreen.setAttribute('aria-hidden', 'true');

    season = 1;
    seasonBlooms = 0;
    blooms = 0;
    score = 0;
    dew = 0;
    flowChain = 0;
    flowTimer = 0;
    flowBestMult = 1;
    motes = [];
    particles = [];
    texts = [];
    trail = [];
    flowers = [];
    jarPulse = 0;
    bloomFlash = 0;
    bannersOff();

    cloud.x = W / 2;
    cloud.y = 330;
    cloud.trailT = 0;
    pointer.x = cloud.x;
    pointer.y = cloud.y;
    pointerActive = false;
    keys = { left: false, right: false, up: false, down: false };

    // two motes nearby so the first dew lands right away
    spawnInitialMote(W / 2 + 170, 286, false);
    spawnInitialMote(W / 2 - 190, 372, false);
    spawnTimer = 0.12;
    uiCache = {};
    showBanner(`Season 1 · ${currentTheme().name}`, 2.4);
  }

  function pause() {
    if (mode !== 'playing') return;
    mode = 'paused';
    syncStageClass();
    pauseSummary.textContent = `Season ${season} · ${seasonBlooms} of ${SEASON_SIZE} blooms · Score ${score}`;
    pauseScreen.classList.remove('hidden');
    pauseScreen.setAttribute('aria-hidden', 'false');
    persist();
  }

  function resume() {
    if (mode !== 'paused') return;
    mode = 'playing';
    syncStageClass();
    pauseScreen.classList.add('hidden');
    pauseScreen.setAttribute('aria-hidden', 'true');
    Sound.wake();
  }

  function toggleMute() {
    save.muted = !save.muted;
    persist();
    updateMuteBtn();
    if (!save.muted) Sound.ui();
  }

  /* ------------------------------------------------------------------ input */

  function eventToWorld(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  }

  function onPointer(e) {
    if (mode !== 'playing') return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    const p = eventToWorld(e);
    if (!p) return;
    pointer.x = clamp(p.x, 0, W);
    pointer.y = clamp(p.y, 0, H);
    pointerActive = true;
  }

  const KEYMAP = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
  };

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyM') {
      toggleMute();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (mode === 'playing') {
        e.preventDefault();
        pause();
      } else if (mode === 'paused') {
        e.preventDefault();
        resume();
      }
      return;
    }
    if (mode === 'title') {
      if ((e.code === 'Enter' || e.code === 'Space') && document.activeElement !== startBtn) {
        e.preventDefault();
        startRun();
      }
      return;
    }
    if (mode === 'playing' && KEYMAP[e.code]) {
      keys[KEYMAP[e.code]] = true;
      pointerActive = false;
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
  });

  window.addEventListener('blur', () => {
    keys = { left: false, right: false, up: false, down: false };
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (mode === 'playing') pause();
      else persist();
    }
  });

  window.addEventListener('pagehide', persist);

  startBtn.addEventListener('click', () => {
    Sound.wake();
    Sound.ui();
    startRun();
  });
  resumeBtn.addEventListener('click', () => {
    Sound.ui();
    resume();
  });
  restartBtn.addEventListener('click', () => {
    Sound.ui();
    startRun();
  });
  muteBtn.addEventListener('click', toggleMute);
  pauseBtn.addEventListener('click', () => {
    if (mode === 'playing') {
      Sound.ui();
      pause();
    }
  });

  stage.addEventListener('pointermove', onPointer, { passive: true });
  stage.addEventListener('pointerdown', onPointer, { passive: true });

  /* ------------------------------------------------------------------ canvas sizing */

  function fitCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(W * dpr);
    const h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  window.addEventListener('resize', fitCanvas);

  /* ------------------------------------------------------------------ drawing */

  function gardenTop(x) {
    return 612 + Math.sin(x * 0.004 + 1.3) * 6;
  }

  function hillY(x, base, amp, f, ph) {
    return base + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.4 + ph * 1.9) * amp * 0.32;
  }

  function quadPoint(x0, y0, cx, cy, x1, y1, t) {
    const u = 1 - t;
    return { x: u * u * x0 + 2 * u * t * cx + t * t * x1, y: u * u * y0 + 2 * u * t * cy + t * t * y1 };
  }

  function drawSky(th) {
    const g = ctx.createLinearGradient(0, 0, 0, 620);
    g.addColorStop(0, th.sky[0]);
    g.addColorStop(0.55, th.sky[1]);
    g.addColorStop(1, th.sky[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const hg = ctx.createRadialGradient(640, 605, 40, 640, 605, 700);
    hg.addColorStop(0, hexA(th.rim, 0.16));
    hg.addColorStop(0.45, hexA(th.rim, 0.05));
    hg.addColorStop(0.8, hexA(th.rim, 0.012));
    hg.addColorStop(1, hexA(th.rim, 0));
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, H);
  }

  function drawStars() {
    for (const st of stars) {
      const a = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(time * st.sp + st.ph));
      ctx.fillStyle = hexA(st.tone, a);
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.s, 0, TAU);
      ctx.fill();
      if (st.big) {
        ctx.strokeStyle = hexA(st.tone, a * 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(st.x - st.s * 4, st.y);
        ctx.lineTo(st.x + st.s * 4, st.y);
        ctx.moveTo(st.x, st.y - st.s * 4);
        ctx.lineTo(st.x, st.y + st.s * 4);
        ctx.stroke();
      }
    }
  }

  function drawWisps() {
    for (const w of wisps) {
      const y = (((w.y - time * w.spd) % (H + 40)) + H + 40) % (H + 40) - 20;
      const x = w.x + Math.sin(time * 0.4 + w.ph) * 22;
      const a = 0.12 + 0.12 * Math.sin(time * 0.9 + w.ph);
      ctx.fillStyle = hexA(w.tone, Math.max(0, a));
      ctx.beginPath();
      ctx.arc(x, y, w.s, 0, TAU);
      ctx.fill();
    }
  }

  function drawMoon(th) {
    const mx = 1062;
    const my = 138;
    const R = 54;
    let g = ctx.createRadialGradient(mx, my, R * 0.6, mx, my, 270);
    g.addColorStop(0, hexA(th.halo, 0.4));
    g.addColorStop(0.45, hexA(th.halo, 0.12));
    g.addColorStop(1, hexA(th.halo, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mx, my, 270, 0, TAU);
    ctx.fill();

    g = ctx.createRadialGradient(mx - 18, my - 20, 6, mx, my, R);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, th.moon);
    g.addColorStop(1, hexA(th.halo, 0.72));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mx, my, R, 0, TAU);
    ctx.fill();

    ctx.fillStyle = hexA('#1a2246', 0.085);
    ctx.beginPath();
    ctx.ellipse(mx - 17, my - 9, 14, 10, 0.4, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mx + 15, my + 14, 9, 7, -0.3, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mx + 8, my - 23, 6, 5, 0.2, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = hexA('#ffffff', 0.5);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mx, my, R - 1.2, -2.4, -0.4);
    ctx.stroke();
  }

  function drawHills(th) {
    const layers = [
      { base: 578, amp: 28, f: 0.0042, ph: 0.6, col: th.hillFar, rim: 0.7 },
      { base: 606, amp: 18, f: 0.0063, ph: 2.4, col: th.hillNear, rim: 1 },
    ];
    for (const l of layers) {
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) ctx.lineTo(x, hillY(x, l.base, l.amp, l.f, l.ph));
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = l.col;
      ctx.fill();

      ctx.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const y = hillY(x, l.base, l.amp, l.f, l.ph);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = hexA(th.rim, 0.16 * l.rim);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawPetalHead(r, kind, petals, rot) {
    const col = FLOWERS[kind];
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 3.4);
    glow.addColorStop(0, hexA(col.b, 0.4));
    glow.addColorStop(1, hexA(col.b, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 3.4, 0, TAU);
    ctx.fill();

    ctx.rotate(rot);
    for (let pass = 0; pass < 2; pass++) {
      const rr = pass === 0 ? r : r * 0.62;
      const off = pass === 0 ? 0 : Math.PI / petals;
      for (let i = 0; i < petals; i++) {
        ctx.save();
        ctx.rotate(off + (i / petals) * TAU);
        const pg = ctx.createLinearGradient(0, -rr * 0.2, 0, -rr * 1.95);
        pg.addColorStop(0, pass === 0 ? col.a : col.b);
        pg.addColorStop(1, pass === 0 ? col.b : col.c);
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(0, -rr * 1.02, rr * 0.44, rr * 0.92, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = hexA(col.c, 0.32);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }

    const cg = ctx.createRadialGradient(-r * 0.1, -r * 0.1, 1, 0, 0, r * 0.5);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(1, col.c);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, TAU);
    ctx.fill();

    ctx.fillStyle = hexA(col.a, 0.9);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + rot;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25, r * 0.07, 0, TAU);
      ctx.fill();
    }
  }

  function drawFlower(f) {
    const grow = clamp(easeOutBack(clamp(f.age / 0.6, 0, 1)), 0, 1.12);
    if (grow <= 0.001) return;
    const h = f.height * grow;
    const sway = Math.sin(time * 1.1 + f.phase) * 5 * grow;
    const bx = f.x;
    const by = f.y;
    const hx = f.x + sway;
    const hy = f.y - h;
    const cx = bx + sway * 0.35;
    const cy = by - h * 0.55;

    ctx.fillStyle = hexA('#030714', 0.4);
    ctx.beginPath();
    ctx.ellipse(bx, by + 4, 18, 5, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#3f9c92';
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.6 * grow;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(cx, cy, hx, hy);
    ctx.stroke();

    const leaves = [
      [0.34, -1, 18],
      [0.58, 1, 15],
    ];
    for (const [t, side, len] of leaves) {
      const p = quadPoint(bx, by, cx, cy, hx, hy, t);
      const hl = len * grow;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(side * (0.9 + Math.sin(time * 1.3 + f.phase + t) * 0.08));
      const lg = ctx.createLinearGradient(0, 0, side * hl, 0);
      lg.addColorStop(0, '#3f9c92');
      lg.addColorStop(1, '#8ef0d2');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse((side * hl) / 2, 0, hl * 0.55, hl * 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(Math.sin(time * 0.8 + f.phase) * 0.09);
    ctx.scale(grow, grow);
    drawPetalHead(f.r, f.kind, f.petals, time * 0.05 + f.phase);
    ctx.restore();
  }

  function drawGarden(th) {
    const g = ctx.createLinearGradient(0, 600, 0, H);
    g.addColorStop(0, th.soil[0]);
    g.addColorStop(1, th.soil[1]);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, gardenTop(x));
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();

    ctx.beginPath();
    for (let x = 0; x <= W; x += 20) {
      const y = gardenTop(x);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = hexA(th.rim, 0.26);
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const b of grass) {
      const y = gardenTop(b.x) + 1;
      const tipX = b.x + b.lean * 9 + Math.sin(time * 1.2 + b.x * 0.02) * 2;
      ctx.beginPath();
      ctx.moveTo(b.x - 2.2, y);
      ctx.quadraticCurveTo(b.x + b.lean * 4, y - b.h * 0.6, tipX, y - b.h);
      ctx.quadraticCurveTo(b.x + b.lean * 4 + 2.4, y - b.h * 0.5, b.x + 2.4, y);
      ctx.closePath();
      ctx.fillStyle = hexA(th.grass, 0.62);
      ctx.fill();
    }

    for (const d of lichen) {
      ctx.fillStyle = hexA(th.rim, 0.09 + 0.07 * Math.sin(time * 0.8 + d.ph));
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }

    const sorted = flowers.slice().sort((a, b) => a.y - b.y);
    for (const f of sorted) drawFlower(f);
  }

  function drawMotes() {
    for (const m of motes) {
      const prism = m.type === 'prism';
      const glow = prism ? '#ff8fb3' : '#5ad8ff';
      const core = prism ? '#fff1f7' : '#e6fbff';
      const R = m.r * (1 + 0.08 * Math.sin(time * 4 + m.spin));
      const boost = m.magnet ? 1.22 : 1;

      if (!m.ghost && !m.magnet) {
        const sp = Math.hypot(m.vx, m.vy) || 1;
        const tx = m.x - (m.vx / sp) * 26;
        const ty = m.y - (m.vy / sp) * 26;
        const lg = ctx.createLinearGradient(m.x, m.y, tx, ty);
        lg.addColorStop(0, hexA(glow, 0.34));
        lg.addColorStop(1, hexA(glow, 0));
        ctx.strokeStyle = lg;
        ctx.lineWidth = R * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      const g = ctx.createRadialGradient(m.x, m.y, 1, m.x, m.y, R * 3.4 * boost);
      g.addColorStop(0, hexA(glow, 0.52));
      g.addColorStop(0.45, hexA(glow, 0.15));
      g.addColorStop(1, hexA(glow, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(m.x, m.y, R * 3.4 * boost, 0, TAU);
      ctx.fill();

      const cg = ctx.createRadialGradient(m.x - R * 0.3, m.y - R * 0.3, 1, m.x, m.y, R);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.6, core);
      cg.addColorStop(1, hexA(glow, 0.9));
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(m.x, m.y, R * boost, 0, TAU);
      ctx.fill();

      if (prism) {
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.spin + time * 0.8);
        ctx.fillStyle = hexA('#ffffff', 0.85);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const rr = i % 2 === 0 ? R * 2.25 : R * 0.44;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = hexA('#ffffff', 0.9);
        ctx.beginPath();
        ctx.arc(m.x - R * 0.32, m.y - R * 0.34, R * 0.28, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawTrail() {
    for (const p of trail) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = hexA('#d5c3ff', 0.1 * a);
      ctx.beginPath();
      ctx.arc(p.x, p.y + 6, 30 * a + 8, 0, TAU);
      ctx.fill();
    }
  }

  function drawCloud() {
    const bob = Math.sin(time * 1.7) * 4;
    const cx = cloud.x;
    const cy = cloud.y + bob;

    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 150);
    g.addColorStop(0, hexA('#9be9ff', 0.2));
    g.addColorStop(1, hexA('#9be9ff', 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 150, 0, TAU);
    ctx.fill();

    if (mode === 'playing') {
      ctx.strokeStyle = hexA('#d5c3ff', 0.12 + 0.04 * Math.sin(time * 3));
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, cloud.r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const puffs = [
      [0, -4, 42],
      [-36, 8, 28],
      [36, 8, 30],
      [-14, -18, 30],
      [18, -16, 26],
      [-54, 18, 17],
      [56, 16, 19],
    ];
    ctx.save();
    ctx.shadowColor = 'rgba(155,233,255,.55)';
    ctx.shadowBlur = 26;
    for (const [ox, oy, r] of puffs) {
      const pg = ctx.createRadialGradient(cx + ox - r * 0.3, cy + oy - r * 0.35, r * 0.1, cx + ox, cy + oy, r);
      pg.addColorStop(0, 'rgba(255,255,255,.93)');
      pg.addColorStop(0.55, 'rgba(216,207,255,.8)');
      pg.addColorStop(1, 'rgba(150,150,230,.38)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    const fx = pointerActive && mode === 'playing' ? clamp((pointer.x - cloud.x) / 260, -1, 1) * 2.5 : 0;
    const fy = pointerActive && mode === 'playing' ? clamp((pointer.y - cloud.y) / 260, -1, 1) * 2 : 0;

    ctx.fillStyle = 'rgba(255,154,181,.38)';
    ctx.beginPath();
    ctx.ellipse(cx - 26, cy + 9, 7, 4.5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + 26, cy + 9, 7, 4.5, 0, 0, TAU);
    ctx.fill();

    const blink = time % 4.3 < 0.11;
    ctx.strokeStyle = '#1c2450';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const ex of [-12, 12]) {
      if (blink) {
        ctx.beginPath();
        ctx.moveTo(cx + ex - 4, cy);
        ctx.lineTo(cx + ex + 4, cy);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1c2450';
        ctx.beginPath();
        ctx.ellipse(cx + ex + fx, cy - 1 + fy, 3.4, 4.6, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + ex + fx - 1.1, cy - 2.4 + fy, 1.2, 0, TAU);
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.arc(cx + fx * 0.5, cy + 6 + fy, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  function drawParticles() {
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'ring') {
        const t = 1 - a;
        const rr = p.size + p.size * 2.6 * t;
        ctx.strokeStyle = hexA(p.color, 0.7 * a);
        ctx.lineWidth = 2.5 * a + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'petal') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = hexA(p.color, 0.9 * a);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = hexA(p.color, 0.9 * a);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawTexts() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(5,8,26,.75)';
    ctx.shadowBlur = 8;
    for (const t of texts) {
      const a = clamp(t.life / t.max, 0, 1);
      ctx.font = `700 ${t.size}px Georgia, "Times New Roman", serif`;
      ctx.fillStyle = hexA(t.color, a);
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
  }

  function drawFinish() {
    let g = ctx.createLinearGradient(0, 0, 0, 130);
    g.addColorStop(0, 'rgba(4,7,22,.6)');
    g.addColorStop(1, 'rgba(4,7,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 130);

    g = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.36, W / 2, H * 0.5, H * 0.98);
    g.addColorStop(0, 'rgba(3,5,18,0)');
    g.addColorStop(1, 'rgba(3,5,18,.58)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    if (bloomFlash > 0.01) {
      ctx.fillStyle = hexA('#9be9ff', 0.1 * bloomFlash);
      ctx.fillRect(0, 0, W, H);
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const th = currentTheme();
    drawSky(th);
    drawStars();
    drawWisps();
    drawMoon(th);
    drawHills(th);
    drawGarden(th);
    drawMotes();
    drawTrail();
    drawCloud();
    drawParticles();
    drawTexts();
    drawFinish();
  }

  /* ------------------------------------------------------------------ hud */

  function setText(id, value) {
    if (uiCache[id] === value) return;
    uiCache[id] = value;
    const el = $(id);
    if (el) el.textContent = value;
  }

  function updateHud() {
    const need = dewNeedNow();
    const th = currentTheme();
    setText('scoreVal', String(score));
    setText('bestVal', String(Math.max(save.best, score)));
    setText('bloomVal', `${seasonBlooms} / ${SEASON_SIZE}`);
    setText('dewText', `${dew} / ${need}`);
    setText('seasonNum', `Season ${season}`);
    setText('seasonName', th.name);

    const pct = clamp(dew / need, 0, 1) * 100;
    if (uiCache.pct !== pct) {
      uiCache.pct = pct;
      jarFill.style.width = pct.toFixed(1) + '%';
    }
    const aria = `${dew}/${need}`;
    if (uiCache.aria !== aria) {
      uiCache.aria = aria;
      jarTrack.setAttribute('aria-valuenow', String(dew));
      jarTrack.setAttribute('aria-valuemax', String(need));
    }
    if (uiCache.pulse !== jarPulse) {
      uiCache.pulse = jarPulse;
      jarTrack.style.transform = `scale(${(1 + jarPulse * 0.05).toFixed(3)})`;
    }

    const mult = currentMult();
    const showFlow = mode === 'playing' && flowTimer > 0 && mult >= 2;
    const badgeText = `Flow ×${mult}`;
    if (uiCache.flow !== (showFlow ? badgeText : '')) {
      uiCache.flow = showFlow ? badgeText : '';
      flowBadge.classList.toggle('show', showFlow);
      if (showFlow) flowBadge.textContent = badgeText;
    }
  }

  /* ------------------------------------------------------------------ main loop */

  function frame(ts) {
    window.requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);

    if (mode === 'playing') updatePlaying(dt);
    else if (mode === 'title') updateTitle(dt);

    draw();
    updateHud();
  }

  /* ------------------------------------------------------------------ public API (used by tests) */

  window.Mistbloom = {
    version: 1,
    getState() {
      return {
        mode,
        season,
        seasonName: currentTheme().name,
        seasonSize: SEASON_SIZE,
        seasonBlooms,
        blooms,
        score,
        best: Math.max(save.best, score),
        savedBest: save.best,
        bestSeason: save.bestSeason,
        totalBlooms: save.totalBlooms,
        dew,
        dewNeed: dewNeedNow(),
        flowChain,
        flowMult: currentMult(),
        flowTimer,
        muted: save.muted,
        cloud: { x: cloud.x, y: cloud.y, r: cloud.r },
        pointerActive,
        motes: motes.map((m) => ({ x: m.x, y: m.y, type: m.type, dew: m.dew, pts: m.pts, magnet: m.magnet })),
        flowers: flowers.map((f) => ({ x: f.x, y: f.y, kind: f.kind, age: f.age })),
        particles: particles.length,
        texts: texts.map((t) => t.text),
        time,
      };
    },
    start: startRun,
    pause,
    resume,
    toggleMute,
    newGarden() {
      startRun();
    },
  };

  /* ------------------------------------------------------------------ boot */

  fitCanvas();
  enterTitle();
  window.requestAnimationFrame(frame);
})();
