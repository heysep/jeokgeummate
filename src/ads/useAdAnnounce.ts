import { useEffect, useState } from 'react';
import { interstitialWillShow } from './interstitial';

/**
 * 전면광고가 준비됐는지 1초마다 본다 → 버튼 문구를 「광고 보고 …」로 바꿀지 결정.
 * 렌더 본문에서 SDK 를 부르지 않는다 — interstitialWillShow 는 모듈 변수만 읽는다.
 */
export function useAdAnnounce(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setOn(interstitialWillShow()), 1000);
    return () => clearInterval(id);
  }, []);
  return on;
}
