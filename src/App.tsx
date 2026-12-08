import { useEffect, useMemo, useState } from 'react';
import { BannerAd } from './ads/BannerAd';
import { AD_GROUP_ID } from './ads/config';
import { bumpInterstitial, preloadInterstitial, stopInterstitialTimers } from './ads/interstitial';
import { canShowRewarded, showRewarded } from './ads/rewarded';
import { scheduleReviewOnMilestone } from './utils/review';
import { CrossPromo } from './components/CrossPromo';
import { PushOptIn } from './components/PushOptIn';
import {
  compoundSavingsInterest,
  dDay,
  depositResult,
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

/** 월별 추이 목록 — 리워드로 여는 덤이다. 이미 보이던 값은 하나도 여기 들어오지 않는다. */
function SeriesList({ caption, totals }: { caption: string; totals: number[] }) {
  return (
    <div className="saving-series">
      <span className="saving-series-cap">{caption}</span>
      <ol className="saving-series-list">
        {totals.map((total, i) => (
          <li key={i}>
            <span>{i + 1}개월</span>
            <span>{won(total)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * 리워드 잠금 하나 분량의 상태.
 *
 * 같은 코드가 탭마다 복사돼 있었다(열림 플래그 + 로딩 플래그 + unlock 함수).
 * 진입점을 늘리는 게 이 작업의 목적이라 복사본을 더 만들지 않고 한 곳에 모은다.
 *
 * onClose는 보상 없이 닫았을 때도 오므로 로딩이 풀린다 — 다시 누를 수 있어야 한다.
 */
/**
 * 리워드로 잠근 덤의 열림 상태.
 *
 * `showRewarded`는 광고를 못 띄우는 환경이면 즉시 보상을 주는 fail-open이다.
 * 그런데 RewardedCta가 미지원일 때 버튼을 아예 안 그리는 바람에
 * **그 fail-open 분기에 도달할 방법이 없었다** — 토스 앱 밖·구버전에서는
 * 잠긴 덤이 영영 열리지 않는다. 잠그는 대상은 덤이지 통행료가 아니다.
 *
 * 그래서 열림 판정을 여기로 올린다. 광고를 띄울 수 없는 게 확인되면 그냥 연다.
 *
 * 판정을 mount 즉시 하지 않고 늦추는 이유: 토스 앱 안이어도 첫 렌더에는
 * 브릿지가 아직 안 붙어 있을 수 있다. 그 한 번을 보고 열어버리면 띄울 수 있었던
 * 광고를 버린다. 전면 프리로드와 같은 4초를 준 뒤 그때도 안 되면 미지원으로 본다.
 * 한 번 연 것은 다시 잠그지 않는다(브릿지가 늦게 붙어도 마찬가지다).
 */
function useRewardedUnlock() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (canShowRewarded()) return;
    const id = setTimeout(() => {
      if (!canShowRewarded()) setOpen(true);
    }, 4000);
    return () => clearTimeout(id);
  }, []);
  const unlock = () => {
    if (open || loading) return;
    setLoading(true);
    showRewarded({
      onReward: () => {
        setOpen(true);
        scheduleReviewOnMilestone(1500);
      },
      onClose: () => setLoading(false),
    });
  };
  return { open, loading, unlock };
}

/**
 * 리워드 CTA 한 줄.
 *
 * 왜 이 컴포넌트가 따로 있나 — 진입점이 '내 적금' 탭 하나뿐일 때 리워드 노출이
 * 7일 1회였다(지면 eCPM 71,324원). 저장을 마친 사람만 닿는 자리인데 DAU의 96%가
 * 신규라 사실상 아무도 도달하지 못했다. 이제 네 탭의 **결과 카드 바로 아래**에
 * 같은 진입점을 두고, 그러려면 한 줄짜리 공용 부품이어야 한다.
 *
 * 이미 열었거나(open) 못 띄우는 환경이면 버튼을 그리지 않는다 —
 * 눌러도 광고가 안 나오는 버튼을 남기지 않는다.
 * **못 띄우는 환경에서 콘텐츠를 여는 건 useRewardedUnlock의 몫이다.**
 * 여기서 null을 돌려주는 것이 곧 잠금이 되면 안 된다.
 */
function RewardedCta({
  state,
  label,
}: {
  state: ReturnType<typeof useRewardedUnlock>;
  label: string;
}) {
  if (state.open || !canShowRewarded()) return null;
  return (
    <button className="bonus-cta" onClick={state.unlock} disabled={state.loading}>
      {state.loading ? '불러오는 중' : label}
    </button>
  );
}

function SavingsTab({ onSave }: { onSave: (item: SavedSaving) => void }) {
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
  const series = useRewardedUnlock();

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

      {/*
        리워드 CTA는 **결과 카드 바로 아래**다.

        전에는 슬라이더 셋·과세 칩·저장 버튼을 전부 지난 패널 맨 끝에 있었다.
        390×844에서 첫 화면에 안 들어오는 자리라, 답을 보고 나가는 대다수는
        버튼이 있다는 것조차 몰랐다(7일 리워드 노출 1회).
        답을 본 직후가 "하나 더 볼까"가 성립하는 유일한 지점이다.
      */}
      <RewardedCta state={series} label="광고 보고 월별 추이 열기" />
      {series.open && (
        <SeriesList caption="월별 예상 수령액" totals={savingsSeries(m, num(rate), n, tax)} />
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
      */}
    </section>
  );
}

function GoalTab() {
  const [goal, setGoal] = useState('10000000');
  const [rate, setRate] = useState('3.5');
  const [months, setMonths] = useState('24');
  const [tax, setTax] = useState<TaxMode>('general');

  const need = requiredMonthly(num(goal), num(rate), num(months), tax);
  const check = savingsSimple(need, num(rate), num(months), tax);
  const series = useRewardedUnlock();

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

      {/*
        목표 탭에도 같은 진입점을 둔다. 리워드가 안 도는 이유는 잠글 것이 없어서가
        아니라 버튼이 화면 깊숙이 하나뿐이어서다 — 결과가 나오는 화면마다 하나씩.
        need가 0이면 계산이 성립하지 않으므로 잠글 덤도 없다.
      */}
      {need > 0 && (
        <>
          <RewardedCta state={series} label="광고 보고 월별 적립 추이 열기" />
          {series.open && (
            <SeriesList
              caption="월별 적립 추이"
              totals={savingsSeries(need, num(rate), Math.round(num(months)), tax)}
            />
          )}
        </>
      )}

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
  const [principal, setPrincipal] = useState('10000000');
  const [rate, setRate] = useState('3');
  const [months, setMonths] = useState('12');
  const [compound, setCompound] = useState(false);
  const [tax, setTax] = useState<TaxMode>('general');

  const r = depositResult(num(principal), num(rate), num(months), compound, tax);
  const series = useRewardedUnlock();
  const depositMonths = Math.round(num(months));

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

      {/* 예금도 같은 자리 — 잠그는 건 월별 평가액이라는 덤이고 만기액은 이미 위에 있다 */}
      {depositMonths > 0 && (
        <>
          <RewardedCta state={series} label="광고 보고 월별 평가액 열기" />
          {series.open && (
            <SeriesList
              caption="월별 평가액"
              totals={Array.from(
                { length: depositMonths },
                (_, i) => depositResult(num(principal), num(rate), i + 1, compound, tax).total
              )}
            />
          )}
        </>
      )}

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

function MyTab({ items, onChange }: { items: SavedSaving[]; onChange: (next: SavedSaving[]) => void }) {
  const [name, setName] = useState('');
  const [monthly, setMonthly] = useState('300000');
  const [rate, setRate] = useState('3.5');
  const [months, setMonths] = useState('12');
  const [start, setStart] = useState(todayISO());
  const series = useRewardedUnlock();

  const update = onChange;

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
    setName('');
    /*
      저장 완료는 사용자가 하려던 일을 끝낸 지점이다 — 계산 탭의 저장과 같은 취급.
      전에는 이 탭에서 저장한 사람은 탭을 다시 옮기지 않는 한 전면 전환에 한 번도
      닿지 않았다. 끝난 동작이라 무엇도 가리지 않고 화면에도 아무것도 늘지 않는다.
    */
    bumpInterstitial(1);
  };

  return (
    <section className="panel">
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
        <>
          {/*
            목록 **위**에 둔다. 전에는 패널 맨 끝, 저장 항목 전부와 삭제 버튼을 지난
            자리에 있었다. 잠금을 여는 사람은 목록을 이미 보고 있는 사람인데
            그 사람에게조차 안 보이는 위치였다.
          */}
          <RewardedCta state={series} label="광고 보고 월별 추이 열기" />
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
                  {series.open && (
                    <SeriesList
                      caption="월별 예상 수령액"
                      totals={savingsSeries(it.monthly, it.ratePct, it.months, mode)}
                    />
                  )}
                  <button className="btn-del" onClick={() => update(items.filter((x) => x.id !== it.id))}>
                    삭제
                  </button>
                </li>
              );
            })}
          </ul>
        </>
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
    전면 광고를 미리 받아 두되, **부팅 경로에서는 뺀다.**

    미리 받아 두는 이유: 전환이 일어난 그 순간 로드를 시작하면 로드가 1~2초를 넘겼을 때
    사용자는 이미 다음 화면을 보고 있다. 실측으로 요청 739건 중 노출은 336건(45%)이었다.

    지연시키는 이유: mount 즉시 부르면 첫 페인트가 그만큼 밀린다. 2026-08-21에 같은 워크스페이스의
    세금 달력·연봉 실수령액이 정확히 이 형태로 "최초 접속 20초 초과" 반려를 받았다.
    전면은 어차피 8초 진입 가드 전에는 못 뜨므로 부팅과 경쟁시킬 이유가 없다.

    받아 두기만 할 뿐 띄우지는 않는다 — 띄우는 건 bumpInterstitial의 몫이다.
  */
  useEffect(() => {
    const id = setTimeout(preloadInterstitial, 4000);
    return () => {
      clearTimeout(id);
      // 모듈 스코프 감시·재로드 타이머까지 같이 끈다 — 화면이 없는데 광고를 받아 두지 않는다.
      stopInterstitialTimers();
    };
  }, []);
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

      {/*
        재방문 요약 줄도 전환이다 — 사용자가 눌러서 화면이 바뀐다.
        재방문자는 탭을 만지지 않고 이 줄만 눌러 목록으로 가는 경우가 많아서,
        여기를 안 세면 그 세션은 전면 전환에 한 번도 닿지 않는다.
        이미 '내 적금'에 있으면 화면이 안 바뀌므로 전환이 아니다.
      */}
      <ReturnStrip
        items={savings}
        onOpen={() => {
          if (tab === '내 적금') return;
          setTab('내 적금');
          bumpInterstitial(1);
        }}
      />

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
          onSave={(item) => {
            updateSavings([item, ...savings]);
            setTab('내 적금');
            scheduleReviewOnMilestone(1800);
          }}
        />}
      {tab === '목표' && <GoalTab />}
      {tab === '예금' && <DepositTab />}
      {tab === '내 적금' && <MyTab items={savings} onChange={updateSavings} />}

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
