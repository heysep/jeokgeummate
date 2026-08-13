/*
  광고 그룹 ID는 콘솔에서 발급받은 공개 식별자다(번들에 그대로 실려 나가므로 비밀이 아니다).
  전에는 .env 주입에만 의존했는데, 빌드 머신에 값이 없으면 빈 문자열이 되어
  **광고 호출부가 조용히 건너뛰고 노출이 0이 된다.** 실제로 전면·리워드 지면이
  등록만 되고 7일간 노출 0이었던 원인이 이것이다.
  기본값을 코드에 두고 환경변수는 덮어쓰기 용도로만 쓴다.
*/
export const AD_GROUP_ID =
  (import.meta.env.VITE_AD_GROUP_ID as string | undefined) || 'ait.v2.live.d730b224e5c24ba2';

/**
 * 리워드(보상형) 광고 그룹 ID. VITE_REWARDED_AD_ID로 주입.
 * 미주입 시 빈 문자열 → 해당 광고 호출부가 조용히 건너뛴다.
 */
export const REWARDED_AD_ID =
  (import.meta.env.VITE_REWARDED_AD_ID as string | undefined) || 'ait.v2.live.420c579157464d9f';

/** 전면 광고 그룹 ID — 화면 전환 사이에만. 결과를 가리면 안 된다. */
export const FULLSCREEN_AD_ID =
  (import.meta.env.VITE_FULLSCREEN_AD_ID as string | undefined) || 'ait.v2.live.e5182ecc67474d8a';
