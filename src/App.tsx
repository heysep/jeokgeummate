import { useEffect, useMemo, useState } from 'react';
import { BannerAd } from './ads/BannerAd';
import { AD_GROUP_ID } from './ads/config';
import { bumpInterstitial, preloadInterstitial } from './ads/interstitial';
import { canShowRewarded, showRewarded } from './ads/rewarded';
import { CrossPromo } from './components/CrossPromo';
import { PushOptIn } from './components/PushOptIn';
import { maybeAskReviewSettled, noteRewardedClosed } from './review';
import { pickHomeSaving } from './core/home';
import { isPaidThisMonth, loadPayChecks, savePayChecks, togglePaid, type PayCheckMap } from './core/paycheck';
import {
  compoundSavingsInterest,
  dDay,
  depositResult,
  earlyTermination,
  taxComparison,
  maturityDate,
  monthsElapsed,
  progressRatio,
  requiredMonthly,
  savingsSeries,
  savingsSimple,
  taxOnInterest,
  type TaxMode,
} from './core/savings';
import {
  loadLastInput,
  loadSavings,
  saveLastInput,
  saveSavings,
  type SavedSaving,
} from './core/storage';
import { logClick, logScreen } from './log';

const TABS = ['적금', '목표', '예금', '내 적금'] as const;
type Tab = (typeof TABS)[number];

const TAX_MODES: { key: TaxMode; label: string }[] = [
  { key: 'pre', label: '세전' },
  { key: 'general', label: '일반과세 15.4%' },
  { key: 'exempt', label: '비과세' },
];

function num(v: string): number {
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function won(n: number): string {
  return Number.isFinite(n) ? `${Math.round(n).toLocaleString('ko-KR')}원` : '-';
}

/** SVG 라인 아이콘 24px, stroke 1.8 (이모지 금지) */
function Icon({ name }: { name: 'coins' | 'target' | 'vault' | 'list' | 'copy' | 'check' }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'coins')
    return (
      <svg {...common}>
        <ellipse cx="10" cy="17" rx="5.5" ry="2.4" />
        <path d="M4.5 13.4c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4" />
        <ellipse cx="10" cy="9.8" rx="5.5" ry="2.4" />
        <path d="M19 14.5V5.8m0 0-2.4 2.4M19 5.8l2.4 2.4" />
      </svg>
    );
  if (name === 'target')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8.2" />
        <circle cx="12" cy="12" r="4.4" />
        <circle cx="12" cy="12" r="0.9" fill="currentColor" />
      </svg>
    );
  if (name === 'vault')
    return (
      <svg {...common}>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
        <circle cx="12" cy="12" r="3.6" />
        <path d="M12 8.4V6.8M12 17.2v-1.6M15.6 12h1.6M6.8 12h1.6" />
      </svg>
    );
  if (name === 'copy')
    return (
      <svg {...common}>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
      </svg>
    );
  if (name === 'check')
    return (
      <svg {...common}>
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <circle cx="4.6" cy="6.5" r="0.9" fill="currentColor" />
      <circle cx="4.6" cy="12" r="0.9" fill="currentColor" />
      <circle cx="4.6" cy="17.5" r="0.9" fill="currentColor" />
    </svg>
  );
}

/** 정수 문자열에 천단위 콤마를 넣는다. 소수점 뒤는 건드리지 않는다. */
function group(v: string): string {
  if (v === '') return '';
  const [int, ...rest] = v.split('.');
  const withComma = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return rest.length > 0 ? `${withComma}.${rest.join('.')}` : withComma;
}

/** 30000000 → "3천만" — 자릿수를 세지 않고도 규모가 읽히게 한다. */
function korScale(n: number): string {
  if (!Number.isFinite(n) || n < 10_000) return '';
  const eok = Math.floor(n / 100_000_000);
  const man = Math.floor((n % 100_000_000) / 10_000);
  const parts: string[] = [];
  if (eok > 0) parts.push(`${group(String(eok))}억`);
  if (man > 0) parts.push(`${group(String(man))}만`);
  return parts.length > 0 ? `${parts.join(' ')}원` : '';
}

function Field({
  label,
  value,
  onChange,
  suffix,
  placeholder,
  money = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  placeholder?: string;
  /** 금액 칸이면 천단위 콤마로 보여주고 한글 규모를 덧붙인다 */
  money?: boolean;
}) {
  /*
    상태에는 콤마 없는 원본을 두고 화면에만 콤마를 넣는다.
    상태에 콤마를 넣으면 num()·저장값·슬라이더가 전부 그 표기를 다시 벗겨야 한다.

    slice(0, 13)은 콤마를 넣기 **전** 원본에 걸어야 한다. 표시값에 걸면
    콤마가 글자 수를 잡아먹어 실제 한도가 조용히 줄어든다.
  */
  const shown = money ? group(value) : value;
  const scale = money ? korScale(num(value)) : '';
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {scale !== '' && <span className="field-scale">{scale}</span>}
      </span>
      <div className="field-wrap">
        <input
          className="field-input"
          inputMode={money ? 'numeric' : 'decimal'}
          placeholder={placeholder}
          value={shown}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, '').slice(0, 13))}
        />
        {suffix && <span className="suffix">{suffix}</span>}
      </div>
    </label>
  );
}

/**
 * 입력칸 + 슬라이더. 슬라이더는 onChange(input)와 같은 상태를 즉시 갱신하므로
 * 드래그하는 동안 결과가 실시간으로 다시 계산된다(재입력 강요 금지).
 * 직접 타이핑한 값이 슬라이더 상한을 넘어도 자르지 않는다 — 슬라이더는
 * "흔한 범위"일 뿐 허용 한계가 아니다.
 */
function SliderField({
  label,
  value,
  onChange,
  suffix,
  min,
  max,
  step,
  money = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  min: number;
  max: number;
  step: number;
  money?: boolean;
}) {
  const n = num(value);
  const knob = Math.min(Math.max(n, min), max);
  // 지나온 구간을 채워 현재 위치가 범위의 어디쯤인지 보이게 한다.
  const pct = max > min ? ((knob - min) / (max - min)) * 100 : 0;
  return (
    <div className="slider-field">
      <Field label={label} value={value} onChange={onChange} suffix={suffix} money={money} />
      <input
        className="slider"
        type="range"
        aria-label={`${label} 슬라이더`}
        min={min}
        max={max}
        step={step}
        value={knob}
        style={{ ['--fill' as string]: `${pct}%` }}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function TaxPicker({ mode, onChange }: { mode: TaxMode; onChange: (m: TaxMode) => void }) {
  return (
    <div className="chips" role="radiogroup" aria-label="과세 방식">
      {TAX_MODES.map((t) => (
        <button
          key={t.key}
          role="radio"
          aria-checked={mode === t.key}
          className={`chip${mode === t.key ? ' on' : ''}`}
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function ResultCard({ title, rows, big }: { title: string; rows: [string, string][]; big: string }) {
  return (
    <div className="result">
      <span className="result-title">{title}</span>
      <span className="result-big">{big}</span>
      <div className="result-rows">
        {rows.map(([k, v]) => (
          <div key={k} className="result-row">
            <span>{k}</span>
            <span>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/*
  보상형 「다음 한 걸음」.

  10월 보상형은 12회(노출/유저 0.014)였다. 진입점이 저장 버튼 아래 「월별 추이」 하나라
  결과를 본 사람의 다음 질문에 답하지 못했다. 만기 수령액을 본 사람이 다음에 묻는 건
  「중간에 깨면 얼마냐」, 「비과세면 얼마냐」다 — 그 판단을 돕는 덤만 잠근다.
  만기 수령액·세금·월복리 비교 등 이미 보이던 값은 하나도 잠그지 않는다.

  잠금 해제는 App 이 세션 동안 들고 있다. 탭 컴포넌트에 두면 탭을 옮길 때 다시 잠겨
  같은 덤에 광고를 두 번 보게 된다(추천 기준 「추가 광고는 더 자세한 정보일 때만」 위반 형태).
*/
type RewardKind = 'early' | 'tax' | 'early_home';
type Unlocked = Partial<Record<RewardKind, boolean>>;

function AdBadge() {
  return <span className="ad-badge">AD</span>;
}

/**
 * 보상형 버튼. 위에 무엇이 열리는지 한 줄을 먼저 보여준다.
 * 토스 앱 밖·구버전처럼 광고를 띄울 수 없으면 「광고 보고」 없이 바로 연다.
 * 광고 로드·노출이 실패해도 showRewarded 가 보상을 열어 준다(fail-open).
 */
function RewardCta({
  label,
  preview,
  onOpen,
}: {
  label: string;
  preview: string;
  /** via: 'direct' 는 광고 미지원이라 바로 연 경우. 'ad' 는 광고 경로(실패 시 fail-open 포함) */
  onOpen: (via: 'ad' | 'direct') => void;
}) {
  const [loading, setLoading] = useState(false);
  const ad = canShowRewarded();
  const click = () => {
    if (loading) return;
    if (!ad) {
      onOpen('direct');
      return;
    }
    setLoading(true);
    showRewarded({
      onReward: () => onOpen('ad'),
      onClose: () => {
        setLoading(false);
        noteRewardedClosed();
      },
    });
  };
  return (
    <div className="next-item">
      <p className="next-preview">{preview}</p>
      <button className="bonus-cta reward-cta" onClick={click} disabled={loading}>
        {ad && <AdBadge />}
        <span>{loading ? '불러오는 중' : ad ? `광고 보고 ${label}` : label}</span>
      </button>
    </div>
  );
}

/**
 * 중도해지 예상. 중도해지이율은 은행·상품·해지 시점마다 달라 앱이 알 수 없다.
 * 이율 칸은 비워 두고, 사용자가 넣기 전에는 금액을 보여주지 않는다.
 * fixedPaid 가 있으면(내 적금) 지금까지 납입한 개월 수로 고정한다.
 */
function EarlyPanel({
  monthly,
  months,
  tax,
  fullNetInterest,
  fixedPaid,
}: {
  monthly: number;
  months: number;
  tax: TaxMode;
  fullNetInterest: number;
  fixedPaid?: number;
}) {
  const [rate, setRate] = useState('');
  const [paid, setPaid] = useState('');
  const k = fixedPaid ?? Math.round(num(paid));
  const beforeMaturity = k >= 1 && k < months;
  const r = beforeMaturity ? earlyTermination(monthly, num(rate), k, tax) : null;
  return (
    <div className="next-panel">
      <span className="next-panel-title">중도해지하면 받는 돈</span>
      {fixedPaid === undefined ? (
        <div className="grid2">
          <Field label="몇 개월째 해지" value={paid} onChange={setPaid} suffix="개월" />
          <Field label="중도해지 연 이율" value={rate} onChange={setRate} suffix="%" />
        </div>
      ) : (
        <>
          <span className="next-panel-sub">지금까지 {fixedPaid}개월 납입한 기준이에요</span>
          <Field label="중도해지 연 이율" value={rate} onChange={setRate} suffix="%" />
        </>
      )}
      {r ? (
        <div className="result-rows plain">
          <div className="result-row">
            <span>그때까지 넣은 원금</span>
            <span>{won(r.principal)}</span>
          </div>
          <div className="result-row">
            <span>중도해지 이자(세후)</span>
            <span>{won(r.netInterest)}</span>
          </div>
          <div className="result-row strong">
            <span>해지하면 받는 돈</span>
            <span>{won(r.total)}</span>
          </div>
          <div className="result-row">
            <span>만기까지 두면 받는 이자(세후)</span>
            <span>{won(fullNetInterest)}</span>
          </div>
        </div>
      ) : (
        <p className="next-hint">
          {fixedPaid !== undefined && fixedPaid < 1
            ? '아직 한 달이 지나지 않아 계산할 납입 개월이 없어요.'
            : k >= months && k > 0
              ? `만기(${months}개월) 전의 개월 수를 넣어 주세요.`
              : '해지 시점과 이율을 넣으면 받는 돈을 계산해요.'}
        </p>
      )}
      <p className="next-notice">
        중도해지이율은 은행·상품·해지 시점마다 달라요. 가입한 상품 약관이나 은행 앱에서 확인한 이율을 넣어 주세요. 참고용
        예상이에요.
      </p>
    </div>
  );
}

function TaxPanel({ monthly, rate, months }: { monthly: number; rate: number; months: number }) {
  const [general, exempt] = taxComparison(monthly, rate, months);
  const diff = exempt.result.total - general.result.total;
  return (
    <div className="next-panel">
      <span className="next-panel-title">과세 방식별 만기 수령액</span>
      <div className="result-rows plain">
        {[general, exempt].map((row) => (
          <div key={row.mode} className="result-row">
            <span>
              {row.label} <small>(세금 {won(row.result.tax)})</small>
            </span>
            <span>{won(row.result.total)}</span>
          </div>
        ))}
        <div className="result-row strong">
          <span>비과세면 더 받는 돈</span>
          <span>{won(diff)}</span>
        </div>
      </div>
      <p className="next-notice">
        비과세·세금우대는 가입 대상과 한도가 정해진 상품에서만 적용돼요. 세금우대 세율은 상품마다 달라 여기서는 계산하지
        않았어요. 내 상품이 해당되는지는 약관에서 확인해 주세요.
      </p>
    </div>
  );
}

function SavingsTab({
  onSave,
  unlocked,
  onUnlock,
}: {
  onSave: (item: SavedSaving) => void;
  unlocked: Unlocked;
  onUnlock: (k: RewardKind, via: 'ad' | 'direct') => void;
}) {
  useEffect(() => {
    logScreen('result_view', { tab: 'savings' });
  }, []);
  const last = useMemo(() => loadLastInput(), []);
  const [monthly, setMonthly] = useState(last?.monthly ?? '300000');
  const [rate, setRate] = useState(last?.ratePct ?? '3.5');
  const [months, setMonths] = useState(last?.months ?? '12');
  const [tax, setTax] = useState<TaxMode>(
    last?.taxMode === 'pre' || last?.taxMode === 'exempt' ? last.taxMode : 'general'
  );

  // 마지막 입력은 계속 저장해 둔다 — 다음에 열면 어제 보던 그 계산이 그대로 뜬다.
  useEffect(() => {
    saveLastInput({ monthly, ratePct: rate, months, taxMode: tax });
  }, [monthly, rate, months, tax]);

  /*
    리워드 진입점 ①(결과 화면).

    이 자리에 있던 리워드 CTA는 c1f1eab에서 "저장 아래 네 덩어리"의 하나로 걷어냈다.
    화면을 정리한 판단 자체는 맞았지만, 그 뒤 리워드 노출이 7일 7회로 떨어졌다 —
    남은 진입점이 '내 적금' 탭 하나뿐인데 거기는 저장을 마친 사람만 닿고,
    DAU의 96%가 신규라 사실상 아무도 도달하지 못했다.

    되돌리는 게 아니라 **한 줄만** 되살린다. 실측으로 리워드 eCPM은 배너의 267배,
    전면의 2.2배(청년미래적금 8/14 기준 99,239원)라 진입점 하나의 값이 네 덩어리와
    다르다. 잠그는 건 월별 추이라는 덤이고, 이미 보이던 값은 하나도 가리지 않는다.
  */
  const [series, setSeries] = useState(false);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const unlockSeries = () => {
    if (series || seriesLoading) return;
    setSeriesLoading(true);
    showRewarded({
      onReward: () => {
        setSeries(true);
        logClick('reward_open', { kind: 'series' });
      },
      onClose: () => {
        setSeriesLoading(false);
        noteRewardedClosed();
      },
    });
  };

  /*
    ❌ 입력값 변경(슬라이더·과세 칩)으로 전면광고를 세던 코드를 걷어냈다.

    사용자가 아무 전환도 누르지 않았는데 광고가 저절로 뜨는 구조였다. 마운트는
    건너뛰고 있었지만, 값을 세 번 바꾸면 900ms 뒤 광고가 튀어나오는 건 결국
    "횟수를 세서 문턱을 넘으면 자동으로 뜨는" 형태다. 같은 워크스페이스의
    청년미래적금이 정확히 이 형태로 "미니앱 접속 직후 바텀시트가 바로 노출돼요"
    사유로 반려됐다(심사건 20260812-7).

    전면은 이제 **사용자가 누른 전환**에서만 뜬다 — 탭 전환(App)과 저장 완료(아래).
    입력 중은 서브태스크 한복판이라 방해 비용이 가장 큰 지점이기도 하다
    (Adamczyk & Bailey, CHI 2004).
  */

  const m = num(monthly);
  const n = Math.round(num(months));
  const r = savingsSimple(m, num(rate), n, tax);
  const compoundInterest = compoundSavingsInterest(m, num(rate), n);
  const compoundTotal = r.principal + compoundInterest - taxOnInterest(compoundInterest, tax);
  const saveToMine = () => {
    if (m === 0 || n === 0) return;
    const item: SavedSaving = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: '내 적금',
      monthly: m,
      ratePct: num(rate),
      months: n,
      startDate: todayISO(),
      taxMode: tax,
    };
    onSave(item);
    logClick('save_done', { from: 'calc' });
    /*
      광고를 화면에 더 그리지 않고 '시점'으로 붙인다.

      걷어낸 리워드 CTA는 결과 아래에 버튼 한 줄을 상시 차지했다. 대신 여기 —
      사용자가 하려던 일(저장)을 **끝낸 직후** —에 전면광고 카운터를 올린다.
      끝난 동작이라 무엇도 가리지 않고, 화면에는 아무것도 추가되지 않는다.

      문턱은 1이다. 2였을 때 전면 도달률이 유저당 0.16에 그쳤다 — 저장과 탭 전환은
      둘 다 '한 번이면 충분한' 동작이라 두 번을 요구하면 대부분이 못 넘는다.
      진입 직후 노출은 문턱이 아니라 interstitial.ts의 8초 가드가 막는다.
    */
    bumpInterstitial(1);
    // 다시 찾아온 사람이 계산을 저장한 순간에 리뷰를 한 번 청한다(세션 1회, 첫 방문 제외).
    // 방금 전면이 떴으면 리뷰는 물러난다 — 조건은 review.ts.
    maybeAskReviewSettled();
  };

  return (
    <section className="panel">
      {/*
        답을 맨 위에 둔다.

        원래는 슬라이더 세 개와 과세 칩을 지나야 결과가 나왔다. 그래서 앱을 열면
        입력 폼만 보이고 "이게 뭘 해주는 앱인지"가 첫 화면에서 안 읽혔다.
        기본값이 채워져 있으므로 결과는 언제나 존재한다 — 감출 이유가 없다.
        입력은 답을 본 다음 "바꿔보는" 것이라 아래가 맞는 순서다.
      */}
      <ResultCard
        title="만기 수령액 (단리)"
        big={won(r.total)}
        rows={[
          ['총 납입 원금', won(r.principal)],
          ['세전 이자', won(r.interest)],
          [tax === 'general' ? '이자소득세 15.4%' : '세금', `-${won(r.tax)}`],
          ['세후 이자', won(r.netInterest)],
          ['월복리라면', `${won(compoundTotal)} (+${(compoundTotal - r.total).toLocaleString('ko-KR')}원)`],
        ]}
      />

      {m > 0 && n > 0 && (
        <div className="next-steps">
          <span className="next-head">다음 한 걸음</span>
          {unlocked.early ? (
            <EarlyPanel monthly={m} months={n} tax={tax} fullNetInterest={r.netInterest} />
          ) : (
            <RewardCta
              label="중도해지하면 얼마인지 보기"
              preview="중간에 깨면 얼마를 받는지, 내 상품의 중도해지이율로 계산해 드려요."
              onOpen={(via) => onUnlock('early', via)}
            />
          )}
          {unlocked.tax ? (
            <TaxPanel monthly={m} rate={num(rate)} months={n} />
          ) : (
            <RewardCta
              label="세후·비과세 비교 보기"
              preview="일반과세와 비과세일 때 만기에 받는 돈을 나란히 놓고 차이를 보여드려요."
              onOpen={(via) => onUnlock('tax', via)}
            />
          )}
        </div>
      )}

      <div className="edit-head">조건 바꿔보기</div>
      <SliderField label="월 납입액" value={monthly} onChange={setMonthly} suffix="원" min={0} max={2000000} step={10000} money />
      <SliderField label="연이율" value={rate} onChange={setRate} suffix="%" min={0} max={10} step={0.1} />
      <SliderField label="기간" value={months} onChange={setMonths} suffix="개월" min={1} max={60} step={1} />
      {/* tax는 위 정착 카운터의 의존성에 이미 들어 있다 — 여기서 또 세면 두 번 센다 */}
      <TaxPicker mode={tax} onChange={setTax} />
      {/*
        저장 CTA는 결과 카드 바로 아래에 둔다.
        예전에는 차트·수익률 노트·보너스 표를 전부 지나야 나왔다. 그런데 이 앱의
        재방문 장치(내 적금 진행률·만기 D-day·ReturnStrip)는 전부 '저장된 항목이 있을 때'만
        작동한다. 첫 세션에 저장이 안 되면 리텐션 구조 자체가 켜지지 않는다(실측 D1 1.2%).
      */}
      <button className="btn-primary" onClick={saveToMine}>
        이 조건으로 내 적금에 저장
      </button>
      {/*
        저장 버튼 아래에 있던 결과 복사·추이 차트·실제 수익률 노트를 걷어낸 판단은 유지한다.
        답을 이미 본 사람에게 네 덩어리가 이어지면 "왜 있는지 모르겠는" 화면이 된다.
        여기 남는 건 잠금 해제 한 줄뿐이고, 열기 전에는 버튼 하나 높이만 쓴다.
      */}
      {!series && canShowRewarded() && (
        <button className="bonus-cta" onClick={unlockSeries} disabled={seriesLoading}>
          {seriesLoading ? '불러오는 중' : '광고 보고 월별 추이 열기'}
        </button>
      )}
      {series && (
        <div className="saving-series">
          <span className="saving-series-cap">월별 예상 수령액</span>
          <ol className="saving-series-list">
            {savingsSeries(m, num(rate), n, tax).map((total, i) => (
              <li key={i}>
                <span>{i + 1}개월</span>
                <span>{won(total)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function GoalTab() {
  useEffect(() => {
    logScreen('result_view', { tab: 'goal' });
  }, []);
  const [goal, setGoal] = useState('10000000');
  const [rate, setRate] = useState('3.5');
  const [months, setMonths] = useState('24');
  const [tax, setTax] = useState<TaxMode>('general');

  const need = requiredMonthly(num(goal), num(rate), num(months), tax);
  const check = savingsSimple(need, num(rate), num(months), tax);

  return (
    <section className="panel">
      <ResultCard
        title="필요한 월 납입액 (단리 기준)"
        big={need === 0 ? '-' : `월 ${won(need)}`}
        rows={
          need === 0
            ? [['안내', '목표 금액과 기간을 입력해 주세요']]
            : [
                ['총 납입 원금', won(check.principal)],
                ['세후 이자', won(check.netInterest)],
                /*
                  월 납입액을 100원 단위로 올림해 목표를 "채우는" 값이라, 만기액은
                  목표보다 조금 넘친다(1,000만원 목표에 10,000,009원). 계산은 맞는데
                  라벨이 '예상 수령액'이면 9원 오차가 버그처럼 읽힌다. 넘친다는 사실을 라벨에 쓴다.
                */
                ['만기 수령액 (목표 이상)', won(check.total)],
              ]
        }
      />

      <div className="edit-head">조건 바꿔보기</div>
      <SliderField label="목표 금액" value={goal} onChange={setGoal} suffix="원" min={0} max={100000000} step={1000000} money />
      <SliderField label="기간" value={months} onChange={setMonths} suffix="개월" min={1} max={60} step={1} />
      <SliderField label="연이율" value={rate} onChange={setRate} suffix="%" min={0} max={10} step={0.1} />
      {/* 과세 방식은 입력이다 — 여기서 전면 카운터를 올리면 조작 중에 광고가 뜬다 */}
      <TaxPicker mode={tax} onChange={setTax} />
    </section>
  );
}

function DepositTab() {
  useEffect(() => {
    logScreen('result_view', { tab: 'deposit' });
  }, []);
  const [principal, setPrincipal] = useState('10000000');
  const [rate, setRate] = useState('3');
  const [months, setMonths] = useState('12');
  const [compound, setCompound] = useState(false);
  const [tax, setTax] = useState<TaxMode>('general');

  const r = depositResult(num(principal), num(rate), num(months), compound, tax);

  return (
    <section className="panel">
      <ResultCard
        title={`예금 만기 수령액 (${compound ? '월복리' : '단리'})`}
        big={won(r.total)}
        rows={[
          ['원금', won(r.principal)],
          ['세전 이자', won(r.interest)],
          ['세금', won(r.tax)],
          ['세후 이자', won(r.netInterest)],
        ]}
      />

      <div className="edit-head">조건 바꿔보기</div>
      <SliderField label="맡길 목돈" value={principal} onChange={setPrincipal} suffix="원" min={0} max={100000000} step={1000000} money />
      <SliderField label="연이율" value={rate} onChange={setRate} suffix="%" min={0} max={10} step={0.1} />
      <SliderField label="기간" value={months} onChange={setMonths} suffix="개월" min={1} max={60} step={1} />
      <div className="chips" role="radiogroup" aria-label="이자 방식">
        <button role="radio" aria-checked={!compound} className={`chip${!compound ? ' on' : ''}`} onClick={() => setCompound(false)}>
          단리
        </button>
        <button role="radio" aria-checked={compound} className={`chip${compound ? ' on' : ''}`} onClick={() => setCompound(true)}>
          월복리
        </button>
      </div>
      {/* 과세 방식은 입력이다 — 여기서 전면 카운터를 올리면 조작 중에 광고가 뜬다 */}
      <TaxPicker mode={tax} onChange={setTax} />
    </section>
  );
}

function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/*
  재방문 첫 화면.

  저장한 적금이 있는 사람은 이미 '내 적금' 탭으로 열린다(20260821-22부터). 그런데 그 탭의
  맨 위가 새 적금 입력 폼이라, 다시 온 사람이 처음 보는 게 빈칸이었다. 이제 맨 위에
  가장 먼저 만기가 오는 적금 하나를 크게 둔다 — 만기 D-day, 지금까지 넣은 돈, 만기 예상액,
  그리고 매달 다시 열 이유가 되는 「이번 달 납입 체크」. 체크는 기기에 저장되고 달이 바뀌면 풀린다.
*/
function HomeCard({ items, unlocked, onUnlock }: { items: SavedSaving[]; unlocked: Unlocked; onUnlock: (k: RewardKind, via: 'ad' | 'direct') => void }) {
  const [checks, setChecks] = useState<PayCheckMap>(loadPayChecks);
  const pick = pickHomeSaving(items);
  useEffect(() => {
    if (pick) logScreen('result_view', { tab: 'home' });
    // 첫 화면에 들어온 순간 한 번만 센다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!pick) return null;
  const { item: it, d, matured } = pick;
  const mode = it.taxMode ?? 'general';
  const end = maturityDate(it.startDate, it.months);
  const done = monthsElapsed(it.startDate, it.months);
  const paid = savingsSimple(it.monthly, it.ratePct, done, mode);
  const full = savingsSimple(it.monthly, it.ratePct, it.months, mode);
  const checked = isPaidThisMonth(checks, it.id);
  const month = new Date().getMonth() + 1;
  const toggle = () => {
    const next = togglePaid(checks, it.id);
    setChecks(next);
    savePayChecks(next);
    logClick('pay_check', { checked: !checked });
    // 이번 달 납입을 체크한 순간(해제는 제외) — 다시 온 사람이 이 앱을 쓰는 가장 흔한 동작이다
    if (!checked) maybeAskReviewSettled();
  };
  return (
    <div className="home">
      <div className="home-top">
        <span className="home-name">{it.name}</span>
        <span className="home-date">만기 {end}</span>
      </div>
      <span className="home-dday">{matured ? '만기가 지났어요' : d === 0 ? '오늘 만기예요' : `만기까지 D-${d}`}</span>
      <div className="result-rows">
        <div className="result-row">
          <span>지금까지 넣은 돈 ({done}개월)</span>
          <span>{won(paid.principal)}</span>
        </div>
        <div className="result-row">
          <span>만기 예상 수령액</span>
          <span>{won(full.total)}</span>
        </div>
      </div>
      {!matured && (
        <button className={`paycheck${checked ? ' on' : ''}`} role="switch" aria-checked={checked} onClick={toggle}>
          <span className="paycheck-box">{checked && <Icon name="check" />}</span>
          <span>{checked ? `${month}월 납입 완료` : `${month}월 납입했으면 체크하기`}</span>
        </button>
      )}
      {/* 만기 당일(done === months)에는 「해지」가 아니라 만기라 계산할 게 없다 — 광고만 보고 빈손이 되지 않게 숨긴다 */}
      {!matured &&
        done >= 1 &&
        done < it.months &&
        (unlocked.early_home ? (
          <EarlyPanel monthly={it.monthly} months={it.months} tax={mode} fullNetInterest={full.netInterest} fixedPaid={done} />
        ) : (
          <RewardCta
            label="지금 해지하면 얼마인지 보기"
            preview={`지금까지 ${done}개월 넣은 이 적금을 오늘 깨면 얼마를 받는지 계산해 드려요.`}
            onOpen={(via) => onUnlock('early_home', via)}
          />
        ))}
    </div>
  );
}

function MyTab({
  items,
  onChange,
  unlocked,
  onUnlock,
}: {
  items: SavedSaving[];
  onChange: (next: SavedSaving[]) => void;
  unlocked: Unlocked;
  onUnlock: (k: RewardKind, via: 'ad' | 'direct') => void;
}) {
  const [name, setName] = useState('');
  const [monthly, setMonthly] = useState('300000');
  const [rate, setRate] = useState('3.5');
  const [months, setMonths] = useState('12');
  const [start, setStart] = useState(todayISO());
  const [series, setSeries] = useState(false);
  const [seriesLoading, setSeriesLoading] = useState(false);

  const update = onChange;

  /*
    리워드 광고 진입점.

    계산 탭의 저장 버튼 아래에 있던 리워드 CTA는 화면을 정리하면서 걷어냈고,
    그 뒤로 리워드 노출이 0이 됐다(지면 eCPM 35,450원, 30일 무노출이면 지면 삭제).
    되돌리는 대신 '내 적금' 탭에 둔다 — 여기 오는 사람은 이미 저장을 마쳐서
    목적을 달성한 상태라 광고가 흐름을 끊지 않는다.

    잠그는 건 월별 추이라는 **덤**이다. 기존에 보이던 값은 하나도 가리지 않는다.
  */
  const unlockSeries = () => {
    if (series || seriesLoading) return;
    setSeriesLoading(true);
    showRewarded({
      onReward: () => {
        setSeries(true);
        logClick('reward_open', { kind: 'series' });
      },
      onClose: () => {
        setSeriesLoading(false);
        noteRewardedClosed();
      },
    });
  };

  const add = () => {
    if (num(monthly) === 0 || num(months) === 0) return;
    const item: SavedSaving = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim() === '' ? '내 적금' : name.trim(),
      monthly: num(monthly),
      ratePct: num(rate),
      months: Math.round(num(months)),
      startDate: start,
    };
    update([item, ...items]);
    logClick('save_done', { from: 'my' });
    setName('');
    maybeAskReviewSettled();
  };

  return (
    <section className="panel">
      <HomeCard items={items} unlocked={unlocked} onUnlock={onUnlock} />
      {items.length > 0 && <div className="edit-head">적금 더 등록하기</div>}
      <label className="field">
        <span className="field-label">적금 이름</span>
        <input
          className="field-input"
          type="text"
          placeholder="예: 여행 자금"
          value={name}
          maxLength={20}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="grid2">
        <Field label="월 납입액" value={monthly} onChange={setMonthly} suffix="원" money />
        <Field label="연이율" value={rate} onChange={setRate} suffix="%" />
      </div>
      <div className="grid2">
        <Field label="기간" value={months} onChange={setMonths} suffix="개월" />
        <label className="field">
          <span className="field-label">가입일</span>
          <input className="field-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
      </div>
      <button className="btn-primary" onClick={add}>
        적금 저장하기
      </button>

      {items.length === 0 ? (
        <p className="empty">저장한 적금이 없어요. 위에서 첫 적금을 등록해 보세요.</p>
      ) : (
        <ul className="saving-list">
          {items.map((it) => {
            const end = maturityDate(it.startDate, it.months);
            const d = dDay(end);
            // 저장 당시 고른 과세방식으로 계산해야 방금 본 금액과 일치한다. 구 스키마는 일반과세로 폴백.
            const mode = it.taxMode ?? 'general';
            const res = savingsSimple(it.monthly, it.ratePct, it.months, mode);
            const done = monthsElapsed(it.startDate, it.months);
            const left = Math.max(it.months - done, 0);
            const ratio = progressRatio(it.startDate, it.months);
            const pct = Math.round(ratio * 100);
            const paid = savingsSimple(it.monthly, it.ratePct, done, mode);
            return (
              <li key={it.id} className="saving-item">
                <div className="saving-head">
                  <span className="saving-name">{it.name}</span>
                  <span className={`dday${d < 0 ? ' done' : ''}`}>{d < 0 ? '만기 지남' : d === 0 ? 'D-day' : `D-${d}`}</span>
                </div>
                <div className="progress">
                  <div className="progress-bar">
                    <span className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="progress-meta">
                    <span>
                      {done}/{it.months}개월 납입 · {pct}% 진행
                    </span>
                    <span>{left === 0 ? '만기 도달' : `${left}개월 남음`}</span>
                  </div>
                </div>
                <div className="saving-meta">지금까지 납입 원금 {won(paid.principal)}</div>
                <div className="saving-meta">
                  월 {won(it.monthly)} · 연 {it.ratePct}% · {it.months}개월 · 만기 {end}
                </div>
                <div className="saving-rows">
                  <div className="saving-row">
                    <span>총 납입 원금</span>
                    <span>{won(res.principal)}</span>
                  </div>
                  <div className="saving-row">
                    <span>세전 이자</span>
                    <span>{won(res.interest)}</span>
                  </div>
                  <div className="saving-row">
                    <span>{mode === 'general' ? '이자소득세 15.4%' : mode === 'exempt' ? '비과세' : '세전'}</span>
                    <span>-{won(res.tax)}</span>
                  </div>
                  <div className="saving-row strong">
                    <span>만기 예상 수령액</span>
                    <span>{won(res.total)}</span>
                  </div>
                </div>
                {series && (
                  <div className="saving-series">
                    <span className="saving-series-cap">월별 예상 수령액</span>
                    <ol className="saving-series-list">
                      {savingsSeries(it.monthly, it.ratePct, it.months, mode).map((total, i) => (
                        <li key={i}>
                          <span>{i + 1}개월</span>
                          <span>{won(total)}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <button className="btn-del" onClick={() => update(items.filter((x) => x.id !== it.id))}>
                  삭제
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* 토스 앱 밖에서는 canShowRewarded()가 false라 버튼 자체가 안 보인다 */}
      {items.length > 0 && !series && canShowRewarded() && (
        <button className="bonus-cta" onClick={unlockSeries} disabled={seriesLoading}>
          {seriesLoading ? '불러오는 중' : '광고 보고 월별 추이 열기'}
        </button>
      )}
    </section>
  );
}

/** 저장된 적금 중 가장 먼저 만기가 오는 것 한 줄 요약 — 재방문 이유. */
function ReturnStrip({ items, onOpen }: { items: SavedSaving[]; onOpen: () => void }) {
  if (items.length === 0) return null;
  const next = items
    .map((it) => ({ it, d: dDay(maturityDate(it.startDate, it.months)) }))
    .filter((x) => x.d >= 0)
    .sort((a, b) => a.d - b.d)[0];
  if (!next) return null;
  const pct = Math.round(progressRatio(next.it.startDate, next.it.months) * 100);
  return (
    <button className="strip" onClick={onOpen}>
      <span className="strip-name">{next.it.name}</span>
      <span className="strip-meta">
        {pct}% 진행 · {next.d === 0 ? '오늘 만기' : `만기까지 ${next.d}일`}
      </span>
    </button>
  );
}

export function App() {
  // 저장 목록은 App이 단일 소유자다. SavingsTab과 MyTab이 각자 localStorage에
  // 쓰면 화면마다 다른 목록을 믿게 되고, 저장 직후 요약 줄이 갱신되지 않는다.
  const [savings, setSavings] = useState<SavedSaving[]>(loadSavings);
  /**
   * 저장한 적금이 있으면 '내 적금'으로 시작한다.
   *
   * 실측 D1 1.2%, DAU의 98%가 신규였다. 계산은 첫 화면에서 이미 끝나 버려서
   * 다시 열 이유가 없었는데, 어렵게 돌아온 사람마저 계산기 탭부터 보게 하면
   * "내가 담아둔 것"에 닿기까지 한 번 더 눌러야 했다. 재방문자에게는 자기 적금이 홈이다.
   */
  const [tab, setTab] = useState<Tab>(() => (loadSavings().length > 0 ? '내 적금' : '적금'));
  /*
    전면 광고를 진입 시점에 미리 받아 둔다.

    전에는 전환이 일어난 그 순간 로드를 시작해서, 로드가 1~2초를 넘으면 사용자는
    이미 다음 화면을 보고 있었다. 실측으로 요청 739건 중 노출은 336건(45%)이었다.
    받아 두기만 할 뿐 띄우지는 않는다 — 띄우는 건 bumpInterstitial의 몫이다.
  */
  useEffect(() => {
    preloadInterstitial();
  }, []);
  const [unlocked, setUnlocked] = useState<Unlocked>({});
  const unlock = (k: RewardKind, via: 'ad' | 'direct') => {
    setUnlocked((u) => ({ ...u, [k]: true }));
    logClick('reward_open', { kind: k, via });
  };
  const updateSavings = (next: SavedSaving[]) => {
    setSavings(next);
    saveSavings(next);
  };
  const icons: Record<Tab, 'coins' | 'target' | 'vault' | 'list'> = useMemo(
    () => ({ 적금: 'coins', 목표: 'target', 예금: 'vault', '내 적금': 'list' }),
    []
  );

  return (
    <div className="app">
      <header>
        {/*
          부제를 뺐다. 네 탭 모두에서 같은 문장이 두 줄을 차지하는데,
          바로 아래 탭 이름(적금·목표·예금·내 적금)이 이미 같은 정보를 준다.
          첫 화면의 세로 공간은 답에 쓴다.
        */}
        <h1 className="hdr-title">적금 메이트</h1>
      </header>

      {/* '내 적금' 탭에서는 맨 위 HomeCard 가 같은 정보를 크게 보여주므로 줄을 숨긴다 */}
      {tab !== '내 적금' && <ReturnStrip items={savings} onOpen={() => setTab('내 적금')} />}

      {/*
        전면광고는 여기서 센다 — 사용자가 탭을 눌러 화면을 바꾸는 순간이
        이 앱에서 가장 명확한 "작업을 끝내고 스스로 다음으로 가겠다고 누른" 지점이다.
        같은 탭을 다시 누르는 건 전환이 아니므로 세지 않는다. 세션 1회 상한은
        interstitial.ts가 건다.
      */}
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`tab${tab === t ? ' on' : ''}`}
            onClick={() => {
              if (t === tab) return;
              setTab(t);
              bumpInterstitial(1);
            }}
          >
            <Icon name={icons[t]} />
            <span>{t}</span>
          </button>
        ))}
      </div>

      {tab === '적금' && <SavingsTab
          unlocked={unlocked}
          onUnlock={unlock}
          onSave={(item) => {
            updateSavings([item, ...savings]);
            setTab('내 적금');
          }}
        />}
      {tab === '목표' && <GoalTab />}
      {tab === '예금' && <DepositTab />}
      {tab === '내 적금' && <MyTab items={savings} onChange={updateSavings} unlocked={unlocked} onUnlock={unlock} />}

      {/*
        결과 **아래**에 둔다. 위에 두면 390×844에서 이 카드가 세로 3분의 1을 먹고
        만기 수령액을 화면 밖으로 밀어낸다 — 열자마자 답이 보여야 한다는 원칙과 정면으로 부딪힌다.

        게이트는 걸지 않는다. 저장한 적금이 있어야 보여주면, 정작 동의를 받아야 할
        신규 사용자에게는 배너가 영영 안 뜬다. PushOptIn 내부에서 동의·닫기 이력으로
        재노출을 막으므로 여기서 추가 조건은 불필요하다.
      */}
      <PushOptIn />

      {/*
        결과를 본 뒤에 둔다. 만기 수령액을 확인한 사용자는 이미 "내 돈" 맥락에 있어서
        인접 앱으로 넘어갈 확률이 높다. appName은 콘솔 슬롯 값이라 제목과 다를 수 있다 —
        tripbudget이 청년미래적금이다.
      */}
      <CrossPromo
        items={[
          { appName: 'mynetpay', label: '내 월급 실수령액 확인하기' },
          { appName: 'tripbudget', label: '청년미래적금 3년 뒤 수령액 보기' },
          { appName: 'eitc', label: '받을 수 있는 근로장려금 확인하기' },
          { appName: 'quitplan', label: '내 대출 언제 끝나는지 보기' },
        ]}
      />

      <p className="disclaimer">
        본 계산 결과는 참고용 모의 계산으로 법적 효력이 없어요. 실제 이자·세금은 상품 약관과 가입 조건에 따라 달라질 수
        있어요. 모든 데이터는 기기 안에만 저장돼요.
      </p>

      {/* 배너는 sticky라 마지막에 와야 화면 하단에 붙는다 */}
      <BannerAd adGroupId={AD_GROUP_ID} />
    </div>
  );
}
