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
export const MIN_MS_IN_SESSION = 8_000;

let sessionStartedAt = Date.now();
let shownCount = 0;
let actionCount = 0;
let shownAt: number | null = null;

/** 전면을 띄운 뒤 지난 시간. 이번 세션에 안 띄웠으면 null — 리뷰 요청이 광고 직후를 피하는 데 쓴다. */
export function msSinceInterstitial(): number | null {
  return shownAt === null ? null : Date.now() - shownAt;
}

/** 로드가 끝나 지금 즉시 띄울 수 있는 광고가 손에 있는가. */
let ready = false;
/** 로드 요청을 보내 놓고 응답을 기다리는 중인가(중복 요청 방지). */
let loading = false;

/**
 * 한 세션에서 로드를 몇 번까지 시도할 것인가.
 *
 * 왜 필요한가: `play()` 는 준비가 안 됐으면 `preloadInterstitial()` 을 걸고 false 를
 * 돌려준다. 그런데 세션 캡(`shownCount`)은 **실제로 띄운 뒤에만** 깎이므로, 로드가
 * 계속 실패하면 액션마다 새 요청이 나가고 아무도 그것을 멈추지 않는다.
 *
 * 2026-08-22 실측: 요청 201건에 노출 33건(체결률 0.19). 08-19 에는 요청 86건에
 * 노출 74건(0.94)이었으므로 트래픽이 아니라 재시도가 늘어난 것이다.
 * 요청:노출이 6:1 인 상태는 콘솔 기준 어뷰징 판정 형태이고, LEVEL_2 면
 * 그 미니앱의 광고 서빙 전체가 30일 정지된다.
 *
 * **절대 횟수가 아니라 속도를 묶는다.** 처음에 3회로 하드캡을 걸었더니, 앞의 세 번이
 * 실패한 세션은 인벤토리가 돌아와도 영영 광고를 못 보게 됐다(테스트가 잡았다).
 * 어뷰징 판정이 보는 것도 절대 횟수가 아니라 요청 대비 노출 비율이므로,
 * 연속 3회를 쓰면 쿨다운을 두고 그 뒤에 예산을 되돌린다.
 *
 * 로드가 성공하면 파이프라인이 살아 있다는 뜻이므로 즉시 되돌린다.
 */
const MAX_LOAD_ATTEMPTS = 3;
const LOAD_COOLDOWN_MS = 60_000;
let loadAttempts = 0;
let lastAttemptAt = 0;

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
  if (loadAttempts >= MAX_LOAD_ATTEMPTS) {
    if (Date.now() - lastAttemptAt < LOAD_COOLDOWN_MS) return;
    loadAttempts = 0; // 쿨다운을 넘겼으니 다시 세 번을 준다
  }
  loadAttempts++;
  lastAttemptAt = Date.now();
  loading = true;
  try {
    loadFullScreenAd({
      options: { adGroupId: FS_AD_ID },
      onEvent: (e) => {
        if (e.type === 'loaded') {
          ready = true;
          loading = false;
          // 파이프라인이 살아 있음이 확인됐으니 다음 사이클을 위해 예산을 되돌린다.
          loadAttempts = 0;
        }
      },
      onError: (err) => {
        loading = false;
        console.error(err);
      },
    });
  } catch (err) {
    loading = false;
    console.error(err);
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
    shownAt = Date.now();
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

/**
 * 지금 버튼을 누르면 전면광고가 뜨는가 — 버튼 문구를 「광고 보고 …」로 바꾸는 근거.
 * 탭 전환·저장 뒤에 뜨던 전면은 네 번 반려됐다(20260917-26 ~ 20261223-31). 버튼 밖의 안내 문구로는 통과하지 못했다.
 */
export function interstitialWillShow(): boolean {
  return shownCount < SESSION_CAP && ready && Date.now() - sessionStartedAt >= MIN_MS_IN_SESSION;
}

/** 버튼이 「광고 보고 …」로 보였을 때만 광고를 띄운다. 문구 없이 뜨는 경로는 없다. */
export function showAnnouncedInterstitial(announced: boolean): void {
  if (announced) bumpInterstitial(1);
}

/** 테스트용 — 모듈 카운터를 초기 상태로 되돌린다. */
export function __resetInterstitial(): void {
  sessionStartedAt = Date.now();
  shownCount = 0;
  actionCount = 0;
  shownAt = null;
  ready = false;
  loading = false;
  loadAttempts = 0;
  lastAttemptAt = 0;
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = undefined;
}
