import { useEffect, useRef, useState } from 'react';
import { TossAds } from '@apps-in-toss/web-framework';

type InitState = 'pending' | 'ready' | 'failed';

/**
 * TossAds.initialize는 앱 전체에서 한 번만. 모듈 스코프에 상태를 둬서
 * 배너가 화면마다 재마운트돼도 재초기화하지 않는다.
 */
let initStarted = false;
let initState: InitState = 'pending';
const initListeners = new Set<(state: InitState) => void>();

function notify(state: InitState): void {
  initState = state;
  initListeners.forEach((l) => l(state));
}

/*
  초기화 실패를 영구 래치로 두지 않는다 — 재시도할 값어치가 있을 때만. (2026-12-04, SDK 3.9.0 으로 올리며)

  SDK 3.0.5 부터 TossAds 는 호스트가 주입하는 window.__appsInToss.ads 다. 주입 전에는 isSupported() 가
  throw 가 아니라 **false** 를 돌려준다. 예전 구현은 거기서 끝내 버려서, 주입이 조금 늦으면 그 세션은 배너가
  영영 안 붙었다. 두 실패를 가른다:
  - isSupported() 가 동기로 throw → 토스 앱 밖 등 미지원 환경. 재시도 무의미
  - isSupported() 가 false        → 아직 주입 전일 수 있다. 유한 횟수 재시도
  배너를 띄우는 조건만 넓힌다. 전면·보상형 광고 코드는 건드리지 않는다.
*/
const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 400;
let attempts = 0;

function attemptInitialize(): void {
  attempts++;
  let ok: boolean;
  try {
    ok = TossAds.initialize.isSupported() === true;
  } catch {
    notify('failed');
    return;
  }
  if (!ok) {
    retryOrGiveUp();
    return;
  }
  try {
    TossAds.initialize({
      callbacks: {
        onInitialized: () => notify('ready'),
        onInitializationFailed: (error: unknown) => {
          console.error(error);
          retryOrGiveUp();
        },
      },
    });
  } catch (error) {
    console.error(error);
    retryOrGiveUp();
  }
}

function retryOrGiveUp(): void {
  if (attempts >= MAX_ATTEMPTS) {
    notify('failed');
    return;
  }
  setTimeout(attemptInitialize, RETRY_BASE_MS * attempts);
}

function ensureInitialized(): void {
  if (initStarted) return;
  initStarted = true;
  attemptInitialize();
}

/**
 * 광고 SDK 초기화를 앱 시작 시점으로 앞당긴다.
 *
 * 왜 필요한가 — BannerAd는 initState가 'ready'가 되기 전에는 null을 반환한다.
 * 초기화를 BannerAd의 effect에서 시작하면 첫 페인트 이후에야 시작되는데,
 * 이 앱들은 평균 세션이 20~24초라 그 사이 이탈하면 배너가 "안 붙은 채로" 끝난다.
 * (실측 impressionPerUser 0.5 — 절반이 노출 없이 나감)
 * main.tsx에서 한 번 호출해 두면 React 마운트·데이터 로드와 초기화가 겹쳐 돈다.
 *
 * 지원 여부 판정과 재시도는 attemptInitialize 가 한다(토스 앱 밖이면 조용히 끝난다).
 */
export function initAds(): void {
  ensureInitialized();
}

/**
 * 토스 네이티브 배너 광고. 다음 경우엔 자리를 차지하지 않고 사라진다.
 * - 광고 그룹 ID 미발급(빈 문자열)
 * - 구버전 토스 앱 등 미지원 환경(isSupported=false)
 * - 초기화 실패
 * 빈 회색 박스를 남기면 고장난 것처럼 보이므로 통째로 렌더하지 않는다.
 */
export function BannerAd({ adGroupId, label = '광고' }: { adGroupId: string; label?: string }) {
  const slotRef = useRef<HTMLDivElement>(null);
  // 렌더에서 isSupported() 를 부르지 않는다 — 3.0.5+ 는 호스트 주입 전 false 라 배너가 그 세션 내내 사라졌다.
  // 지원 여부는 initState 로만 본다(초기화가 성공했으면 지원 환경이다).
  const supported = adGroupId !== '';
  const [state, setState] = useState<InitState>(initState);

  useEffect(() => {
    if (!supported) return;
    ensureInitialized();
    setState(initState);
    initListeners.add(setState);
    return () => {
      initListeners.delete(setState);
    };
  }, [supported]);

  useEffect(() => {
    if (!supported || state !== 'ready' || slotRef.current === null) return;
    // 앱인토스는 라이트 전용 → theme:'light' 고정(auto면 기기 다크모드 따라감)
    const banner = TossAds.attachBanner(adGroupId, slotRef.current, { theme: 'light' });
    return () => {
      banner.destroy();
    };
  }, [adGroupId, supported, state]);

  if (!supported || state !== 'ready') return null;

  return (
    <div className="ad-banner">
      <span className="ad-banner-label">{label}</span>
      <div ref={slotRef} />
    </div>
  );
}
