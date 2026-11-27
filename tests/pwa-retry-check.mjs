import { chromium } from 'playwright-core';
const browser=await chromium.connectOverCDP('http://127.0.0.1:9283');
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const page=await context.newPage(); await page.bringToFront();
await page.goto('https://chuck-outstanding-stan-matches.trycloudflare.com/',{waitUntil:'domcontentloaded',timeout:45000});
await page.waitForFunction(()=>Boolean(window.__NOIR8__?.game),{timeout:30000});
console.log(await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;return {active:Boolean(r.active),scope:r.scope,controller:Boolean(navigator.serviceWorker.controller),app:Boolean(window.__NOIR8__.game)}}));
await browser.close();
