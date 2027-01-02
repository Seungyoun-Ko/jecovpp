// 급전지시 시험 시뮬레이션 엔진 — 화면(브라우저)과 시험(Node)이 같은 계산을 쓴다. 외부 의존 없음(기준값 사본 ./criteria.mjs 만).
//
// 급전지시 이행능력 시험 (전력시장운영규칙 제16.2.9조 ③ 1호): 설비이용률 15% 이상에서 기준출력의 100·75·50·25·0% 순으로 지시,
//   각 10분 평균출력 오차가 주요자원 설비용량의 6% 이내. 이용률 미달은 불합격이 아니라 '시험 불가' (④ 단서 — 재시험 한도도 안 셈).
// 시험 하나(15분 계량이라 단계마다 15분 한 칸으로 근사 — 실제 10분보다 길어 ESS 에너지는 넉넉히 잡힌다):
//   목표(SP) = 시험 직전 칸의 집합자원 출력 A0 × 단계 계수 ('기준출력'의 정의는 규칙에 없음 — 거래소 확인 전 가정)
//   각 칸: 설비 출력 a 중 줄일 수 있는 몫 c 만 목표까지 줄인다 → x = max(a − c, min(a, SP))
//          남으면(x > SP) ESS 충전, 모자라면(x < SP) ESS 방전 — 출력 한도 P, 충전량(SOC) 한도 안에서
//          편차 = x + ESS − SP 가 허용오차(ICDM × 6%) 안이면 합격
//   한 칸이라도 넘으면 그 시험 불합격.
// 허용오차 비율은 기준값 사본(./criteria.mjs ← src/lib/criteria.mjs)에서. 정산 허용오차(별표33, 감발·가격 0 이하 1.5%)는 다른 규칙이라 시험 판정에 섞지 않는다 (D06 M7).
import { TOL, REGISTER_TEST_TOL } from './criteria.mjs';

/** 등록 시험 기준 (제16.2.9조 ③ 1호) — 편입 우선순위·신규 집합자원 두 화면이 함께 쓴다 */
export const REGISTER_TEST = {
  steps: [1, 0.75, 0.5, 0.25, 0],
  tol: { normal: REGISTER_TEST_TOL, down: REGISTER_TEST_TOL },
  minUtil: 0.15,
};

export const DEFAULTS = {
  steps: REGISTER_TEST.steps,
  tol: { normal: TOL.normal, down: TOL.tight },   // 정산 허용오차 — 화면의 '참고' 줄에만. 시험 판정은 REGISTER_TEST.tol
  ess: { p: 0.91, e: 5.6, eff: 0.93, soc0: 0.5 },
  control: 0,
  startHours: [10, 11, 12, 13, 14, 15, 16],
  target: 0.9,
};

/**
 * 시험 하나를 칸마다 펼친다.
 * pts: [{ a, c }] — 길이 steps.length + 1 (첫 칸 = 시험 직전), a = 가용(=실제) 출력 MW, c = 그중 줄일 수 있는 몫 MW
 */
export function runTest(pts, { icdm, steps = DEFAULTS.steps, tol = REGISTER_TEST.tol, ess = DEFAULTS.ess, detail = false }) {
  const a0 = pts[0].a;
  let soc = ess.e * ess.soc0;
  let worst = -Infinity; let need = 0; let cause = null;
  const rows = detail ? [] : null;
  for (let k = 0; k < steps.length; k += 1) {
    const { a, c } = pts[k + 1];
    const sp = a0 * steps[k];
    const x = Math.max(a - c, Math.min(a, sp));
    const down = sp < a - 1e-9;
    const band = icdm * (down ? tol.down : tol.normal);
    const gap = x - sp;                                        // + 남음 · − 모자람
    const want = Math.abs(gap) > band ? gap - Math.sign(gap) * band : 0;
    need = Math.max(need, Math.abs(want));
    let e = 0; let limit = null;
    if (want > 0) {
      const room = Math.max(0, (ess.e - soc) / ess.eff / 0.25);
      e = -Math.min(want, ess.p, room);
      if (-e < want - 1e-9) limit = room < ess.p ? '충전량 가득' : 'ESS 출력 부족(흡수)';
    } else if (want < 0) {
      const avail = Math.max(0, soc * ess.eff / 0.25);
      e = Math.min(-want, ess.p, avail);
      if (e < -want - 1e-9) limit = avail < ess.p ? '충전량 바닥' : 'ESS 출력 부족(방전)';
    }
    soc += e < 0 ? -e * 0.25 * ess.eff : -e * 0.25 / ess.eff;
    const dev = gap + e;
    const over = Math.abs(dev) - band;
    if (over > worst) { worst = over; if (over > 1e-6) cause = limit ?? '허용오차 초과'; }
    if (rows) rows.push({ k, sp, a, c, x, ess: e, soc, dev, band, down, ok: over <= 1e-6, limit });
  }
  return { pass: worst <= 1e-6, need, cause: worst > 1e-6 ? cause : null, rows };
}

/**
 * 데이터(서버 joinsim) + 선택한 설비로 모든 시험 창을 돌린다.
 * D = { days, slot0Hour, nSlot, plants: [{ id, cap, icdmCap, base, fixedCtrl, s: [kW 정수|null, …] }] }
 * opt = { selected: Set(id), control, ess, steps, tol, startHours, minUtil }
 * 직전 출력 A0 ÷ ICDM 이 minUtil 에 못 미치는 창은 '시험 불가'(unfit)로 세고 통과율 분모에서 뺀다.
 * 돌려주는 n = 시험 가능한 창 수, unfit = 시험 불가 창 수, windows = 시험 가능한 창만
 */
export function simulateAll(D, opt) {
  const units = D.plants.filter((p) => p.base || opt.selected.has(p.id));
  const icdm = units.reduce((s, p) => s + (p.base ? p.cap : (p.icdmCap ?? p.cap)), 0);
  const steps = opt.steps ?? DEFAULTS.steps;
  const hours = opt.startHours ?? DEFAULTS.startHours;
  const minUtil = opt.minUtil ?? REGISTER_TEST.minUtil;
  const res = []; let unfit = 0;
  const pts = Array.from({ length: steps.length + 1 }, () => ({ a: 0, c: 0 }));
  for (let di = 0; di < D.days.length; di += 1) {
    for (const h of hours) {
      const k0 = (h - D.slot0Hour) * 4 - 1;                   // 시험 직전 칸
      if (k0 < 0 || k0 + steps.length >= D.nSlot) continue;
      let ok = true;
      for (let k = 0; k <= steps.length && ok; k += 1) {
        let a = 0; let c = 0;
        for (const u of units) {
          const v = u.s[di * D.nSlot + k0 + k];
          if (v == null) { ok = false; break; }
          const mw = v / 1000;
          a += mw; c += mw * (u.base ? (u.fixedCtrl ?? 1) : (u.ctrl ?? opt.control));   // u.ctrl: 설비별 제어 가능 비율(있으면)
        }
        pts[k].a = Math.max(0, a); pts[k].c = Math.max(0, c);
      }
      if (!ok) continue;
      if (pts[0].a < minUtil * icdm - 1e-9) { unfit += 1; continue; }
      const t = runTest(pts, { icdm, steps, tol: opt.tol ?? REGISTER_TEST.tol, ess: opt.ess ?? DEFAULTS.ess });
      res.push({ di, h, pass: t.pass, need: t.need, cause: t.cause, a0: pts[0].a });
    }
  }
  const n = res.length; const ok = res.filter((x) => x.pass).length;
  const needs = res.map((x) => x.need).sort((x, y) => x - y);
  const q = (p) => (needs.length ? needs[Math.min(needs.length - 1, Math.floor(needs.length * p))] : null);
  const causes = {};
  for (const x of res) if (x.cause) causes[x.cause] = (causes[x.cause] ?? 0) + 1;
  return { icdm, n, unfit, pass: n ? ok / n : null, need95: q(0.95), need50: q(0.5), causes, windows: res };
}

/** 한 시험 창을 칸마다 펼친다 (재생 화면) */
export function replay(D, opt, di, h) {
  const units = D.plants.filter((p) => p.base || opt.selected.has(p.id));
  const icdm = units.reduce((s, p) => s + (p.base ? p.cap : (p.icdmCap ?? p.cap)), 0);
  const steps = opt.steps ?? DEFAULTS.steps;
  const k0 = (h - D.slot0Hour) * 4 - 1;
  const pts = []; const parts = [];
  for (let k = 0; k <= steps.length; k += 1) {
    let a = 0; let c = 0; const by = {};
    for (const u of units) {
      const v = u.s[di * D.nSlot + k0 + k];
      if (v == null) return null;
      const mw = v / 1000; a += mw; c += mw * (u.base ? (u.fixedCtrl ?? 1) : (u.ctrl ?? opt.control)); by[u.id] = mw;
    }
    pts.push({ a: Math.max(0, a), c: Math.max(0, c) }); parts.push(by);
  }
  const t = runTest(pts, { icdm, steps, tol: opt.tol ?? REGISTER_TEST.tol, ess: opt.ess ?? DEFAULTS.ess, detail: true });
  const util = icdm > 0 ? pts[0].a / icdm : null;
  return { icdm, util, unfit: util != null && util < (opt.minUtil ?? REGISTER_TEST.minUtil) - 1e-9, a0: pts[0].a, pre: pts[0], parts, ...t };
}
