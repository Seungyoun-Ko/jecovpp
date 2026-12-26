// 신규 집합자원 + ESS — 시험·경제성 계산 (순수 함수: 화면 newagg.mjs 와 Node 시험이 같은 계산을 쓴다. DB·화면 의존 없음)
//
// 두 관점을 나란히 낸다 (D10 F7):
//   broker  중개 회계만 — 회원 등록 효과 가운데 수수료만 수익으로 센다 (2026-12-15 전 화면이 내던 값과 같은 식)
//   company 공사 전체   — 후보 목록은 공사 발전사업 설비라 등록 효과 전부가 공사 수익. 외부 모집분은 여전히 수수료만
// ESS 투자·운영비·플랫폼비는 두 관점이 같다. 세금·부가세·교체비·잔존가치는 넣지 않는다.
import { simulateAll, REGISTER_TEST, DEFAULTS } from './joinsim-engine.mjs';

/** 설비 묶음 U([{ id, cap, ctrl, s }]) 가 ESS { p MW, e MWh, soc0 } 로 이행능력 시험을 통과하는 비율 — 시험 불가(이용률 미달) 창은 빠져 있다 */
export function testEss(D, U, { p, e, soc0 = DEFAULTS.ess.soc0, eff = DEFAULTS.ess.eff }) {
  const Dn = { days: D.days, slot0Hour: D.slot0Hour, nSlot: D.nSlot, plants: U };
  const R = simulateAll(Dn, { selected: new Set(U.map((x) => x.id)), control: 0, ess: { p, e, eff, soc0 }, steps: REGISTER_TEST.steps, tol: REGISTER_TEST.tol, minUtil: REGISTER_TEST.minUtil });
  return { icdm: R.icdm, n: R.n, unfit: R.unfit, pass: R.pass, needs: R.windows.map((x) => x.need).sort((a, b) => a - b), causes: R.causes };
}

/** 재시험 2회까지 세 번 안에 붙을 확률 — 세 번이 서로 무관하다고 본 값이라 낙관적 (재시험은 다음 주까지라 날씨가 비슷할 수 있다) */
export const pass3 = (p) => (p == null ? null : 1 - (1 - p) ** 3);

/** 현금흐름 [투자, 1년, 2년 …] → NPV · IRR · 회수기간 */
export function evaluate(cash, rate) {
  const npvAt = (rt) => cash.reduce((a, c, y) => a + c / (1 + rt) ** y, 0);
  let irr = null;
  if (npvAt(0) > 0) { let lo = -0.5; let hi = 1; for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (npvAt(m) > 0) lo = m; else hi = m; } irr = (lo + hi) / 2; }
  let acc = cash[0]; let payback = null;
  for (let y = 1; y < cash.length; y += 1) { const before = acc; acc += cash[y]; if (acc >= 0 && payback == null) payback = y - 1 + (-before / cash[y]); }
  return { npv: npvAt(rate), irr, payback };
}

/**
 * S = 화면 입력 { dur, ea, rcp, rpcf, arbShare, kwh, kw, dev, om, life, rate, deg, fee, sub, exist, lost, platform }
 * x = { mw, icdm, nSites, memberOwn(공사 설비 등록 효과 원/년), memberExt(외부 모집분), arb({1..4: 원/MWh·일}), exCap, exDis }
 * platform = 플랫폼 운영비 원/MW·년 (주요자원 MW + ESS MW 에 곱함, 기본 0)
 */
export function econ(S, x) {
  const { mw, icdm = 0, nSites = 0, memberOwn = 0, memberExt = 0, arb = {}, exCap = 0, exDis = 0 } = x;
  const mwh = mw * S.dur;
  // 기존 ESS 를 먼저 쓰고 모자란 만큼만 새로 짓는다. 기존 ESS 가 지금 버는 몫은 '잃는 수익'(원/MWh 방전)으로 뺀다
  const ex = Math.min(S.exist, mw); const nw = mw - ex;
  const exUseDis = exCap > 0 ? exDis * (ex / exCap) : 0;
  const lost = exUseDis * S.lost;
  const unitCap = (m) => m * S.dur * 1000 * S.kwh + m * 1000 * S.kw;
  const saved = unitCap(ex);
  const i = S.rate / 100; const crf = i > 0 ? i / (1 - (1 + i) ** -S.life) : 1 / S.life;
  const breakEven = exUseDis > 0 ? (saved * crf + saved * (S.om / 100)) / exUseDis : null;
  const member = memberOwn + memberExt;
  const essCap = mw * S.ea * S.rcp * S.rpcf * 8760;
  const k = Math.max(1, Math.min(4, Math.round(S.dur)));
  const essArb = mwh * (arb[k] ?? 0) * 365 * (S.arbShare / 100);
  const capexGross = unitCap(nw) + nSites * S.dev * 1e6;
  const capex = unitCap(nw) * (1 - S.sub / 100) + nSites * S.dev * 1e6;     // 보조금은 새로 짓는 ESS 구축비에만
  const om = unitCap(nw) * (S.om / 100);
  const platform = (icdm + mw) * (S.platform ?? 0);
  const view = (memberRev) => {
    const cash = [-capex];
    for (let y = 1; y <= S.life; y += 1) { const f = (1 - S.deg / 100) ** (y - 1); cash.push((essCap + essArb) * f + memberRev - om - lost - platform); }
    return { memberRev, rev: essCap + essArb + memberRev, net: essCap + essArb + memberRev - om - lost - platform, cash, ...evaluate(cash, i) };
  };
  return {
    mw, mwh, member, memberOwn, memberExt, essCap, essArb, capex, capexGross, om, lost, platform, ex, nw, saved, breakEven, exUseDis,
    broker: view(member * (S.fee / 100)), company: view(memberOwn + memberExt * (S.fee / 100)),
    totalNet: member + essCap + essArb - om - lost - platform,
  };
}

/** ESS 실효용량 비율의 근거가 된 저장 시간 (교래ESS 1MW · 이어서 충전한 최대 약 6시간분) */
export const EA_BASIS = { ea: 0.78, hours: 6 };
/** 저장 시간이 비율의 근거와 다른가 — 규정은 방전지속시간(2·4·6·8시간)별로 비율을 따로 정한다 (비용평가세부운영규정 27.3.2.5) */
export const eaMismatch = (S) => S.ea === EA_BASIS.ea && Math.abs(S.dur - EA_BASIS.hours) >= 1;
/** 실효용량 비율 민감도 줄 — 나머지 입력은 그대로 */
export const EA_GRID = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.78, 0.8];
export function eaSweep(S, x, grid = EA_GRID) {
  return [...new Set([...grid, S.ea])].sort((a, b) => a - b).map((ea) => { const E = econ({ ...S, ea }, x); return { ea, cur: ea === S.ea, essCap: E.essCap, broker: E.broker.npv, company: E.company.npv }; });
}
/** NPV 가 0 이 되는 실효용량 비율 (비율에 대해 일차식) */
export function eaBreakEven(S, x, who = 'broker') {
  const a = econ({ ...S, ea: 0 }, x)[who].npv; const b = econ({ ...S, ea: 1 }, x)[who].npv;
  return b > a ? -a / (b - a) : null;
}
