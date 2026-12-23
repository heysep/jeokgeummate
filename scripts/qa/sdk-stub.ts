/**
 * 화면 검사용 가짜 SDK — 토스 안에서 보이는 모습(배너·「광고 보고」 버튼)을 브라우저에서 재현한다.
 * scripts/qa/vite.config.ts 만 이 파일을 쓴다. 출시 번들에는 들어가지 않는다.
 * 부른 횟수는 window.__qa 에 남긴다 — 고치기 전후로 광고 호출이 같은지 비교한다.
 */
type Fn = (...a: never[]) => unknown;
const qa = ((window as never as { __qa: Record<string, unknown[]> }).__qa ??= { ads: [], logs: [] });
const sup = <T extends Fn>(f: T) => Object.assign(f, { isSupported: () => true });
interface AdArgs {
  options: { adGroupId: string };
  onEvent: (e: { type: string }) => void;
}
const load = (kind: string) =>
  sup(({ options, onEvent }: AdArgs) => {
    qa.ads.push(`load:${kind}:${options.adGroupId}`);
    setTimeout(() => onEvent({ type: 'loaded' }), 30);
  });

export const loadFullScreenAd = load('full');
export const showFullScreenAd = sup(({ options }: AdArgs) => void qa.ads.push(`show:full:${options.adGroupId}`));
export const GoogleAdMob = {
  loadAppsInTossAdMob: load('reward'),
  showAppsInTossAdMob: sup(({ options, onEvent }: AdArgs) => {
    qa.ads.push(`show:reward:${options.adGroupId}`);
    setTimeout(() => {
      onEvent({ type: 'userEarnedReward' });
      onEvent({ type: 'dismissed' });
    }, 30);
  }),
};
export const TossAds = {
  initialize: sup(({ callbacks }: { callbacks: { onInitialized: () => void } }) => void setTimeout(callbacks.onInitialized, 0)),
  attachBanner: sup((id: string, el: HTMLElement) => {
    qa.ads.push(`banner:${id}`);
    const box = document.createElement('div');
    box.style.cssText = 'height:96px;display:grid;place-items:center;font-size:14px;color:#56606c';
    box.textContent = '배너 광고 자리';
    el.append(box);
    return { destroy: () => box.remove() };
  }),
};
export const Notification = {
  requestAgreement: ({ onEvent }: { onEvent: (e: { type: string }) => void }) => onEvent({ type: 'newAgreement' }),
};
export const Review = { request: sup(async () => void qa.logs.push('review')) };
export const Analytics = {
  screen: async (p: unknown) => void qa.logs.push(p),
  click: async (p: unknown) => void qa.logs.push(p),
};
export const openURL = (u: string) => void qa.logs.push(u);

/* 주소만으로 화면을 여는 길(linebreak.mjs 는 누를 수 없다): ?ls=<JSON>&click=버튼,버튼&open=1 */
const q = new URLSearchParams(location.search);
if (q.has('ls')) {
  localStorage.clear();
  for (const [k, v] of Object.entries(JSON.parse(q.get('ls') || '{}'))) localStorage.setItem(k, v as string);
  window.addEventListener('load', async () => {
    for (const t of (q.get('click') ?? '').split(',').filter(Boolean)) {
      await new Promise((r) => setTimeout(r, 150));
      [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(t))?.click();
    }
    await new Promise((r) => setTimeout(r, 200));
    if (q.has('open')) document.querySelectorAll('details').forEach((d) => (d.open = true));
  });
}
