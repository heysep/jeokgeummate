import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
const PORT = 4622;
const BASE = `http://127.0.0.1:${PORT}`;
// SDK 3.9.0 부터 토스 밖에서는 같은 상황을 「apps-in-toss 웹뷰 환경이 아니에요」로 던진다(3.0.x 의 ReactNativeWebView is not available 과 같은 뜻)
const ALLOWED = [/ReactNativeWebView is not available/, /apps-in-toss 웹뷰 환경이 아니에요/, /Failed to load resource/];
let passed = 0;
const ok = (c, l) => { if (!c) throw new Error('FAIL: ' + l); passed++; console.log('  ok - ' + l); };
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { shell: true, stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const setInput = (page, i, v) => page.evaluate(({ idx, val }) => {
  const el = [...document.querySelectorAll('.field-input')][idx];
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, { idx: i, val: v });
const clickTab = (page, name) => page.evaluate((n) => {
  [...document.querySelectorAll('.tab')].find((t) => t.innerText.trim() === n)?.click();
}, name);
const clickBtn = (page, name) => page.evaluate((n) => {
  [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === n)?.click();
}, name);
// 문장 속 값 → 입력창에서 바꾸고 확인
const setVal = async (page, label, v) => {
  await page.evaluate((l) => document.querySelector(`.val[aria-label^="${l} "]`).click(), label); await wait(60);
  await page.evaluate((val) => {
    const el = document.querySelector('.sheet .ask-input');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  await clickBtn(page, '확인'); await wait(60);
};
let browser;
try {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(BASE)).ok; } catch { await wait(250); } }
  ok(up, 'preview 기동');
  browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !ALLOWED.some((re) => re.test(m.text()))) errs.push(m.text()); });
  page.on('pageerror', (e) => { if (!ALLOWED.some((re) => re.test(e.message))) errs.push(e.message); });
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  const text = () => page.evaluate(() => document.body.innerText);
  const noBad = async (label) => {
    const t = await text();
    for (const bad of ['NaN', 'undefined', 'Infinity', '[object', 'null원']) ok(!t.includes(bad), `노출 없음(${label}): ${bad}`);
  };

  ok((await text()).includes('적금 메이트'), '홈 타이틀');

  // 첫 방문: 남의 예시 금액 대신 월 납입액부터 묻는다
  ok((await text()).includes('한 달에 얼마 넣어요?') && !(await text()).includes('만기에 받는 돈'), '첫 방문은 월 납입액부터');
  await page.type('.ask-input', '300000');
  await clickBtn(page, '만기 금액 보기'); await wait(150);
  await page.evaluate(() => { document.querySelector('.more').open = true; });

  // 적금(단리): 월 30만·연 3.5%·12개월·일반과세 → 이자 68,250, 세금 10,511, 총 3,657,739
  await setVal(page, '월 납입액', '300000'); await setVal(page, '연이율', '3.5'); await setVal(page, '기간', '12');
  ok((await text()).includes('3,657,739'), '적금 단리 만기액 (3,657,739원)');
  ok((await text()).includes('68,250'), '세전 이자 (68,250원)');

  // 세전 선택 시 총액 = 3,668,250
  await clickBtn(page, '세금 15.4%'); await wait(60);
  await clickBtn(page, '세금 떼기 전');
  await wait(150);
  ok((await text()).includes('3,668,250'), '세전 만기액 (3,668,250원)');

  // 목표 역산: 이율 0%·10개월·목표 100만 → 월 100,000원
  await clickTab(page, '목표'); await wait(150);
  await setVal(page, '목표 금액', '1000000'); await setVal(page, '기간', '10'); await setVal(page, '연이율', '0');
  ok((await text()).includes('100,000'), '목표 역산 (월 100,000원)');
  await noBad('목표');

  // 예금 단리: 1,000만·3%·12개월·일반과세 → 10,253,800
  await clickTab(page, '예금'); await wait(150);
  ok((await text()).includes('10,253,800'), '예금 단리 만기액 (10,253,800원)');

  // 0 입력 방어
  await setVal(page, '맡길 돈', '0'); await setVal(page, '기간', '0');
  await noBad('예금 0값');

  // 내 적금 저장 + D-day
  await clickTab(page, '내 적금'); await wait(150);
  await setInput(page, 0, '300000'); await setInput(page, 4, '테스트적금'); await wait(100);
  await clickBtn(page, '적금 저장');
  await wait(200);
  let t = await text();
  ok(t.includes('테스트적금'), '적금 저장됨');
  ok(/\d+일 남았어요|오늘 만기/.test(t), '만기 D-day 표시');
  await noBad('내 적금');

  // 리로드 영속성
  await page.reload({ waitUntil: 'networkidle0' });
  await clickTab(page, '내 적금'); await wait(200);
  ok((await text()).includes('테스트적금'), '리로드 후 영속성');

  // 손상 localStorage 내성
  await page.evaluate(() => localStorage.setItem('jeokgeum.savings.v1', '{{{corrupt'));
  await page.reload({ waitUntil: 'networkidle0' });
  await clickTab(page, '내 적금'); await wait(200);
  t = await text();
  ok(/가입한 적금을\s*넣어 주세요/.test(t) && !t.includes('테스트적금'), '손상 localStorage → 빈 상태 복구');
  await noBad('손상 복구');

  ok(errs.length === 0, '콘솔 에러 0건' + (errs.length ? ' — ' + errs[0] : ''));
  console.log(`\nE2E SMOKE PASS — ${passed} assertions`);
} finally { await browser?.close(); server.kill(); }
