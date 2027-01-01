# Mistbloom

A small, relaxing garden game for the browser. Drift a cloud through floating motes, fill the dew jar and watch flowers bloom under the moon. Plain HTML, CSS and JavaScript: no build step, no libraries, no external files.

## What it is

- **Collect motes:** move the cloud with the mouse, touch, arrow keys or WASD. Motes inside the cloud's ring lean in, follow and pop.
  - Dew mote (cyan): 1 dew, 10 points.
  - Prism mote (rose): 3 dew, 35 points. Rarer.
- **Flow:** collect again within 2.4 seconds to raise the chain. Each pair of quick pickups raises the multiplier: ×2 at 2 pickups, ×3 at 4, up to ×10 at 18. A badge shows the current multiplier. Pause and the chain resets.
- **Dew jar and blooms:** the jar needs 6 dew in season 1 and grows by 2 per season, up to 14. A full jar blooms one flower in the garden and pays a flat bonus: 30 points in season 1, +20 per season after.
- **Seasons:** grow 12 flowers to finish a season. You get a 120 × season bonus, the garden sweeps into petals, and the next theme opens:

| Season | Theme | Palette | Flowers |
| --- | --- | --- | --- |
| 1 | Moonmint | indigo, teal, mint | mint, cyan, rose, white |
| 2 | Rosewater | plum, rose, lavender | rose, coral, white, lavender |
| 3 | Lavender Dusk | indigo, violet | lavender, white, cyan, rose |
| 4 | Blue Hour | navy, cyan | cyan, mint, coral, white |

  The themes repeat after season 4, and each season spawns motes a little faster and in larger numbers.
- **Feel:** there is no timer and no losing. Motes are worth 1 to 3 dew, so the first flower blooms about ten seconds in and a season takes about a minute of steady gathering.
- **Saving:** best score, best season, total blooms and the mute setting are stored in `localStorage` under `mistbloom.save.v1`. Bad save data falls back to a fresh save.

## How to run

Open `index.html` in any modern browser, or serve this folder with any static file server:

```
python3 -m http.server 8000
# then open http://localhost:8000/
```

The itch build is `mistbloom-itch.zip`. It holds `index.html`, `style.css` and `js/game.js` at the zip root, ready to unzip and play.

## Controls

| Input | Action |
| --- | --- |
| Move the mouse / drag on the scene | Guide the cloud (it eases after the pointer) |
| Arrow keys or `WASD` | Steer the cloud |
| `M` or the note button | Mute / unmute sound |
| `Esc` or `P`, or the pause button | Pause / resume |
| `Enter` or `Space` on the title screen | Begin the garden |
| Pause card: **Keep blooming** / **New garden** | Resume, or start a fresh run and keep your best score |

## How to test

The test suite drives headless Chromium with Playwright, using real mouse moves, real taps, real key presses and real `localStorage`. It also writes the five screenshots at 1280x720.

```
cd tests
npm install
npx playwright install chromium
node mistbloom.spec.mjs
```

It checks:

- the page loads with no console errors, over HTTP and from `file://`;
- the title screen shows, the HUD is hidden there, and the start button begins a run in season 1 (Moonmint, 6 dew jar);
- real mouse movement over a mote gathers it, gives feedback, and fills the dew jar;
- filling the jar blooms a flower, pays the bonus and updates the HUD;
- quick gathering raises the Flow multiplier, the badge appears, and Flow lapses when you stop;
- arrow keys and WASD move the cloud;
- Esc, P, the pause button and the resume button pause and resume, and the world freezes while paused;
- the mute button and `M` toggle sound and save the setting;
- **New garden** resets the run but keeps the best score;
- a full season plays to 12 blooms with the real mouse, the season banner appears, season 2 opens as Rosewater with an 8 dew jar, and the garden sweeps clean;
- save and load work across a reload, and bad save data falls back safely;
- the phone layout at 390x844 has no overflow, the card fits the stage, controls are big enough to tap and a touch tap gathers a mote;
- the game makes no network requests and game files contain no external URLs;
- the stylesheet and canvas palettes have no yellow, gold or amber;
- five screenshots exist at 1280x720 and `cover.png` renders at 630x500.

`node tools/make-cover.mjs` renders `cover.png`. `node tools/verify.mjs` checks the deliverable files and `PAGE.md`.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `style.css`, `js/game.js` | The game |
| `mistbloom-itch.zip` | Upload build for itch.io |
| `cover.png` | 630x500 cover image |
| `screenshots/` | Five 1280x720 screenshots |
| `PAGE.md` | itch.io page copy: pitch, controls, features, tags, genre, price, AI note |
| `tests/` | Playwright test suite and `last-run.json` |
| `tools/` | Cover renderer, deliverable check, cover page |
| `.github/workflows/render-art.yml` | Renders cover and screenshots, runs tests, builds the zip and commits them |

AI was used for code, graphics and text.
