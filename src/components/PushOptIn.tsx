import { useEffect, useState } from 'react';
import { Notification } from '@apps-in-toss/web-framework';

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
 *
 * ⚠️ 2026-08-15까지 이 배너는 **아무 동의도 받지 못했다**(push_stats sentCount 0).
 * 배선은 여기 있었는데 SDK 2.10.x의 web 엔트리에 알림 API가 아예 없어서
 * 호출이 항상 onError로 빠졌고, 그 경로가 배너만 조용히 닫았기 때문이다.
 * SDK 3.0.3으로 올리고 `Notification.requestAgreement`로 바꿔서 고쳤다.
 *
 * - 토스 앱 밖(일반 브라우저)이나 미지원 버전에서는 호출이 실패한다 → 배너를 숨긴다
 * - 동의 완료 후에는 다시 보이지 않는다
 * - **닫기(dismissed)는 영구가 아니다.** 한 번 거절하면 영영 못 켜는 건 사용자를 가두는 것이라,
 *   닫은 뒤에도 다시 열 수 있는 줄을 남긴다
 */
export function PushOptIn() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const saved = readState();
    setVisible(saved === null || saved === '');
  }, []);

  if (!visible) {
    // 닫은 사람에게도 다시 열 길을 남긴다. 동의를 마친 사람에게는 보여주지 않는다.
    if (readState() === 'dismissed') {
      return (
        <button
          type="button"
          className="push-optin-again"
          onClick={() => {
            writeState('');
            setVisible(true);
          }}
        >
          납입일 알림 받기
        </button>
      );
    }
    return null;
  }

  const subscribe = () => {
    try {
      Notification.requestAgreement({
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
    카드 형태를 쓴다.

    한때 "광고처럼 보인다"는 이유로 한 줄짜리 텍스트 링크로 낮췄었는데,
    카드 쪽이 낫다는 판단을 받아 되돌렸다. 대신 위치는 결과 아래에 둔다 —
    맨 위에 있으면 이 카드가 첫 화면의 세로 3분의 1을 먹고 답을 밀어낸다.
  */
  return (
    <div className="push-optin" role="region" aria-label="납입 알림 받기">
      <div className="push-optin-text">
        <span className="push-optin-title">납입일 놓치지 않기</span>
        <span className="push-optin-desc">매주 월요일 오전 9시에 이번 주 납입 예정 적금을 알려드려요.</span>
      </div>
      <div className="push-optin-actions">
        <button type="button" className="push-optin-btn" onClick={subscribe}>
          받기
        </button>
        <button type="button" className="push-optin-close" onClick={dismiss} aria-label="닫기">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
