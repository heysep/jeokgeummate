import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetRewarded, canShowRewarded, showRewarded } from './rewarded';

/**
 * 여기서 지키려는 것은 두 가지다.
 *  1. **진입점이 보이는가** — 이 앱의 리워드는 7일 노출 1회였다(지면 eCPM 71,324원).
 *     canShowRewarded()가 false면 CTA 자체가 안 그려지므로, 이 판정이 곧 매출이다.
 *  2. **콘텐츠를 광고 뒤에 가두지 않는가** — 인벤이 없거나 미지원이면 보상을 그냥 준다.
 */

let supported = true;
let loadThrows = false;
/** 로드 후 show에서 흘려보낼 이벤트 타입. */
let showEvents: string[] = [];

vi.mock('@apps-in-toss/web-framework', () => ({
  GoogleAdMob: {
    loadAppsInTossAdMob: Object.assign(
      ({ onEvent }: { onEvent: (e: { type: string }) => void }) => {
        if (loadThrows) throw new Error('bridge down');
        onEvent({ type: 'loaded' });
        return () => {};
      },
      { isSupported: () => supported }
    ),
    showAppsInTossAdMob: Object.assign(
      ({ onEvent }: { onEvent: (e: { type: string }) => void }) => {
        showEvents.forEach((t) => onEvent({ type: t }));
        return () => {};
      },
      { isSupported: () => supported }
    ),
  },
}));

beforeEach(() => {
  supported = true;
  loadThrows = false;
  showEvents = ['userEarnedReward', 'dismissed'];
  __resetRewarded();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('진입점 판정', () => {
  it('지원되면 진입점을 그린다', () => {
    expect(canShowRewarded()).toBe(true);
  });

  it('미지원이면 진입점을 그리지 않는다', () => {
    supported = false;
    expect(canShowRewarded()).toBe(false);
  });

  it('한 번 true면 그 뒤로는 브릿지에 다시 묻지 않는다', () => {
    // 드래그 한 번이 렌더 수백 번이라 렌더마다 브릿지를 두드리면 안 된다
    expect(canShowRewarded()).toBe(true);
    supported = false;
    expect(canShowRewarded()).toBe(true);
  });

  it('false는 굳히지 않는다 — 브릿지가 늦게 붙어도 진입점이 살아난다', () => {
    supported = false;
    expect(canShowRewarded()).toBe(false);
    supported = true;
    expect(canShowRewarded()).toBe(true);
  });
});

describe('보상 지급', () => {
  it('시청 완료면 보상과 종료가 각각 한 번씩', () => {
    const onReward = vi.fn();
    const onClose = vi.fn();
    showRewarded({ onReward, onClose });
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('보상 없이 닫으면 보상은 없고 로딩만 풀린다', () => {
    showEvents = ['dismissed'];
    const onReward = vi.fn();
    const onClose = vi.fn();
    showRewarded({ onReward, onClose });
    expect(onReward).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('미지원이면 광고 없이 바로 열어 준다 — 콘텐츠를 가두지 않는다', () => {
    supported = false;
    const onReward = vi.fn();
    const onClose = vi.fn();
    showRewarded({ onReward, onClose });
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('브릿지가 터져도 광고 없이 열어 준다', () => {
    loadThrows = true;
    const onReward = vi.fn();
    showRewarded({ onReward });
    expect(onReward).toHaveBeenCalledTimes(1);
  });
});
