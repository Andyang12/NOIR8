import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP(process.env.CDP_ENDPOINT || 'http://127.0.0.1:9244');
const context = browser.contexts()[0] ?? await browser.newContext();
const host = await context.newPage();
const guest = await context.newPage();
for (const page of [host, guest]) {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
const errors = [];
for (const [label, page] of [['host', host], ['guest', guest]]) {
  page.on('pageerror', (error) => errors.push(`${label}: ${error.stack || error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${label}: ${message.text()}`);
  });
}
const st = (page) => page.evaluate(() => {
  const g = window.__NOIR8__.game;
  return {
    phase: g.phase,
    role: g.onlineRole,
    current: g.current,
    shotCount: g.shotCount,
    groups: g.players.map((p) => p.group),
    cue: g.cueBall.position.toArray().map((v) => Number(v.toFixed(3))),
    online: {
      role: window.__NOIR8__.online.role,
      room: window.__NOIR8__.online.roomCode,
      peer: window.__NOIR8__.online.peerPresent,
      started: window.__NOIR8__.online.started,
    },
    modal: !document.querySelector('#onlineModal').classList.contains('is-hidden'),
    hint: document.querySelector('#hintText').textContent,
    startDisabled: document.querySelector('#btnStartOnline').disabled,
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
  const text = document.querySelector('#roomCodeDisplay').textContent.trim();
  return text.length === 4 && text !== '----';
}, { timeout: 8000 });
const code = (await host.locator('#roomCodeDisplay').textContent()).trim();
console.log('room', code);

await guest.bringToFront();
await guest.click('#openOnline');
await guest.waitForFunction(() => !document.querySelector('#onlineModal').classList.contains('is-hidden'));
await guest.fill('#roomCodeInput', code);
await guest.click('#btnJoinRoom');
await guest.waitForFunction((c) => document.querySelector('#roomCodeDisplay').textContent.trim() === c, code, { timeout: 8000 });
await host.bringToFront();
await host.waitForFunction(() => !document.querySelector('#btnStartOnline').disabled, { timeout: 8000 });
console.log('before start', { host: await st(host), guest: await st(guest) });
await host.click('#btnStartOnline');
await host.waitForFunction(() => window.__NOIR8__.online.started && window.__NOIR8__.game.phase === 'aiming', { timeout: 8000 });
await guest.waitForFunction(() => window.__NOIR8__.online.started && window.__NOIR8__.game.onlineRole === 'guest', { timeout: 8000 });
console.log('started', { host: await st(host), guest: await st(guest) });

// Host break.
const target = await host.evaluate(() => {
  const g = window.__NOIR8__.game;
  const p = g.balls[1].mesh.position.clone().project(g.camera);
  return { x: (p.x * .5 + .5) * innerWidth, y: (-p.y * .5 + .5) * innerHeight };
});
await host.mouse.move(target.x, target.y);
await host.evaluate(() => document.activeElement?.blur());
await charge(host, 650);
await host.waitForFunction(() => window.__NOIR8__.game.shotCount === 1, { timeout: 5000 });
await host.waitForFunction(() => window.__NOIR8__.game.phase === 'simulating', { timeout: 8000 });
await guest.waitForTimeout(500);
console.log('synced shot', { host: await st(host), guest: await st(guest) });

// Resolve the break deterministically for the turn-handoff test.
await host.evaluate(() => {
  const g = window.__NOIR8__.game;
  if (g.shotData) {
    g.shotData.firstContact = 1;
    g.shotData.potted = [];
  }
  g.resolveShotForTest();
  window.__NOIR8__.online.tickSync(true);
});
await host.waitForFunction(() => window.__NOIR8__.game.current === 1, { timeout: 8000 });
await guest.waitForFunction(() => window.__NOIR8__.game.phase === 'aiming', { timeout: 8000 });
const hostTurn = await st(host);
const guestTurn = await st(guest);
console.log('turn switched', { host: hostTurn, guest: guestTurn });

// Host must not be able to shoot on guest's turn.
const before = hostTurn.shotCount;
await host.bringToFront();
await host.evaluate(() => document.activeElement?.blur());
await charge(host, 300);
await host.waitForTimeout(500);
console.log('host ignored', (await st(host)).shotCount === before);

// Guest shoots through the real input and relay path.
await guest.bringToFront();
await guest.waitForTimeout(250);
await guest.evaluate(() => {
  const g = window.__NOIR8__.game;
  g.aimAngle = 0.18;
  document.activeElement?.blur();
});
const guestBefore = await st(guest);
if (guestBefore.phase === 'aiming') {
  await charge(guest, 420);
  console.log('guest after release', await st(guest));
  await host.bringToFront();
  await host.waitForFunction((n) => window.__NOIR8__.game.shotCount > n, before, { timeout: 8000 });
  console.log('host got guest shot', await st(host));
} else {
  console.log('guest phase not aiming', guestBefore.phase);
}

// Closing the guest should notify the host and return it to the waiting room.
const hostShotCount = (await st(host)).shotCount;
await guest.close();
await host.bringToFront();
await host.waitForFunction(() => !window.__NOIR8__.online.started && !window.__NOIR8__.online.peerPresent, { timeout: 8000 });
await host.waitForTimeout(300);
console.log('after guest left', { host: await st(host), shotCountUnchanged: hostShotCount === (await st(host)).shotCount });

console.log('errors', errors);
await browser.close();
if (errors.length) process.exitCode = 1;
