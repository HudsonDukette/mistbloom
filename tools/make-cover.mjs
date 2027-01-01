/*
 * Renders tools/cover.html to cover.png at 630x500 with headless Chromium.
 * Run: node tools/make-cover.mjs
 */
import { chromium } from '../tests/node_modules/playwright/index.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 630, height: 500 }, deviceScaleFactor: 1 });
await page.goto('file://' + path.join(HERE, 'cover.html'), { waitUntil: 'load' });
await page.waitForFunction(() => window.__coverReady === true);
await page.screenshot({ path: path.join(ROOT, 'cover.png'), clip: { x: 0, y: 0, width: 630, height: 500 } });
await browser.close();
console.log('wrote cover.png (630x500)');
