import { Analytics } from '@apps-in-toss/web-framework';

/**
 * 콘솔 전환 지표용 이벤트. 정본 모양은 moim-split/src/log.ts 와 같다.
 *
 *   - result_view (screen) 계산 결과나 내 적금 첫 화면을 봤다 (tab: savings | goal | deposit | home)
 *   - save_done   (click)  적금을 저장했다 (from: calc | my)
 *   - reward_open (click)  보상형으로 덤을 열었다 (kind: early | tax | early_home | series, via: ad | direct)
 *                          via=ad 에는 광고 로드·노출 실패로 fail-open 된 경우도 섞여 있다(series 는 via 없음)
 *   - pay_check   (click)  이번 달 납입 체크를 눌렀다 (checked: true | false)
 *
 * 토스 앱 밖에서는 브리지가 없어 실패한다 — 전부 흡수한다. 금액 원본은 넣지 않는다.
 * 첫 화면 경로에서 브리지를 부르지 않으려고 화면 로그는 load 이후로 미룬다.
 */
type Params = Record<string, string | number | boolean>;

function afterLoad(fn: () => void): void {
  if (typeof document === 'undefined' || document.readyState === 'complete') {
    fn();
    return;
  }
  window.addEventListener('load', () => setTimeout(fn, 0), { once: true });
}

export function logScreen(name: string, params?: Params): void {
  afterLoad(() => {
    try {
      void Analytics.screen({ log_name: name, ...params })?.catch(() => {});
    } catch {
      // 미지원 환경 무시
    }
  });
}

export function logClick(name: string, params?: Params): void {
  try {
    void Analytics.click({ log_name: name, ...params })?.catch(() => {});
  } catch {
    // 미지원 환경 무시
  }
}
