import { dDay, maturityDate } from './savings';
import type { SavedSaving } from './storage';

export interface HomePick {
  item: SavedSaving;
  /** 만기까지 남은 일수(지났으면 음수) */
  d: number;
  matured: boolean;
}

/**
 * 첫 화면에 크게 보여줄 적금 하나를 고른다.
 * 아직 만기 전인 것 중 가장 먼저 만기가 오는 것. 전부 만기가 지났으면
 * 가장 최근에 만기된 것을 고른다 — 비워 두면 저장한 사람에게 첫 화면이 사라진다.
 */
export function pickHomeSaving(items: SavedSaving[], today: Date = new Date()): HomePick | null {
  if (items.length === 0) return null;
  const withD = items.map((item) => ({ item, d: dDay(maturityDate(item.startDate, item.months), today) }));
  const active = withD.filter((x) => x.d >= 0).sort((a, b) => a.d - b.d);
  if (active.length > 0) return { ...active[0], matured: false };
  const latest = withD.sort((a, b) => b.d - a.d)[0];
  return { ...latest, matured: true };
}
