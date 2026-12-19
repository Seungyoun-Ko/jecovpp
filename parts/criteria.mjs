// 기준값 화면 사본 — 자동 생성, 직접 고치지 말 것. 정본 src/lib/criteria.mjs → node src/tools/build-criteria-json.mjs
// 기준 문서(C01~C11)의 숫자와 낱말 — 여기 한 곳. tests/criteria.test.mjs 가 문서 '값:' 칸·사본과 대조한다.
// 순수 모듈: DB·파일·import 가 없다 (서버·시험·내부망 판 어디서나 그대로 읽힌다).
//
// 사본 (직접 고치지 말 것 — node src/tools/build-criteria-json.mjs 로 다시 만든다):
//   config/criteria.json                 파이썬(excel_report.py)·파워쿼리용
//   web/public/hub/parts/criteria.mjs     통합 모니터링 화면용 (게시본에도 parts/ 로 함께 복사됨)
// 2026-12-07 3단계 묶음 C① — 지금 코드의 값을 그대로 옮김 (값 바꿈은 사용자 결정 뒤).

/** C01 임밸런스 허용오차 비율 (별표33 3.가.(2)(라) <2026.10.30.>, R14·R15).
 *  실시간 가격 ≤ 0 또는 출력감발(2026-10-31 부터 감발 표시기 DRECF=1, 그 전엔 급전지시 < 최종입찰)이면 tight, 그 밖 normal.
 *  2026-01-01 전 비율(2025년 8% · 2024년까지 12%)은 다루지 않는다 (D06 M3). */
export const TOL = Object.freeze({ normal: 0.06, tight: 0.015, drecfFrom: '20261031' });

/** 등록·이행능력 시험 허용오차 (운영규칙 제16.2.9조 ③1, 2026-01-01 부터 6%) — 정산 허용오차(TOL)와 다른 규칙 */
export const REGISTER_TEST_TOL = 0.06;

/** C01 15분 칸 허용량(MWh) = ICDM × 비율 × 0.25 — 비율을 MWh 로 쓰는 실수(resourcediag, 2026-12-07 고침)를 막는 한 함수 */
export const quarterTolMwh = (icdm, rate) => (icdm == null || rate == null ? null : icdm * rate * 0.25);

/** C01 감발 미이행 '사건'으로 보는 길이 (15분 칸 수). 시간 단위로 바꿀지는 사용자 결정(C01) */
export const EVENT_MIN_Q = 2;

/** C02 자원기여도 (비용평가세부운영규정 28.4, R30~R38)
 *  utilMin 28.4.1 설비이용률 하한 · spOverEps 28.4.3 '급전지시 > 최종입찰' 판정 여유(MW)
 *  floorRes·floorPart 28.4.7 자원기여도 60% / 입찰·이행 40% · rpcfLo·rpcfSpan 28.4.4 미보정 RPCF = −0.3(순위−N)/(N−1) + 0.85 */
export const CONTRIB = Object.freeze({ utilMin: 0.015, spOverEps: 1e-6, floorRes: 0.60, floorPart: 0.40, rpcfLo: 0.85, rpcfSpan: 0.30 });

/** 한 시간을 기여도에 넣나 → { ok, why: 'missing'|'lowUtil'|'overSp'|null }. 이용률(28.4.1) → 28.4.3 순서로 본다 */
export function contribCheck(x, cap) {
  if (!cap || x.poa == null || x.pra == null || x.sp == null || x.mwh == null) return { ok: false, why: 'missing' };
  if (x.mwh / cap < CONTRIB.utilMin) return { ok: false, why: 'lowUtil' };
  if (x.sp > x.pra + CONTRIB.spOverEps) return { ok: false, why: 'overSp' };
  return { ok: true, why: null };
}

const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1e4) / 1e4);
const r3 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1e3) / 1e3);
const sum = (xs) => xs.reduce((a, b) => a + (b ?? 0), 0);
/** 제28장 기여도 (시간 행 묶음 [{poa, pra, sp, mwh}], 용량 cap 하나) — hub.contribOf 와 같은 계산 + 제외 시간 수.
 *  분모를 시간별 icdm 합으로 바꿀지는 사용자 결정(C02, D06 M8) — 바꾸기 전까지 cap 하나. */
export function contribOf(rows, cap) {
  const excluded = { lowUtil: 0, overSp: 0, missing: 0 };
  const inc = [];
  for (const x of rows) { const c = contribCheck(x, cap); if (c.ok) inc.push(x); else excluded[c.why] += 1; }
  if (!inc.length) return { n: 0, bid: null, perf: null, res: null, excluded };
  const den = cap * inc.length;
  const bl = sum(inc.map((x) => Math.abs(x.pra - x.poa))); const pl = sum(inc.map((x) => Math.abs(x.sp - x.mwh)));
  const bid = 1 - bl / den; const perf = 1 - pl / den;
  return { n: inc.length, bid: r4(bid), perf: r4(perf), res: r4((bid + perf) / 2), bidLoss: r3(bl), perfLoss: r3(pl), excluded };
}

/** C02 RPCF 산정 반기 창 (비용평가세부운영규정 28.3.2·28.3.3, R30) — 한 곳 (D09 N16, 2026-12-07 hub.assessWindows 에서 옮김).
 *  2~7월 실적 → 8월 산정 → 9월~이듬해 2월 적용 · 8월~이듬해 1월 실적 → 2월 산정 → 3~8월 적용.
 *  ymd(YYYYMMDD) 가 들어 있는 '지금 쌓이는 창'부터 거꾸로 n 개: [{ from, to, apply: { from, to }, label, current }]
 *  kpi.rpcfHalf(지금 적용 중인 계수의 창)·rpcfNextAssess(지금 쌓이는 창)와 hub.rpcf 가 모두 이것을 쓴다. */
export function rpcfWindows(ymd, n = 4) {
  const y = Number(String(ymd).slice(0, 4)); const m = Number(String(ymd).slice(4, 6));
  let sy; let sm;                                   // 지금 진행 중인 창의 시작
  if (m >= 2 && m <= 7) { sy = y; sm = 2; } else if (m >= 8) { sy = y; sm = 8; } else { sy = y - 1; sm = 8; }
  const out = [];
  for (let k = 0; k < n; k += 1) {
    const from = `${sy}${String(sm).padStart(2, '0')}01`;
    const to = sm === 2 ? `${sy}0731` : `${sy + 1}0131`;
    const apply = sm === 2 ? { from: `${sy}0901`, to: `${sy + 1}0228` } : { from: `${sy + 1}0301`, to: `${sy + 1}0831` };
    const label = sm === 2 ? `${String(sy).slice(2)}.2~7월 → ${String(sy).slice(2)}.9 적용` : `${String(sy).slice(2)}.8~${String(sy + 1).slice(2)}.1월 → ${String(sy + 1).slice(2)}.3 적용`;
    out.push({ from, to, apply, label, current: k === 0 });
    if (sm === 2) { sy -= 1; sm = 8; } else sm = 2;
  }
  return out;
}

/** C04 정산 차수 (명세 stl_cl_cd). AUTO = 유효 차수(수정 > 최종 > 초기) */
export const STAGE = Object.freeze({ AUTO: 'AUTO', order: Object.freeze(['04', '03', '02']), name: Object.freeze({ '02': '초기', '03': '최종', '04': '수정' }) });

/** C07 입찰 마감 (운영규칙 제16.1.8조 제4호 · 제16.3.5조) — 실시간: 해당 시간 첫 구간 시작 75분 전, 하루전: 거래일 전날 11시 */
export const DEADLINE = Object.freeze({ rtLeadMin: 75, daHourKst: 11 });

/** C11 게시본 자료 신선도 (시스템1 D01 A-8·A-9 · 2단계 요청) — 분. 받아들임(ok) / 경고(warn) */
export const PUBLISH_FRESH = Object.freeze({
  live: Object.freeze({ ok: 30, warn: 180 }),          // 상황판·실시간
  range: Object.freeze({ ok: 120, warn: 180 }),        // 7·14·30일 묶음
  heavy: Object.freeze({ ok: 36 * 60, warn: 36 * 60 }), // 무거운 화면·90일
  weekly: Object.freeze({ ok: 8 * 24 * 60, warn: 8 * 24 * 60 }), // 편입·입찰 가치
});

/** 사본으로 내보낼 값 (함수 빼고) — build-criteria-json.mjs · 시험이 쓴다 */
export const EXPORTED = Object.freeze({ TOL, REGISTER_TEST_TOL, EVENT_MIN_Q, CONTRIB, STAGE, DEADLINE, PUBLISH_FRESH });
