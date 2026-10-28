/*
  광고 그룹 ID는 콘솔에서 발급받은 공개 식별자다(번들에 그대로 실려 나가므로 비밀이 아니다).
  전에는 .env 주입을 기본값보다 먼저 읽었다. .env 에 옛 ID가 남아 있으면 코드를 고쳐도
  옛 ID가 번들에 실리므로(다른 앱에서 실제로 났다) 환경변수 읽기를 없애고 코드 값만 쓴다.
  값은 콘솔 iaa_placement_group_list(2026-10-28 조회, 셋 다 ENABLED)와 같다.
*/

/** 배너 */
export const AD_GROUP_ID = 'ait.v2.live.d730b224e5c24ba2';

/** 리워드(보상형) */
export const REWARDED_AD_ID = 'ait.v2.live.420c579157464d9f';

/** 전면 — 화면 전환 사이에만. 결과를 가리면 안 된다. */
export const FULLSCREEN_AD_ID = 'ait.v2.live.e5182ecc67474d8a';
