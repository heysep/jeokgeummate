import { openURL } from '@apps-in-toss/web-framework';

/**
 * 결과를 본 사용자를 인접 앱으로 보낸다.
 *
 * 이 앱은 워크스페이스에서 트래픽이 가장 많은데(8/13 하루 배너 노출 2,563회)
 * 다른 49개 앱을 하나도 태우지 않고 있었다. 만기 수령액을 확인한 사용자는
 * 이미 "내 돈" 맥락에 있어서 인접 앱으로 넘어갈 확률이 높고,
 * 자사 앱이라 광고와 달리 심사에도 안전하다.
 *
 * 문구는 행동형으로 쓴다 — "연봉 실수령액 계산기"가 아니라
 * "내 월급 실수령액 확인하기".
 *
 * appName은 콘솔 슬롯 값이라 앱 제목과 다를 수 있고(예: tripbudget = 청년미래적금),
 * 딥링크는 제목이 아니라 appName 기준이다. 틀리면 조용히 안 열린다.
 */

export interface PromoItem {
  appName: string;
  label: string;
}

export function CrossPromo({ items }: { items: PromoItem[] }) {
  if (items.length === 0) return null;

  return (
    <section className="panel">
      <h2 className="promo-title">함께 확인해 보세요</h2>
      <ul className="promo">
        {items.map((it) => (
          <li key={it.appName}>
            <button
              type="button"
              className="promo-item"
              onClick={() => {
                try {
                  openURL(`intoss://${it.appName}`);
                } catch (error) {
                  console.error('앱 열기 실패', error);
                }
              }}
            >
              <span>{it.label}</span>
              <span className="promo-chev" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
