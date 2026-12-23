import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BannerAd } from './ads/BannerAd';
import { AD_GROUP_ID } from './ads/config';
import { preloadInterstitial, showAnnouncedInterstitial } from './ads/interstitial';
import { useAdAnnounce } from './ads/useAdAnnounce';
import { canShowRewarded, showRewarded } from './ads/rewarded';
import { PushOptIn } from './components/PushOptIn';
import { maybeAskReviewSettled, noteRewardedClosed } from './review';
import { pickHomeSaving, type HomePick } from './core/home';
import { isPaidThisMonth, loadPayChecks, savePayChecks, togglePaid, type PayCheckMap } from './core/paycheck';
import {
  compoundSavingsInterest,
  dDay,
  depositResult,
  earlyTermination,
  taxComparison,
  maturityDate,
  monthsElapsed,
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
import bagArt from './assets/bag.webp';
import bankArt from './assets/bank.webp';
import capArt from './assets/cap.webp';
import plantArt from './assets/plant.webp';
import seedArt from './assets/seed.webp';
import targetArt from './assets/target.webp';
import tripArt from './assets/trip.webp';

const TABS = ['적금', '목표', '예금', '내 적금'] as const;
type Tab = (typeof TABS)[number];

const TAX_MODES: { key: TaxMode; label: string }[] = [
  { key: 'pre', label: '세금 떼기 전' },
  { key: 'general', label: '세금 15.4%' },
  { key: 'exempt', label: '비과세' },
];

function num(v: string): number {
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function won(n: number): string {
  // `|| 0` 은 세금 0원을 빼기로 표시할 때 「-0원」이 되는 것을 막는다
  return Number.isFinite(n) ? `${(Math.round(n) || 0).toLocaleString('ko-KR')}원` : '-';
}

/** 만기일·이율을 사람이 읽는 말로 */
function dateKo(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return y && m && d ? `${y}년 ${m}월 ${d}일` : iso;
}

/** 문장 속 금액. 만원 단위로 떨어지면 「50만원」, 아니면 원 단위 그대로 */
function manWon(n: number): string {
  if (n < 10_000 || n % 10_000 !== 0) return won(n);
  const eok = Math.floor(n / 100_000_000);
  const man = (n % 100_000_000) / 10_000;
  return `${[eok > 0 && `${eok.toLocaleString('ko-KR')}억`, man > 0 && `${man.toLocaleString('ko-KR')}만`].filter(Boolean).join(' ')}원`;
}

/** 정수 문자열에 천단위 콤마를 넣는다. 소수점 뒤는 건드리지 않는다. */
function group(v: string): string {
  if (v === '') return '';
  const [int, ...rest] = v.split('.');
  const withComma = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return rest.length > 0 ? `${withComma}.${rest.join('.')}` : withComma;
}

interface SliderRange {
  min: number;
  max: number;
  step: number;
}

const digits = (v: string) => v.replace(/[^0-9.]/g, '').slice(0, 13);

/** 이름 왼쪽, 값 오른쪽인 입력 줄. */
function Field({
  label,
  value,
  onChange,
  suffix,
  money = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  /** 금액 칸이면 천단위 콤마로 보여준다 */
  money?: boolean;
}) {
  return (
    <label className="field-row">
      <span className="field-label">{label}</span>
      <span className="field-box">
        <input
          className="field-input"
          inputMode={money ? 'numeric' : 'decimal'}
          placeholder="0"
          /*
            상태에는 콤마 없는 원본을 두고 화면에만 콤마를 넣는다.
            slice(0, 13)은 콤마를 넣기 **전** 원본에 걸어야 한다. 표시값에 걸면
            콤마가 글자 수를 잡아먹어 실제 한도가 조용히 줄어든다.
          */
          value={money ? group(value) : value}
          onChange={(e) => onChange(digits(e.target.value))}
        />
        <span className="suffix">{suffix}</span>
      </span>
    </label>
  );
}

/** 아래에서 올라오는 입력창. 문장 속 값을 눌렀을 때만 연다. */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [kb, setKb] = useState(0);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    // iOS 는 키보드가 올라와도 fixed 요소를 밀어 올리지 않는다 — 가려진 만큼 직접 올린다
    const vv = window.visualViewport;
    const fit = () => {
      if (vv) setKb(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    };
    document.addEventListener('keydown', key);
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      document.body.style.overflow = '';
      before?.focus();
    };
  }, []);
  return createPortal(
    <div className="dim" style={{ paddingBottom: kb }}>
      <button className="dim-close" aria-label="닫기" onClick={onClose} />
      <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** 문장 속 숫자. 누르면 입력창이 열리고, 바꾸는 동안 뒤의 답이 바로 다시 계산된다. */
function NumVal({
  label,
  text,
  value,
  onChange,
  suffix,
  money = false,
  slider,
}: {
  label: string;
  text: string;
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  money?: boolean;
  /** 「흔한 범위」일 뿐 허용 한계가 아니다. 직접 넣은 값은 상한을 넘어도 자르지 않는다 */
  slider: SliderRange;
}) {
  const [open, setOpen] = useState(false);
  const knob = Math.min(Math.max(num(value), slider.min), slider.max);
  const shown = money ? group(value) : value;
  return (
    <>
      <button className="val" aria-label={`${label} ${text}, 바꾸기`} onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
            }}
          >
            <label className="ask-box">
              <input
                className="ask-input"
                inputMode={money ? 'numeric' : 'decimal'}
                enterKeyHint="done"
                aria-label={label}
                placeholder="0"
                style={{ width: `${textEm(shown || '0')}em` }}
                value={shown}
                onChange={(e) => onChange(digits(e.target.value))}
              />
              <span>{suffix}</span>
            </label>
            <input
              className="slider"
              type="range"
              aria-label={`${label} 슬라이더`}
              {...slider}
              value={knob}
              style={{ '--fill': `${((knob - slider.min) / (slider.max - slider.min)) * 100}%` } as CSSProperties}
              onChange={(e) => onChange(e.target.value)}
            />
            <button className="btn-primary">확인</button>
          </form>
        </Sheet>
      )}
    </>
  );
}

/** 문장 속 고르기. 하나를 누르면 바로 닫힌다. */
function PickVal<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const text = options.find((o) => o.key === value)?.label ?? '';
  return (
    <>
      <button className="val" aria-label={`${label} ${text}, 바꾸기`} onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <div className="picks" role="radiogroup" aria-label={label}>
            {options.map((o) => (
              <button
                key={o.key}
                role="radio"
                aria-checked={value === o.key}
                className="pick"
                onClick={() => {
                  onChange(o.key);
                  setOpen(false);
                }}
              >
                {o.label}
                {value === o.key && (
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

const RATE = { suffix: '%', slider: { min: 0, max: 10, step: 0.1 } };
const MONTHS = { suffix: '개월', slider: { min: 1, max: 60, step: 1 } };

/** 화면 맨 위 문장. 그림은 오른쪽에 띄운다. */
function Head({ art, children }: { art: string; children: ReactNode }) {
  return (
    <header className="head">
      <img src={art} width="96" height="96" alt="" />
      <h2>{children}</h2>
    </header>
  );
}

/** 굵은 숫자 글자열의 폭(em). 한 줄에 들어갈 크기를 정하는 데 쓴다. */
function textEm(text: string): string {
  let em = 0;
  for (const c of text) em += c === ',' ? 0.3 : /\d/.test(c) ? 0.64 : 0.92;
  return em.toFixed(2);
}

/** 이 화면의 답 하나. 자릿수가 길어지면 한 줄에 들어가게 글자를 줄인다. */
function BigNumber({ value }: { value: string }) {
  return (
    <strong className="big" style={{ '--em': textEm(value) } as CSSProperties}>
      {value}
    </strong>
  );
}

function Rows({ rows }: { rows: [label: string, value: string, strong?: boolean][] }) {
  return (
    <dl className="rows">
      {rows.map(([k, v, strong]) => (
        <div key={k} className={strong ? 'strong' : undefined}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function More({ children }: { children: ReactNode }) {
  return (
    <details className="more">
      <summary>자세히</summary>
      {children}
    </details>
  );
}

function Result({ label, big, rows }: { label: string; big: string; rows: [string, string][] }) {
  return (
    <div className="result">
      <span className="result-label">{label}</span>
      <BigNumber value={big} />
      <Rows rows={rows} />
    </div>
  );
}

/** 월별 예상 수령액 — 보상형으로 여는 목록. 길어서 자체 스크롤을 준다. */
function SeriesList({ totals, name }: { totals: number[]; name?: string }) {
  return (
    <div className="unlocked">
      <h2>{name ? `${name} 월별 받는 돈` : '월별 받는 돈'}</h2>
      <ol className="series" tabIndex={0} aria-label="월별 받는 돈">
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

const REWARD_ICONS = {
  early:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7.4 9h1.7l1 4 1.1-4h1.6l1.1 4 1-4h1.7l-1.9 6.5h-1.6L12 11.7l-1.1 3.8H9.3z',
  tax: 'M4 20V10h6v10zM14 20V4h6v16z',
  series: 'M7 2.5h2V5h6V2.5h2V5h3v16H4V5h3zM6.5 10v8.5h11V10z',
};

/**
 * 보상형 버튼. 이름에 무엇이 열리는지를 쓴다.
 * 토스 앱 밖·구버전처럼 광고를 띄울 수 없으면 「광고 보고」 없이 바로 연다.
 * 광고 로드·노출이 실패해도 showRewarded 가 보상을 열어 준다(fail-open).
 */
function RewardCta({
  label,
  icon,
  onOpen,
}: {
  label: string;
  icon: keyof typeof REWARD_ICONS;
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
    <button className="line reward-cta" onClick={click} disabled={loading}>
      <span className="badge">
        <svg className="solid" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path fillRule="evenodd" d={REWARD_ICONS[icon]} />
        </svg>
      </span>
      <b>{label}</b>
      <span className="pill">{loading ? '불러오는 중' : ad ? '광고 보고 열기' : '열기'}</span>
    </button>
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
    <div className="unlocked">
      <h2>중도해지</h2>
      {fixedPaid === undefined && <Field label="해지 시점" value={paid} onChange={setPaid} suffix="개월째" />}
      <Field label="중도해지 이율" value={rate} onChange={setRate} suffix="%" />
      {r ? (
        <Rows
          rows={[
            ['받는 돈', won(r.total), true],
            [`넣은 돈 (${k}개월)`, won(r.principal)],
            ['세후 이자', won(r.netInterest)],
            ['만기까지 두면 이자', won(fullNetInterest)],
          ]}
        />
      ) : (
        k >= months && <p className="hint">만기인 {months}개월보다 짧게 넣어 주세요</p>
      )}
      <p className="note">이율은 가입한 은행 앱에서 확인해 주세요</p>
    </div>
  );
}

function TaxPanel({ monthly, rate, months }: { monthly: number; rate: number; months: number }) {
  const [general, exempt] = taxComparison(monthly, rate, months);
  const diff = exempt.result.total - general.result.total;
  return (
    <div className="unlocked">
      <h2>비과세 비교</h2>
      <Rows
        rows={[
          ['더 받는 돈', won(diff), true],
          ['비과세', won(exempt.result.total)],
          ['일반과세 15.4%', won(general.result.total)],
          ['일반과세 세금', won(general.result.tax)],
        ]}
      />
      <p className="note">비과세는 대상 상품만 돼요. 세금우대는 계산에 없어요.</p>
    </div>
  );
}

/** 처음 온 사람에게는 남의 예시 대신 내 월 납입액부터 묻는다. */
function AskMonthly({ onAnswer }: { onAnswer: (monthly: string) => void }) {
  const [v, setV] = useState('');
  const announced = useAdAnnounce();
  return (
    <section>
      <Head art={seedArt}>한 달에 얼마 넣어요?</Head>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (num(v) === 0) return;
          onAnswer(v);
          showAnnouncedInterstitial(announced);
        }}
      >
        <label className="ask-box">
          <input
            className="ask-input"
            inputMode="numeric"
            enterKeyHint="done"
            aria-label="월 납입액"
            placeholder="0"
            style={{ width: `${textEm(group(v) || '0')}em` }}
            value={group(v)}
            onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, '').slice(0, 13))}
          />
          <span>원</span>
        </label>
        <div className="quick">
          {[10, 30, 50, 70].map((man) => (
            <button
              key={man}
              type="button"
              aria-pressed={num(v) === man * 10_000}
              onClick={() => setV(String(man * 10_000))}
            >
              {man}만원
            </button>
          ))}
        </div>
        <button className="btn-primary" disabled={num(v) === 0}>
          {announced ? '광고 보고 만기 금액 보기' : '만기 금액 보기'}
        </button>
      </form>
    </section>
  );
}

function SavingsTab({
  answer,
  onSave,
  unlocked,
  onUnlock,
}: {
  /** 첫 화면에서 답한 월 납입액. 저장소를 못 쓰는 환경에서도 답한 값으로 계산한다 */
  answer: string;
  onSave: (item: SavedSaving) => void;
  unlocked: Unlocked;
  onUnlock: (k: RewardKind, via: 'ad' | 'direct') => void;
}) {
  useEffect(() => {
    logScreen('result_view', { tab: 'savings' });
  }, []);
  const [last] = useState(loadLastInput);
  const [monthly, setMonthly] = useState(last && num(last.monthly) > 0 ? last.monthly : answer);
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

  /*
    ❌ 입력값 변경(슬라이더·과세 칩)으로 전면광고를 세던 코드를 걷어냈다.

    사용자가 아무 전환도 누르지 않았는데 광고가 저절로 뜨는 구조였다. 마운트는
    건너뛰고 있었지만, 값을 세 번 바꾸면 900ms 뒤 광고가 튀어나오는 건 결국
    "횟수를 세서 문턱을 넘으면 자동으로 뜨는" 형태다. 같은 워크스페이스의
    청년미래적금이 정확히 이 형태로 "미니앱 접속 직후 바텀시트가 바로 노출돼요"
    사유로 반려됐다(심사건 20260812-7).

    전면은 이제 **사용자가 누른 전환**에서만 뜬다 — 「광고 보고 …」로 보인 버튼(첫 답, 저장).
    입력 중은 서브태스크 한복판이라 방해 비용이 가장 큰 지점이기도 하다
    (Adamczyk & Bailey, CHI 2004).
  */

  const m = num(monthly);
  const n = Math.round(num(months));
  const r = savingsSimple(m, num(rate), n, tax);
  const compoundInterest = compoundSavingsInterest(m, num(rate), n);
  const compoundTotal = r.principal + compoundInterest - taxOnInterest(compoundInterest, tax);
  const announced = useAdAnnounce();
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
    // 저장을 먼저 끝내고, 버튼이 「광고 보고 …」였을 때만 그 뒤에 전면광고(방문당 1회).
    showAnnouncedInterstitial(announced);
    // 다시 찾아온 사람이 계산을 저장한 순간에 리뷰를 한 번 청한다(세션 1회, 첫 방문 제외).
    // 방금 전면이 떴으면 리뷰는 물러난다 — 조건은 review.ts.
    maybeAskReviewSettled();
  };

  return (
    <section>
      <Head art={seedArt}>
        <span>
          매달{' '}
          <NumVal
            label="월 납입액"
            text={manWon(m)}
            value={monthly}
            onChange={setMonthly}
            suffix="원"
            money
            slider={{ min: 0, max: 2000000, step: 10000 }}
          />
          씩
        </span>
        <span>
          <NumVal label="기간" text={`${n}개월`} value={months} onChange={setMonths} {...MONTHS} /> 넣으면
        </span>
        <span>
          이자 <NumVal label="연이율" text={`연 ${num(rate)}%`} value={rate} onChange={setRate} {...RATE} />,{' '}
          <PickVal label="세금" options={TAX_MODES} value={tax} onChange={setTax} />
        </span>
      </Head>
      {/* 답 → 저장 → 광고로 여는 덤 → 자세히. 조건은 위 문장에서 바꾼다. */}
      <div className="card">
        <Result
          label="만기에 받는 돈"
          big={won(r.total)}
          rows={[
            ['넣는 돈', won(r.principal)],
            [tax === 'pre' ? '세전 이자' : '세후 이자', won(r.netInterest)],
          ]}
        />
        {/* 재방문 장치(진행률·만기 D-day·납입 체크)는 저장한 적금이 있을 때만 켜진다 */}
        <button className="btn-primary" onClick={saveToMine} disabled={m === 0 || n === 0}>
          {announced ? '광고 보고 내 적금에 저장' : '내 적금에 저장'}
        </button>
        {m > 0 && n > 0 && (
          <>
            {unlocked.early ? (
              <EarlyPanel monthly={m} months={n} tax={tax} fullNetInterest={r.netInterest} />
            ) : (
              <RewardCta icon="early" label="중도해지 금액" onOpen={(via) => onUnlock('early', via)} />
            )}
            {unlocked.tax ? (
              <TaxPanel monthly={m} rate={num(rate)} months={n} />
            ) : (
              <RewardCta
                icon="tax"
                label={tax === 'exempt' ? '일반 과세와 비교' : '비과세와 비교'}
                onOpen={(via) => onUnlock('tax', via)}
              />
            )}
          </>
        )}
        {series ? (
          <SeriesList totals={savingsSeries(m, num(rate), n, tax)} />
        ) : (
          canShowRewarded() && <RewardCta icon="series" label="월별 금액" onOpen={() => openSeries(setSeries)} />
        )}
        <More>
          <Rows
            rows={[
              ['세전 이자', won(r.interest)],
              [tax === 'general' ? '이자소득세 15.4%' : '세금', won(-r.tax)],
              ['월복리로 받으면', won(compoundTotal)],
              ['월복리로 더 받는 돈', won(compoundTotal - r.total)],
            ]}
          />
        </More>
      </div>
    </section>
  );
}

/** 월별 금액은 광고를 띄울 수 있을 때만 버튼이 보인다(두 화면이 같이 쓴다). */
function openSeries(setSeries: (v: boolean) => void): void {
  setSeries(true);
  logClick('reward_open', { kind: 'series' });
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
    <section>
      <Head art={targetArt}>
        <span>
          <NumVal
            label="목표 금액"
            text={manWon(num(goal))}
            value={goal}
            onChange={setGoal}
            suffix="원"
            money
            slider={{ min: 0, max: 100000000, step: 1000000 }}
          />
          을
        </span>
        <span>
          <NumVal label="기간" text={`${num(months)}개월`} value={months} onChange={setMonths} {...MONTHS} /> 모으면
        </span>
        <span>
          이자 <NumVal label="연이율" text={`연 ${num(rate)}%`} value={rate} onChange={setRate} {...RATE} />,{' '}
          {/* 과세 방식은 입력이다 — 여기서 전면 카운터를 올리면 조작 중에 광고가 뜬다 */}
          <PickVal label="세금" options={TAX_MODES} value={tax} onChange={setTax} />
        </span>
      </Head>
      <div className="card">
        <Result
          label="한 달에 넣을 돈"
          big={won(need)}
          rows={[
            ['넣는 돈', won(check.principal)],
            [tax === 'pre' ? '세전 이자' : '세후 이자', won(check.netInterest)],
            // 월 납입액을 올림해 목표를 채우므로 만기액은 목표보다 몇 원 넘칠 수 있다
            ['만기에 받는 돈', won(check.total)],
          ]}
        />
      </div>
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
    <section>
      <Head art={bankArt}>
        <span>
          <NumVal
            label="맡길 돈"
            text={manWon(num(principal))}
            value={principal}
            onChange={setPrincipal}
            suffix="원"
            money
            slider={{ min: 0, max: 100000000, step: 1000000 }}
          />
          을
        </span>
        <span>
          <NumVal label="기간" text={`${num(months)}개월`} value={months} onChange={setMonths} {...MONTHS} /> 맡기면
        </span>
        <span>
          <NumVal label="연이율" text={`연 ${num(rate)}%`} value={rate} onChange={setRate} {...RATE} />{' '}
          <PickVal
            label="이자"
            options={[
              { key: 'simple', label: '단리' },
              { key: 'compound', label: '월복리' },
            ]}
            value={compound ? 'compound' : 'simple'}
            onChange={(v) => setCompound(v === 'compound')}
          />
          , <PickVal label="세금" options={TAX_MODES} value={tax} onChange={setTax} />
        </span>
      </Head>
      <div className="card">
        <Result
          label="만기에 받는 돈"
          big={won(r.total)}
          rows={[
            ['맡긴 돈', won(r.principal)],
            ['세전 이자', won(r.interest)],
            [tax === 'general' ? '이자소득세 15.4%' : '세금', won(-r.tax)],
            ['세후 이자', won(r.netInterest)],
          ]}
        />
      </div>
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
  가장 먼저 만기가 오는 적금 하나를 크게 둔다 — 만기에 받는 돈, D-day, 지금까지 넣은 돈,
  그리고 매달 다시 열 이유가 되는 「이번 달 납입 체크」. 체크는 기기에 저장되고 달이 바뀌면 풀린다.
*/
function HomeCard({
  pick,
  unlocked,
  onUnlock,
  onDelete,
  quiet,
  children,
}: {
  pick: HomePick;
  unlocked: Unlocked;
  onUnlock: (k: RewardKind, via: 'ad' | 'direct') => void;
  onDelete: () => void;
  /** 아래에 등록 폼이 열려 있으면 강조색을 저장 버튼에 넘긴다 */
  quiet: boolean;
  /** 해지 줄 바로 아래에 이어 붙일 줄 */
  children?: ReactNode;
}) {
  const [checks, setChecks] = useState<PayCheckMap>(loadPayChecks);
  const { item: it, matured } = pick;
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
    <>
      <div className="result">
        <span className="result-label">만기에 받는 돈</span>
        <BigNumber value={won(full.total)} />
        <div className="bar" aria-hidden="true">
          <span style={{ width: `${it.months > 0 ? (done / it.months) * 100 : 0}%` }} />
        </div>
        <Rows rows={[[`넣은 돈 (${done}/${it.months}개월)`, won(paid.principal)]]} />
      </div>
      {!matured && (
        <button
          className={checked ? 'btn-soft paid' : quiet ? 'btn-soft' : 'btn-primary'}
          role="switch"
          aria-checked={checked}
          onClick={toggle}
        >
          {checked ? `${month}월 납입 완료` : `${month}월 납입했어요`}
          {checked && (
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          )}
        </button>
      )}
      {/* 만기 당일(done === months)에는 「해지」가 아니라 만기라 계산할 게 없다 — 광고만 보고 빈손이 되지 않게 숨긴다 */}
      {!matured &&
        done >= 1 &&
        done < it.months &&
        (unlocked.early_home ? (
          <EarlyPanel monthly={it.monthly} months={it.months} tax={mode} fullNetInterest={full.netInterest} fixedPaid={done} />
        ) : (
          <RewardCta icon="early" label="지금 해지하면" onOpen={(via) => onUnlock('early_home', via)} />
        ))}
      {children}
      <More>
        <Rows rows={[['만기', dateKo(end)]]} />
        <SavingDetail item={it} onDelete={onDelete} />
      </More>
    </>
  );
}

/** 문장 끝. 만기까지 며칠 남았는지. */
function leftText(d: number): string {
  return d < 0 ? '만기가 지났어요' : d === 0 ? '오늘 만기예요' : `${d}일 남았어요`;
}

/** 적금 그림. 이름에서 알 수 있으면 그것으로, 아니면 절반을 넘길 때 새싹이 화분이 된다. */
function savingArt(it: SavedSaving): string {
  if (/여행|휴가/.test(it.name)) return tripArt;
  if (/학자금|등록금|청년/.test(it.name)) return capArt;
  const done = monthsElapsed(it.startDate, it.months);
  return done >= it.months ? bagArt : done * 2 >= it.months ? plantArt : seedArt;
}

function dDayText(d: number): string {
  return d < 0 ? '만기 지남' : d === 0 ? '오늘 만기' : `${d}일 남음`;
}

/** 접어 둔 조건·이자 내역과 삭제. */
function SavingDetail({ item: it, onDelete }: { item: SavedSaving; onDelete: () => void }) {
  // 저장 당시 고른 과세방식으로 계산해야 방금 본 금액과 일치한다. 구 스키마는 일반과세로 폴백.
  const mode = it.taxMode ?? 'general';
  const res = savingsSimple(it.monthly, it.ratePct, it.months, mode);
  return (
    <>
      <Rows
        rows={[
          ['월 납입액', won(it.monthly)],
          ['연이율', `${it.ratePct}%`],
          ['만기까지 넣을 돈', won(res.principal)],
          ['세전 이자', won(res.interest)],
          [mode === 'general' ? '이자소득세 15.4%' : mode === 'exempt' ? '세금 (비과세)' : '세금 (세전)', won(-res.tax)],
        ]}
      />
      <button className="btn-text" onClick={onDelete}>
        이 적금 삭제
      </button>
    </>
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
  const [monthly, setMonthly] = useState('');
  const [rate, setRate] = useState('3.5');
  const [months, setMonths] = useState('12');
  const [start, setStart] = useState(todayISO());
  const [series, setSeries] = useState(false);
  const [adding, setAdding] = useState(false);
  const pick = pickHomeSaving(items);
  const others = items.filter((x) => x.id !== pick?.item.id);
  const formOpen = adding || items.length === 0;
  useEffect(() => {
    if (pick) logScreen('result_view', { tab: 'home' });
    // 첫 화면에 들어온 순간 한 번만 센다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
    리워드 광고 진입점.

    계산 탭의 저장 버튼 아래에 있던 리워드 CTA는 화면을 정리하면서 걷어냈고,
    그 뒤로 리워드 노출이 0이 됐다(지면 eCPM 35,450원, 30일 무노출이면 지면 삭제).
    되돌리는 대신 '내 적금' 탭에 둔다 — 여기 오는 사람은 이미 저장을 마쳐서
    목적을 달성한 상태라 광고가 흐름을 끊지 않는다.

    잠그는 건 월별 추이라는 **덤**이다. 기존에 보이던 값은 하나도 가리지 않는다.
  */
  const remove = (id: string) => onChange(items.filter((x) => x.id !== id));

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
    onChange([item, ...items]);
    logClick('save_done', { from: 'my' });
    setName('');
    setMonthly('');
    setAdding(false);
    window.scrollTo(0, 0);
    maybeAskReviewSettled();
  };

  return (
    <section>
      {pick ? (
        <Head art={savingArt(pick.item)}>
          <span>{pick.item.name}</span>
          <span>{leftText(pick.d)}</span>
        </Head>
      ) : (
        <Head art={seedArt}>
          <span>가입한 적금을</span>
          <span>넣어 주세요</span>
        </Head>
      )}
      <div className="card">
        {pick && (
          <HomeCard
            pick={pick}
            unlocked={unlocked}
            onUnlock={onUnlock}
            onDelete={() => remove(pick.item.id)}
            quiet={formOpen}
          >
            {/* 토스 앱 밖에서는 canShowRewarded()가 false라 버튼 자체가 안 보인다 */}
            {series ? (
              <SeriesList
                name={others.length > 0 ? pick.item.name : undefined}
                totals={savingsSeries(pick.item.monthly, pick.item.ratePct, pick.item.months, pick.item.taxMode ?? 'general')}
              />
            ) : (
              canShowRewarded() && <RewardCta icon="series" label="월별 금액" onOpen={() => openSeries(setSeries)} />
            )}
          </HomeCard>
        )}
        {others.length > 0 && (
          <ul className="savings">
            {others.map((it) => {
              const mode = it.taxMode ?? 'general';
              return (
                <li key={it.id}>
                  <details>
                    <summary className="line">
                      <span className="badge">
                        <img src={savingArt(it)} width="26" height="26" alt="" />
                      </span>
                      <span className="saving-name">
                        <strong>{won(savingsSimple(it.monthly, it.ratePct, it.months, mode).total)}</strong>
                        <small>
                          {it.name}, <span>{dDayText(dDay(maturityDate(it.startDate, it.months)))}</span>
                        </small>
                      </span>
                    </summary>
                    <Rows
                      rows={[
                        ['만기', dateKo(maturityDate(it.startDate, it.months))],
                        [
                          `넣은 돈 (${monthsElapsed(it.startDate, it.months)}/${it.months}개월)`,
                          won(savingsSimple(it.monthly, it.ratePct, monthsElapsed(it.startDate, it.months), mode).principal),
                        ],
                      ]}
                    />
                    <SavingDetail item={it} onDelete={() => remove(it.id)} />
                    {series && <SeriesList totals={savingsSeries(it.monthly, it.ratePct, it.months, mode)} />}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        {!formOpen && (
          <button className="btn-text" onClick={() => setAdding(true)}>
            적금 추가
          </button>
        )}

        {formOpen && (
          <div className="form">
            {pick && <h2>적금 추가</h2>}
            <Field label="월 납입액" value={monthly} onChange={setMonthly} suffix="원" money />
            <Field label="연이율" value={rate} onChange={setRate} suffix="%" />
            <Field label="기간" value={months} onChange={setMonths} suffix="개월" />
            <label className="field-row">
              <span className="field-label">가입일</span>
              <span className="field-box">
                <input className="field-input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </span>
            </label>
            <label className="field-row">
              <span className="field-label">이름</span>
              <span className="field-box">
                <input
                  className="field-input"
                  type="text"
                  placeholder="내 적금"
                  value={name}
                  maxLength={20}
                  onChange={(e) => setName(e.target.value)}
                />
              </span>
            </label>
            <button className="btn-primary" onClick={add} disabled={num(monthly) === 0 || num(months) === 0}>
              적금 저장
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

const TAB_ICONS: Record<Tab, string> = {
  적금: 'M4 21v-8h4v8zM10 21V9h4v12zM16 21V4h4v17z',
  목표: 'M6 21V4M6 5h11l-2.5 4L17 13H6',
  예금: 'M4 10h16L12 4zM6 10v8M10 10v8M14 10v8M18 10v8M4 20h16',
  '내 적금': 'M6 3h12v18l-6-4-6 4z',
};

/** 앱 전체를 오가는 메뉴라 화면 아래에 띄운다. 탭 전환에는 광고를 걸지 않는다(20261223-31 반려). */
function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <div className="tabbar" role="tablist">

      {TABS.map((t) => (
        <button key={t} role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' on' : ''}`} onClick={() => onChange(t)}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d={TAB_ICONS[t]} />
          </svg>
          {t}
        </button>
      ))}
    </div>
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
    받아 두기만 할 뿐 띄우지는 않는다 — 띄우는 건 showAnnouncedInterstitial의 몫이다.
  */
  // 첫 화면과 경쟁하지 않게 4초 뒤에 받는다. 어차피 진입 8초 전에는 띄우지 않는다.
  useEffect(() => {
    const timer = setTimeout(preloadInterstitial, 4_000);
    return () => clearTimeout(timer);
  }, []);
  const [unlocked, setUnlocked] = useState<Unlocked>({});
  const unlock = (k: RewardKind, via: 'ad' | 'direct') => {
    setUnlocked((u) => ({ ...u, [k]: true }));
    logClick('reward_open', { kind: k, via });
  };
  /** 첫 방문이면 null — 월 납입액부터 묻는다. 예전에 계산한 적이 있으면 그 값으로 바로 답을 보여준다. */
  const [answer, setAnswer] = useState<string | null>(() => {
    const last = loadLastInput();
    return last && num(last.monthly) > 0 ? last.monthly : null;
  });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, answer]);
  const updateSavings = (next: SavedSaving[]) => {
    setSavings(next);
    saveSavings(next);
  };
  return (
    <div className="app">
      <h1 className="sr">적금 메이트</h1>

      {tab === '적금' &&
        (answer === null ? (
          <AskMonthly onAnswer={setAnswer} />
        ) : (
          <SavingsTab
            answer={answer}
            unlocked={unlocked}
            onUnlock={unlock}
            onSave={(item) => {
              updateSavings([item, ...savings]);
              setTab('내 적금');
            }}
          />
        ))}
      {tab === '목표' && <GoalTab />}
      {tab === '예금' && <DepositTab />}
      {tab === '내 적금' && <MyTab items={savings} onChange={updateSavings} unlocked={unlocked} onUnlock={unlock} />}

      <div className="tail">
        {/* 답 아래에 둔다. 첫 질문 화면에서는 묻는 것이 둘이 되지 않게 숨긴다. 재노출은 PushOptIn 이 막는다. */}
        {(tab !== '적금' || answer !== null) && <PushOptIn />}

        <p className="disclaimer">
          <span>참고용 계산이라 실제 금액과 다를 수 있어요.</span> <span>입력한 값은 이 기기에만 저장돼요.</span>
        </p>
      </div>

      {/* 메뉴와 배너는 한 덩어리로 바닥에 붙는다. sticky 라 마지막에 와야 한다 */}
      <div className="dock">
        <TabBar tab={tab} onChange={setTab} />
        <BannerAd adGroupId={AD_GROUP_ID} />
      </div>
    </div>
  );
}
