// ⑥ 규정 준수 — 점검표
import { tiles, card, table, badge, esc, pct, won, num, signCls, STATUS } from '../ui.mjs';

const fmtV = (v, f) => {
  if (v == null) return '—';
  if (f === 'pct') return pct(v);
  if (f === 'won') return `${won(v)}<small>원</small>`;
  if (f === 'days') return `${v}<small>일</small>`;
  if (f === 'count') return `${v}<small>곳</small>`;
  return esc(v);
};

// 허용오차 · 임밸런스 · 무거운 벌점 — 동복 · 집합 두 줄 + 중개 합계, 정산 명세 기준 (사용자 결정 2026-12-07, S11)
function scopeCard(B) {
  if (!B?.rows?.length) return '';
  // 판정한 시간이 없으면 0 이 아니라 '명세 대기' (한쪽만 있으면 합계도 비움, 2026-12-15)
  const wait = '<span class="muted">명세 대기</span>';
  const q = (v) => (v == null ? wait : num(v, 0));
  const w = (v) => (v == null ? wait : won(v));
  return card({ title: '중개 범위 — 허용오차 · 임밸런스 · 무거운 벌점', sub: '동복 = 단독자원 U051 (동복북촌 4593) · 집합 = 집합자원 · 합계 = 두 줄의 합 · 무거운 벌점 = 허용오차 1.5% 칸에서 지시보다 더 낸 칸', body: table([
    { k: 'label', label: '자원' },
    { k: 'judgedHours', label: '판정 시간', n: true, fmt: q },
    { k: 'followRate', label: '허용오차 이내', n: true, fmt: (v) => (v == null ? wait : pct(v)) },
    { k: 'excessQ', label: '초과 칸', n: true, fmt: q },
    { k: 'imbp', label: '임밸런스', n: true, fmt: w, cls: signCls },
    { k: 'heavyQ', label: '무거운 벌점 칸', n: true, fmt: q },
    { k: 'heavyHours', label: '그 시간', n: true, fmt: q },
    { k: 'heavyAmt', label: '그 칸 임밸런스', n: true, fmt: w, cls: signCls },
  ], B.rows, { total: B.total ? { ...B.total, label: '중개 합계' } : null }), note: esc(B.basis ?? '') });
}

export function render(root, d) {
  const S = d.summary;
  const overall = S.critical ? 'critical' : S.warning ? 'warning' : 'good';
  const order = { critical: 0, serious: 1, warning: 2, good: 3, na: 4 };
  const items = d.items.slice().sort((a, b) => order[a.status] - order[b.status]);
  const R = d.rules;
  root.innerHTML = `
    ${d.rangeCapped ? `<p class="muted" style="font-size:12px;margin:0 0 8px">기간이 길어 최근 31일(${d.rangeCapped.used.slice(4, 6)}.${d.rangeCapped.used.slice(6)}부터)만 계산했습니다 — 더 긴 기간은 [재무·정산] 의 월별 표를 보세요.</p>` : ''}
    ${tiles([
      { label: '종합', value: `${badge(overall, overall === 'good' ? '양호' : overall === 'warning' ? '주의 항목 있음' : '조치 필요')}` },
      { label: '양호', value: `${S.good}`, unit: `/ ${S.total} 항목` },
      { label: '주의', value: `${S.warning}`, unit: '항목' },
      { label: '위반·위험', value: `${S.critical}`, unit: '항목', deltaDir: S.critical ? 'down' : '', delta: S.critical ? '아래 빨간 카드부터 조치' : '' },
    ])}
    ${scopeCard(d.byResource)}
    <div class="grid g2">
      ${items.map((x) => card({ title: x.title, sub: `${esc(x.part)} · 목표 ${esc(x.target)}`, body: `
        <div class="check"><div class="v">${fmtV(x.value, x.fmt)}</div><div>${badge(x.status, STATUS[x.status]?.label)}</div></div>
        <p style="margin:6px 0 0;font-size:13px">${esc(x.detail ?? '')}</p>
        <div class="rule"><b>근거</b> ${esc(x.rule)}<br><b>조치</b> ${esc(x.action)}</div>` })).join('')}
    </div>
    <p class="section-title">규칙 참고 — 전력시장운영규칙 · 비용평가세부운영규정</p>
    <div class="grid g2">
      ${card({ title: '마감 · 일정', body: table([{ k: 'k', label: '항목' }, { k: 'v', label: '내용' }, { k: 'ref', label: '근거' }], R.deadlines) })}
      ${card({ title: '입찰', body: table([{ k: 'k', label: '항목' }, { k: 'v', label: '내용' }, { k: 'ref', label: '근거' }], R.bidding) })}
      ${card({ title: '정산 (별표33)', body: table([{ k: 'k', label: '항목' }, { k: 'v', label: '내용' }, { k: 'ref', label: '근거' }], R.settlement) })}
      ${card({ title: 'RPCF (성과연동형 용량가격계수)', body: table([{ k: 'k', label: '항목' }, { k: 'v', label: '내용' }, { k: 'ref', label: '근거' }], R.rpcf) })}
    </div>
    <p class="muted" style="font-size:12px">점검 기준 중 "내부 목표"는 규칙 조항이 아니라 운영 목표입니다. 규칙 해석이 바뀌면 src/analysis/hub.mjs 의 compliance() 와 rules.mjs 를 함께 고칩니다.</p>`;
}
