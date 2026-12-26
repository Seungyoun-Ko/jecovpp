// ⑤ 정산 · 수익 — 중개 합계 = 동복(단독 U051) + 집합 (사용자 결정 2026-12-07, C05 · S10)
import { barChart, lineChart, legendHtml } from '../charts.mjs';
import { tiles, card, table, badge, num, pct, won, wonC, md, esc, emptyState, signCls } from '../ui.mjs';

const ymL = (ym) => `${ym.slice(0, 4)}.${ym.slice(4)}`;

export function render(root, d) {
  const M = d.monthly;
  const agg = M.agg;
  const daily = d.daily;
  const sum = (k) => daily.reduce((a, x) => a + (x[k] ?? 0), 0);
  const tot = sum('total'); const mgo = sum('mgo'); const imb = sum('imbp');
  const rv = d.review;
  const BR = d.byResource ?? [];
  const split = BR.filter((x) => x.kind !== 'total').map((x) => `${x.label} ${wonC(x.total)}`).join(' · ');
  const BM = M.brokerMonths ?? [];
  root.innerHTML = `
    ${d.rangeCapped ? `<p class="muted" style="font-size:12px;margin:0 0 8px">기간이 길어 최근 31일(${d.rangeCapped.used.slice(4, 6)}.${d.rangeCapped.used.slice(6)}부터)만 계산했습니다 — 더 긴 기간은 [재무·정산] 의 월별 표를 보세요.</p>` : ''}
    ${tiles([
      { label: '중개 정산 합계 (기간, 명세)', value: wonC(tot), unit: '원', delta: `${split ? `${split} · ` : ''}${daily.length}일 · 일평균 ${wonC(daily.length ? tot / daily.length : null)}원`, trend: daily.map((x) => x.total) },
      { label: '정산 단가', value: won(mgo > 0 ? tot / mgo : null), unit: '원/MWh', delta: `순발전 ${num(mgo, 1)} MWh` },
      { label: '임밸런스 비중', value: pct(tot ? -imb / (tot - imb) : null), delta: `${won(imb)}원`, deltaDir: imb < 0 ? 'down' : '' },
      { label: '용량정산금 비중', value: pct(tot ? sum('tpcp') / tot : null), delta: `${wonC(sum('tpcp'))}원 · 발전과 무관하게 붙는 몫` },
      { label: '정산 산식 대조', value: pct(rv?.matchRate), delta: rv ? (rv.byResource?.length > 1 ? rv.byResource.map((x) => `${x.label} ${pct(x.matchRate)} (어긋남 ${x.bad ?? 0}/${x.hours ?? 0}시간)`).join(' · ') : `${rv.hours ?? 0}시간 중 어긋남 ${rv.bad ?? 0}`) : '—' },
    ])}
    ${BR.length ? card({ title: '자원별 정산 — 동복 · 집합 · 중개 합계 (기간, 명세)', sub: '동복 = 단독자원 U051 (동복북촌 4593) · 집합 = 집합자원 (U111) — 원', body: table([
      { k: 'label', label: '자원', fmt: (v, r) => `${esc(v ?? '')}${r.kind !== 'total' ? ` <small class="muted">${esc(r.gen ?? '')}</small>` : ''}` },
      { k: 'days', label: '일수', n: true }, { k: 'mgo', label: '순발전 MWh', n: true, fmt: (v) => num(v, 1) },
      { k: 'mep', label: '에너지', n: true, fmt: won }, { k: 'tpcp', label: '용량', n: true, fmt: won }, { k: 'comp', label: '보전', n: true, fmt: won },
      { k: 'imbp', label: '임밸런스', n: true, fmt: won, cls: signCls }, { k: 'total', label: '정산 합계', n: true, fmt: won, cls: signCls },
      { k: 'unit', label: '원/MWh', n: true, fmt: won },
    ], BR.filter((x) => x.kind !== 'total'), { total: BR.find((x) => x.kind === 'total') }) }) : ''}
    <div class="grid g21">
      ${card({ title: '월별 정산 구성 — 집합자원', sub: '에너지 · 용량 · 보전(MAP+MWP) 위, 임밸런스 아래 (원) · 유효 차수(수정 > 최종 > 초기)', body: '<div id="fi-month" class="chart"></div>' })}
      ${card({ title: '월별 정산 단가', sub: '정산 합계 ÷ 순발전 (원/MWh)', body: '<div id="fi-unit" class="chart"></div>', note: '3월 명세는 거래소 원본 손상으로 임밸런스가 0 으로 나옵니다.' })}
    </div>
    ${card({ title: '일별 정산 (명세 게시분)', sub: '기간 안 — 원', body: daily.length ? '<div id="fi-daily" class="chart"></div>' : emptyState('기간 안에 게시된 정산 명세가 없습니다 (초기정산은 약 D+8).') })}
    <div class="grid g2">
      ${card({ title: '월별 집합자원 실적', sub: '명세 단계: 초기 · 최종 · 수정 시간 수', body: table([
        { k: 'ym', label: '거래월', fmt: ymL }, { k: 'gen_id', label: '자원' }, { k: 'days', label: '일수', n: true },
        { k: 'mgo', label: '순발전 MWh', n: true, fmt: (v) => num(v, 1) }, { k: 'total', label: '정산 합계', n: true, fmt: won },
        { k: 'imbp', label: '임밸런스', n: true, fmt: won, cls: signCls }, { k: 'unit', label: '원/MWh', n: true, fmt: won },
        { k: 'imbQ', label: '임밸런스 15분', n: true }, { k: (r) => `${r.h02 || 0} · ${r.h03 || 0} · ${r.h04 || 0}`, label: '초기·최종·수정' },
      ], agg.slice().reverse()) })}
      ${BM.length ? card({ title: '월별 중개 실적 — 동복 · 집합 · 중개 합계', sub: '정산 합계(원) · 원/MWh — 명세 기준', body: table([
        { k: 'ym', label: '거래월', fmt: ymL },
        { k: (r) => r.solo?.total, label: '동복 정산', n: true, fmt: won }, { k: (r) => r.solo?.unit, label: '동복 원/MWh', n: true, fmt: won },
        { k: (r) => r.agg?.total, label: '집합 정산', n: true, fmt: won }, { k: (r) => r.agg?.unit, label: '집합 원/MWh', n: true, fmt: won },
        { k: (r) => r.total?.total, label: '중개 합계', n: true, fmt: won }, { k: (r) => r.total?.mgo, label: '합계 MWh', n: true, fmt: (v) => num(v, 1) },
        { k: (r) => r.total?.unit, label: '합계 원/MWh', n: true, fmt: won },
      ], BM.slice().reverse()) }) : ''}
      ${card({ title: '회원(보유자원)별 월 발전량', sub: 'MWh — 빨간 0 은 계량은 오는데 발전이 없는 달', body: table([
        { k: 'name', label: '보유자원' }, { k: 'agg', label: '집합자원' },
        ...M.months.slice(-6).map((m) => ({ k: (r) => r.months[m]?.gen, label: `${m.slice(4)}월`, n: true, fmt: (v) => (v == null ? '' : v === 0 ? badge('critical', '0') : num(v, 1)) })),
      ], M.members) })}
    </div>
    <div class="grid g2">
      ${card({ title: '발전사업 vs 중개 — 원/MWh', sub: '발전사업자(0600) 발전원별 월 실적(동복은 중개 단독자원이라 뺌)과 같은 달 집합 · 중개 합계 단가. 발전사업 원/MWh 는 명세가 있는 설비·날의 발전량으로만 나눔', body: M.fleet.length ? table([
        { k: 'ym', label: '거래월', fmt: ymL }, { k: 'group', label: '발전원' }, { k: 'plants', label: '설비', n: true }, { k: 'gen', label: '발전 MWh', n: true, fmt: (v) => num(v, 1) },
        { k: 'util', label: '이용률', n: true, fmt: (v) => pct(v) }, { k: 'rev', label: '정산금', n: true, fmt: won }, { k: (r) => (r.revPlants == null ? null : `${r.revPlants}/${r.plants}`), label: '명세 있는 설비', n: true }, { k: 'unit', label: '원/MWh', n: true, fmt: won },
        { k: (r) => agg.find((a) => a.ym === r.ym)?.unit, label: '집합 원/MWh', n: true, fmt: won },
        { k: (r) => BM.find((a) => a.ym === r.ym)?.total?.unit, label: '중개 합계 원/MWh', n: true, fmt: won },
      ], M.fleet.slice().reverse()) : emptyState('<span class="wait">⏳ 발전사업자 계정 자료 수집 전</span> — 수집이 시작되면 발전사업 설비와 중개(집합 · 합계)의 단가를 나란히 봅니다.') })}
      ${card({ title: '청구서 대사 — 9160(집합) / 0600(동복+발전사업)', sub: '정산 명세 합계 vs 거래소 청구요청서(받을 돈, 부가세 제외)', body: table([
        { k: 'ym', label: '거래월', fmt: ymL }, { k: (r) => `${r.mkpt} ${r.label}`, label: '거래자' }, { k: 'stl', label: '명세 합계', n: true, fmt: won },
        { k: 'noti', label: '청구요청서', n: true, fmt: (v) => (v == null ? '<span class="muted">없음</span>' : won(v)) },
        { k: 'diff', label: '차이', n: true, fmt: (v) => (v == null ? '' : Math.abs(v) > 1000 ? badge('critical', won(v)) : won(v)) },
        { k: 'fee', label: '거래수수료', n: true, fmt: won },
      ], M.recon.filter((x) => x.stl != null || x.noti != null).slice().reverse()), note: '중개사업자(9160) 청구서는 거래소 API 에서 0건 — 발전사업자(0600) 청구서는 수집 작업(gen_invoice)이 받습니다.' })}
    </div>
    ${rv?.months?.length ? card({ title: '수정정산 추적', sub: '최종 대비 수정 명세 (같은 날끼리 비교) · 실효용량(EA)', body: table([
      { k: 'ym', label: '거래월', fmt: ymL }, { k: 'gen', label: '자원' },
      { k: (r) => r.stages?.['03']?.ea ?? r.stages?.['02']?.ea, label: '최종 EA', n: true, fmt: (v) => num(v, 4) },
      { k: (r) => r.stages?.['04']?.ea, label: '수정 EA', n: true, fmt: (v) => num(v, 4) },
      { k: 'eaChange', label: 'EA 변화', n: true, fmt: (v) => pct(v), cls: signCls },
      { k: 'dTpcp', label: '용량정산금 차이', n: true, fmt: won, cls: signCls }, { k: 'dTotal', label: '정산총액 차이', n: true, fmt: won, cls: signCls },
      { k: 'revisedDays', label: '수정 일수', n: true },
    ], rv.months) }) : ''}`;
  const x = agg.map((a) => ymL(a.ym));
  const ms = [
    { name: '에너지', values: agg.map((a) => a.mep), color: 'var(--s1)' },
    { name: '용량', values: agg.map((a) => a.tpcp), color: 'var(--s2)' },
    { name: '보전', values: agg.map((a) => a.comp), color: 'var(--s3)' },
    { name: '임밸런스', values: agg.map((a) => a.imbp), color: 'var(--s8)' },
  ];
  const e1 = root.querySelector('#fi-month');
  e1.insertAdjacentHTML('beforebegin', legendHtml(ms, 'bar'));
  barChart(e1, { x, series: ms, yFmt: (v) => wonC(v), tipFmt: (v) => `${won(v)}원`, height: 250 });
  lineChart(root.querySelector('#fi-unit'), { x, series: [{ name: '원/MWh', values: agg.map((a) => a.unit), color: 'var(--s1)' }], yFmt: (v) => wonC(v), tipFmt: (v) => `${won(v)} 원/MWh`, height: 250 });
  if (daily.length) {
    const ds = [
      { name: '에너지', values: daily.map((a) => a.mep), color: 'var(--s1)' },
      { name: '용량', values: daily.map((a) => a.tpcp), color: 'var(--s2)' },
      { name: '보전', values: daily.map((a) => a.comp), color: 'var(--s3)' },
      { name: '임밸런스', values: daily.map((a) => a.imbp), color: 'var(--s8)' },
    ];
    const e2 = root.querySelector('#fi-daily');
    e2.insertAdjacentHTML('beforebegin', legendHtml(ds, 'bar'));
    barChart(e2, { x: daily.map((a) => md(a.d)), series: ds, yFmt: (v) => wonC(v), tipFmt: (v) => `${won(v)}원`, height: 230 });
  }
}
