import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9283');
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text().slice(0, 200));
});

await page.bringToFront();
await page.goto('http://127.0.0.1:8765/NOIR8.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean(window.__NOIR8__?.game), { timeout: 20000 });
await page.click('#startAI');
await page.waitForSelector('#aiModal:not(.is-hidden)');
const levels = await page.locator('[data-ai-level]').count();
console.log('levels', levels);
await page.screenshot({ path: 'shots/ai-levels.png', timeout: 60000 });
await page.click('[data-ai-level="easy"]');
await page.waitForFunction(() => window.__NOIR8__.game.mode === 'ai');
await page.waitForTimeout(700);

const info = await page.evaluate(() => {
  const game = window.__NOIR8__.game;
  return {
    mode: game.mode,
    difficulty: game.aiDifficulty,
    players: game.players.map((player) => player.name),
    brand: document.querySelector('#brandMode').textContent,
    current: game.current,
    powerDisabled: getComputedStyle(document.querySelector('#powerPanel')).pointerEvents,
  };
});
console.log('start', info);

// Shoot away from the rack: this produces a foul, so the AI gets ball-in-hand.
await page.evaluate(() => {
  window.__NOIR8__.game.aimAngle = Math.PI;
});
await page.keyboard.down('Space');
await page.waitForTimeout(750);
await page.keyboard.up('Space');
await page.bringToFront();
await page.waitForFunction(() => window.__NOIR8__.game.shotCount >= 1, null, { timeout: 10000 });
await page.bringToFront();
await page.waitForFunction(
  () => window.__NOIR8__.game.shotCount >= 2,
  null,
  { timeout: 45000 },
);
const afterAI = await page.evaluate(() => {
  const game = window.__NOIR8__.game;
  return {
    shotCount: game.shotCount,
    current: game.current,
    phase: game.phase,
    players: game.players.map((player) => ({ name: player.name, group: player.group })),
    potted: [...game.pottedIds],
  };
});
console.log('afterAI', afterAI);
await page.screenshot({ path: 'shots/ai-turn.png', timeout: 60000 });

// Confirm a second level starts with the correct label.
await page.evaluate(() => window.__NOIR8__.game.goHome());
await page.waitForTimeout(400);
await page.click('#startAI');
await page.click('[data-ai-level="hard"]');
await page.waitForFunction(() => window.__NOIR8__.game.aiDifficulty === 'hard');
const hard = await page.evaluate(() => ({
  difficulty: window.__NOIR8__.game.aiDifficulty,
  players: window.__NOIR8__.game.players.map((player) => player.name),
  brand: document.querySelector('#brandMode').textContent,
}));
console.log('hard', hard);
console.log('errors', errors);
await browser.close();



