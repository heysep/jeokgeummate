import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RELOAD_DELAY_MS,
  __resetInterstitial,
  bumpInterstitialSettled,
  preloadInterstitial,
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
/** 켜면 네이티브가 onEvent도 onError도 부르지 않는다(응답이 영영 안 오는 상황 재현). */
let silentLoad = false;

vi.mock('@apps-in-toss/web-framework', () => ({
  loadFullScreenAd: ({
    onEvent,
    onError,
  }: {
    onEvent?: (e: { type: string }) => void;
    onError?: (e: unknown) => void;
  }) => {
    loads++;
    if (silentLoad) return;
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
  silentLoad = false;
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

  it('응답이 영영 안 와도 그 세션이 통째로 막히지 않는다', () => {
    /*
      loading 플래그는 onEvent/onError가 와야 풀렸다. 네이티브가 둘 다 안 부르면
      플래그가 true로 굳어 preloadInterstitial도 play()의 재요청도 전부 첫 줄에서
      튕겨 나갔다 — 그 세션은 조용히 0회로 끝난다. 감시 타이머가 이걸 끊는다.
    */
    silentLoad = true;
    preloadInterstitial();
    expect(loads).toBe(1);

    // 감시 타이머 전에는 중복 요청을 막는 동작 그대로다
    vi.advanceTimersByTime(11_000);
    preloadInterstitial();
    expect(loads).toBe(1);

    // 감시 타이머가 지나면 다시 받아 볼 수 있다
    vi.advanceTimersByTime(2_000);
    silentLoad = false;
    preloadInterstitial();
    expect(loads).toBe(2);

    passEntryGuard();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(1);
  });

  it('노필이면 액션을 기다리지 않고 스스로 한 번 더 받아 본다', () => {
    failLoad = true;
    preloadInterstitial();
    expect(loads).toBe(1);

    // 자동 재시도는 잠시 뒤 한 번
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(loads).toBe(2);

    // 그리고 딱 한 번뿐이다 — 무한 재요청은 어뷰징 판정 대상이다
    vi.advanceTimersByTime(60_000);
    expect(loads).toBe(2);
    expect(shows).toBe(0);
  });

  it('자동 재시도로 받아 둔 광고는 첫 전환에서 바로 뜬다', () => {
    failLoad = true;
    preloadInterstitial();
    failLoad = false;
    vi.advanceTimersByTime(RELOAD_DELAY_MS); // 재시도가 인벤을 받아 온다
    expect(loads).toBe(2);

    passEntryGuard();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    // 전환 시점에는 새로 로드하지 않았다 — 재시도로 손에 든 것을 띄웠다
    expect(loads).toBe(2);
    expect(shows).toBe(1);
  });
});
