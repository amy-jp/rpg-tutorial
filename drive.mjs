import { chromium } from 'playwright';

const SHOTS = '/home/tibi/projects/game-tutorial-series/articles/img';
const fs = await import('node:fs');
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

const errors = [];
// A 404 on saves/run is the documented "this player has no save yet" signal on a
// first visit. The browser logs it regardless; it is not a failure.
const EXPECTED = /404.*saves\/run|Failed to load resource: the server responded with a status of 404/;
page.on('console', m => { if (m.type() === 'error' && !EXPECTED.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));

const status = () => page.textContent('#status');

// --- First visit: brand new anonymous player ---
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
console.log('1. first visit status:', JSON.stringify(await status()));
await page.screenshot({ path: `${SHOTS}/01-first-run.png` });

// Read the hero's spawn position straight out of the running scene.
const readPos = () => page.evaluate(() => {
  const g = window.__game;
  const s = g.scene.getScene('World');
  return { x: Math.round(s.hero.x), y: Math.round(s.hero.y) };
});

const spawn = await readPos();
console.log('2. spawn position:', spawn);

// --- Walk east for a while ---
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1200);
await page.keyboard.up('ArrowRight');
await page.keyboard.down('ArrowDown');
await page.waitForTimeout(600);
await page.keyboard.up('ArrowDown');
await page.waitForTimeout(1500); // let the debounced save land

const moved = await readPos();
console.log('3. after walking:', moved);
await page.screenshot({ path: `${SHOTS}/02-walked.png` });

// --- Reload: same browser context, so the same anonymous device id ---
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
const restored = await readPos();
console.log('4. after reload:', restored);
console.log('5. reload status:', JSON.stringify(await status()));
await page.screenshot({ path: `${SHOTS}/03-restored.png` });

const dx = Math.abs(restored.x - moved.x), dy = Math.abs(restored.y - moved.y);
const ok = dx <= 2 && dy <= 2 && (moved.x !== spawn.x || moved.y !== spawn.y);
console.log(`\nRESULT: ${ok ? 'PASS' : 'FAIL'} — restored within (${dx},${dy}) px of where we stopped`);
if (errors.length) console.log('CONSOLE ERRORS:\n' + errors.join('\n'));

await browser.close();
process.exit(ok && errors.length === 0 ? 0 : 1);
