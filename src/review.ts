import { Review } from '@apps-in-toss/web-framework';
import { STORAGE_PREFIX } from './config';
import { MIN_MS_IN_SESSION, msSinceInterstitial } from './ads/interstitial';

/**
 * 토스 기본 리뷰 요청 — 별점 시트, 4점 이상이면 글 리뷰까지 받는다. 토스 5.253.0 이상.
 * 2026-10-22 노출 정책에서 리뷰(평점·내용)가 «추천 미니앱» 판정 기준 넷 중 하나가 됐다.
 * https://developers-apps-in-toss.toss.im/documentation/api-and-sdk/common/growth/review
 *
 * 공식 가이드와 이 워크스페이스의 반려 이력에서 나온 조건:
 * - 호출해도 시트가 안 뜰 수 있다(피로도 정책·이미 리뷰한 사람). 떴는지 알 방법이 없으니
 *   화면 이동·보상을 여기에 걸지 않는다 — 부르고 잊는다
 * - 같은 세션에서 다시 부르지 않는다
 * - 첫 방문에는 묻지 않는다. 판단할 근거가 없다. 두 번째 방문부터
 * - 리뷰 시트도 바텀시트다. 같은 워크스페이스의 청년미래적금이 «접속 직후 바텀시트»로 반려됐다(20260812-7)
 *   → 전면과 같은 진입 가드(interstitial.ts 의 MIN_MS_IN_SESSION, 8초)
 * - 광고 직후에는 묻지 않는다. 짜증이 그대로 별점에 실린다 → 전면이 뜨거나 보상형이 닫힌 뒤 30초 안에는 안 묻는다
 *
 * 전면광고 동작은 바꾸지 않는다. 리뷰가 광고를 피해 갈 뿐이다.
 */
export const REVIEW_MIN_VISITS = 2;
export const REVIEW_AD_COOLDOWN_MS = 30_000;

export interface ReviewGate {
  /** 이번 방문을 포함한 누적 방문 수 */
  visits: number;
  askedThisSession: boolean;
  msSinceEntry: number;
  /** 광고가 뜨거나 닫힌 뒤 지난 시간. 이번 세션에 광고가 없었으면 null */
  msSinceAd: number | null;
}

export function canAskReview(g: ReviewGate): boolean {
  return (
    g.visits >= REVIEW_MIN_VISITS &&
    !g.askedThisSession &&
    g.msSinceEntry >= MIN_MS_IN_SESSION &&
    (g.msSinceAd === null || g.msSinceAd >= REVIEW_AD_COOLDOWN_MS)
  );
}

/** 둘 중 더 최근 광고로부터 지난 시간. 둘 다 없으면 null */
export function latestAdGap(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

const VISITS_KEY = `${STORAGE_PREFIX}visits`;
const entryAt = Date.now();
let visits = 0;
let counted = false;
let asked = false;
let rewardedClosedAt: number | null = null;

/** 보상형 광고 흐름이 끝났을 때(showRewarded 의 onClose) 부른다 — 보상형 직후에도 리뷰를 묻지 않는다. */
export function noteRewardedClosed(): void {
  rewardedClosedAt = Date.now();
}

/** 앱이 뜰 때 한 번. StrictMode 의 이중 실행에도 한 번만 센다. */
export function recordVisit(): void {
  if (counted) return;
  counted = true;
  let prev = 0;
  try {
    prev = Number(localStorage.getItem(VISITS_KEY) ?? 0);
  } catch {
    // 저장소를 못 읽으면 첫 방문으로 본다 — 묻지 않는 쪽으로 틀린다
  }
  visits = (Number.isFinite(prev) && prev > 0 ? Math.floor(prev) : 0) + 1;
  try {
    localStorage.setItem(VISITS_KEY, String(visits));
  } catch {
    // 저장 실패(용량 초과 등)는 조용히 무시
  }
}

function request(): void {
  try {
    if (!Review.request.isSupported()) return;
    void Review.request().catch(() => {});
  } catch {
    // 토스 앱 밖·구버전 — 리뷰는 덤이라 조용히 넘어간다
  }
}

export function maybeAskReview(): void {
  const ok = canAskReview({
    visits,
    askedThisSession: asked,
    msSinceEntry: Date.now() - entryAt,
    msSinceAd: latestAdGap(
      msSinceInterstitial(),
      rewardedClosedAt === null ? null : Date.now() - rewardedClosedAt
    ),
  });
  if (!ok) return;
  asked = true;
  request();
}

/**
 * 조작이 끝난 뒤에 한 번 본다. 같은 조작에서 전면(bumpInterstitial, 동기)이 떴으면
 * 이 시점에는 이미 msSinceInterstitial 이 잡혀 있어 리뷰가 물러난다.
 */
let settleTimer: ReturnType<typeof setTimeout> | undefined;

export function maybeAskReviewSettled(delay = 1_000): void {
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = undefined;
    maybeAskReview();
  }, delay);
}
