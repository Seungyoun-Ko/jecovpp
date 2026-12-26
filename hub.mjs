// 통합 모니터링 껍데기 — 파트 이동(#주소), 날짜(하루·시작~끝), 자료 불러오기, 밝게/어둡게
//   날짜 방식(mode): day = 고른 날 하루의 상황 · range = 시작일~종료일 · none = 오늘 기준(예측 화면)
//   주소에 날짜가 남아 링크로 같은 화면을 다시 열 수 있다: #overview?d=2026-10-20 · #market?from=2026-10-01&to=2026-10-31
import { esc, staleText, partStaleText } from './ui.mjs';

const PARTS = {
  overview: { title: '종합 상황판', sub: '고른 날의 상황 — 중개 집합자원 · JECO 설비 · 입찰(SE_DA·POA·PRA)·급전지시 · 시장 · 경보', mode: 'day', refresh: 60 },
  livegen: { title: '실시간 발전 (발전기별)', sub: '발전기마다 고른 날 15분 출력 · 전날 · 예측 — 중개 집합자원은 회원별로 쌓아서, 급전지시·입찰과 비교', mode: 'day', refresh: 300 },
  market: { title: '전력시장', sub: '제주 SMP(하루전·실시간) · 마이너스 가격 · 예비력가격 · 제주 수요 · 가격결정 발전기', mode: 'range' },
  daforecast: { title: '하루전 SMP 예측 (입찰용)', sub: '하루전 입찰 마감(D-1 11:00) 전에 내일 24시간 하루전 SMP 를 내다봅니다 — 실제 가격은 D-1 18~22시 공개', mode: 'none', refresh: 300 },
  genforecast: { title: '발전량 예측 (기상청 KIM)', sub: '설비별 태양광·풍력 발전량 예측 — 하루전 입찰용(전전날 21시 발표) · 단기(최근 계량 섞기) · 권장 변경입찰량', mode: 'none', refresh: 300 },
  broker: { title: '중개사업 (동복 · 집합)', sub: '급전지시 추종 · 허용오차 · 임밸런스 원인 · 회원(보유자원)별 배분 · 입찰 구성 점검', mode: 'range' },
  fleet: { title: '발전사업 (JECO 설비)', sub: '발전사업자 계정(거래자 0600) — 발전원별 발전량 · 이용률 · 가동률 · 설비 상태', mode: 'range' },
  dispatch: { title: '급전 · 낙찰 대비 지시', sub: '하루전 낙찰 → 최종입찰 → 급전지시 → 발전 — 줄어든 몫이 우리 변경입찰인지 거래소 감축 지시인지', mode: 'range', days: 30 },
  rpcf: { title: 'RPCF 관리 (용량정산금 계수)', sub: '입찰기여도 · 이행기여도 → 다음 계수 → 용량정산금 — 고른 날까지의 산정대상기간(2~7월 · 8~1월) 성적', mode: 'day' },
  finance: { title: '정산 · 수익', sub: '월별·일별 정산 구성 · 원/MWh · 수정정산 · 청구서 대사', mode: 'range' },
  compliance: { title: '규정 준수', sub: '전력시장운영규칙 · 별표33 · 비용평가규정 기준 운영 점검표', mode: 'range' },
  joinsim: { title: '편입 우선순위 · 급전시험', sub: '미참여 설비를 집합자원에 넣을 순서 — 노후 설비는 출력을 못 줄이니 교래ESS 가 대신 흡수할 수 있는지 12개월 실측으로 시험', mode: 'none' },
  bizdev: { title: '사업모델 발굴', sub: '실제 시장·운영 자료로 따져 본 수익 기회 — 가정을 바꿔 다시 계산할 수 있습니다', mode: 'range', days: 90 },
};
/** 계산 시각을 한국 시각으로 — 끝에 Z·시차가 붙은 ISO(UTC)만 바꾸고, 이미 한국 시각인 글자는 그대로 (12-15: 화면 아래 '자료 기준'이 9시간 이르게 나왔다) */
const kstText = (v) => {
  const s = String(v ?? ''); const t = /(Z|[+-]\d\d:?\d\d)$/.test(s) ? Date.parse(s) : NaN;
  return (Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString() : s).slice(0, 16).replace('T', ' ');
};
const state = {
  part: 'overview', days: 14,
  day: '', from: '', to: '',            // YYYY-MM-DD · 빈 값 = 오늘 / 파트 기본 기간
  token: new URLSearchParams(location.search).get('token') || sessionStorage.getItem('cms-token') || '',
  timer: null, seq: 0,
};
if (state.token) sessionStorage.setItem('cms-token', state.token);
try { const t = localStorage.getItem('hub-theme'); if (t) document.documentElement.dataset.theme = t; } catch { /* 저장 불가 */ }
try { const d = Number(localStorage.getItem('hub-days')); if ([7, 14, 30, 90].includes(d)) state.days = d; } catch { /* 저장 불가 */ }

const $ = (s) => document.querySelector(s);
const view = $('#view');

// ───────── 날짜 ─────────
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const spanDays = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5) + 1;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const fmtD = (d) => `${d.slice(5, 7)}.${d.slice(8)}`;
/** 지금 화면이 볼 날짜 — day: { day, live } · range: { from, to, days } */
export function dateScope(part = state.part) {
  const P = PARTS[part] ?? { mode: 'none' };
  const today = kstToday();
  if (P.mode === 'day') { const d = state.day && state.day < today ? state.day : today; return { mode: 'day', day: d, live: d === today }; }
  if (P.mode === 'range') {
    const to = state.to && state.to <= today ? state.to : today;
    let from = state.from && state.from <= to ? state.from : addDays(to, -((P.days ?? state.days) - 1));
    if (spanDays(from, to) > 120) from = addDays(to, -119);
    return { mode: 'range', from, to, days: spanDays(from, to), live: to === today };
  }
  return { mode: 'none', live: true };
}
function quickRange(k) {
  const t = kstToday(); const [y, m] = t.split('-').map(Number);
  const ym = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}`;
  const last = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  if (k === 'm0') return [`${ym(y, m)}-01`, t];
  if (k === 'm1') { const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1; return [`${ym(py, pm)}-01`, last(py, pm)]; }
  if (k === 'w1') { const dow = (new Date(`${t}T00:00:00Z`).getUTCDay() + 6) % 7; const mon = addDays(t, -dow - 7); return [mon, addDays(mon, 6)]; }
  if (k === 'rp') { const s = m >= 2 && m <= 7 ? `${y}-02-01` : m >= 8 ? `${y}-08-01` : `${y - 1}-08-01`; return [spanDays(s, t) > 120 ? addDays(t, -119) : s, t]; }
  return null;
}
function renderDates() {
  const el = $('#dates');
  if (!el) return;
  const S = dateScope();
  const today = kstToday();
  if (STATIC || S.mode === 'none') {
    el.innerHTML = S.mode === 'none' && !STATIC ? '<span class="muted">오늘 기준 화면</span>' : '';
    return;
  }
  if (S.mode === 'day') {
    el.innerHTML = `<button type="button" data-dd="-1" title="전날" aria-label="전날">◀</button>
      <input type="date" id="d-day" value="${S.day}" max="${today}" aria-label="볼 날짜">
      <button type="button" data-dd="1" title="다음 날" aria-label="다음 날" ${S.live ? 'disabled' : ''}>▶</button>
      <button type="button" data-dd="0" ${S.live ? 'disabled' : ''}>오늘</button>
      ${S.live ? '' : `<span class="past">${fmtD(S.day)} 상황</span>`}`;
  } else {
    el.innerHTML = `<input type="date" id="d-from" value="${S.from}" max="${today}" aria-label="시작일"> ~
      <input type="date" id="d-to" value="${S.to}" max="${today}" aria-label="종료일">
      <select id="d-quick" aria-label="빠른 선택"><option value="">빠른 선택</option><option value="m0">이번 달</option><option value="m1">지난달</option><option value="w1">지난주 (월~일)</option><option value="rp">RPCF 산정기간 (최대 120일)</option></select>
      <span class="muted">${S.days}일</span>`;
  }
}
function setHash() {
  const S = dateScope();
  const q = S.mode === 'day' && !S.live ? `?d=${S.day}` : S.mode === 'range' && (state.from || state.to) ? `?from=${S.from}&to=${S.to}` : '';
  const h = `#${state.part}${q}`;
  if (location.hash !== h) history.replaceState(null, '', h);
}
$('#dates')?.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'd-day' && isDate(t.value)) state.day = t.value;
  else if (t.id === 'd-from' && isDate(t.value)) { const cur = dateScope(); state.from = t.value; state.to = cur.to; if (state.to < state.from) state.to = state.from; }
  else if (t.id === 'd-to' && isDate(t.value)) { const cur = dateScope(); state.to = t.value; state.from = cur.from; if (state.from > state.to) state.from = state.to; }
  else if (t.id === 'd-quick') { const q = quickRange(t.value); if (!q) return; [state.from, state.to] = q; }
  else return;
  setHash(); show(state.part);
});
$('#dates')?.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-dd]');
  if (!b) return;
  const n = Number(b.dataset.dd);
  const S = dateScope();
  state.day = n === 0 ? '' : addDays(S.day, n);
  if (state.day >= kstToday()) state.day = '';
  setHash(); show(state.part);
});

// 잠근 게시본(GitHub Pages 등)에서는 boot.mjs 가 풀어 둔 자료를 쓴다 — 서버 없이 미리 계산된 기간(7·14·30·90일)만
let STATIC = globalThis.CMS_STATIC || null;   // 열어 둔 동안 boot.mjs 가 새 게시분으로 바꾸면 'cms-static' 이벤트로 알려 준다

// 게시본의 실시간 자료(상황판 등)가 3시간 넘게 새로 계산되지 않았으면 맨 위에 알린다 — 이 PC 가 꺼졌거나 게시 작업이 멈춘 경우
// 판정·문구는 ui.mjs(staleText · partStaleText — 게시도 같은 기준). liveAt = 가벼운 화면 중 가장 오래된 계산 시각 (예전 게시본은 게시 시각)
export { staleText };
function showStale() {
  if (!STATIC || typeof document === 'undefined') return;
  const msg = staleText(STATIC.liveAt ?? STATIC.generatedAt, Date.now(), STATIC.schedule);
  let el = document.getElementById('stale');
  if (!msg) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'stale'; el.className = 'alert serious stale'; document.getElementById('view')?.before(el); }
  el.innerHTML = `<span class="ai">⚠</span><div><b>오래된 자료</b> ${msg.replace(/[<>&]/g, ' ')}</div>`;
}
showStale();
if (STATIC && typeof setInterval === 'function') setInterval(showStale, 10 * 60e3);
if (STATIC && typeof addEventListener === 'function') {
  // 새 게시분: 지금 보는 화면을 같은 자리(스크롤)에서 다시 그린다
  addEventListener('cms-static', async () => {
    STATIC = globalThis.CMS_STATIC;
    showStale();
    const y = scrollY;
    await show(state.part);
    scrollTo(0, y);
  });
  addEventListener('cms-static-error', (e) => {
    let el = document.getElementById('stale');
    if (!el) { el = document.createElement('div'); el.id = 'stale'; el.className = 'alert serious stale'; document.getElementById('view')?.before(el); }
    el.innerHTML = `<span class="ai">⚠</span><div><b>자동 새로 고침 멈춤</b> ${String(e.detail).replace(/[<>&]/g, ' ')}</div>`;
  });
}

/** 게시본 묶음 열쇠 — 기간 화면은 'broker|30', 하루·없음 화면은 'overview' */
const staticKey = (part, days) => (STATIC?.parts?.[`${part}|${days}`] ? `${part}|${days}` : part);

export async function api(part, extra = {}) {
  if (STATIC) {
    const days = extra.days ?? state.days;
    const key = staticKey(part, days);
    const hit = STATIC.parts[key];
    if (!hit) throw new Error(`게시본에 이 화면(${part}, ${days}일) 자료가 없습니다.`);
    return hit;
  }
  const S = dateScope(part);
  const ymd = (d) => d.replaceAll('-', '');
  const q = new URLSearchParams(S.mode === 'day' ? { to: ymd(S.day), days: '1' } : S.mode === 'range' ? { from: ymd(S.from), to: ymd(S.to) } : { days: String(extra.days ?? state.days) });
  const res = await fetch(`/api/hub/${part}?${q}`, { headers: state.token ? { 'X-CMS-Token': state.token } : {} });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error([body.error || `HTTP ${res.status}`, body.detail].filter(Boolean).join(' — '));
  return body;
}

async function show(part, attempt = 0) {
  if (!PARTS[part]) part = 'overview';
  state.part = part;
  const P = PARTS[part];
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.part === part));
  $('#part-title').textContent = P.title;
  $('#part-sub').textContent = P.sub;
  // 잠근 게시본은 미리 계산한 기간(7·14·30·90일)만 있어 예전 기간 단추를 쓰고, 서버에서는 날짜를 직접 고른다
  $('#range').style.display = STATIC && P.mode === 'range' ? '' : 'none';
  document.querySelectorAll('#range button').forEach((b) => b.classList.toggle('on', Number(b.dataset.days) === (P.days && !state.userDays ? P.days : state.days)));
  renderDates();
  const scope = dateScope(part);
  document.title = `${P.title} · JECO 통합 모니터링`;
  $('#side').classList.remove('open');
  clearInterval(state.timer);
  const my = ++state.seq;
  view.innerHTML = '<div class="tiles"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div><div class="skel" style="height:280px"></div><p class="muted">불러오는 중… 처음 여는 기간은 계산에 시간이 걸릴 수 있습니다.</p>';
  try {
    const mod = await import(`./parts/${part}.mjs`);
    const days = scope.mode === 'range' && !STATIC ? scope.days : P.days && !state.userDays ? P.days : state.days;
    const data = await api(part, { days });
    if (my !== state.seq) return;
    // 게시본: 이 화면 자료가 기준보다 오래됐거나 지난 값을 둔 경우 (S16) · 서버판: 방금 계산 실패로 직전 결과
    const note = STATIC ? partStaleText({ key: staticKey(part, days), cachedAt: data.cachedAt, kept: data.kept, stale: data.stale }) : null;
    view.innerHTML = note ? `<div class="alert warning stale"><span class="ai">⚠</span><div><b>오래된 화면 자료</b> ${esc(note)}</div></div>`
      : !STATIC && data.stale ? '<p class="muted" style="margin:0">⚠ 방금 계산이 실패해 직전 결과를 보여 줍니다. 잠시 뒤 저절로 새로 고칩니다.</p>' : '';
    const holder = document.createElement('div');
    holder.style.cssText = 'display:flex;flex-direction:column;gap:16px';
    view.appendChild(holder);
    mod.render(holder, data, { api, days, part, scope });
    if (data.fresh) showCollectState(data.fresh);
    const span = STATIC ? '' : scope.mode === 'day' ? ` · ${scope.live ? '오늘' : `${scope.day} 하루`}` : scope.mode === 'range' ? ` · ${scope.from} ~ ${scope.to}` : '';
    $('#foot').textContent = `자료 기준 ${kstText(data.cachedAt || data.asOf)}${span}${STATIC ? ' · 잠근 게시본 (게시 시점 자료)' : ''} · 조회 전용 (거래소 자료를 읽기만 합니다) · 영업정보 — 사내 사용`;
    // 지난 날을 보고 있으면 저절로 새로 고치지 않는다
    if (P.refresh && scope.live) state.timer = setInterval(() => { if (state.part === part && !document.hidden) show(part); }, P.refresh * 1000);
  } catch (e) {
    if (my !== state.seq) return;
    // 수집 작업이 DB 를 고치는 몇 초 동안 실패할 수 있다 — 두 번까지 저절로 다시 시도
    if (attempt < 2 && !/토큰|401/.test(e.message)) {
      view.insertAdjacentHTML('beforeend', `<p class="muted">잠시 실패 — ${attempt + 1}번째 다시 시도하는 중…</p>`);
      setTimeout(() => { if (my === state.seq) show(part, attempt + 1); }, 4000);
      return;
    }
    view.innerHTML = `<div class="err"><b>불러오지 못했습니다.</b><p>${esc(e.message)}</p>
      <p class="muted">${STATIC ? '게시본에 이 화면 자료가 없을 수 있습니다. 다른 기간을 고르거나 다음 게시를 기다리세요.' : '서버(start.cmd)가 켜져 있는지, 외부 접속이면 접근 토큰이 맞는지 확인하세요.'}</p>
      <button type="button" class="btn" id="retry">다시 시도</button></div>`;
    view.querySelector('#retry').addEventListener('click', () => show(part));
    if (P.refresh) state.timer = setInterval(() => { if (state.part === part && !document.hidden) show(part); }, P.refresh * 1000);
  }
}

/** 사이드바 아래 수집 상태 — 종합 상황판 자료로 채운다 */
function showCollectState(F) {
  const el = $('#collect-state');
  if (!el || !F) return;
  const late = F.runLagMin != null && F.runLagMin > 90;
  el.innerHTML = `${late ? '⚠ 수집 멈춤?' : '● 수집 중'} · 마지막 ${F.lastRun ? esc(F.lastRun.slice(5)) : '—'}${F.fail24 ? `<br>24시간 실패 ${F.fail24}건` : ''}`;
  el.style.color = late ? 'var(--critical)' : '';
}
api('overview').then((d) => showCollectState(d.fresh)).catch(() => { const el = $('#collect-state'); if (el) el.textContent = '수집 상태를 읽지 못했습니다'; });

function route() {
  const [p, qs] = (location.hash || '#overview').slice(1).split('?');
  const q = new URLSearchParams(qs || '');
  const part = PARTS[p] ? p : 'overview';
  if (PARTS[part].mode === 'day' && qs != null) state.day = isDate(q.get('d')) ? q.get('d') : '';
  if (PARTS[part].mode === 'range' && isDate(q.get('from')) && isDate(q.get('to'))) { state.from = q.get('from'); state.to = q.get('to'); }
  state.part = part;
  setHash();
  show(part);
}

$('#range').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-days]');
  if (!b) return;
  state.days = Number(b.dataset.days);
  state.userDays = true;
  try { localStorage.setItem('hub-days', String(state.days)); } catch { /* 무시 */ }
  show(state.part);
});
$('#reload').addEventListener('click', () => show(state.part));
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('hub-theme', document.documentElement.dataset.theme); } catch { /* 무시 */ }
  show(state.part);
});
$('#menu').addEventListener('click', () => $('#side').classList.toggle('open'));
// 지금 화면의 표를 모두 CSV 로 (엑셀에서 바로 열리게 BOM · 표마다 제목 줄)
$('#dl')?.addEventListener('click', () => {
  const cell = (t) => { const s = t.replace(/\s+/g, ' ').trim(); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  const lines = [`${PARTS[state.part].title},${$('#foot').textContent.split(' · ')[0]}`];
  view.querySelectorAll('table').forEach((t) => {
    const title = t.closest('.card')?.querySelector('h2,h3,.card-title,header b')?.textContent ?? '';
    lines.push('', cell(title));
    t.querySelectorAll('tr').forEach((tr) => lines.push([...tr.children].map((c) => cell(c.textContent)).join(',')));
  });
  if (lines.length === 1) { alert('이 화면에는 내려받을 표가 없습니다.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`﻿${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' }));
  const S = dateScope();
  a.download = `JECO_${state.part}_${S.mode === 'day' ? S.day : S.mode === 'range' ? `${S.from}_${S.to}` : kstToday()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
window.addEventListener('hashchange', route);
let rz;
window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => show(state.part), 400); });
if (state.token) {
  for (const a of ['#lnk-classic', '#lnk-mobile']) $(a).href += `?token=${encodeURIComponent(state.token)}`;
}
route();
