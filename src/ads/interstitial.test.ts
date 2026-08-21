import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RELOAD_DELAY_MS,
  __resetInterstitial,
  bumpInterstitialSettled,
  preloadInterstitial,
  stopInterstitialTimers,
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

/**
 * silentLoad 일 때 콜백을 **버리지 않고 모아 둔다.**
 *
 * 전에는 그냥 return 했는데, 그러면 "응답이 늦게 도착하는" 상황 자체가 재현되지 않는다.
 * 세대 토큰이 막으려는 사고가 바로 그 늦은 응답이므로, 목이 그걸 못 만들면
 * 세대 검사를 통째로 지워도 테스트가 초록이다(실제로 그랬다).
 * 모아 뒀다가 firePending() 으로 원할 때 발화시킨다.
 */
type LoadHandlers = { onEvent?: (e: { type: string }) => void; onError?: (e: unknown) => void };
let pending: LoadHandlers[] = [];

/** 보류 중인 로드 응답을 순서대로 발화시킨다. 인덱스를 주면 그 한 건만. */
function fireLoaded(index?: number): void {
  const targets = index === undefined ? pending.splice(0) : pending.splice(index, 1);
  for (const h of targets) h.onEvent?.({ type: 'loaded' });
}

vi.mock('@apps-in-toss/web-framework', () => ({
  loadFullScreenAd: (h: LoadHandlers) => {
    loads++;
    if (silentLoad) {
      pending.push(h);
      return;
    }
    if (failLoad) h.onError?.(new Error('no fill'));
    else h.onEvent?.({ type: 'loaded' });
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
  pending = [];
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

  /*
    감시 타이머가 loading 을 푼 뒤의 상태 꼬임.

    12초 감시가 loading 을 풀어도 네이티브 로드는 살아 있다(SDK 에 취소 API 가 없다).
    그 뒤 늦게 도착한 첫 요청의 'loaded' 가 두 번째 요청의 상태를 덮어쓰면
    두 번째 요청은 응답을 영영 못 받은 채 남는다. 세대 토큰이 그걸 막는다.
  */
  it('감시 타이머가 푼 뒤 늦게 온 1세대 응답은 2세대 상태를 건드리지 않는다', () => {
    // 1세대: 응답이 안 온다 → 12초 감시가 loading 을 풀고 이 세대를 버린다
    silentLoad = true;
    preloadInterstitial();
    expect(loads).toBe(1);
    vi.advanceTimersByTime(12_000);

    // 2세대: 요청은 나갔지만 아직 응답 전 (역시 보류)
    preloadInterstitial();
    expect(loads).toBe(2);

    // 여기서 **1세대 응답이 뒤늦게 도착한다.** 세대 검사가 없으면 이게 ready 를 세우고
    // 2세대의 watchdog 까지 지워 버린다.
    fireLoaded(0);

    // 1세대 응답은 버려졌어야 한다 — 손에 든 광고가 없으므로 전환에서 뜨지 않는다
    passEntryGuard();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(0);

    // 그리고 2세대는 아직 살아 있다 — 그 응답이 오면 정상적으로 뜬다
    fireLoaded(0);
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(1);
  });

  it('타이머 정리 후에는 재로드가 돌지 않는다', () => {
    failLoad = true;
    preloadInterstitial();
    expect(loads).toBe(1);

    // 화면이 사라졌다 — 예약된 재로드는 취소돼야 한다
    stopInterstitialTimers();
    failLoad = false;
    vi.advanceTimersByTime(60_000);
    expect(loads).toBe(1);
  });

  it('타이머 정리는 감시 타이머도 끈다 — 이후 요청이 막히지 않는다', () => {
    silentLoad = true;
    preloadInterstitial();
    expect(loads).toBe(1);

    stopInterstitialTimers();
    silentLoad = false;
    // loading 이 풀려 있어야 다음 요청이 나간다(정리가 loading 을 안 풀면 여기서 막힌다)
    preloadInterstitial();
    expect(loads).toBe(2);
  });

  it('정리 후 뒤늦게 도착한 응답은 광고를 손에 쥐게 하지 않는다', () => {
    silentLoad = true;
    preloadInterstitial();
    stopInterstitialTimers();

    // 화면이 사라진 뒤 응답이 왔다. 이 광고를 ready 로 잡아 두면 안 된다.
    fireLoaded(0);

    silentLoad = false;
    passEntryGuard();
    bumpInterstitialSettled(1);
    vi.advanceTimersByTime(1000);
    expect(shows).toBe(0);
  });
});
