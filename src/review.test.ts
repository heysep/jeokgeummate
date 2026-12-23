import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_MS_IN_SESSION } from './ads/interstitial';
import { REVIEW_AD_COOLDOWN_MS, canAskReview, latestAdGap } from './review';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const base = { visits: 2, askedThisSession: false, msSinceEntry: MIN_MS_IN_SESSION, msSinceAd: null };

describe('리뷰 요청 조건', () => {
  it('다시 온 사람이 진입 가드를 지나면 묻는다', () => {
    expect(canAskReview(base)).toBe(true);
  });

  it('첫 방문에는 묻지 않는다', () => {
    expect(canAskReview({ ...base, visits: 1 })).toBe(false);
  });

  it('진입 직후에는 묻지 않는다 — 리뷰 시트도 바텀시트다(같은 워크스페이스 반려 20260812-7)', () => {
    for (const ms of [0, 1_000, MIN_MS_IN_SESSION - 1]) {
      expect(canAskReview({ ...base, msSinceEntry: ms }), `진입 ${ms}ms`).toBe(false);
    }
  });

  it('진입 가드는 전면과 같은 값이다(8초)', () => {
    expect(MIN_MS_IN_SESSION).toBe(8_000);
    expect(read('./review.ts')).toMatch(/import \{ MIN_MS_IN_SESSION, msSinceInterstitial \} from '\.\/ads\/interstitial'/);
  });

  it('같은 세션에 두 번 묻지 않는다', () => {
    expect(canAskReview({ ...base, askedThisSession: true })).toBe(false);
  });

  it('광고 직후에는 묻지 않고, 30초가 지나면 묻는다', () => {
    expect(canAskReview({ ...base, msSinceAd: 0 })).toBe(false);
    expect(canAskReview({ ...base, msSinceAd: REVIEW_AD_COOLDOWN_MS - 1 })).toBe(false);
    expect(canAskReview({ ...base, msSinceAd: REVIEW_AD_COOLDOWN_MS })).toBe(true);
  });
});

describe('배선', () => {
  it('앱이 뜰 때 방문을 센다 — 빠지면 아무도 «다시 온 사람»이 안 돼 리뷰가 영영 안 나간다', () => {
    expect(read('./main.tsx')).toMatch(/recordVisit\(\)/);
  });

  it('저장 직후 리뷰 판정이 전면 판정보다 늦게 돈다 — 같은 조작에서 광고가 뜨면 리뷰가 물러나야 한다', () => {
    const app = read('./App.tsx');
    // 계산 탭 저장: 전면 판정(동기) 바로 뒤에 리뷰 판정(지연)을 건다
    expect(app).toMatch(/showAnnouncedInterstitial\(announced\);\s*(\/\/[^\n]*\s*)*maybeAskReviewSettled\(\);/);
    expect(read('./review.ts')).toMatch(/maybeAskReviewSettled\(delay = 1_000\)/);
  });

  it('리뷰 판정을 거는 곳은 저장·납입 체크뿐이다 — 진입 직후·광고 콜백에는 걸지 않는다', () => {
    const app = read('./App.tsx');
    expect(app.match(/maybeAskReviewSettled\(\)/g)?.length ?? 0).toBe(3);
    expect(app).toMatch(/if \(!checked\) maybeAskReviewSettled\(\);/);
  });

  it('보상형 광고도 «광고 직후»로 센다 — 더 최근 광고 기준', () => {
    expect(latestAdGap(null, null)).toBe(null);
    expect(latestAdGap(40_000, null)).toBe(40_000);
    expect(latestAdGap(null, 2_000)).toBe(2_000);
    expect(latestAdGap(40_000, 2_000)).toBe(2_000);
  });

  it('보상형을 띄우는 곳마다 닫힘을 알린다 — 하나라도 빠지면 그 광고 직후에 리뷰가 뜬다', () => {
    const app = read('./App.tsx');
    const calls = app.match(/showRewarded\(/g)?.length ?? 0;
    const notes = app.match(/noteRewardedClosed\(\)/g)?.length ?? 0;
    expect(calls).toBeGreaterThan(0);
    expect(notes).toBe(calls);
  });

  it('리뷰 결과로 화면을 바꾸거나 보상을 주지 않는다 — 기다리지 않고 부르고 잊는다', () => {
    expect(read('./review.ts')).not.toMatch(/await\s+Review\.request/);
  });
});
