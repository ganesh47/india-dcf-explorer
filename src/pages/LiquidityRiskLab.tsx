import { useEffect, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import FormulaBox from '../components/FormulaBox'
import ELI5Box from '../components/ELI5Box'
import { useDuckDB } from '../db/useDuckDB'
import type { LiquidityEntity } from '../types'

const STATUS_COLOR: Record<string, string> = {
  historical_crisis: '#dc2626',
  at_risk: '#ea580c',
  recovering: '#d97706',
  improving: '#65a30d',
  stable: '#10b981',
}
const STATUS_LABEL: Record<string, string> = {
  historical_crisis: 'Historical crisis',
  at_risk: 'At risk',
  recovering: 'Recovering',
  improving: 'Improving',
  stable: 'Stable',
}
const STATUS_BG: Record<string, string> = {
  historical_crisis: 'bg-red-100 text-red-800 border-red-200',
  at_risk: 'bg-orange-100 text-orange-800 border-orange-200',
  recovering: 'bg-amber-100 text-amber-800 border-amber-200',
  improving: 'bg-lime-100 text-lime-800 border-lime-200',
  stable: 'bg-emerald-100 text-emerald-800 border-emerald-200',
}

const IL_FS_EVENTS = [
  { date: 'Jun 2018', event: 'IL&FS Transport Networks (ITNL) misses Rs 450 cr ICD + CP to SIDBI — first default', severity: 'warning' },
  { date: 'Aug 27', event: 'IFIN (IL&FS Financial Services) makes only partial payment (Rs 50 cr of Rs 350 cr due) to SIDBI', severity: 'warning' },
  { date: 'Sep 10', event: 'IL&FS parent defaults on Rs 1,000 cr SIDBI short-term loan — first large-institution default; market shock trigger', severity: 'crisis' },
  { date: 'Sep 17', event: 'ICRA, CARE & India Ratings simultaneously cut IL&FS from AAA → D, skipping all seven intermediate grades in one step', severity: 'crisis' },
  { date: 'Sep 21', event: 'DSP MF sells DHFL CPs at 11% yield; DHFL falls 42% on close / 60% intraday. Rs 14 trillion market cap wiped in September', severity: 'crisis' },
  { date: 'Oct 1', event: 'NCLT Mumbai approves government petition; board superseded. Uday Kotak appointed non-executive chairman', severity: 'intervention' },
  { date: 'Nov 2018', event: 'Cumulative defaults: Rs 4,640 crore. NBFC CP spreads: 50–100 bps → 400+ bps. MF fixed-income outflows: Rs 2.4 trillion (September alone)', severity: 'crisis' },
  { date: 'Apr 2019', event: 'Hari Sankaran (former vice-chairman) arrested by SFIO. Each rating agency fined Rs 1 crore by SEBI', severity: 'intervention' },
  { date: 'Sep 2022', event: '93% of Rs 61,000 crore resolution target achieved. ~50% of original Rs 91,000+ crore debt ultimately recovered', severity: 'resolution' },
]

const SEVERITY_STYLE: Record<string, string> = {
  warning: 'border-l-amber-400 bg-amber-50',
  crisis: 'border-l-red-500 bg-red-50',
  intervention: 'border-l-blue-400 bg-blue-50',
  resolution: 'border-l-emerald-500 bg-emerald-50',
}

export default function LiquidityRiskLab() {
  const { query, ready } = useDuckDB()
  const [entities, setEntities] = useState<LiquidityEntity[]>([])
  const [selected, setSelected] = useState<string>('ILFS_2018')
  const [filterStatus, setFilterStatus] = useState<string>('all')

  useEffect(() => {
    if (!ready) return
    query<LiquidityEntity>(
      `SELECT * FROM parquet_scan('liquidity_risk.parquet') ORDER BY liquidity_risk_score DESC`,
      ['liquidity_risk.parquet'],
    ).then(setEntities).catch(() => {})
  }, [ready, query])

  const visible = entities.filter((e) =>
    filterStatus === 'all' || e.status === filterStatus,
  )
  const sel = entities.find((e) => e.ticker === selected) ?? entities[0]

  // sorted by wholesale dependency: CP% weighted 2x + NCD% weighted 1x − retail% weighted 1.5x
  const sortedForFunding = [...visible].sort(
    (a, b) =>
      b.funding_cp_pct * 2 + b.funding_ncd_pct - b.funding_retail_pct * 1.5 -
      (a.funding_cp_pct * 2 + a.funding_ncd_pct - a.funding_retail_pct * 1.5),
  )

  // ── Chart 1: Funding Mix Horizontal Stacked Bars ──────────────────────────
  const fundingMixOption = {
    backgroundColor: '#fff',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: { seriesName: string; value: number; name: string }[]) => {
        const e = entities.find((x) => x.name === params[0]?.name)
        if (!e) return ''
        return `<strong>${e.name}</strong><br/>
CP: <strong style="color:#dc2626">${e.funding_cp_pct.toFixed(1)}%</strong><br/>
NCD: ${e.funding_ncd_pct.toFixed(1)}%<br/>
Bank/TL: ${e.funding_bank_pct.toFixed(1)}%<br/>
Retail deposits: ${e.funding_retail_pct.toFixed(1)}%<br/>
ECB: ${e.funding_ecb_pct.toFixed(1)}%<br/>
Securitisation: ${e.funding_securitisation_pct.toFixed(1)}%`
      },
    },
    legend: {
      data: ['CP (rollover risk)', 'NCD', 'Bank / Term Loans', 'Retail deposits', 'ECB', 'Securitisation'],
      bottom: 0, textStyle: { fontSize: 10 },
    },
    grid: { left: 140, right: 20, top: 10, bottom: 60 },
    xAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
    yAxis: {
      type: 'category',
      data: sortedForFunding.map((e) => e.name),
      axisLabel: { fontSize: 10, width: 130, overflow: 'truncate' },
    },
    series: [
      {
        name: 'CP (rollover risk)',
        type: 'bar', stack: 'mix',
        data: sortedForFunding.map((e) => e.funding_cp_pct),
        itemStyle: { color: '#dc2626' },
      },
      {
        name: 'NCD',
        type: 'bar', stack: 'mix',
        data: sortedForFunding.map((e) => e.funding_ncd_pct),
        itemStyle: { color: '#7c3aed' },
      },
      {
        name: 'Bank / Term Loans',
        type: 'bar', stack: 'mix',
        data: sortedForFunding.map((e) => e.funding_bank_pct),
        itemStyle: { color: '#2563eb' },
      },
      {
        name: 'Retail deposits',
        type: 'bar', stack: 'mix',
        data: sortedForFunding.map((e) => e.funding_retail_pct),
        itemStyle: { color: '#10b981' },
      },
      {
        name: 'ECB',
        type: 'bar', stack: 'mix',
        data: sortedForFunding.map((e) => e.funding_ecb_pct),
        itemStyle: { color: '#f59e0b' },
      },
      {
        name: 'Securitisation',
        type: 'bar', stack: 'mix',
        data: sortedForFunding.map((e) => e.funding_securitisation_pct),
        itemStyle: { color: '#94a3b8' },
      },
    ],
  }

  // ── Chart 2: Risk Quadrant Scatter ───────────────────────────────────────
  // X: CP% (rollover risk) | Y: ALM gap (positive = mismatch)
  // Bubble size: sqrt(total_assets_cr) / 25
  const riskQuadrantOption = {
    backgroundColor: '#fff',
    tooltip: {
      formatter: (p: { data: [number, number, number, string, string, number] }) => {
        const [cp, almGap, , name, status, score] = p.data
        return `<strong>${name}</strong><br/>
CP%: ${cp.toFixed(1)}%<br/>
ALM Gap: ${almGap >= 0 ? '+' : ''}${almGap.toFixed(0)}pp<br/>
Risk score: ${score}/10<br/>
Status: ${STATUS_LABEL[status] ?? status}`
      },
    },
    xAxis: {
      name: '← safer       CP % of borrowings (rollover risk)       more exposed →',
      nameLocation: 'middle', nameGap: 36,
      min: -2, max: 42,
      axisLabel: { formatter: '{value}%' },
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    yAxis: {
      name: 'ALM Gap % (positive = liability-heavy on short end)',
      nameLocation: 'middle', nameGap: 52,
      min: -60, max: 55,
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
      axisLabel: { formatter: (v: number) => (v >= 0 ? `+${v}` : `${v}`) },
    },
    grid: { left: 64, right: 24, top: 30, bottom: 56 },
    series: [
      // danger zone shading: top-right quadrant
      {
        type: 'line',
        data: [[0, 0], [42, 0]],
        lineStyle: { color: '#fca5a5', width: 1, type: 'dashed' },
        symbol: 'none', tooltip: { show: false },
      },
      {
        type: 'scatter',
        symbolSize: (d: [number, number, number]) => Math.max(12, Math.sqrt(d[2] / 1200)),
        data: visible.map((e) => [
          e.funding_cp_pct,
          e.alm_gap_pct,
          e.total_assets_cr,
          e.name,
          e.status,
          e.liquidity_risk_score,
        ]),
        label: {
          show: true,
          formatter: (p: { data: [number, number, number, string] }) =>
            p.data[3]
              .replace('IL&FS (Sep 2018)', 'IL&FS')
              .replace('DHFL (Jun 2019)', 'DHFL')
              .replace(' Bank', '')
              .replace(' Finance', '')
              .replace(' Financial Services', ''),
          position: 'right',
          fontSize: 9,
          color: '#374151',
        },
        itemStyle: {
          color: (p: { data: [number, number, number, string, string] }) =>
            STATUS_COLOR[p.data[4]] ?? '#94a3b8',
          opacity: 0.85,
          borderColor: (p: { data: [number, number, number, string, string] }) =>
            p.data[3] === sel?.name ? '#1e293b' : 'transparent',
          borderWidth: 2,
        },
      },
    ],
    graphic: [
      {
        type: 'text',
        left: '68%', top: '8%',
        style: { text: '⚠ Danger zone\n(high CP + ALM mismatch)', fill: '#991b1b', fontSize: 10 },
      },
      {
        type: 'text',
        left: '5%', top: '80%',
        style: { text: '✓ Safer zone', fill: '#065f46', fontSize: 10 },
      },
    ],
  }

  // ── Chart 3: ALM Comparison Bar (selected entity) ─────────────────────────
  const almOption = sel
    ? {
        backgroundColor: '#fff',
        tooltip: { trigger: 'axis' },
        legend: {
          data: ['Short-term liabilities (<1yr)', 'Short-term assets (<1yr)'],
          bottom: 0, textStyle: { fontSize: 10 },
        },
        grid: { left: 40, right: 20, top: 20, bottom: 50 },
        xAxis: { type: 'category', data: ['Short term (<1yr)', 'Medium (1–3yr)', 'Long (>3yr)'] },
        yAxis: { type: 'value', name: '% of total', axisLabel: { formatter: '{value}%' }, max: 100 },
        series: [
          {
            name: 'Short-term liabilities (<1yr)',
            type: 'bar',
            data: [sel.alm_st_liab_pct, 100 - sel.alm_st_liab_pct - 10, 10],
            itemStyle: { color: '#f87171' },
          },
          {
            name: 'Short-term assets (<1yr)',
            type: 'bar',
            data: [sel.alm_st_asset_pct, 100 - sel.alm_st_asset_pct - 10, 10],
            itemStyle: { color: '#34d399' },
          },
        ],
      }
    : null

  if (!sel) return <div className="flex items-center justify-center h-64 text-slate-400">Loading…</div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Liquidity Risk Lab</h1>
        <p className="text-sm text-slate-500 mt-1">
          NBFC and bank funding structure, asset-liability mismatch, and liquidity risk — from IL&FS 2018 to IndusInd Bank 2025.
        </p>
      </div>

      <ELI5Box>
        <p>A bank borrows short and lends long. But a scheduled commercial bank has the RBI as lender of last resort and CASA deposits as a sticky anchor. An NBFC has neither. It funds itself entirely in the wholesale market — commercial paper (CP) rolled every 90 days, non-convertible debentures (NCDs) maturing in 1–3 years — and lends to 15-year home buyers or 30-year infrastructure projects. The gap between the liability duration (90 days) and the asset duration (20 years) is the asset-liability mismatch. It is invisible as long as rollovers work. On the day the rollover market seizes — September 10, 2018, when IL&FS defaulted on a Rs 1,000 crore SIDBI loan — the gap becomes a cliff.</p>
        <p>The key insight: <strong>liquidity risk is binary, not gradual.</strong> Credit quality deteriorates over quarters; NPA ratios give warning. Liquidity can collapse in days. IL&FS was AAA on Monday, September 10 and D by Friday, September 17 — the same week. The CP market moved from 95%+ rollover rates to under 10% overnight. The antidote is not better credit quality: it is structural — granular retail deposits (Shriram's 26%), short-tenure collateral (Muthoot's 1–12 month gold loans), or a diversified borrowing base that does not depend on a single market segment staying open.</p>
      </ELI5Box>

      <FormulaBox
        formula="Liquidity Gap = Short-term Liabilities (<1yr) − Short-term Assets (<1yr)"
        caption="A positive gap means more liabilities mature before assets do — the NBFC must roll them over. Zero CP rollover rate = insolvency, regardless of asset quality."
      />

      {/* Filter buttons */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'historical_crisis', 'recovering', 'improving', 'stable'] as const).map((v) => (
          <button key={v} onClick={() => setFilterStatus(v)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              filterStatus === v
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}>
            {v === 'all' ? 'All entities' : STATUS_LABEL[v]}
          </button>
        ))}
      </div>

      {/* Funding Mix Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-600 mb-1">Funding Mix — sorted by wholesale CP dependency (most exposed at top)</h2>
        <p className="text-xs text-slate-400 mb-3">
          Red bars (CP) are the most volatile funding source — the first to freeze in a crisis. Green (retail deposits) is the structural antidote.
        </p>
        {visible.length > 0
          ? <ReactECharts option={fundingMixOption} style={{ height: Math.max(280, visible.length * 44) }} />
          : <div className="h-48 flex items-center justify-center text-slate-400 text-sm">Loading…</div>}
      </div>

      {/* Risk Quadrant + Selected entity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-600 mb-1">
            Risk Quadrant — CP% vs ALM Gap
          </h2>
          <p className="text-xs text-slate-400 mb-2">
            Top-right = danger zone (high CP rollover + large liability-heavy mismatch). Click to select entity.
            Bubble size = total assets.
          </p>
          <div className="flex flex-wrap gap-2 text-xs mb-2">
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: STATUS_COLOR[k] }} />
                {v}
              </span>
            ))}
          </div>
          {visible.length > 0
            ? <ReactECharts option={riskQuadrantOption} style={{ height: 340 }}
                onEvents={{
                  click: (p: { data: [number, number, number, string, string] }) => {
                    const e = entities.find((x) => x.name === p.data[3])
                    if (e) setSelected(e.ticker)
                  },
                }} />
            : <div className="h-48 flex items-center justify-center text-slate-400 text-sm">Loading…</div>}
        </div>

        {/* Selected entity deep-dive */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-700">{sel.name}</h2>
              <p className="text-xs text-slate-400">{sel.as_of} · {sel.entity_type.toUpperCase()}</p>
            </div>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${STATUS_BG[sel.status]}`}>
              {STATUS_LABEL[sel.status]}
            </span>
          </div>

          {/* Risk score gauge */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-500">Liquidity risk score</span>
              <span className={`font-bold text-lg ${
                sel.liquidity_risk_score >= 7 ? 'text-red-600'
                  : sel.liquidity_risk_score >= 5 ? 'text-amber-600'
                  : sel.liquidity_risk_score >= 3 ? 'text-yellow-600'
                  : 'text-emerald-600'
              }`}>{sel.liquidity_risk_score} / 10</span>
            </div>
            <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${sel.liquidity_risk_score * 10}%`,
                  background: sel.liquidity_risk_score >= 7 ? '#dc2626'
                    : sel.liquidity_risk_score >= 5 ? '#d97706'
                    : sel.liquidity_risk_score >= 3 ? '#84cc16'
                    : '#10b981',
                }}
              />
            </div>
          </div>

          {/* Key metrics grid */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              { label: 'CP % of borrowings', val: `${sel.funding_cp_pct.toFixed(1)}%`,
                color: sel.funding_cp_pct > 20 ? 'text-red-600' : sel.funding_cp_pct > 10 ? 'text-amber-600' : 'text-emerald-600' },
              { label: 'Retail deposits %', val: `${sel.funding_retail_pct.toFixed(1)}%`,
                color: sel.funding_retail_pct > 20 ? 'text-emerald-600' : sel.funding_retail_pct > 5 ? 'text-amber-600' : 'text-slate-600' },
              { label: 'ALM gap', val: `${sel.alm_gap_pct >= 0 ? '+' : ''}${sel.alm_gap_pct.toFixed(0)}pp`,
                color: sel.alm_gap_pct > 20 ? 'text-red-600' : sel.alm_gap_pct > 5 ? 'text-amber-600' : 'text-emerald-600' },
              { label: 'GNPA', val: `${sel.gnpa_ratio.toFixed(2)}%`,
                color: sel.gnpa_ratio < 2 ? 'text-emerald-600' : sel.gnpa_ratio < 4 ? 'text-amber-600' : 'text-red-600' },
              { label: 'CRAR', val: `${sel.crar_pct.toFixed(1)}%`,
                color: sel.crar_pct >= 15 ? 'text-emerald-600' : sel.crar_pct >= 10 ? 'text-amber-600' : 'text-red-600' },
              { label: 'Credit cost', val: `${sel.credit_cost.toFixed(2)}%`,
                color: sel.credit_cost < 1 ? 'text-emerald-600' : sel.credit_cost < 2.5 ? 'text-amber-600' : 'text-red-600' },
              { label: 'Total assets', val: `₹${(sel.total_assets_cr / 1000).toFixed(0)}K cr`,
                color: 'text-slate-700' },
              { label: 'Risk score', val: `${sel.liquidity_risk_score}/10`,
                color: sel.liquidity_risk_score >= 7 ? 'text-red-600' : sel.liquidity_risk_score >= 4 ? 'text-amber-600' : 'text-emerald-600' },
            ].map(({ label, val, color }) => (
              <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <div className={`font-bold ${color}`}>{val}</div>
                <div className="text-slate-500">{label}</div>
              </div>
            ))}
          </div>

          {/* ALM bar */}
          {almOption && (
            <div>
              <p className="text-xs text-slate-500 mb-1">Short-term ALM comparison</p>
              <ReactECharts option={almOption} style={{ height: 160 }} />
            </div>
          )}

          {/* RBI action */}
          {sel.rbi_action && sel.rbi_action !== 'None' && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
              <strong>Regulatory action: </strong>{sel.rbi_action}
            </div>
          )}

          {/* Note */}
          <p className="text-xs text-slate-600 leading-relaxed italic">{sel.note}</p>
        </div>
      </div>

      {/* Reference table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100">
              {['Entity', 'Type', 'Status', 'CP %', 'Retail dep %', 'ALM gap', 'GNPA', 'CRAR', 'Credit cost', 'Risk score'].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold text-slate-600 border border-slate-200 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entities.map((e) => (
              <tr key={e.ticker}
                onClick={() => setSelected(e.ticker)}
                className={`cursor-pointer border-b border-slate-100 hover:bg-blue-50 ${e.ticker === selected ? 'bg-blue-50' : ''}`}>
                <td className="px-3 py-1.5 border border-slate-200 font-medium whitespace-nowrap">{e.name}</td>
                <td className="px-3 py-1.5 border border-slate-200">
                  <span className={`px-1.5 py-0.5 rounded text-xs ${e.entity_type === 'bank' ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
                    {e.entity_type}
                  </span>
                </td>
                <td className="px-3 py-1.5 border border-slate-200">
                  <span className={`px-1.5 py-0.5 rounded text-xs border ${STATUS_BG[e.status]}`}>
                    {STATUS_LABEL[e.status]}
                  </span>
                </td>
                <td className={`px-3 py-1.5 border border-slate-200 font-medium ${e.funding_cp_pct > 20 ? 'text-red-600' : e.funding_cp_pct > 10 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {e.funding_cp_pct.toFixed(1)}%
                </td>
                <td className={`px-3 py-1.5 border border-slate-200 ${e.funding_retail_pct > 20 ? 'text-emerald-600' : e.funding_retail_pct > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                  {e.funding_retail_pct.toFixed(1)}%
                </td>
                <td className={`px-3 py-1.5 border border-slate-200 font-medium ${e.alm_gap_pct > 20 ? 'text-red-600' : e.alm_gap_pct > 5 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {e.alm_gap_pct >= 0 ? '+' : ''}{e.alm_gap_pct.toFixed(0)}pp
                </td>
                <td className={`px-3 py-1.5 border border-slate-200 ${e.gnpa_ratio < 2 ? 'text-emerald-600' : e.gnpa_ratio < 4 ? 'text-amber-600' : 'text-red-600'}`}>
                  {e.gnpa_ratio.toFixed(2)}%
                </td>
                <td className="px-3 py-1.5 border border-slate-200">{e.crar_pct.toFixed(1)}%</td>
                <td className={`px-3 py-1.5 border border-slate-200 ${e.credit_cost < 1 ? 'text-emerald-600' : e.credit_cost < 2.5 ? 'text-amber-600' : 'text-red-600'}`}>
                  {e.credit_cost.toFixed(2)}%
                </td>
                <td className={`px-3 py-1.5 border border-slate-200 font-bold ${e.liquidity_risk_score >= 7 ? 'text-red-600' : e.liquidity_risk_score >= 4 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {e.liquidity_risk_score}/10
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* IL&FS Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700 mb-1">IL&FS Crisis Timeline — September 2018</h2>
        <p className="text-xs text-slate-400 mb-4">
          From first missed payment to board supersession: how a liquidity crisis escalates in days, not months.
        </p>
        <div className="space-y-2">
          {IL_FS_EVENTS.map(({ date, event, severity }) => (
            <div key={date} className={`border-l-4 pl-3 py-1.5 rounded-r-md text-xs ${SEVERITY_STYLE[severity]}`}>
              <div className="font-semibold text-slate-700 mb-0.5">{date}</div>
              <div className="text-slate-600 leading-relaxed">{event}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-3 text-xs">
          {[
            ['border-l-amber-400 bg-amber-50', 'Warning signs'],
            ['border-l-red-500 bg-red-50', 'Crisis events'],
            ['border-l-blue-400 bg-blue-50', 'Regulatory intervention'],
            ['border-l-emerald-500 bg-emerald-50', 'Resolution'],
          ].map(([cls, label]) => (
            <span key={label} className={`border-l-4 pl-2 py-0.5 rounded-r ${cls} text-slate-600`}>{label}</span>
          ))}
        </div>
      </div>

      {/* DCF link */}
      <div className="rounded-lg bg-blue-50 border border-blue-200 px-5 py-4 text-sm text-blue-900">
        <strong>The DCF link:</strong> Liquidity risk affects the discount rate (Ke/WACC) through two channels.
        First, funding structure uncertainty raises beta — a wholesale-funded NBFC with high CP dependency
        faces larger earnings volatility in stress scenarios than a deposit-funded bank.
        Second, liquidity crises destroy terminal value by forcing fire-sale asset disposals at steep discounts.
        IL&FS recovered ~50 paise per rupee; DHFL recovered 43 paise. The discount rate difference
        between a Muthoot (low liquidity risk) and a hypothetical IL&FS-type NBFC (high risk)
        is not 50 bps — it is the difference between a viable entity and one that should not exist.{' '}
        <a href="https://ganesh47.github.io/blog/operating-ratio-and-dcf-lending-efficiency-vs-realization/"
          target="_blank" rel="noopener noreferrer" className="underline">Part 3: Operating ratio and credit cost →</a>
        {' '}<a href="https://ganesh47.github.io/blog/nbfc-liquidity-risk-ilfs-indusind/"
          target="_blank" rel="noopener noreferrer" className="underline">Full case study post →</a>
      </div>
    </div>
  )
}
