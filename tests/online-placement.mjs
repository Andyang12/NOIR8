import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP(process.env.CDP_ENDPOINT || 'http://127.0.0.1:9246');
const context = browser.contexts()[0] ?? await browser.newContext();
const host = await context.newPage();
const guest = await context.newPage();
for (const page of [host, guest]) {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
const errors = [];
for (const [label, page] of [['host', host], ['guest', guest]]) {
  page.on('pageerror', (e) => errors.push(`${label}: ${e.stack || e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label}: ${m.text()}`); });
}
const st = (page) => page.evaluate(() => {
  const g = window.__NOIR8__.game;
  return {
    phase: g.phase,
    current: g.current,
    shotCount: g.shotCount,
    cueActive: g.cueBall.active,
    cue: g.cueBall.position.toArray().map((v) => Number(v.toFixed(3))),
    hand: g.handPlacement,
    hint: document.querySelector('#hintText').textContent,
    online: { started: window.__NOIR8__.online.started, peer: window.__NOIR8__.online.peerPresent },
  };
});
const charge = async (page, delay = 500) => {
  await page.keyboard.down('Space');
  await page.waitForTimeout(60);
  await page.evaluate((d) => { window.__NOIR8__.game.chargeStartedAt = performance.now() - d; }, delay);
  await page.waitForTimeout(60);
  await page.keyboard.up('Space');
};

await host.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await guest.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await host.waitForFunction(() => Boolean(window.__NOIR8__));
await guest.waitForFunction(() => Boolean(window.__NOIR8__));
await host.bringToFront();
await host.click('#openOnline');
await host.waitForFunction(() => !document.querySelector('#onlineModal').classList.contains('is-hidden'));
await host.click('#btnCreateRoom');
await host.waitForFunction(() => {
  const t = document.querySelector('#roomCodeDisplay').textContent.trim();
  return t.length === 4 && t !== '----';
}, { timeout: 8000 });
const code = (await host.locator('#roomCodeDisplay').textContent()).trim();
await guest.bringToFront();
await guest.click('#openOnline');
await guest.waitForFunction(() => !document.querySelector('#onlineModal').classList.contains('is-hidden'));
await guest.fill('#roomCodeInput', code);
await guest.click('#btnJoinRoom');
await guest.waitForFunction((c) => document.querySelector('#roomCodeDisplay').textContent.trim() === c, code, { timeout: 8000 });
await host.bringToFront();
await host.waitForFunction(() => !document.querySelector('#btnStartOnline').disabled, { timeout: 8000 });
await host.click('#btnStartOnline');
await host.waitForFunction(() => window.__NOIR8__.game.phase === 'aiming', { timeout: 8000 });
await guest.waitForFunction(() => window.__NOIR8__.online.started, { timeout: 8000 });

const target = await host.evaluate(() => {
  const g = window.__NOIR8__.game;
  const p = g.balls[1].mesh.position.clone().project(g.camera);
  return { x: (p.x * .5 + .5) * innerWidth, y: (-p.y * .5 + .5) * innerHeight };
});
await host.mouse.move(target.x, target.y);
await host.evaluate(() => document.activeElement?.blur());
await charge(host, 500);
await host.waitForFunction(() => window.__NOIR8__.game.shotCount === 1, { timeout: 5000 });
await host.waitForFunction(() => window.__NOIR8__.game.phase === 'simulating', { timeout: 8000 });
await host.evaluate(() => {
  const g = window.__NOIR8__.game;
  if (g.shotData) {
    g.shotData.firstContact = null;
    g.shotData.potted = [];
  }
  g.resolveShotForTest();
  window.__NOIR8__.online.tickSync(true);
});
await host.waitForFunction(() => window.__NOIR8__.game.current === 1 && window.__NOIR8__.game.phase === 'waitingOpponentPlacement', { timeout: 8000 });
await guest.waitForFunction(() => window.__NOIR8__.game.phase === 'ballInHand', { timeout: 8000 });
console.log('before placement', { host: await st(host), guest: await st(guest) });
const guestInfo = await guest.evaluate(() => {
  const g = window.__NOIR8__.game;
  const point = g.handPlacement;
  const v = g.cueBall.position.clone();
  v.set(point.x, 0.81, point.z).project(g.camera);
  return {
    point,
    screen: { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight },
  };
});
console.log('guest placement', guestInfo);
await guest.bringToFront();
await guest.mouse.click(guestInfo.screen.x, guestInfo.screen.y);
await guest.waitForTimeout(250);
console.log('guest after place click', await st(guest));
await host.bringToFront();
await host.waitForFunction(() => window.__NOIR8__.game.cueBall.active, { timeout: 8000 });
await host.evaluate(() => window.__NOIR8__.online.tickSync(true));
await guest.bringToFront();
await guest.waitForFunction(() => window.__NOIR8__.game.phase === 'aiming', { timeout: 8000 });
console.log('after placement', { host: await st(host), guest: await st(guest) });

console.log('errors', errors);
await browser.close();
if (errors.length) process.exitCode = 1;
