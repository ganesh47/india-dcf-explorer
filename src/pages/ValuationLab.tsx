import { useEffect, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import FormulaBox from '../components/FormulaBox'
import ELI5Box from '../components/ELI5Box'
import { useDuckDB } from '../db/useDuckDB'
import type { ValuationEntity } from '../types'

const QUALITY_COLOR: Record<string, string> = {
  premium:    '#1d4ed8',
  solid:      '#16a34a',
  turnaround: '#d97706',
  stressed:   '#dc2626',
}
const QUALITY_LABEL: Record<string, string> = {
  premium:    'Premium franchise',
  solid:      'Solid franchise',
  turnaround: 'Turnaround / recovering',
  stressed:   'Stressed',
}
const TYPE_ICON: Record<string, string> = {
  bank: 'Bank',
  nbfc: 'NBFC',
}

const Placeholder = ({ height = 320 }: { height?: number }) => (
  <div className="flex items-center justify-center text-slate-400 text-sm animate-pulse"
    style={{ height }}>
    Loading data…
  </div>
)

// Generate the fair-value line points: PBV = (RoE - g) / (Ke - g)
function fairValueLine(ke: number, g: number) {
  const points: [number, number][] = []
  for (let roe = g + 1; roe <= 32; roe += 0.5) {
    const denom = ke - g
    if (denom <= 0) continue
    const pb = (roe - g) / denom
    if (pb > 0 && pb < 10) points.push([roe, +pb.toFixed(3)])
  }
  return points
}

export default function ValuationLab() {
  const { query, ready, error: dbError } = useDuckDB()
  const [entities, setEntities] = useState<ValuationEntity[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string>('HDFCBANK.NS')
  const [filterType, setFilterType] = useState<'all' | 'bank' | 'nbfc'>('all')
  const [ke, setKe] = useState<number>(13.0)  // cost of equity slider
  const [g, setG] = useState<number>(8.0)     // growth slider

  useEffect(() => {
    if (!ready) return
    query<ValuationEntity>(
      `SELECT * FROM parquet_scan('bank_valuation.parquet') ORDER BY pb_ratio DESC`,
      ['bank_valuation.parquet'],
    ).then((rows) =>
      setEntities(rows.map((e) => ({
        ...e,
        // Coerce DuckDB BigInt / float columns to JS number
        market_cap_cr: Number(e.market_cap_cr),
        book_value_per_share: Number(e.book_value_per_share),
        cmp: Number(e.cmp),
        pb_ratio: Number(e.pb_ratio),
        roe: Number(e.roe),
        ke: Number(e.ke),
        sustainable_growth: Number(e.sustainable_growth),
        implied_pb: Number(e.implied_pb),
        premium_discount_pct: Number(e.premium_discount_pct),
        excess_return_pct: Number(e.excess_return_pct),
        equity_capital_cr: Number(e.equity_capital_cr),
        nim: Number(e.nim),
        gnpa_ratio: Number(e.gnpa_ratio),
        crar_pct: Number(e.crar_pct),
        roa: Number(e.roa),
        cir: Number(e.cir),
        credit_cost: Number(e.credit_cost),
      })))
    ).catch((e: unknown) => setLoadError(String(e)))
  }, [ready, query])

  const visible = entities.filter((e) =>
    filterType === 'all' || e.entity_type === filterType,
  )
  const sel = entities.find((e) => e.ticker === selected) ?? entities[0]
  const loaded = entities.length > 0
  const error = dbError ?? loadError

  // Recompute implied P/BV using slider values
  const computeImplied = (roe: number, gVal: number, keVal: number): number => {
    const denom = keVal - gVal
    if (denom <= 0) return 0
    const val = (roe - gVal) / denom
    return val > 0 ? +val.toFixed(2) : 0
  }

  // ── Chart 1: P/BV vs RoE Scatter with Fair-Value Line ───────────────────
  // Flat array: [RoE, P/BV, marketCap, name, quality, ticker]
  const scatterPoints = visible.map((e) => [
    Number(e.roe),
    Number(e.pb_ratio),
    Number(e.market_cap_cr),
    e.name,
    e.franchise_quality,
    e.ticker,
  ])
  const selName = sel?.name ?? ''
  const fairLine = fairValueLine(ke, g)

  const pbvScatterOption = {
    backgroundColor: '#fff',
    tooltip: {
      formatter: (p: { seriesName: string; data: [number, number, number, string, string, string] | [number, number] }) => {
        if (p.seriesName === 'Fair value line') return `Fair value (Ke=${ke}%, g=${g}%): P/BV ${Number(p.data[1]).toFixed(2)}x at RoE ${Number(p.data[0]).toFixed(1)}%`
        const d = p.data as [number, number, number, string, string, string]
        const implied = computeImplied(d[0], g, ke)
        const prem = implied > 0 ? ((d[1] / implied - 1) * 100).toFixed(0) : 'N/A'
        const premStr = implied > 0
          ? (d[1] > implied ? `+${prem}% premium` : `${prem}% discount`)
          : 'RoE < g (recovery thesis)'
        return `<strong>${d[3]}</strong><br/>
P/BV: <strong>${d[1].toFixed(2)}x</strong><br/>
RoE: <strong>${d[0].toFixed(1)}%</strong><br/>
Implied P/BV: ${implied > 0 ? implied.toFixed(2) + 'x' : '—'}<br/>
<span style="color:${d[1] > (implied || 0) ? '#16a34a' : '#dc2626'}">${premStr}</span>`
      },
    },
    xAxis: {
      name: 'RoE % →',
      nameLocation: 'middle', nameGap: 32,
      min: 0, max: 32,
      axisLabel: { formatter: '{value}%' },
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    yAxis: {
      name: 'P/BV multiple →',
      nameLocation: 'middle', nameGap: 44,
      min: 0, max: 7,
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    grid: { left: 60, right: 20, top: 30, bottom: 48 },
    series: [
      {
        name: 'Fair value line',
        type: 'line',
        data: fairLine,
        smooth: true,
        lineStyle: { color: '#94a3b8', type: 'dashed', width: 1.5 },
        showSymbol: false,
        tooltip: {},
      },
      {
        name: 'Entities',
        type: 'scatter',
        symbolSize: (d: [number, number, number, string]) => {
          const sz = Math.sqrt(Number(d[2]) / 8000)
          return Math.max(d[3] === selName ? 22 : 14, sz)
        },
        data: scatterPoints,
        label: {
          show: true,
          formatter: (p: { data: [number, number, number, string] }) =>
            p.data[3]
              .replace('Mahindra Bank', '')
              .replace(' Bank', '').replace(' Finance', '')
              .replace('Financial Services', '').replace('IDFC First', 'IDFC First'),
          position: 'right', fontSize: 9, color: '#475569',
        },
        itemStyle: {
          color: (p: { data: [number, number, number, string, string] }) =>
            QUALITY_COLOR[p.data[4]] ?? '#94a3b8',
          opacity: 0.85,
          borderColor: (p: { data: [number, number, number, string] }) =>
            p.data[3] === selName ? '#1e293b' : 'transparent',
          borderWidth: 2,
        },
      },
    ],
  }

  // ── Chart 2: Excess Returns Bar ──────────────────────────────────────────
  // Excess return (RoE − Ke) in %, sorted by magnitude
  const excessSorted = [...visible].sort((a, b) =>
    (Number(b.roe) - ke) - (Number(a.roe) - ke),
  )
  const excessOption = {
    backgroundColor: '#fff',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: { name: string; value: number }[]) => {
        const p = params[0]
        const er = p.value
        const ent = entities.find((e) => e.name === p.name)
        return `<strong>${p.name}</strong><br/>
Excess Return: ${er >= 0 ? '+' : ''}${er.toFixed(1)}%<br/>
(RoE ${ent ? Number(ent.roe).toFixed(1) : '?'}% − Ke ${ke.toFixed(1)}%)<br/>
${er >= 0 ? '<span style="color:#16a34a">Creates value</span>' : '<span style="color:#dc2626">Destroys value</span>'}`
      },
    },
    grid: { left: 140, right: 20, top: 10, bottom: 20 },
    xAxis: {
      type: 'value',
      axisLabel: { formatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%` },
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    yAxis: {
      type: 'category',
      data: excessSorted.map((e) => e.name),
      axisLabel: { fontSize: 10, width: 130, overflow: 'truncate' },
    },
    series: [
      {
        type: 'bar',
        data: excessSorted.map((e) => {
          const er = Number(e.roe) - ke
          return {
            value: +er.toFixed(2),
            itemStyle: { color: er >= 0 ? '#16a34a' : '#dc2626' },
          }
        }),
      },
    ],
  }

  // ── Selected entity derived values ────────────────────────────────────────
  const selImplied = sel ? computeImplied(Number(sel.roe), g, ke) : 0
  const selPremium = selImplied > 0
    ? +((Number(sel?.pb_ratio ?? 0) / selImplied - 1) * 100).toFixed(1)
    : null
  const selExcess = sel ? +(Number(sel.roe) - ke).toFixed(2) : 0
  const selExcessCrore = sel ? +(selExcess / 100 * Number(sel.equity_capital_cr)).toFixed(0) : 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Bank & NBFC Valuation Lab</h1>
        <p className="text-sm text-slate-500 mt-1">
          Why P/BV matters more than P/E for lenders — the Gordon Growth framework, excess returns model,
          and what Indian bank multiples actually imply about the market's expectations.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          <strong>Data load error:</strong> {error}
        </div>
      )}

      <ELI5Box>
        <p>You can't value a bank with standard DCF (free cash flow to firm) because a bank's "debt" (deposits) is its raw material, not just financing. Separating operating cash flows from financing cash flows is impossible. Instead, we use two models. The <strong>Excess Returns Model</strong> says a bank is worth its book value plus the present value of all future profits above the cost of equity. The <strong>P/BV framework</strong> (Gordon Growth derivation) says the fair P/BV = (RoE − g) / (Ke − g). If a bank earns RoE = Ke (just enough to cover the cost of equity), P/BV = 1x. If it earns above Ke — like Bajaj Finance at 22% RoE vs Ke ~13% — the market rewards it with a premium above book.</p>
        <p>The insight: <strong>P/BV is a franchise scorecard.</strong> HDFC Bank at 3x book says the market trusts it to earn 7–8% above its cost of equity indefinitely. IndusInd at 0.85x book says the market is pricing a stressed, recovering entity — the formula gives a negative implied P/BV at current RoE (3.5%), so the 0.85x is a <em>recovery option price</em>, not a fundamental value.</p>
      </ELI5Box>

      <FormulaBox
        formula="Fair P/BV = (RoE − g) / (Ke − g)    |    Value = BV + PV of Excess Returns"
        caption="Where Ke = cost of equity (CAPM: Rf + β × ERP), g = sustainable long-run growth rate. When RoE < g, the formula is undefined — the franchise destroys economic value at current returns."
      />

      {/* Ke / g sliders */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-600 mb-3">Adjust assumptions — watch the fair-value line shift</h2>
        <div className="grid grid-cols-2 gap-6">
          <div>
            <label className="text-xs text-slate-500 flex justify-between mb-1">
              <span>Cost of equity (Ke)</span>
              <span className="font-semibold text-slate-700">{ke.toFixed(1)}%</span>
            </label>
            <input type="range" min={8} max={20} step={0.5} value={ke}
              onChange={(e) => setKe(Number(e.target.value))}
              className="w-full accent-blue-600" />
            <div className="flex justify-between text-xs text-slate-400 mt-0.5">
              <span>8% (risk-free)</span><span>20% (stressed NBFC)</span>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 flex justify-between mb-1">
              <span>Long-run growth (g)</span>
              <span className="font-semibold text-slate-700">{g.toFixed(1)}%</span>
            </label>
            <input type="range" min={3} max={14} step={0.5} value={g}
              onChange={(e) => setG(Number(e.target.value))}
              className="w-full accent-emerald-600" />
            <div className="flex justify-between text-xs text-slate-400 mt-0.5">
              <span>3% (slow)</span><span>14% (high growth)</span>
            </div>
          </div>
        </div>
        {g >= ke && (
          <div className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
            ⚠ g ≥ Ke: Gordon Growth formula undefined (perpetuity diverges). Reduce g or increase Ke.
          </div>
        )}
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'bank', 'nbfc'] as const).map((v) => (
          <button key={v} onClick={() => setFilterType(v)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              filterType === v
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}>
            {v === 'all' ? 'All entities' : TYPE_ICON[v]}
          </button>
        ))}
        <div className="flex items-center gap-3 ml-4 text-xs">
          {Object.entries(QUALITY_LABEL).map(([k, v]) => (
            <span key={k} className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: QUALITY_COLOR[k] }} />
              {v}
            </span>
          ))}
        </div>
      </div>

      {/* Scatter + Detail panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* P/BV vs RoE scatter */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-600 mb-1">P/BV vs RoE — with Gordon fair-value line</h2>
          <p className="text-xs text-slate-400 mb-2">
            Above dashed line = premium to intrinsic value. Below = discount. Bubble size = market cap. Click to select.
          </p>
          {loaded
            ? <ReactECharts option={pbvScatterOption} style={{ height: 380 }}
                onEvents={{
                  click: (p: { seriesName: string; data: [number, number, number, string, string, string] }) => {
                    if (!Array.isArray(p?.data) || p.seriesName !== 'Entities') return
                    const e = entities.find((x) => x.ticker === p.data[5])
                    if (e) setSelected(e.ticker)
                  },
                }} />
            : <Placeholder height={380} />}
        </div>

        {/* Selected entity deep-dive */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          {!sel ? (
            <Placeholder height={380} />
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-700">{sel.name}</h2>
                  <p className="text-xs text-slate-400">{sel.as_of} · {sel.entity_type.toUpperCase()}</p>
                </div>
                <span className="text-xs font-medium px-2 py-0.5 rounded-full border"
                  style={{ background: QUALITY_COLOR[sel.franchise_quality] + '20', color: QUALITY_COLOR[sel.franchise_quality], borderColor: QUALITY_COLOR[sel.franchise_quality] + '60' }}>
                  {QUALITY_LABEL[sel.franchise_quality]}
                </span>
              </div>

              {/* Valuation summary */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  { label: 'Actual P/BV', val: `${Number(sel.pb_ratio).toFixed(2)}x`,
                    color: 'text-slate-800 text-base' },
                  { label: `Implied P/BV (Ke=${ke}%, g=${g}%)`,
                    val: selImplied > 0 ? `${selImplied.toFixed(2)}x` : 'N/A (RoE < g)',
                    color: selImplied > 0 ? 'text-slate-700' : 'text-amber-600' },
                  { label: selPremium !== null ? (selPremium >= 0 ? 'Premium' : 'Discount') : 'Status',
                    val: selPremium !== null ? `${selPremium >= 0 ? '+' : ''}${selPremium}%` : 'Recovery thesis',
                    color: selPremium !== null
                      ? (selPremium >= 0 ? 'text-blue-600 font-semibold' : 'text-red-600 font-semibold')
                      : 'text-amber-600' },
                ].map(({ label, val, color }) => (
                  <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-2">
                    <div className={`font-bold ${color}`}>{val}</div>
                    <div className="text-slate-500 leading-tight mt-0.5">{label}</div>
                  </div>
                ))}
              </div>

              {/* Excess Returns */}
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-slate-500">Excess return per year</span>
                  <span className={`font-bold text-sm ${selExcess >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {selExcess >= 0 ? '+' : ''}{selExcess.toFixed(1)}% = <span className="text-xs">{selExcess >= 0 ? '+' : ''}₹{Math.abs(selExcessCrore).toLocaleString('en-IN')} cr/yr</span>
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  (RoE {Number(sel.roe).toFixed(1)}% − Ke {ke.toFixed(1)}%) × Book equity ₹{Number(sel.equity_capital_cr).toLocaleString('en-IN')} cr
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {selExcess > 0
                    ? `Every year ${sel.name} earns ${selExcess.toFixed(1)}% above your cost of capital — the Excess Returns Model says you should pay above book for this.`
                    : selExcess > -3
                    ? `Near cost of capital — franchise should trade near 1× book unless the market prices future RoE improvement.`
                    : `Below cost of capital at current returns — the market is pricing in recovery to higher normalised RoE.`}
                </div>
              </div>

              {/* Metrics grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { label: 'RoE', val: `${Number(sel.roe).toFixed(1)}%`,
                    color: Number(sel.roe) >= 15 ? 'text-emerald-600' : Number(sel.roe) >= 10 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'NIM', val: `${Number(sel.nim).toFixed(2)}%`,
                    color: Number(sel.nim) >= 4 ? 'text-emerald-600' : Number(sel.nim) >= 3 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'RoA', val: `${Number(sel.roa).toFixed(2)}%`,
                    color: Number(sel.roa) >= 1.5 ? 'text-emerald-600' : Number(sel.roa) >= 0.8 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'GNPA', val: `${Number(sel.gnpa_ratio).toFixed(2)}%`,
                    color: Number(sel.gnpa_ratio) < 2 ? 'text-emerald-600' : Number(sel.gnpa_ratio) < 4 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'CIR', val: `${Number(sel.cir).toFixed(1)}%`,
                    color: Number(sel.cir) < 45 ? 'text-emerald-600' : Number(sel.cir) < 60 ? 'text-amber-600' : 'text-red-600' },
                  { label: 'Credit cost', val: `${Number(sel.credit_cost).toFixed(2)}%`,
                    color: Number(sel.credit_cost) < 1 ? 'text-emerald-600' : Number(sel.credit_cost) < 2.5 ? 'text-amber-600' : 'text-red-600' },
                ].map(({ label, val, color }) => (
                  <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <div className={`font-bold ${color}`}>{val}</div>
                    <div className="text-slate-500">{label}</div>
                  </div>
                ))}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed italic">{sel.note}</p>
            </>
          )}
        </div>
      </div>

      {/* Excess Returns bar chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-600 mb-1">
          Excess Returns — RoE minus Ke ({ke.toFixed(1)}%)
        </h2>
        <p className="text-xs text-slate-400 mb-3">
          Green = value creation (pays above Ke). Red = value destruction at current returns.
          Adjust the Ke slider above to see how the picture changes.
        </p>
        {loaded
          ? <ReactECharts option={excessOption} style={{ height: Math.max(280, excessSorted.length * 40) }} />
          : <Placeholder height={320} />}
      </div>

      {/* Reference table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100">
              {['Entity', 'Type', 'Quality', 'RoE', 'Actual P/BV',
                `Implied P/BV (Ke=${ke.toFixed(0)}%,g=${g.toFixed(0)}%)`,
                'Premium/Disc', 'NIM', 'GNPA', 'CIR', 'Mkt Cap (₹cr)'].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold text-slate-600 border border-slate-200 whitespace-nowrap text-xs">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loaded ? entities.map((e) => {
              const imp = computeImplied(Number(e.roe), g, ke)
              const prem = imp > 0 ? +((Number(e.pb_ratio) / imp - 1) * 100).toFixed(1) : null
              return (
                <tr key={e.ticker} onClick={() => setSelected(e.ticker)}
                  className={`cursor-pointer border-b border-slate-100 hover:bg-blue-50 ${e.ticker === selected ? 'bg-blue-50' : ''}`}>
                  <td className="px-3 py-1.5 border border-slate-200 font-medium whitespace-nowrap">{e.name}</td>
                  <td className="px-3 py-1.5 border border-slate-200">
                    <span className={`px-1.5 py-0.5 rounded text-xs ${e.entity_type === 'bank' ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
                      {e.entity_type}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 border border-slate-200">
                    <span className="px-1.5 py-0.5 rounded text-xs" style={{ background: QUALITY_COLOR[e.franchise_quality] + '20', color: QUALITY_COLOR[e.franchise_quality] }}>
                      {QUALITY_LABEL[e.franchise_quality]}
                    </span>
                  </td>
                  <td className={`px-3 py-1.5 border border-slate-200 font-medium ${Number(e.roe) >= 15 ? 'text-emerald-600' : Number(e.roe) >= 10 ? 'text-amber-600' : 'text-red-600'}`}>
                    {Number(e.roe).toFixed(1)}%
                  </td>
                  <td className="px-3 py-1.5 border border-slate-200 font-medium">{Number(e.pb_ratio).toFixed(2)}x</td>
                  <td className="px-3 py-1.5 border border-slate-200 text-slate-600">
                    {imp > 0 ? `${imp.toFixed(2)}x` : '—'}
                  </td>
                  <td className={`px-3 py-1.5 border border-slate-200 font-medium ${prem === null ? 'text-amber-600' : prem >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
                    {prem !== null ? `${prem >= 0 ? '+' : ''}${prem}%` : 'Recovery'}
                  </td>
                  <td className="px-3 py-1.5 border border-slate-200">{Number(e.nim).toFixed(2)}%</td>
                  <td className={`px-3 py-1.5 border border-slate-200 ${Number(e.gnpa_ratio) < 2 ? 'text-emerald-600' : Number(e.gnpa_ratio) < 4 ? 'text-amber-600' : 'text-red-600'}`}>
                    {Number(e.gnpa_ratio).toFixed(2)}%
                  </td>
                  <td className="px-3 py-1.5 border border-slate-200">{Number(e.cir).toFixed(0)}%</td>
                  <td className="px-3 py-1.5 border border-slate-200 text-slate-600">
                    ₹{Number(e.market_cap_cr).toLocaleString('en-IN')}
                  </td>
                </tr>
              )
            }) : (
              <tr><td colSpan={11} className="px-3 py-6 text-center text-slate-400 text-sm animate-pulse">Loading…</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg bg-blue-50 border border-blue-200 px-5 py-4 text-sm text-blue-900">
        <strong>The DCF connection:</strong> The three numbers that matter in any bank DCF proxy are NIM, CIR, and credit cost — they determine RoA. Multiply RoA by leverage (Assets/Equity) to get RoE. RoE vs Ke is the excess return. The P/BV premium you pay encodes your belief about how long the franchise can sustain that excess return. A bank at 3x book earning 15% RoE with Ke at 13% implicitly promises 15–20 years of above-cost performance. Verify that the NIM, CIR, and credit cost trajectory support it.{' '}
        <a href="https://ganesh47.github.io/blog/bank-nbfc-valuation-pbv-excess-returns/"
          target="_blank" rel="noopener noreferrer" className="underline">
          Full explainer: What Is a Bank Worth? →
        </a>
      </div>
    </div>
  )
}
