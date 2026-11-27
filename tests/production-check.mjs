import { chromium } from 'playwright-core';
import fs from 'node:fs';

const browser = await chromium.connectOverCDP(process.env.CDP_ENDPOINT || 'http://127.0.0.1:9247');
const context = browser.contexts()[0] ?? await browser.newContext();
const host = await context.newPage();
const guest = await context.newPage();
for (const page of [host, guest]) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
const errors = [];
for (const [label, page] of [['host', host], ['guest', guest]]) {
  page.on('pageerror', (e) => errors.push(`${label}: ${e.stack || e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label}: ${m.text()}`); });
}
await host.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await guest.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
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
await guest.waitForFunction(() => window.__NOIR8__.game.onlineRole === 'guest', { timeout: 8000 });
await host.waitForTimeout(400);
await host.screenshot({ path: 'shots/online-host-game.png', timeout: 60000 });
fs.mkdirSync('shots', { recursive: true });
console.log('production online', {
  code,
  host: await host.evaluate(() => ({
    role: window.__NOIR8__.game.onlineRole,
    phase: window.__NOIR8__.game.phase,
    room: window.__NOIR8__.online.roomCode,
    badge: document.querySelector('#onlineBadge').className,
  })),
  guest: await guest.evaluate(() => ({
    role: window.__NOIR8__.game.onlineRole,
    phase: window.__NOIR8__.game.phase,
    room: window.__NOIR8__.online.roomCode,
  })),
});
await guest.close();
await host.bringToFront();
await host.waitForFunction(() => !window.__NOIR8__.online.peerPresent, { timeout: 8000 });
console.log('peer left handled', await host.evaluate(() => ({
  started: window.__NOIR8__.online.started,
  peer: window.__NOIR8__.online.peerPresent,
  modal: !document.querySelector('#onlineModal').classList.contains('is-hidden'),
})));
console.log('errors', errors);
await browser.close();
if (errors.length) process.exitCode = 1;
