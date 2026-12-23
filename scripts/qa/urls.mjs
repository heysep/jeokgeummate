/** linebreak.mjs 에 줄 주소 목록을 한 줄에 하나씩 찍는다. */
import { LAST, SEED, SEED_BIG } from './seed.mjs';
const u = (ls, click = '', open = '') =>
  `http://127.0.0.1:4622/?ls=${encodeURIComponent(JSON.stringify(ls))}&click=${encodeURIComponent(click)}${open && '&open=1'}`;
console.log([
  u({}), u(LAST), u(LAST, '중도해지,과세와 비교,월별 금액', 'o'), u(LAST, '50만원'), u(LAST, '비과세'), u({}, '목표'), u({}, '예금', 'o'), u({}, '내 적금'),
  u(SEED), u(SEED, '지금 해지하면,월별 금액,납입했어요,적금 추가', 'o'), u(SEED_BIG, '', 'o'),
].join('\n'));
