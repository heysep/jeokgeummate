/**
 * 흐름 검사 — 예전 저장값이 그대로 열리는지, 광고를 부르는 시점·횟수가 그대로인지.
 * 서버: npx vite -c scripts/qa/vite.config.ts (가짜 SDK, 실제 광고 호출 없음)
 */
import puppeteer from 'puppeteer-core';
import { LAST, SEED } from './seed.mjs';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0, bad = 0;
const ok = (c, l) => { n++; if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${l}`); };
async function open(ls = {}) {
  const c = await b.createBrowserContext();
  const p = await c.newPage();
  p.on('pageerror', (e) => ok(false, `오류 ${e.message}`));
  await p.setViewport({ width: 390, height: 844 });
  await p.goto('http://127.0.0.1:4622/index.html', { waitUntil: 'domcontentloaded' });
  await p.evaluate((o) => { localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); }, ls);
  await p.reload({ waitUntil: 'networkidle0' });
  return {
    p,
    text: () => p.evaluate(() => document.body.innerText),
    press: async (t) => { await p.evaluate((x) => [...document.querySelectorAll('button')].find((e) => e.innerText.trim() === x || (e.matches('.line') && e.innerText.startsWith(x))).click(), t); await wait(250); },
    shows: (k) => p.evaluate((x) => window.__qa.ads.filter((a) => a.startsWith(`show:${x}`)).length, k),
    get: (k) => p.evaluate((x) => localStorage.getItem(x), k),
    logs: () => p.evaluate(() => JSON.stringify(window.__qa.logs)),
    close: () => c.close(),
  };
}

let s = await open();
ok(!(await s.text()).includes('만기에 받는 돈') && !/[1-9][\d,]*,\d{3}원/.test(await s.text()), '첫 방문: 예시 금액이 안 보인다');
ok((await s.get('jeokgeum.last.v1')) === null, '첫 방문: 답하기 전에는 입력값을 저장하지 않는다');
ok(!(await s.logs()).includes('result_view'), '첫 방문: 결과를 보기 전에는 result_view 를 안 센다');
await wait(8200);
await s.press('30만원');
ok((await s.shows('full')) === 0, '금액을 고르기만 하면 전면이 안 뜬다');
await s.press('광고 보고 만기 금액 보기');
ok((await s.text()).includes('3,657,739원'), '30만원 → 3,657,739원');
ok((await s.shows('full')) === 1, '「광고 보고 만기 금액 보기」 → 전면 1회');
ok((await s.text()).includes('광고 보고 열기'), '보상형 줄에 「광고 보고 열기」가 보인다');
await s.press('비과세와 비교');
ok((await s.shows('reward')) === 1 && (await s.text()).includes('10,511원'), '보상형 1회 → 비과세 비교 열림');
await s.press('목표');
ok((await s.shows('full')) === 1, '탭 전환 → 전면 없음');
await s.press('적금');
ok((await s.shows('full')) === 1, '다시 전환해도 전면 없음');
ok((await s.text()).includes('3,657,739원') && !(await s.text()).includes('비과세와 비교'), '돌아와도 답·잠금 해제 유지');
await s.close();

s = await open();
await s.press('50만원');
await s.press('만기 금액 보기');
ok((await s.shows('full')) === 0, '8초 안에는 「만기 금액 보기」 → 전면 없음');
await s.press('목표');
await s.press('적금');
await wait(8200);
await s.press('광고 보고 내 적금에 저장');
ok((await s.shows('full')) === 1, '「광고 보고 내 적금에 저장」 → 전면 1회');
ok((await s.text()).includes('납입했어요') && JSON.parse(await s.get('jeokgeum.savings.v1'))[0].monthly === 500000, '저장 → 내 적금이 바로 나온다');
await s.close();

s = await open(LAST);
ok((await s.text()).includes('12,500,000원'), '예전 입력값(50만·4%·24개월·비과세) → 12,500,000원');
ok((await s.get('jeokgeum.last.v1')) === LAST['jeokgeum.last.v1'], '예전 입력값 형식 그대로');
await s.close();

s = await open(SEED);
let t = await s.text();
for (const v of ['여행 자금', '3,657,739원', '2,400,000원', '17,587,500원', '1,215,397원', '만기 지남']) ok(t.includes(v), `예전 저장 적금: ${v}`);
ok((await s.get('jeokgeum.savings.v1')) === SEED['jeokgeum.savings.v1'], '저장 목록을 다시 쓰지 않는다');
await s.press('12월 납입했어요'.replace('12', String(new Date().getMonth() + 1)));
ok(/"a1":"\d{4}-\d{2}"/.test(await s.get('jeokgeum.paycheck.v1')), '납입 체크 저장 형식 그대로');
await s.p.reload({ waitUntil: 'networkidle0' });
ok((await s.text()).includes('납입 완료'), '다시 열어도 납입 완료');
await s.p.evaluate(() => { document.querySelector('.savings details').open = true; });
await s.press('이 적금 삭제').catch(() => {});
ok(JSON.parse(await s.get('jeokgeum.savings.v1')).length === 2, '삭제 → 하나만 지워진다');
await s.close();
s = await open(LAST);
await s.press('50만원');
await s.p.evaluate(() => { const e = document.querySelector('.sheet .ask-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '300000'); e.dispatchEvent(new Event('input', { bubbles: true })); });
await s.press('확인');
ok((await s.text()).includes('매달 30만원씩') && (await s.text()).includes('7,500,000원') && !(await s.p.$('.sheet')), '문장 속 값 바꾸기 → 답이 다시 계산되고 닫힌다');
await s.press('비과세');
await s.press('세금 15.4%');
ok((await s.text()).includes('7,453,800원') && !(await s.p.$('.sheet')), '세금 고르기 → 바로 닫히고 다시 계산');
await s.p.click('.val[aria-label^="기간"]');
await wait(250);
await s.p.keyboard.press('Escape');
await wait(200);
ok(!(await s.p.$('.sheet')) && (await s.p.evaluate(() => document.activeElement.className)) === 'val', 'Esc 로 닫히고 누른 자리로 돌아온다');
await s.press('24개월');
await s.p.mouse.click(195, 60);
await wait(200);
ok(!(await s.p.$('.sheet')) && (await s.p.evaluate(() => document.body.style.overflow)) === '', '바깥을 누르면 닫히고 스크롤이 풀린다');
ok((await s.shows('full')) === 0 && (await s.shows('reward')) === 0, '값을 바꾸는 동안 광고 없음');
await s.close();
b.process()?.kill();
console.log(`RESULT: ${n - bad}/${n} 통과`);
process.exit(bad ? 1 : 0);
