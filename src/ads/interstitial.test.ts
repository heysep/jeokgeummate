import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetInterstitial,
  bumpInterstitial,
  bumpInterstitialSettled,
  interstitialWillShow,
  msSinceInterstitial,
  preloadInterstitial,
  showAnnouncedInterstitial,
} from './interstitial';

/**
 * 여기서 지키려는 것은 세 가지다.
 *  1. **카운트가 언제 올라가는가** — 슬라이더 드래그가 문턱을 순식간에 넘겨
 *     드래그 도중 광고가 뜨는 사고를 막는다.
 *  2. **진입 직후에는 안 뜬다** — 청년미래적금이 이 형태로 반려됐다.
 *  3. **로드 실패가 세션을 소진하지 않는다** — 실패해도 다시 시도할 수 있어야 한다.
 *
 * 사전 로딩이 생기면서 loadFullScreenAd(받아 두기)와 showFullScreenAd(띄우기)가
 * 분리됐다. "광고가 실제로 떴다"는 이제 shows로만 센다.
 */

let loads = 0;
let shows = 0;
/** 켜면 로드가 실패한다(인벤 없음 상황 재현). */
let failLoad = false;

vi.mock('@apps-in-toss/web-framework', () => ({
  loadFullScreenAd: ({
    onEvent,
    onError,
  }: {
    onEvent?: (e: { type: string }) => void;
    onError?: (e: unknown) => void;
  }) => {
    loads++;
    if (failLoad) onError?.(new Error('no fill'));
    else onEvent?.({ type: 'loaded' });
  },
  showFullScreenAd: () => {
    shows++;
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  loads = 0;
  shows = 0;
  failLoad = false;
  __resetInterstitial();
});
afterEach(() => {
  vi.useRealTimers();
});

/** 진입 가드(8초)를 넘겨 액션이 실제 노출까지 갈 수 있는 상태로 만든다. */
const passEntryGuard = () => vi.advanceTimersByTime(8_000);

describe('조작이 끝난 뒤에만 센다', () => {
  it('드래그처럼 연속 호출되면 전부 합쳐 1회로 센다', () => {
    preloadInterstitial();
    passEntryGuard();
    for (let i = 0; i < 50; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(16); // 60fps 드래그
    }
    vi.advanceTimersByTime(900);
    // 50번 호출했지만 정착은 한 번 — 문턱 3에 못 미쳐 광고는 뜨지 않는다
    expect(shows).toBe(0);
  });

  it('떨어진 조작 세 번이면 문턱에 닿는다', () => {
    preloadInterstitial();
    passEntryGuard();
    for (let i = 0; i < 3; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    expect(shows).toBe(1);
  });

  it('문턱을 넘어도 세션당 한 번을 넘지 않는다', () => {
    preloadInterstitial();
    passEntryGuard();
    for (let i = 0; i < 10; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    expect(shows).toBe(1);
  });

  it('조작 도중에는 절대 뜨지 않는다 — 멈춘 뒤에만 뜬다', () => {
    preloadInterstitial();
    passEntryGuard();
    // 정착 두 번으로 카운트를 2까지 올려 둔다
    for (let i = 0; i < 2; i++) {
      bumpInterstitialSettled(3);
      vi.advanceTimersByTime(1000);
    }
    // 세 번째 조작을 '진행 중'으로 두면 아직 뜨면 안 된다
    bumpInterstitialSettled(3);
    vi.advanceTimersByTime(500);
    expect(shows).toBe(0);
    // 손을 뗀 뒤에 뜬다
    vi.advanceTimersByTime(500);
    expect(shows).toBe(1);
  });
});

describe('전면이 실제로 뜬 시각만 남긴다 — 리뷰 요청이 광고 직후를 피하는 근거', () => {
  it('못 띄우면(로드 실패) 기록하지 않는다', () => {
    failLoad = true;
    preloadInterstitial();
    passEntryGuard();
    bumpInterstitial(1);
    expect(shows).toBe(0);
    expect(msSinceInterstitial()).toBe(null);
  });

  it('띄운 순간부터 잰다', () => {
    preloadInterstitial();
    passEntryGuard();
    expect(msSinceInterstitial()).toBe(null);
    bumpInterstitial(1);
    expect(shows).toBe(1);
    expect(msSinceInterstitial()).toBe(0);
    vi.advanceTimersByTime(5_000);
    expect(msSinceInterstitial()).toBe(5_000);
  });
});

describe('예고한 버튼에서만 뜬다', () => {
  it('준비돼 있어도 문구로 예고하지 않았으면 안 뜬다', () => {
    preloadInterstitial();
    passEntryGuard();
    expect(interstitialWillShow()).toBe(true);
    showAnnouncedInterstitial(false);
    expect(shows).toBe(0);
    showAnnouncedInterstitial(true);
    expect(shows).toBe(1);
    expect(interstitialWillShow()).toBe(false);
  });

  it('진입 8초 전에는 예고하지 않는다', () => {
    preloadInterstitial();
    expect(interstitialWillShow()).toBe(false);
  });
});

describe('앱을 열기만 했을 때', () => {
  it('아무 조작도 안 하면 카운트가 올라가지 않는다', () => {
    /*
      금액 칸에 콤마를 넣으면서 마운트 직후 값이 한 번 정규화될 수 있다.
      그게 정착 카운터를 건드리면 앱을 열 때마다 유령 카운트가 쌓인다.
      호출이 없으면 타이머도 없어야 한다.
    */
    preloadInterstitial();
    vi.advanceTimersByTime(30_000);
    expect(shows).toBe(0);
  });
});

describe('진입 직후 가드', () => {
  it('문턱에 닿아도 8초 안에는 뜨지 않는다', () => {
    preloadInterstitial();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000); // t=1s
    expect(shows).toBe(0);
  });

  it('가드에 걸린 액션은 버려지지 않고 다음 액션에서 뜬다', () => {
    preloadInterstitial();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000); // t=1s — 가드에 걸림
    expect(shows).toBe(0);

    passEntryGuard(); // t=9s
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(1);
  });
});

describe('사전 로딩', () => {
  it('미리 받아 뒀으면 전환 시점에는 띄우기만 한다', () => {
    preloadInterstitial();
    expect(loads).toBe(1);
    passEntryGuard();

    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    // 전환 시점에 새로 로드하지 않았다 — 이미 손에 있던 것을 띄웠다
    expect(loads).toBe(1);
    expect(shows).toBe(1);
  });

  it('사전 로딩을 안 했으면 그 액션은 광고 없이 지나간다', () => {
    passEntryGuard();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    // 콘텐츠를 막지 않는다. 대신 다음을 위해 받아 두기만 한다.
    expect(shows).toBe(0);
    expect(loads).toBe(1);
  });

  it('로드가 실패해도 세션이 소진되지 않는다', () => {
    failLoad = true;
    preloadInterstitial();
    passEntryGuard();

    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(0);

    // 인벤이 돌아온 뒤 같은 세션에서 다시 뜰 수 있어야 한다
    failLoad = false;
    preloadInterstitial();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(1);
  });

  /**
   * 2026-08-22 실측 회귀: 요청 201건에 노출 33건(체결률 0.19).
   * 08-19 에는 86건에 74건(0.94)이었으니 트래픽이 아니라 재시도가 늘어난 것이다.
   *
   * 원인은 세션 캡이 **실제로 띄운 뒤에만** 깎인다는 것이다. 로드가 계속 실패하면
   * 액션마다 play() → preloadInterstitial() 로 새 요청이 나가고 아무도 안 멈춘다.
   * 요청:노출 6:1 은 콘솔 기준 어뷰징 판정 형태이고 LEVEL_2 면 30일 광고 정지다.
   */
  it('인벤이 계속 없어도 요청이 폭주하지 않는다', () => {
    failLoad = true;
    passEntryGuard();

    // 사용자가 한 세션에서 20번 조작해도
    for (let i = 0; i < 20; i++) {
      bumpInterstitialSettled(1);
      vi.advanceTimersByTime(1000);
    }

    expect(shows).toBe(0);
    // 요청은 상한(3)에서 멈춘다. 예전에는 20번 다 나갔다.
    expect(loads).toBeLessThanOrEqual(3);
  });

  /**
   * 하드캡으로 만들었다가 이 테스트에 걸렸다 — 앞의 세 번이 실패한 세션은
   * 인벤토리가 돌아와도 영영 광고를 못 봤다. 그래서 횟수가 아니라 속도를 묶는다.
   */
  it('쿨다운이 지나면 재시도 예산이 돌아온다 — 세션이 영구히 잠기지 않는다', () => {
    failLoad = true;
    passEntryGuard();
    for (let i = 0; i < 5; i++) {
      bumpInterstitialSettled(1);
      vi.advanceTimersByTime(1000);
    }
    const spent = loads;
    expect(spent).toBeLessThanOrEqual(3);

    // 쿨다운 전에는 더 나가지 않는다
    preloadInterstitial();
    expect(loads).toBe(spent);

    // 쿨다운을 넘기고 인벤이 돌아오면 다시 받아 둘 수 있다
    vi.advanceTimersByTime(60_000);
    failLoad = false;
    preloadInterstitial();
    expect(loads).toBe(spent + 1);
  });
});
