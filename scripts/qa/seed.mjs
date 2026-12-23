/** 예전 버전이 저장한 모양 그대로의 값. taxMode 가 없는 옛 항목·만기 지난 항목·긴 이름을 섞었다. */
const iso = (months, day = 5) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};
const items = [
  { id: 'a1', name: '여행 자금', monthly: 300000, ratePct: 3.5, months: 12, startDate: iso(8) },
  { id: 'a2', name: '청년 우대형 정기적금 특별한정', monthly: 700000, ratePct: 4.5, months: 24, startDate: iso(3), taxMode: 'exempt' },
  { id: 'a3', name: '내 적금', monthly: 100000, ratePct: 2.8, months: 12, startDate: iso(14), taxMode: 'general' },
];
export const LAST = { 'jeokgeum.last.v1': JSON.stringify({ monthly: '500000', ratePct: '4', months: '24', taxMode: 'exempt' }) };
export const SEED = { 'jeokgeum.savings.v1': JSON.stringify(items), ...LAST };
export const SEED_ONE = { 'jeokgeum.savings.v1': JSON.stringify([items[0]]) };
export const SEED_BIG = {
  'jeokgeum.savings.v1': JSON.stringify([{ ...items[1], id: 'big', monthly: 12345678, months: 60 }]),
  'jeokgeum.last.v1': JSON.stringify({ monthly: '1234567890', ratePct: '9.9', months: '60', taxMode: 'general' }),
};
