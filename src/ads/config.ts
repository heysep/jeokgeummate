export const AD_GROUP_ID = (import.meta.env.VITE_AD_GROUP_ID as string | undefined) ?? '';

/**
 * 리워드(보상형) 광고 그룹 ID. VITE_REWARDED_AD_ID로 주입.
 * 미주입 시 빈 문자열 → 해당 광고 호출부가 조용히 건너뛴다.
 */
export const REWARDED_AD_ID = (import.meta.env.VITE_REWARDED_AD_ID as string | undefined) ?? '';
