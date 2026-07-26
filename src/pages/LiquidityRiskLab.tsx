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
  { date: 'Jun 2018', event: 'ITNL misses Rs 450 cr ICD + CP to SIDBI — first default', severity: 'warning' },
  { date: 'Aug 27', event: 'IFIN makes partial payment: Rs 50 cr of Rs 350 cr due to SIDBI', severity: 'warning' },
  { date: 'Sep 10', event: 'IL&FS parent defaults on Rs 1,000 cr SIDBI loan — market shock trigger', severity: 'crisis' },
  { date: 'Sep 17', event: 'ICRA, CARE & India Ratings simultaneously cut IL&FS AAA → D, skipping all seven intermediate grades', severity: 'crisis' },
  { date: 'Sep 21', event: 'DSP MF sells DHFL CPs at 11% yield; DHFL falls 60% intraday. Rs 14 trillion market cap lost in September', severity: 'crisis' },
  { date: 'Oct 1', event: 'NCLT approves board supersession; Uday Kotak appointed non-executive chairman', severity: 'intervention' },
  { date: 'Nov 2018', event: 'Cumulative defaults: Rs 4,640 crore. CP spreads: 100 bps → 400+ bps. MF fixed-income outflows: Rs 2.4 trillion', severity: 'crisis' },
  { date: 'Apr 2019', event: 'Hari Sankaran (vice-chairman) arrested by SFIO. Rating agencies fined Rs 1 cr each by SEBI', severity: 'intervention' },
  { date: 'Sep 2022', event: '93% of Rs 61,000 cr resolution target achieved; ~50% of original Rs 91,000 cr debt recovered', severity: 'resolution' },
]

const SEVERITY_STYLE: Record<string, string> = {
  warning: 'border-l-amber-400 bg-amber-50',
  crisis: 'border-l-red-500 bg-red-50',
  intervention: 'border-l-blue-400 bg-blue-50',
  resolution: 'border-l-emerald-500 bg-emerald-50',
}

const Placeholder = ({ height = 280 }: { height?: number }) => (
  <div className="flex items-center justify-center text-slate-400 text-sm animate-pulse"
    style={{ height }}>
    Loading data…
  </div>
)

export default function LiquidityRiskLab() {
  const { query, ready, error: dbError } = useDuckDB()
  const [entities, setEntities] = useState<LiquidityEntity[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string>('ILFS_2018')
  const [filterStatus, setFilterStatus] = useState<string>('all')

  useEffect(() => {
    if (!ready) return
    query<LiquidityEntity>(
      `SELECT * FROM parquet_scan('liquidity_risk.parquet') ORDER BY liquidity_risk_score DESC`,
      ['liquidity_risk.parquet'],
    ).then(setEntities).catch((e: unknown) => setLoadError(String(e)))
  }, [ready, query])

  const visible = entities.filter((e) =>
    filterStatus === 'all' || e.status === filterStatus,
  )
  const sel = entities.find((e) => e.ticker === selected) ?? entities[0]

  const loaded = entities.length > 0

  // sorted by wholesale dependency: CP% weighted 2x + NCD% − retail% × 1.5
  const sortedForFunding = [...visible].sort(
    (a, b) =>
      (b.funding_cp_pct * 2 + b.funding_ncd_pct - b.funding_retail_pct * 1.5) -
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
  // Split into two series: selected (highlighted) vs rest
  const unselectedData = visible
    .filter((e) => e.ticker !== selected)
    .map((e) => ({
      value: [e.funding_cp_pct, e.alm_gap_pct, e.total_assets_cr, e.name, e.status, e.liquidity_risk_score] as [number, number, number, string, string, number],
      itemStyle: { color: STATUS_COLOR[e.status] ?? '#94a3b8', opacity: 0.8 },
    }))
  const selectedData = visible
    .filter((e) => e.ticker === selected)
    .map((e) => ({
      value: [e.funding_cp_pct, e.alm_gap_pct, e.total_assets_cr, e.name, e.status, e.liquidity_risk_score] as [number, number, number, string, string, number],
      itemStyle: { color: STATUS_COLOR[e.status] ?? '#94a3b8', opacity: 1, borderColor: '#1e293b', borderWidth: 2 },
    }))

  const riskQuadrantOption = {
    backgroundColor: '#fff',
    tooltip: {
      formatter: (p: { data: { value: [number, number, number, string, string, number] } }) => {
        const [cp, almGap, , name, status, score] = p.data.value
        return `<strong>${name}</strong><br/>CP%: ${cp.toFixed(1)}%<br/>ALM Gap: ${almGap >= 0 ? '+' : ''}${almGap.toFixed(0)}pp<br/>Risk score: ${score}/10<br/>Status: ${STATUS_LABEL[status] ?? status}`
      },
    },
    xAxis: {
      name: 'CP % of borrowings →',
      nameLocation: 'middle', nameGap: 32,
      min: -2, max: 42,
      axisLabel: { formatter: '{value}%' },
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    yAxis: {
      name: 'ALM Gap % (+ = liability-heavy)',
      nameLocation: 'middle', nameGap: 52,
      min: -60, max: 55,
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
      axisLabel: { formatter: (v: number) => (v >= 0 ? `+${v}` : `${v}`) },
    },
    grid: { left: 64, right: 24, top: 30, bottom: 48 },
    series: [
      {
        type: 'line',
        data: [[0, 0], [42, 0]],
        lineStyle: { color: '#fca5a5', width: 1, type: 'dashed' },
        symbol: 'none', tooltip: { show: false }, silent: true,
      },
      {
        name: 'Entities',
        type: 'scatter',
        symbolSize: (d: [number, number, number]) => Math.max(14, Math.sqrt(d[2] / 1200)),
        data: unselectedData,
        label: {
          show: true,
          formatter: (p: { data: { value: [number, number, number, string] } }) =>
            p.data.value[3]
              .replace('IL&FS (Sep 2018)', 'IL&FS')
              .replace('DHFL (Jun 2019)', 'DHFL')
              .replace(' Bank', '').replace(' Finance', '').replace(' Financial Services', ''),
          position: 'right', fontSize: 9, color: '#475569',
        },
      },
      {
        name: 'Selected',
        type: 'scatter',
        symbolSize: (d: [number, number, number]) => Math.max(16, Math.sqrt(d[2] / 1200)),
        data: selectedData,
        label: {
          show: true,
          formatter: (p: { data: { value: [number, number, number, string] } }) =>
            p.data.value[3]
              .replace('IL&FS (Sep 2018)', 'IL&FS')
              .replace('DHFL (Jun 2019)', 'DHFL')
              .replace(' Bank', '').replace(' Finance', '').replace(' Financial Services', ''),
          position: 'right', fontSize: 9, color: '#1e293b', fontWeight: 'bold',
        },
      },
    ],
  }

  // ── Chart 3: ALM bar for selected entity ─────────────────────────────────
  const almOption = sel ? {
    backgroundColor: '#fff',
    tooltip: { trigger: 'axis' },
    legend: { data: ['Liabilities (<1yr)', 'Assets (<1yr)'], bottom: 0, textStyle: { fontSize: 10 } },
    grid: { left: 32, right: 12, top: 16, bottom: 44 },
    xAxis: { type: 'category', data: ['Short-term\n(<1yr)', 'Medium\n(1–3yr)', 'Long\n(>3yr)'], axisLabel: { fontSize: 9 } },
    yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%', fontSize: 9 } },
    series: [
      {
        name: 'Liabilities (<1yr)',
        type: 'bar',
        data: [sel.alm_st_liab_pct, Math.max(0, 85 - sel.alm_st_liab_pct), 15],
        itemStyle: { color: '#f87171' },
      },
      {
        name: 'Assets (<1yr)',
        type: 'bar',
        data: [sel.alm_st_asset_pct, Math.max(0, 85 - sel.alm_st_asset_pct), 15],
        itemStyle: { color: '#34d399' },
      },
    ],
  } : null

  const error = dbError ?? loadError

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Liquidity Risk Lab</h1>
        <p className="text-sm text-slate-500 mt-1">
          NBFC and bank funding structure, asset-liability mismatch, and liquidity risk — from IL&FS 2018 to IndusInd Bank 2025.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          <strong>Data load error:</strong> {error}
        </div>
      )}

      <ELI5Box>
        <p>A bank borrows short and lends long. But a scheduled commercial bank has the RBI as lender of last resort and CASA deposits as a sticky anchor. An NBFC has neither. It funds itself in the wholesale market — commercial paper (CP) rolled every 90 days, NCDs maturing in 1–3 years — and lends to 15-year home buyers or 30-year infrastructure projects. The gap between liability duration (90 days) and asset duration (20 years) is the asset-liability mismatch. It is invisible as long as rollovers work. On the day the rollover market seizes — September 10, 2018, when IL&FS defaulted on a Rs 1,000 crore SIDBI loan — the gap becomes a cliff.</p>
        <p>The key insight: <strong>liquidity risk is binary, not gradual.</strong> Credit quality deteriorates over quarters. Liquidity can collapse in days. IL&FS was AAA on Monday September 10 and D by Friday September 17 — the same week. The antidote is structural: granular retail deposits (Shriram's 26%), or inherently short assets (Muthoot's 1–12 month gold loans). Funding structure, not credit quality, determines survival.</p>
      </ELI5Box>

      <FormulaBox
        formula="Liquidity Gap = Short-term Liabilities (<1yr) − Short-term Assets (<1yr)"
        caption="A positive gap means more liabilities mature before assets do. Zero CP rollover rate = insolvency, regardless of asset quality."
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
        <h2 className="text-sm font-semibold text-slate-600 mb-1">Funding Mix — sorted by CP dependency (most exposed at top)</h2>
        <p className="text-xs text-slate-400 mb-3">
          Red = CP (volatile, first to freeze). Green = retail deposits (sticky, structural antidote). IL&FS shows the extreme red bar.
        </p>
        {loaded
          ? <ReactECharts option={fundingMixOption} style={{ height: Math.max(280, sortedForFunding.length * 44) }} />
          : <Placeholder height={340} />}
      </div>

      {/* Risk Quadrant + Selected entity deep-dive */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-600 mb-1">Risk Quadrant — CP% vs ALM Gap</h2>
          <p className="text-xs text-slate-400 mb-2">
            Top-right = danger zone. Bubble size = total assets. Click to select.
          </p>
          <div className="flex flex-wrap gap-2 text-xs mb-2">
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: STATUS_COLOR[k] }} />
                {v}
              </span>
            ))}
          </div>
          {loaded
            ? <ReactECharts option={riskQuadrantOption} style={{ height: 340 }}
                onEvents={{
                  click: (p: { data: { value: [number, number, number, string, string] } }) => {
                    if (!p?.data?.value) return
                    const e = entities.find((x) => x.name === p.data.value[3])
                    if (e) setSelected(e.ticker)
                  },
                }} />
            : <Placeholder height={340} />}
        </div>

        {/* Selected entity deep-dive */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          {!sel ? (
            <Placeholder height={340} />
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-700">{sel.name}</h2>
                  <p className="text-xs text-slate-400">{sel.as_of} · {sel.entity_type.toUpperCase()}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${STATUS_BG[sel.status]}`}>
                  {STATUS_LABEL[sel.status]}
                </span>
              </div>

              {/* Risk score bar */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-500">Liquidity risk score</span>
                  <span className={`font-bold text-lg ${
                    sel.liquidity_risk_score >= 7 ? 'text-red-600'
                      : sel.liquidity_risk_score >= 5 ? 'text-amber-600'
                      : 'text-emerald-600'
                  }`}>{sel.liquidity_risk_score} / 10</span>
                </div>
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{
                    width: `${sel.liquidity_risk_score * 10}%`,
                    background: sel.liquidity_risk_score >= 7 ? '#dc2626' : sel.liquidity_risk_score >= 5 ? '#d97706' : '#10b981',
                  }} />
                </div>
              </div>

              {/* Metrics grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { label: 'CP %', val: `${sel.funding_cp_pct.toFixed(1)}%`,
                    color: sel.funding_cp_pct > 20 ? 'text-red-600' : sel.funding_cp_pct > 10 ? 'text-amber-600' : 'text-emerald-600' },
                  { label: 'Retail deposits %', val: `${sel.funding_retail_pct.toFixed(1)}%`,
                    color: sel.funding_retail_pct > 20 ? 'text-emerald-600' : sel.funding_retail_pct > 0 ? 'text-amber-600' : 'text-slate-500' },
                  { label: 'ALM gap', val: `${sel.alm_gap_pct >= 0 ? '+' : ''}${sel.alm_gap_pct.toFixed(0)}pp`,
                    color: sel.alm_gap_pct > 20 ? 'text-red-600' : sel.alm_gap_pct > 5 ? 'text-amber-600' : 'text-emerald-600' },
                  { label: 'GNPA', val: `${sel.gnpa_ratio.toFixed(2)}%`,
                    color: sel.gnpa_ratio < 2 ? 'text-emerald-600' : sel.gnpa_ratio < 4 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'CRAR', val: `${sel.crar_pct.toFixed(1)}%`,
                    color: sel.crar_pct >= 15 ? 'text-emerald-600' : sel.crar_pct >= 10 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'Credit cost', val: `${sel.credit_cost.toFixed(2)}%`,
                    color: sel.credit_cost < 1 ? 'text-emerald-600' : sel.credit_cost < 2.5 ? 'text-amber-600' : 'text-red-600' },
                ].map(({ label, val, color }) => (
                  <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <div className={`font-bold ${color}`}>{val}</div>
                    <div className="text-slate-500">{label}</div>
                  </div>
                ))}
              </div>

              {/* ALM chart */}
              {almOption && (
                <div>
                  <p className="text-xs text-slate-500 mb-1">Short-term ALM: liabilities vs assets</p>
                  <ReactECharts option={almOption} style={{ height: 150 }} />
                </div>
              )}

              {/* RBI action */}
              {sel.rbi_action && sel.rbi_action !== 'None' && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                  <strong>Regulatory action: </strong>{sel.rbi_action}
                </div>
              )}

              <p className="text-xs text-slate-600 leading-relaxed italic">{sel.note}</p>
            </>
          )}
        </div>
      </div>

      {/* Reference table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100">
              {['Entity', 'Type', 'Status', 'CP %', 'Retail %', 'ALM gap', 'GNPA', 'CRAR', 'Cr. cost', 'Risk'].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold text-slate-600 border border-slate-200 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loaded ? entities.map((e) => (
              <tr key={e.ticker} onClick={() => setSelected(e.ticker)}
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
            )) : (
              <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-400 text-sm animate-pulse">Loading…</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* IL&FS Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700 mb-1">IL&FS Crisis Timeline — 2018</h2>
        <p className="text-xs text-slate-400 mb-4">
          From first missed payment to board supersession: how a liquidity crisis escalates in days, not months.
        </p>
        <div className="space-y-2">
          {IL_FS_EVENTS.map(({ date, event, severity }) => (
            <div key={date} className={`border-l-4 pl-3 py-1.5 rounded-r-md text-xs ${SEVERITY_STYLE[severity]}`}>
              <span className="font-semibold text-slate-700">{date} — </span>
              <span className="text-slate-600">{event}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          {(['warning', 'crisis', 'intervention', 'resolution'] as const).map((s) => (
            <span key={s} className={`border-l-4 pl-2 py-0.5 rounded-r ${SEVERITY_STYLE[s]} text-slate-600 capitalize`}>{s}</span>
          ))}
        </div>
      </div>

      <div className="rounded-lg bg-blue-50 border border-blue-200 px-5 py-4 text-sm text-blue-900">
        <strong>The DCF link:</strong> Funding structure enters the discount rate through beta.
        A wholesale CP-funded NBFC has more earnings volatility than a deposit-funded bank —
        its cost of funds is more volatile. IL&FS and DHFL recovered 43–50 paise per rupee in resolution.
        That floor is the left tail of the terminal value distribution for any NBFC with an extreme ALM mismatch.
        The discount rate difference between Muthoot (−50pp ALM gap, safest) and an IL&FS-type entity
        is not 50 bps — it is the difference between a viable business and one that should not exist.{' '}
        <a href="https://ganesh47.github.io/blog/nbfc-liquidity-risk-ilfs-indusind/"
          target="_blank" rel="noopener noreferrer" className="underline">Full case study post →</a>
      </div>
    </div>
  )
}
