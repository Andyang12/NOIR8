import { chromium } from 'playwright-core';
const browser=await chromium.connectOverCDP('http://127.0.0.1:9283');
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const page=await context.newPage(); await page.bringToFront();
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160))});
await page.goto('https://nav-rebel-zus-cornell.trycloudflare.com/',{waitUntil:'domcontentloaded',timeout:45000});
await page.waitForFunction(()=>Boolean(window.__NOIR8__?.game),{timeout:30000});
console.log('loaded',await page.title());
let sw='';
try { sw=await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;return {scope:r.scope,active:Boolean(r.active),controller:Boolean(navigator.serviceWorker.controller)}}); } catch(e){ sw=String(e); }
console.log('sw',sw);
await page.click('#openOnline'); await page.waitForTimeout(900);
console.log('onlineOpen',await page.locator('#onlineModal').evaluate(el=>!el.classList.contains('is-hidden')));
await page.click('#btnCreateRoom');
try { await page.waitForFunction(()=>{const t=document.querySelector('#roomCodeDisplay')?.textContent.trim();return t&&t.length===4&&t!=='----'},{timeout:15000}); console.log('room',await page.locator('#roomCodeDisplay').textContent()); } catch(e){ console.log('room error',e.message); }
await page.screenshot({path:'shots/pwa-tunnel.png',timeout:60000});
console.log('errors',errors);
await browser.close();
