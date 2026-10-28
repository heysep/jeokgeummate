import { STORAGE_PREFIX } from '../config';

/**
 * 「이번 달 납입 체크」 — 저장한 적금마다 마지막으로 체크한 달(YYYY-MM)을 둔다.
 *
 * 달이 바뀌면 저장값이 이번 달과 달라지므로 따로 지우지 않아도 체크가 풀린다.
 * 달 키는 기기 로컬 시각 기준이다(UTC로 만들면 한국 시각 1일 0~9시에 지난달로 읽힌다).
 */
export type PayCheckMap = Record<string, string>;

const KEY = `${STORAGE_PREFIX}paycheck.v1`;

export function monthKey(today: Date = new Date()): string {
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
}

export function isPaidThisMonth(map: PayCheckMap, id: string, today: Date = new Date()): boolean {
  return map[id] === monthKey(today);
}

/** 체크 상태를 뒤집은 새 맵을 돌려준다(원본은 건드리지 않는다). */
export function togglePaid(map: PayCheckMap, id: string, today: Date = new Date()): PayCheckMap {
  const next = { ...map };
  if (isPaidThisMonth(map, id, today)) delete next[id];
  else next[id] = monthKey(today);
  return next;
}

export function loadPayChecks(): PayCheckMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: PayCheckMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function savePayChecks(map: PayCheckMap): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // 저장 실패는 무시 — 화면 상태는 유지된다
  }
}
