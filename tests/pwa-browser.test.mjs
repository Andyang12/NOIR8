import { chromium } from 'playwright-core';
const browser=await chromium.connectOverCDP('http://127.0.0.1:9283');
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const page=await context.newPage(); await page.bringToFront();
await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>Boolean(window.__NOIR8__?.game),{timeout:20000});
const meta=await page.evaluate(()=>({
  secure:isSecureContext,
  manifest:document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
  appleCapable:document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content,
  appleIcon:document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
  theme:document.querySelector('meta[name="theme-color"]')?.content,
  sw: 'serviceWorker' in navigator
}));
console.log('meta',meta);
const manifest=await page.evaluate(async()=>{const r=await fetch('./manifest.webmanifest');return r.json()});
console.log('manifest',{name:manifest.name,start:manifest.start_url,display:manifest.display,icons:manifest.icons.length});
let swState='not-registered';
try {
  swState=await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready; return {scope:r.scope,active:Boolean(r.active),controller:Boolean(navigator.serviceWorker.controller)}});
} catch(e) { swState=String(e); }
console.log('sw',swState);
const cache=await page.evaluate(async()=>{const keys=await caches.keys(); const details={}; for(const k of keys){const c=await caches.open(k); details[k]=(await c.keys()).map(r=>new URL(r.url).pathname)} return details;});
console.log('cache',cache);
await page.waitForTimeout(800);
await context.setOffline(true);
let offline=false;
try { await page.reload({waitUntil:'domcontentloaded',timeout:15000}); await page.waitForFunction(()=>Boolean(window.__NOIR8__?.game),{timeout:15000}); offline=true; } catch(e) { console.log('offline error',e.message); }
console.log('offline',offline);
await context.setOffline(false);
await page.screenshot({path:'shots/pwa-mobile.png',timeout:60000});
await browser.close();
