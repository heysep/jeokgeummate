/**
 * 화면 캡처 + 끊긴 줄·넘침·겹침 측정. 서버: npx vite -c scripts/qa/vite.config.ts
 * 결과: design/qa-cleanup/after-<화면>-<폭>.png (320·390 저장, 360·430 은 재기만 한다)
 */
import puppeteer from 'puppeteer-core';
import { LAST, SEED, SEED_BIG, SEED_ONE } from './seed.mjs';
const out = 'design/qa-cleanup';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const SCREENS = {
  first: {},
  'first-ready': { click: ['30만원'], wait: 9500 },
  'first-answer': { click: ['30만원', '만기 금액 보기'] },
  'calc-ready': { ls: LAST, wait: 9500 },
  calc: { ls: LAST },
  'calc-open': { ls: LAST, details: true, click: ['중도해지', '과세와 비교', '월별 금액'], fill: { '해지 시점': '10', '중도해지 이율': '1.5' } },
  'calc-big': { ls: SEED_BIG, tab: '적금', details: true },
  'sheet-money': { ls: LAST, click: ['50만원'] },
  'sheet-rate': { ls: LAST, click: ['연 4%'] },
  'sheet-tax': { ls: LAST, click: ['비과세'] },
  goal: { tab: '목표' },
  deposit: { tab: '예금', details: true },
  'my-empty': { tab: '내 적금' },
  'my-one': { ls: SEED_ONE },
  my: { ls: SEED },
  'my-open': { ls: SEED, details: true, click: ['지금 해지하면', '월별 금액', '납입했어요', '적금 추가'], fill: { '중도해지 이율': '1.5' } },
  'my-big': { ls: SEED_BIG, details: true },
};
for (const [name, o] of Object.entries(SCREENS))
  for (const w of [320, 360, 390, 430]) {
    const c = await b.createBrowserContext();
    const p = await c.newPage();
    p.on('pageerror', (e) => { bad++; console.log('ERR', name, w, e.message); });
    await p.setViewport({ width: w, height: 844, deviceScaleFactor: 2 });
    await p.evaluateOnNewDocument((x) => { for (const k in x) localStorage.setItem(k, x[k]); }, o.ls ?? {});
    await p.goto('http://127.0.0.1:4622', { waitUntil: 'networkidle0' });
    const press = (sel, t) => p.evaluate((s, x) => [...document.querySelectorAll(s)].find((e) => e.innerText.includes(x)).click(), sel, t);
    if (o.tab) await p.evaluate((x) => [...document.querySelectorAll('.tab')].find((e) => e.innerText.trim() === x).click(), o.tab);
    for (const t of o.click ?? []) { await press('button', t); await wait(200); }
    if (o.wait) await wait(o.wait);
    for (const [l, v] of Object.entries(o.fill ?? {})) {
      const h = await p.evaluateHandle((x) => [...document.querySelectorAll('.field-row')].find((e) => e.innerText.includes(x)).querySelector('input'), l);
      await h.type(v);
    }
    if (o.details) await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    await p.evaluate(async () => { document.activeElement?.blur(); scrollTo(0, 0); await document.fonts.ready; });
    await wait(200);
    const r = await p.evaluate(() => {
      const f = [];
      if (document.documentElement.scrollWidth > innerWidth) f.push(`가로 넘침 ${document.documentElement.scrollWidth}`);
      for (const e of document.querySelectorAll('button,summary,h2,dt,dd,.big,.head h2 span,.pill,.pick,.field-label,.suffix,.note,.disclaimer span,.push span,small')) {
        if (!e.getClientRects().length) continue;
        const g = document.createRange(); g.selectNodeContents(e);
        const lines = new Set([...g.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top / 6))).size;
        const box = e.getBoundingClientRect();
        if (e.matches('button:not(.line),dd,.big,.suffix,.field-label,.pill') && lines > 1 && !e.querySelector('svg')) f.push(`두 줄: ${e.innerText}`);
        if (box.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && !e.matches('summary') && getComputedStyle(e).display !== 'inline')) f.push(`넘침: ${e.innerText.slice(0, 30)}`);
        if (e.matches('.val') ? box.height + 12 < 43.5 : e.matches('button') && (box.height < 43.5 || box.width < 43.5)) f.push(`작은 단추: ${e.innerText} ${box.width}x${box.height}`);
        if (parseFloat(getComputedStyle(e).fontSize) < 13) f.push(`작은 글자: ${e.innerText}`);
      }
      const y = [...document.querySelectorAll('.reward-cta')].map((e) => `${e.innerText} y=${Math.round(e.getBoundingClientRect().top)}`);
      return { f, y, big: [...document.querySelectorAll('.big')].map((e) => `${e.innerText} ${Math.round(parseFloat(getComputedStyle(e).fontSize))}px`), ads: window.__qa.ads.join(' ').replace(/ait\.v2\.live\./g, '') };
    });
    bad += r.f.length;
    if (r.f.length || w === 390) console.log(name, w, JSON.stringify(r));
    if (w === 320 || w === 390) await p.screenshot({ path: `${out}/after-${name}-${w}.png`, fullPage: !name.startsWith('sheet') });
    await c.close();
  }
b.process()?.kill();
console.log(`RESULT: 화면 ${Object.keys(SCREENS).length} × 폭 4 · 문제 ${bad}`);
process.exit(bad ? 1 : 0);
