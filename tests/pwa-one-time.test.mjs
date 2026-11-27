import { chromium } from 'playwright-core';
const browser=await chromium.connectOverCDP('http://127.0.0.1:9283');
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const page=await context.newPage(); await page.bringToFront();
await page.goto('https://utah-wizard-unavailable-iso.trycloudflare.com/',{waitUntil:'domcontentloaded',timeout:45000});
await page.waitForFunction(()=>Boolean(window.__NOIR8__?.game),{timeout:30000});
const info=await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready; const m=await (await fetch('./manifest.webmanifest')).json(); return {title:document.title,scope:r.scope,active:Boolean(r.active),apple:document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content,manifest:m.name,display:m.display};});
console.log(info);
await browser.close();
