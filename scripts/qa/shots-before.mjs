/** 고치기 전 화면 캡처(커밋 1d6c045 의 화면용). 서버: npx vite -c scripts/qa/vite.config.ts */
import puppeteer from 'puppeteer-core';
import { SEED, LAST } from './seed.mjs';
const out = 'design/qa-cleanup';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(name, { ls = {}, tab, click = [] } = {}, w = 390) {
  const c = await b.createBrowserContext();
  const p = await c.newPage();
  await p.setViewport({ width: w, height: 844, deviceScaleFactor: 2 });
  await p.evaluateOnNewDocument((o) => { for (const k in o) localStorage.setItem(k, o[k]); }, ls);
  await p.goto('http://127.0.0.1:4622', { waitUntil: 'networkidle0' });
  const press = (sel, t) => p.evaluate((s, x) => [...document.querySelectorAll(s)].find((e) => e.innerText.includes(x))?.click(), sel, t);
  if (tab) await p.evaluate((x) => [...document.querySelectorAll('.tab')].find((e) => e.innerText.trim() === x).click(), tab);
  for (const t of click) { await press('button', t); await wait(250); }
  await wait(250);
  await p.screenshot({ path: `${out}/before-${name}.png`, fullPage: true });
  const box = await p.evaluate(() => [...document.querySelectorAll('.bonus-cta')].map((e) => `${e.innerText.replace(/\n/g, ' ')} y=${Math.round(e.getBoundingClientRect().top + scrollY)} h=${Math.round(e.getBoundingClientRect().height)}`));
  console.log(name, JSON.stringify(box), JSON.stringify(await p.evaluate(() => window.__qa.ads)));
  await c.close();
}
await shot('first');
await shot('calc', { ls: LAST });
await shot('calc-open', { ls: LAST, click: ['중도해지하면', '비과세 비교', '월별 추이'] });
await shot('goal', { tab: '목표' });
await shot('deposit', { tab: '예금' });
await shot('my-empty', { tab: '내 적금' });
await shot('my', { ls: SEED });
await shot('my-open', { ls: SEED, click: ['지금 해지하면', '월별 추이'] });
await b.close();
