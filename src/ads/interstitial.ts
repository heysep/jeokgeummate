import { loadFullScreenAd, showFullScreenAd } from '@apps-in-toss/web-framework';
import { FULLSCREEN_AD_ID } from './config';

/**
 * 토스 전면(영상) 광고.
 * ID 미발급/미지원/실패는 전부 흡수 — 광고 없이 그대로 진행한다.
 *
 * 빈도 정책: 사용자의 능동 액션 N회째에 1번, 세션당 최대 1회.
 * 진입 즉시 전면광고는 이탈·심사 리스크가 커서 쓰지 않는다.
 */
const FS_AD_ID = FULLSCREEN_AD_ID;
const SESSION_CAP = 1;

/**
 * 진입 직후 노출을 막는 시간 안전판.
 *
 * 문턱만으로는 "앱을 열자마자 탭을 한 번 누르는" 사람을 못 막는다. 청년미래적금이
 * 정확히 이 형태로 반려됐다("미니앱 접속 직후 바텀시트가 바로 노출돼요").
 * 도구형 미니앱은 세션이 30초~2분이라 60초를 강제하면 전면이 거의 안 뜬다 —
 * 도달 경로는 액션 문턱이 정하고, 시간은 진입 직후만 잘라내는 하한으로 짧게 둔다.
 *
 * 이 구간에 걸린 액션은 **버리지 않고 미룬다**(카운트는 남고 노출만 다음 액션으로).
 */
const MIN_MS_IN_SESSION = 8_000;

/**
 * 로드 콜백이 끝내 안 올 때 loading 플래그를 풀어 주는 감시 타이머.
 *
 * 왜 필요한가: loading은 onEvent('loaded')나 onError가 와야 false가 됐다. 네이티브가
 * 둘 중 아무것도 부르지 않으면(미니앱을 백그라운드로 내렸다 오는 경우 등) loading이
 * 영원히 true로 남고, 그 뒤로는 preloadInterstitial도 play()의 재요청도 전부
 * 첫 줄에서 튕겨 나간다 — **그 세션은 조용히 전면광고 0회로 끝난다.**
 * 실패를 실패로 확정지어야 다음 시도가 가능하다.
 */
const LOAD_TIMEOUT_MS = 12_000;

/**
 * 노필(no fill) 직후 한 번만 다시 받아 본다.
 *
 * 로드 실패는 인벤이 없다는 뜻이지 이 세션이 끝났다는 뜻이 아니다. 전에는 실패하면
 * 다음 **액션**이 올 때까지 아무도 다시 받지 않았는데, 이 앱 세션은 20~24초라
 * 그 액션이 세션 안에 한 번뿐인 경우가 많다. 액션을 기다리지 않고 스스로 한 번 더
 * 받아 두면 그 한 번의 전환이 빈손으로 지나가지 않는다.
 * (자동으로 **띄우는** 게 아니라 자동으로 **받아 두는** 것이다 — 화면에는 아무 일도 없다.)
 */
export const RELOAD_DELAY_MS = 3_000;
/** 자동 재시도는 딱 한 번. 무한 재요청은 어뷰징 판정 대상이다. */
const MAX_LOAD_ATTEMPTS = 2;

let sessionStartedAt = Date.now();
let shownCount = 0;
let actionCount = 0;
/** 로드가 끝나 지금 즉시 띄울 수 있는 광고가 손에 있는가. */
let ready = false;
/** 로드 요청을 보내 놓고 응답을 기다리는 중인가(중복 요청 방지). */
let loading = false;
/** 이 세션에서 로드를 몇 번 시도했는가 — 자동 재시도 상한용. */
let loadAttempts = 0;
let loadWatchdog: ReturnType<typeof setTimeout> | undefined;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;
/**
 * 로드 요청 세대.
 *
 * 감시 타이머가 12초 뒤 loading 을 풀어도 **네이티브 로드는 살아 있다** — SDK 에 취소 API 가 없다.
 * 그 상태에서 다음 전환이 오면 loadFullScreenAd 가 한 번 더 나가고, 뒤늦게 도착한 첫 요청의
 * 콜백이 두 번째 요청의 상태를 덮어쓴다(ready 를 세우거나 남의 watchdog 을 지운다).
 * 발행 자체는 막을 수 없으니 **응답을 세대로 가른다** — 자기 세대가 아닌 콜백은 무시한다.
 */
let loadGeneration = 0;

/** 로드 대기 상태를 확정지어 다음 요청이 가능하게 만든다. */
function settleLoading(): void {
  loading = false;
  if (loadWatchdog !== undefined) {
    clearTimeout(loadWatchdog);
    loadWatchdog = undefined;
  }
}

function scheduleReload(): void {
  if (loadAttempts >= MAX_LOAD_ATTEMPTS || reloadTimer !== undefined) return;
  reloadTimer = setTimeout(() => {
    reloadTimer = undefined;
    preloadInterstitial();
  }, RELOAD_DELAY_MS);
}

/**
 * 광고를 미리 받아 둔다. 화면 진입 시점에 부른다.
 *
 * 왜 필요한가: 전에는 전환이 일어난 **그 순간** 로드를 시작하고 'loaded'가 오면
 * 그때 띄웠다. 로드가 1~2초를 넘으면 사용자는 이미 다음 화면을 보고 있어서
 * 노출이 성립하지 않는다. 실측으로 전면 요청 739건 중 노출은 336건(45%)이었다.
 * 미리 받아 두면 전환 시점에는 띄우기만 하면 된다.
 */
export function preloadInterstitial(): void {
  if (!FS_AD_ID || ready || loading || shownCount >= SESSION_CAP) return;
  loading = true;
  loadAttempts++;
  const gen = ++loadGeneration;
  loadWatchdog = setTimeout(() => {
    loadWatchdog = undefined;
    if (gen !== loadGeneration) return;
    // 이 세대는 버린다. 세대를 올려 뒤늦게 올 응답이 다음 요청을 건드리지 못하게 한다.
    loadGeneration++;
    loading = false;
  }, LOAD_TIMEOUT_MS);
  try {
    loadFullScreenAd({
      options: { adGroupId: FS_AD_ID },
      onEvent: (e) => {
        if (gen !== loadGeneration) return;
        if (e.type === 'loaded') {
          ready = true;
          settleLoading();
        }
      },
      onError: (err) => {
        if (gen !== loadGeneration) return;
        settleLoading();
        scheduleReload();
        console.error(err);
      },
    });
  } catch (err) {
    if (gen === loadGeneration) {
      settleLoading();
      scheduleReload();
    }
    console.error(err);
  }
}

/**
 * 화면이 사라질 때 모듈이 들고 있는 타이머를 정리한다.
 *
 * 감시 타이머와 재로드 타이머는 모듈 스코프라 컴포넌트 언마운트와 무관하게 살아남는다.
 * 화면이 없는데 재로드가 돌면 쓰지도 않을 광고를 받고 어뷰징 카운트만 올린다.
 * 세대도 함께 올려 이미 나간 요청의 응답이 되돌아와도 아무것도 건드리지 못하게 한다.
 */
export function stopInterstitialTimers(): void {
  loadGeneration++;
  loading = false;
  if (loadWatchdog !== undefined) {
    clearTimeout(loadWatchdog);
    loadWatchdog = undefined;
  }
  if (reloadTimer !== undefined) {
    clearTimeout(reloadTimer);
    reloadTimer = undefined;
  }
}

/**
 * 준비된 광고를 띄운다. 실제로 띄웠으면 true.
 *
 * 준비가 안 됐으면 **광고 없이 false를 돌려주고** 다음을 위해 로드만 걸어 둔다.
 * 정보를 광고 뒤에 가두지 않는다.
 */
function play(): boolean {
  if (!FS_AD_ID) return false;
  if (!ready) {
    preloadInterstitial();
    return false;
  }
  ready = false;
  try {
    showFullScreenAd({
      options: { adGroupId: FS_AD_ID },
      onEvent: () => {},
      onError: (err) => console.error(err),
    });
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}

/**
 * 능동 액션마다 호출 — threshold회째부터 전면광고 1번(세션 캡 적용).
 *
 * 정확일치(!==)였을 때는 한 상호작용이 bump를 두 번 불러 카운터가 threshold를
 * 건너뛰면 그 세션은 전면광고를 영영 못 띄웠다. 노출 빈도는 그대로 두고
 * 건너뜀만 막는다.
 *
 * 세션 캡은 **실제로 띄운 뒤에만** 깎는다. 전에는 play() 앞에서 먼저 깎아서,
 * 로드가 실패하면 광고는 못 띄웠는데 세션은 소진된 상태가 됐다 — 그 세션은
 * 다시 시도할 방법이 없었다.
 */
export function bumpInterstitial(threshold: number): void {
  actionCount++;
  if (shownCount >= SESSION_CAP || actionCount < threshold) return;
  if (Date.now() - sessionStartedAt < MIN_MS_IN_SESSION) return;
  if (play()) shownCount++;
}

/**
 * 조작이 끝난 뒤에만 1회로 세는 bump.
 *
 * 왜 필요한가: 슬라이더는 onChange를 픽셀마다 부른다. 그대로 세면 드래그 한 번이
 * 문턱을 순식간에 넘겨 **드래그 도중에 전면광고가 튀어나온다.** 사용자에게는
 * 오작동으로 보이고, 콘솔 기준으로는 어뷰징(지면·앱 노출 제한) 판정을 받는 형태다.
 *
 * 마지막 호출로부터 delay 동안 조용하면 그때 한 번만 bump한다.
 * 드래그 한 번 = 1회, 숫자 입력 한 번 = 1회로 수렴한다.
 */
let settleTimer: ReturnType<typeof setTimeout> | undefined;
export function bumpInterstitialSettled(threshold: number, delay = 900): void {
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = undefined;
    bumpInterstitial(threshold);
  }, delay);
}

/** 테스트용 — 모듈 카운터를 초기 상태로 되돌린다. */
export function __resetInterstitial(): void {
  loadGeneration++;
  sessionStartedAt = Date.now();
  shownCount = 0;
  actionCount = 0;
  ready = false;
  loading = false;
  loadAttempts = 0;
  if (loadWatchdog !== undefined) clearTimeout(loadWatchdog);
  loadWatchdog = undefined;
  if (reloadTimer !== undefined) clearTimeout(reloadTimer);
  reloadTimer = undefined;
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = undefined;
}
