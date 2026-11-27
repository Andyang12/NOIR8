import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9283');

async function makePage(initScript) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(initScript);
  const page = await context.newPage();
  await page.bringToFront();
  await page.goto('http://127.0.0.1:8765/NOIR8.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__NOIR8__?.game), { timeout: 20000 });
  return { context, page };
}

const host = await makePage(() => {
  window.NoirNative = {
    getWsUrl: () => 'ws://127.0.0.1:8799/ws',
    getLanUrl: () => 'http://127.0.0.1:8766',
    findRoomHost: () => 'ws://127.0.0.1:8799/ws',
  };
});
await host.page.click('#openOnline');
await host.page.waitForTimeout(600);
await host.page.click('#btnCreateRoom');
await host.page.waitForFunction(() => {
  const code = document.querySelector('#roomCodeDisplay')?.textContent.trim();
  return code && code !== '----' && code.length === 4;
}, null, { timeout: 15000 });
const roomCode = (await host.page.locator('#roomCodeDisplay').textContent()).trim();
console.log('host room', roomCode);

const guest = await makePage(() => {
  window.NoirNative = {
    getWsUrl: () => 'ws://127.0.0.1:8798/ws',
    getLanUrl: () => 'http://127.0.0.1:8766',
    findRoomHost: () => 'ws://127.0.0.1:8799/ws',
  };
});
await guest.page.click('#openOnline');
await guest.page.waitForTimeout(500);
await guest.page.fill('#roomCodeInput', roomCode);
await guest.page.click('#btnJoinRoom');
try {
  await guest.page.waitForFunction(() => {
    const code = document.querySelector('#roomCodeDisplay')?.textContent.trim();
    return code && code !== '----' && code.length === 4;
  }, null, { timeout: 20000 });
  console.log('guest joined', (await guest.page.locator('#roomCodeDisplay').textContent()).trim());
} catch (error) {
  console.log('guest join failed', error.message);
}
const state = await guest.page.evaluate(() => ({
  role: window.__NOIR8__.online.role,
  room: window.__NOIR8__.online.roomCode,
  status: document.querySelector('#onlineStatusText')?.textContent,
}));
console.log('guest state', state);
const hostState = await host.page.evaluate(() => ({
  role: window.__NOIR8__.online.role,
  room: window.__NOIR8__.online.roomCode,
  peer: window.__NOIR8__.online.peerPresent,
  status: document.querySelector('#onlineStatusText')?.textContent,
}));
console.log('host state', hostState);
await browser.close();
