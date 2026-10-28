import { describe, expect, it } from 'vitest';
import { isPaidThisMonth, monthKey, togglePaid } from './paycheck';
import { pickHomeSaving } from './home';
import type { SavedSaving } from './storage';

describe('이번 달 납입 체크', () => {
  const oct = new Date(2026, 9, 28);
  it('달 키는 로컬 시각 YYYY-MM', () => {
    expect(monthKey(oct)).toBe('2026-10');
    expect(monthKey(new Date(2026, 0, 1, 0, 30))).toBe('2026-01');
  });
  it('체크하면 이번 달만 체크로 읽힌다', () => {
    const m = togglePaid({}, 'a', oct);
    expect(m).toEqual({ a: '2026-10' });
    expect(isPaidThisMonth(m, 'a', oct)).toBe(true);
    expect(isPaidThisMonth(m, 'b', oct)).toBe(false);
  });
  it('다시 누르면 풀린다', () => {
    expect(togglePaid({ a: '2026-10' }, 'a', oct)).toEqual({});
  });
  it('달이 바뀌면 저절로 풀린다 — 12월에서 1월로 넘어갈 때도', () => {
    const dec = togglePaid({}, 'a', new Date(2026, 11, 31, 23, 59));
    expect(isPaidThisMonth(dec, 'a', new Date(2026, 11, 31, 23, 59))).toBe(true);
    expect(isPaidThisMonth(dec, 'a', new Date(2027, 0, 1, 0, 0))).toBe(false);
    // 지난달 체크가 남아 있어도 이번 달에 누르면 체크가 된다(풀리지 않는다)
    expect(isPaidThisMonth(togglePaid(dec, 'a', new Date(2027, 0, 1)), 'a', new Date(2027, 0, 1))).toBe(true);
  });
});

describe('첫 화면 적금 고르기', () => {
  const s = (id: string, startDate: string, months: number): SavedSaving => ({
    id, name: id, monthly: 100000, ratePct: 3, months, startDate,
  });
  const today = new Date(2026, 9, 28);
  it('없으면 null', () => {
    expect(pickHomeSaving([], today)).toBeNull();
  });
  it('만기 전 중 가장 먼저 오는 것', () => {
    const p = pickHomeSaving([s('far', '2026-10-01', 24), s('near', '2026-05-01', 12)], today);
    expect(p?.item.id).toBe('near');
    expect(p?.matured).toBe(false);
    expect(p?.d).toBe(185); // 2027-05-01 까지
  });
  it('전부 만기가 지났으면 가장 최근 만기', () => {
    const p = pickHomeSaving([s('old', '2024-01-01', 12), s('recent', '2025-06-01', 12)], today);
    expect(p?.item.id).toBe('recent');
    expect(p?.matured).toBe(true);
    expect(p!.d).toBeLessThan(0);
  });
});
