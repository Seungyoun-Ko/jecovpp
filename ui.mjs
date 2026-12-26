// 화면 조각 — 숫자 형식 · 지표 타일 · 표 · 상태 표시
import { esc, sparkline } from './charts.mjs';

export { esc };
export const won = (v) => (v == null || !Number.isFinite(v) ? '—' : `${Math.round(v).toLocaleString()}`);
export const wonC = (v) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e8) return `${(v / 1e8).toFixed(2)}억`;
  if (a >= 1e4) return `${(v / 1e4).toFixed(a >= 1e6 ? 0 : 1)}만`;
  return Math.round(v).toLocaleString();
};
export const num = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : Number(v).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (v, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`);
export const mw = (v) => num(v, 3);
export const price = (v) => num(v, 2);

export const STATUS = {
  good: { label: '양호', icon: '✓' }, warning: { label: '주의', icon: '!' }, serious: { label: '경고', icon: '!' },
  critical: { label: '위반·위험', icon: '✕' }, na: { label: '자료 없음', icon: '–' }, info: { label: '안내', icon: 'i' },
};
export const badge = (st, text) => `<span class="badge ${st}"><i></i>${esc(text ?? STATUS[st]?.label ?? st)}</span>`;

/** 지표 타일: { label, value, unit, delta, deltaDir, trend, color } */
export function tiles(list) {
  return `<div class="tiles">${list.map((t) => `
    <div class="tile">
      <div class="lab">${esc(t.label)}</div>
      <div class="val" title="${esc(t.title ?? '')}">${t.value ?? '—'}${t.unit ? `<small>${esc(t.unit)}</small>` : ''}</div>
      ${t.delta ? `<div class="delta ${t.deltaDir ?? ''}">${t.delta}</div>` : ''}
      ${t.trend ? sparkline(t.trend, { color: t.color ?? 'var(--s1)' }) : ''}
    </div>`).join('')}</div>`;
}

export function card({ title, sub, body = '', note, id, cls = '' }) {
  return `<section class="card ${cls}" ${id ? `id="${id}"` : ''}>
    ${title ? `<h2>${esc(title)}</h2>` : ''}${sub ? `<p class="sub">${sub}</p>` : ''}
    ${body}${note ? `<p class="note">${note}</p>` : ''}
  </section>`;
}

/** 표: cols = [{ k, label, fmt, n(숫자열), cls(v,row) }] */
export function table(cols, rows, { total, max = 2000 } = {}) {
  const cell = (c, r) => {
    const v = typeof c.k === 'function' ? c.k(r) : r[c.k];
    const s = c.fmt ? c.fmt(v, r) : esc(v ?? '—');
    const extra = c.cls ? c.cls(v, r) : '';
    return `<td class="${c.n ? 'n' : ''} ${extra}">${s}</td>`;
  };
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th class="${c.n ? 'n' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.slice(0, max).map((r) => `<tr>${cols.map((c) => cell(c, r)).join('')}</tr>`).join('')}
    ${total ? `<tr class="total">${cols.map((c) => cell(c, total)).join('')}</tr>` : ''}</tbody></table></div>`;
}
export const signCls = (v) => (v == null ? '' : v < 0 ? 'neg' : '');

export function meter(frac, st = '') {
  const w = frac == null ? 0 : Math.max(0, Math.min(1, frac)) * 100;
  return `<div class="meter ${st}"><span style="width:${w}%"></span></div>`;
}

export const emptyState = (text) => `<div class="empty">${text}</div>`;
export const md = (d) => (d ? `${d.slice(5, 7)}.${d.slice(8, 10)}` : '');
export const sparklineCell = (vals, color) => `<div style="width:110px">${sparkline(vals, { w: 110, h: 22, color })}</div>`;

// ───────── 잠근 게시본 — 자료 신선도 (S16 · D01 A-9) ─────────
// 게시 묶음(화면 × 기간)마다 '언제 계산한 값인가' 를 보고, 기준보다 오래되면 그 화면 위에 알린다.
// 같은 값을 게시(publish-web.mjs)도 쓴다: acceptMin = 서버의 직전 결과를 이 나이까지 받아들임, warnMin = 화면 경고.
// (기준값 한 곳 정의 criteria.mjs 가 생기면 그쪽으로 옮긴다 — D09 N7)
export const PUBLISH_FRESH = {
  live: { acceptMin: 30, warnMin: 180, label: '매시 새로 계산' },             // 상황판·실시간·RPCF·예측
  range: { acceptMin: 120, warnMin: 180, label: '매시 새로 계산' },           // 시장·중개·설비·급전 7/14/30일
  heavy: { acceptMin: 36 * 60, warnMin: 36 * 60, label: '하루 한 번 이상' },  // 정산·규정·사업모델 전 기간, 모든 90일
  weekly: { acceptMin: 8 * 1440, warnMin: 8 * 1440, label: '일주일 한 번 이상' }, // 편입 시뮬·입찰 가치
};
const LIVE_PARTS = ['overview', 'livegen', 'rpcf', 'daforecast', 'genforecast'];
const WEEKLY_PARTS = ['joinsim', 'bidvalue'];
const HEAVY_PARTS = ['finance', 'compliance', 'bizdev'];
/** 게시 묶음 열쇠('broker|30', 'overview') → 신선도 종류 */
export function freshClass(key) {
  const [p, n] = String(key).split('|');
  if (WEEKLY_PARTS.includes(p)) return 'weekly';
  if (LIVE_PARTS.includes(p)) return 'live';
  if (HEAVY_PARTS.includes(p) || Number(n) > 30) return 'heavy';
  return 'range';
}
const kstOf = (iso) => String(iso ?? '').slice(5, 16).replace('T', ' ');
const agoText = (min) => (min >= 2880 ? `${Math.round(min / 1440)}일` : min >= 120 ? `${Math.round(min / 60)}시간` : `${Math.round(min)}분`);
/**
 * 게시본 맨 위 띠 — 가벼운 화면(상황판 등)이 3시간 넘게 새로 계산되지 않았으면. at = 게시 묶음의 liveAt(없으면 게시 시각)
 * schedule = 게시가 적어 준 실제 주기 문구
 */
export function staleText(at, now = Date.now(), schedule = null) {
  const t = Date.parse(at || '');
  if (!Number.isFinite(t)) return null;
  const min = (now - t) / 60000;
  if (min <= PUBLISH_FRESH.live.warnMin) return null;
  return `이 게시본의 실시간 자료는 ${agoText(min)} 전(${kstOf(at)}) 것입니다 — 평소에는 ${schedule || '정해진 주기'}에 새로 올라오고 열어 둔 화면은 저절로 바뀝니다. 모니터링 PC 가 꺼졌거나 게시 작업이 멈췄을 수 있습니다.`;
}
/**
 * 화면 하나의 알림 — 기준보다 오래됐거나, 최근 게시 때 계산이 실패해 지난 값을 둔 경우. 없으면 null
 * x = { key, cachedAt, kept: { error, failedAt }, stale }
 */
export function partStaleText(x, now = Date.now()) {
  if (!x) return null;
  const t = Date.parse(x.cachedAt || '');
  const F = PUBLISH_FRESH[freshClass(x.key)];
  const min = Number.isFinite(t) ? (now - t) / 60000 : null;
  const old = min != null && min > F.warnMin;
  if (x.kept) return `최근 게시(${kstOf(x.kept.failedAt)}) 때 이 화면 계산이 끝나지 않아 ${min != null ? `${agoText(min)} 전(${kstOf(x.cachedAt)})` : '지난'} 값을 그대로 보여 줍니다.`;
  if (old) return `이 화면은 ${agoText(min)} 전(${kstOf(x.cachedAt)}) 계산한 자료입니다 — 다른 화면보다 오래됐습니다 (이 화면은 ${F.label}).`;
  if (x.stale && min != null && min > F.acceptMin) return `모니터링 서버가 바빠 ${agoText(min)} 전(${kstOf(x.cachedAt)}) 계산 결과를 올렸습니다.`;
  return null;
}
