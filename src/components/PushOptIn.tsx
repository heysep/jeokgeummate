import { useEffect, useState } from 'react';
import { requestNotificationAgreement } from '@apps-in-toss/web-framework';

const DISMISS_KEY = 'jeokgeummate:pushOptIn';
/** 콘솔에 등록한 기능성 푸시 템플릿 code와 반드시 일치해야 한다 */
const PUSH_TEMPLATE_CODE = 'jeokgeummate-weekly-deposit-reminder';

function readState(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

function writeState(v: string): void {
  try {
    localStorage.setItem(DISMISS_KEY, v);
  } catch {
    /* 저장 실패는 무시 — 다음 방문에 다시 보일 뿐 */
  }
}

/**
 * 주간 납입 예정 알림 수신 동의 유도 배너.
 * - 토스 앱 밖(일반 브라우저)이나 미설정 상태에서는 브리지 호출이 실패한다 → 배너를 숨긴다.
 * - 동의 완료('agreed') 또는 닫기('dismissed') 후에는 다시 보이지 않는다.
 */
export function PushOptIn() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(readState() === null);
  }, []);

  if (!visible) return null;

  const subscribe = () => {
    try {
      requestNotificationAgreement({
        options: { templateCode: PUSH_TEMPLATE_CODE },
        onEvent: (e: { type: string }) => {
          // 공식 이벤트 타입: newAgreement | alreadyAgreed | agreementRejected
          if (e.type === 'newAgreement' || e.type === 'alreadyAgreed') {
            writeState('agreed');
          } else {
            writeState('dismissed');
          }
          setVisible(false);
        },
        onError: () => {
          // 미지원 환경/미설정 — 배너만 닫고 기록은 남기지 않는다(설정 후 다시 노출)
          setVisible(false);
        },
      });
    } catch {
      setVisible(false);
    }
  };

  const dismiss = () => {
    writeState('dismissed');
    setVisible(false);
  };

  /*
    카드가 아니라 한 줄로 둔다.

    예전에는 제목 + 두 줄 설명 + 파란 채움 버튼이 달린 큰 카드였는데,
    **그 생김새가 광고와 구별되지 않았다.** 실제로 "광고를 왜 저렇게 넣었냐"는 말을 들었다.
    이 앱에서 파란 채움 버튼은 '내 적금에 저장'이라는 핵심 동작에만 쓰고,
    알림 권유는 본문 톤의 조용한 한 줄로 내린다. 기능은 그대로다.
  */
  return (
    <div className="push-row" role="region" aria-label="납입 알림 받기">
      <button type="button" className="push-row-main" onClick={subscribe}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8.5a6 6 0 1 0-12 0c0 6-2 7.5-2 7.5h16s-2-1.5-2-7.5" />
          <path d="M13.7 19.5a2 2 0 0 1-3.4 0" />
        </svg>
        <span>매주 월요일 납입 예정 알림 받기</span>
      </button>
      <button type="button" className="push-row-close" onClick={dismiss} aria-label="알림 권유 닫기">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
