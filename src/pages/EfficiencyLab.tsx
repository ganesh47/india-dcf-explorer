import { useEffect, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import FormulaBox from '../components/FormulaBox'
import ELI5Box from '../components/ELI5Box'
import { useDuckDB } from '../db/useDuckDB'
import type { BankingEntity } from '../types'

// RoA decomposition:  RoA ≈ NIM  −  OpEx/Assets  −  Credit Cost
// OpEx/Assets is proxied as NIM × (CIR/100) since NIM is the main income base
function opCostRatio(b: BankingEntity) {
  return +(b.nim * (b.cir / 100)).toFixed(2)
}

const SEGMENT_COLORS: Record<string, string> = {
  bank: '#1d4ed8',
  nbfc: '#7c3aed',
}

export default function EfficiencyLab() {
  const { query, ready } = useDuckDB()
  const [banks, setBanks] = useState<BankingEntity[]>([])
  const [selected, setSelected] = useState<string>('HDFCBANK.NS')
  const [viewMode, setViewMode] = useState<'all' | 'bank' | 'nbfc'>('all')

  useEffect(() => {
    if (!ready) return
    query<BankingEntity>(
      `SELECT * FROM parquet_scan('banking.parquet') ORDER BY roa DESC`,
      ['banking.parquet'],
    ).then(setBanks).catch(() => {})
  }, [ready, query])

  const visible = banks.filter((b) => viewMode === 'all' || b.entity_type === viewMode)
  const sel = banks.find((b) => b.ticker === selected) ?? banks[0]

  // 1. NIM waterfall decomposition — stacked bar per entity
  const waterfallOption = {
    backgroundColor: '#fff',
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: { seriesName: string; value: number; name: string }[]) => {
        const name = params[0]?.name ?? ''
        const b = banks.find((x) => x.name === name)
        if (!b) return ''
        const op = opCostRatio(b)
        return `<strong>${b.name}</strong><br/>
NIM: ${b.nim.toFixed(2)}%<br/>
Operating cost: −${op.toFixed(2)}%<br/>
Credit cost: −${b.credit_cost_ratio.toFixed(2)}%<br/>
<strong>RoA: ${b.roa.toFixed(2)}%</strong>`
      },
    },
    legend: {
      data: ['Operating cost', 'Credit cost', 'Net RoA'],
      bottom: 0,
      textStyle: { fontSize: 11 },
    },
    xAxis: {
      type: 'category',
      data: visible.map((b) => b.name),
      axisLabel: { rotate: 35, fontSize: 9, interval: 0 },
    },
    yAxis: { type: 'value', name: '% of assets', axisLabel: { formatter: '{value}%' } },
    grid: { left: 56, right: 16, top: 20, bottom: 100 },
    series: [
      {
        name: 'Operating cost',
        type: 'bar',
        stack: 'nim',
        data: visible.map((b) => opCostRatio(b)),
        itemStyle: { color: '#f59e0b' },
        label: { show: false },
      },
      {
        name: 'Credit cost',
        type: 'bar',
        stack: 'nim',
        data: visible.map((b) => b.credit_cost_ratio),
        itemStyle: { color: '#ef4444' },
      },
      {
        name: 'Net RoA',
        type: 'bar',
        stack: 'nim',
        data: visible.map((b) => Math.max(0, b.roa)),
        itemStyle: { color: '#10b981' },
        label: {
          show: true,
          position: 'top',
          formatter: (p: { data: number }) => `${p.data.toFixed(1)}%`,
          fontSize: 9,
          color: '#374151',
        },
      },
    ],
  }

  // 2. CIR vs RoA scatter — the efficiency-vs-realization quadrant
  const scatterOption = {
    backgroundColor: '#fff',
    tooltip: {
      formatter: (p: { data: [number, number, number, string, string] }) =>
        `<strong>${p.data[3]}</strong> (${p.data[4]})<br/>
CIR: ${p.data[0]}%<br/>
RoA: ${p.data[1]}%<br/>
Credit cost: ${p.data[2]}%`,
    },
    xAxis: {
      name: 'Cost-to-Income Ratio (%) →lower is more efficient',
      nameLocation: 'middle', nameGap: 36,
      min: 15, max: 85,
      axisLabel: { formatter: '{value}%' },
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    yAxis: {
      name: 'Return on Assets (%)',
      nameLocation: 'middle', nameGap: 44,
      axisLabel: { formatter: '{value}%' },
      splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
    },
    grid: { left: 64, right: 24, top: 30, bottom: 60 },
    series: [
      // Reference lines
      {
        type: 'line',
        data: [[15, 1.5], [85, 1.5]],
        lineStyle: { color: '#10b981', type: 'dashed', width: 1 },
        symbol: 'none',
        tooltip: { show: false },
      },
      {
        type: 'scatter',
        symbolSize: (d: [number, number, number]) => Math.max(10, d[2] * 7),
        data: visible.map((b) => [b.cir, b.roa, b.credit_cost_ratio, b.name, b.entity_type]),
        label: {
          show: true,
          formatter: (p: { data: [number, number, number, string] }) =>
            p.data[3].replace(' Bank', '').replace(' Finance', '').replace(' Financiers', ''),
          position: 'right',
          fontSize: 9,
          color: '#475569',
        },
        itemStyle: {
          color: (p: { data: [number, number, number, string, string] }) =>
            p.data[3] === (sel?.name ?? '') ? '#dc2626'
              : SEGMENT_COLORS[p.data[4]] ?? '#94a3b8',
          opacity: 0.85,
        },
      },
    ],
  }

  // 3. Two-number truth grid: CIR bucket × Credit cost bucket → avg RoA
  const cirBuckets = ['< 30%', '30–45%', '45–60%', '> 60%']
  const ccBuckets = ['< 0.5%', '0.5–1%', '1–2%', '> 2%']
  function cirBucket(cir: number) {
    if (cir < 30) return 0
    if (cir < 45) return 1
    if (cir < 60) return 2
    return 3
  }
  function ccBucket(cc: number) {
    if (cc < 0.5) return 0
    if (cc < 1) return 1
    if (cc < 2) return 2
    return 3
  }

  const grid: { sum: number; count: number }[][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => ({ sum: 0, count: 0 })),
  )
  banks.forEach((b) => {
    const r = cirBucket(b.cir)
    const c = ccBucket(b.credit_cost_ratio)
    grid[r][c].sum += b.roa
    grid[r][c].count += 1
  })
  const heatData: [number, number, number | null][] = []
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      heatData.push([c, 3 - r, grid[r][c].count > 0 ? +( grid[r][c].sum / grid[r][c].count).toFixed(2) : null])
    }
  }

  const gridOption = {
    backgroundColor: '#fff',
    tooltip: {
      formatter: (p: { data: [number, number, number | null] }) => {
        const [c, rRev, val] = p.data
        const cirLabel = cirBuckets[3 - rRev]
        const ccLabel = ccBuckets[c]
        return val !== null
          ? `CIR ${cirLabel} · Credit cost ${ccLabel}<br/>Avg RoA: <strong>${val}%</strong>`
          : `No data in this cell`
      },
    },
    xAxis: {
      type: 'category',
      data: ccBuckets,
      name: 'Credit cost ratio →',
      nameLocation: 'middle',
      nameGap: 36,
      axisLabel: { fontSize: 10 },
    },
    yAxis: {
      type: 'category',
      data: [...cirBuckets].reverse(),
      name: 'Cost-to-Income →',
      nameLocation: 'middle',
      nameGap: 52,
      axisLabel: { fontSize: 10 },
    },
    visualMap: {
      min: 0, max: 6,
      inRange: { color: ['#ef4444', '#fbbf24', '#10b981'] },
      orient: 'horizontal',
      bottom: 0, left: 'center',
      text: ['High RoA', 'Low RoA'],
      textStyle: { fontSize: 9 },
    },
    series: [{
      type: 'heatmap',
      data: heatData.filter((d) => d[2] !== null),
      label: {
        show: true,
        formatter: (p: { data: [number, number, number] }) => `${p.data[2]}%`,
        fontSize: 11,
        fontWeight: 'bold',
      },
    }],
    grid: { left: 72, right: 16, top: 16, bottom: 80 },
  }

  if (!sel) return <div className="flex items-center justify-center h-64 text-slate-400">Loading…</div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Efficiency Lab</h1>
        <p className="text-sm text-slate-500 mt-1">
          Operating ratio and credit cost — the two numbers that together explain why similarly-efficient lenders can have very different returns.
        </p>
      </div>

      <ELI5Box>
        <p>A lender's profit machine has exactly two places it can leak. The first is running costs — salaries, branches, technology, compliance. The Cost-to-Income Ratio (CIR) measures this: what fraction of every rupee earned goes to run the machine? Lower is better, but only if the machine is actually working.</p>
        <p>The second leak is credit — loans that are not repaid, or repaid late. The credit cost ratio measures this: how many rupees of every hundred lent are provisioned as lost? A lender can look brilliantly efficient on CIR while quietly accumulating bad loans that will hit the P&L later. This is the accrual trap: interest income is booked today; the loss is recognized months or years later when the loan is classified as NPA.</p>
        <p>Put both together: <strong>RoA ≈ NIM − Operating cost − Credit cost.</strong> The stacked bar below shows exactly this decomposition. The NIM waterfall → operating drain → credit drain → surviving RoA. A lender with great CIR but high credit cost ends up in the same place as an inefficient one with clean loans. The grid at the bottom makes this vivid — high RoA only survives in the low-CIR + low-credit-cost corner.</p>
      </ELI5Box>

      <FormulaBox
        formula="RoA = NIM − (OpEx / Avg Assets) − (Provisions / Avg Advances)"
        caption="Operating cost and credit cost both drain NIM. CIR only captures the first drain — the second is what kills lenders in a bad cycle."
      />

      {/* Segment toggle */}
      <div className="flex gap-2">
        {(['all', 'bank', 'nbfc'] as const).map((v) => (
          <button key={v} onClick={() => setViewMode(v)}
            className={`px-4 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              viewMode === v ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}>
            {v === 'all' ? 'All' : v === 'bank' ? 'Banks only' : 'NBFCs only'}
          </button>
        ))}
      </div>

      {/* NIM decomposition stacked bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-600 mb-1">NIM → Operating cost → Credit cost → RoA</h2>
        <p className="text-xs text-slate-400 mb-3">Stacked bars show how each lender's NIM is consumed. Green = surviving RoA. Hover for details.</p>
        <div className="flex gap-4 text-xs mb-2">
          {[['#f59e0b', 'Operating cost'], ['#ef4444', 'Credit cost'], ['#10b981', 'Net RoA']].map(([c, l]) => (
            <span key={l} className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-sm" style={{ background: c }} />
              {l}
            </span>
          ))}
        </div>
        {visible.length > 0
          ? <ReactECharts option={waterfallOption} style={{ height: 340 }} />
          : <div className="h-64 flex items-center justify-center text-slate-400 text-sm">Loading…</div>}
      </div>

      {/* Scatter: CIR vs RoA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-600 mb-1">CIR vs RoA — bubble size = credit cost</h2>
          <p className="text-xs text-slate-400 mb-3">
            Dashed line = 1.5% RoA (private bank gold standard). Bubble size grows with credit cost.
            <span className="inline-flex gap-3 ml-2">
              <span><span className="inline-block w-2 h-2 rounded-full bg-blue-600 mr-1" />Bank</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-violet-600 mr-1" />NBFC</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-red-600 mr-1" />Selected</span>
            </span>
          </p>
          {visible.length > 0
            ? <ReactECharts option={scatterOption} style={{ height: 320 }}
                onEvents={{ click: (p: { data: [number, number, number, string, string] }) => {
                  const b = banks.find((x) => x.name === p.data[3])
                  if (b) setSelected(b.ticker)
                }}} />
            : <div className="h-64 flex items-center justify-center text-slate-400 text-sm">Loading…</div>}
        </div>

        {/* Selected entity deep-dive */}
        {sel && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
            <h2 className="text-sm font-semibold text-slate-600">
              Deep-dive: {sel.name}
              <span className={`ml-2 text-xs font-normal px-2 py-0.5 rounded-full ${sel.entity_type === 'bank' ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
                {sel.entity_type.toUpperCase()}
              </span>
            </h2>

            <div className="grid grid-cols-2 gap-3 text-sm">
              {[
                { label: 'NIM', val: `${sel.nim.toFixed(2)}%`, color: 'text-slate-800' },
                { label: 'Cost-to-Income', val: `${sel.cir.toFixed(1)}%`, color: sel.cir < 45 ? 'text-emerald-700' : sel.cir < 60 ? 'text-amber-700' : 'text-red-700' },
                { label: 'Credit Cost', val: `${sel.credit_cost_ratio.toFixed(2)}%`, color: sel.credit_cost_ratio < 0.75 ? 'text-emerald-700' : sel.credit_cost_ratio < 2 ? 'text-amber-700' : 'text-red-700' },
                { label: 'Gross NPA', val: `${sel.gnpa_ratio.toFixed(1)}%`, color: sel.gnpa_ratio < 2 ? 'text-emerald-700' : sel.gnpa_ratio < 4 ? 'text-amber-700' : 'text-red-700' },
                { label: 'RoA', val: `${sel.roa.toFixed(2)}%`, color: sel.roa >= 1.5 ? 'text-emerald-700' : sel.roa >= 0.75 ? 'text-amber-700' : 'text-red-700' },
                { label: 'RoE', val: `${sel.roe.toFixed(1)}%`, color: sel.roe >= 15 ? 'text-emerald-700' : 'text-amber-700' },
                { label: 'P/B ratio', val: `${sel.pb_ratio.toFixed(1)}×`, color: 'text-slate-800' },
                { label: 'CoE (Ke)', val: `${sel.coe.toFixed(1)}%`, color: 'text-slate-800' },
              ].map(({ label, val, color }) => (
                <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className={`font-bold ${color}`}>{val}</div>
                  <div className="text-xs text-slate-500">{label}</div>
                </div>
              ))}
            </div>

            {/* RoA bar */}
            <div>
              <div className="text-xs text-slate-500 mb-1.5">NIM decomposition (% of assets, approximate)</div>
              <div className="space-y-1.5">
                {[
                  { label: 'NIM', val: sel.nim, color: 'bg-slate-300', max: 14 },
                  { label: 'Operating cost', val: opCostRatio(sel), color: 'bg-amber-400', max: 14 },
                  { label: 'Credit cost', val: sel.credit_cost_ratio, color: 'bg-red-400', max: 14 },
                  { label: 'Net RoA', val: sel.roa, color: 'bg-emerald-500', max: 14 },
                ].map(({ label, val, color, max }) => (
                  <div key={label} className="flex items-center gap-2 text-xs">
                    <span className="w-28 text-slate-600 shrink-0">{label}</span>
                    <div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden">
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, (val / max) * 100)}%` }} />
                    </div>
                    <span className="w-10 text-right text-slate-700 font-mono">{val.toFixed(2)}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`rounded-lg px-3 py-2.5 text-xs ${
              sel.roe > sel.coe
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-red-50 border border-red-200 text-red-800'
            }`}>
              <strong>Value creation: </strong>
              RoE {sel.roe.toFixed(1)}% {sel.roe > sel.coe ? '>' : '<'} CoE {sel.coe.toFixed(1)}%
              {sel.roe > sel.coe
                ? ' — earns above cost of equity. Franchise value justified.'
                : ' — earns below cost of equity. Book value eroding in real terms.'}
            </div>
          </div>
        )}
      </div>

      {/* CIR × Credit cost grid */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-600 mb-1">The two-number truth: CIR × Credit cost → average RoA</h2>
        <p className="text-xs text-slate-400 mb-3">
          Each cell shows the average RoA of lenders in that combination of efficiency and credit quality.
          High RoA only survives in the top-left corner (low CIR + low credit cost).
        </p>
        {banks.length > 0
          ? <ReactECharts option={gridOption} style={{ height: 280 }} />
          : <div className="h-48 flex items-center justify-center text-slate-400 text-sm">Loading…</div>}
      </div>

      {/* Reference table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100">
              {['Name', 'Type', 'NIM', 'CIR', 'Credit cost', 'GNPA', 'RoA', 'RoE', 'P/B', 'RoE vs CoE'].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold text-slate-600 border border-slate-200 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {banks.map((b) => (
              <tr key={b.ticker}
                onClick={() => setSelected(b.ticker)}
                className={`cursor-pointer border-b border-slate-100 hover:bg-blue-50 ${b.ticker === selected ? 'bg-blue-50' : ''}`}
              >
                <td className="px-3 py-1.5 border border-slate-200 font-medium whitespace-nowrap">{b.name}</td>
                <td className="px-3 py-1.5 border border-slate-200">
                  <span className={`px-1.5 py-0.5 rounded text-xs ${b.entity_type === 'bank' ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
                    {b.entity_type}
                  </span>
                </td>
                <td className="px-3 py-1.5 border border-slate-200">{b.nim.toFixed(2)}%</td>
                <td className={`px-3 py-1.5 border border-slate-200 font-medium ${b.cir < 45 ? 'text-emerald-700' : b.cir < 60 ? 'text-amber-700' : 'text-red-700'}`}>{b.cir.toFixed(1)}%</td>
                <td className={`px-3 py-1.5 border border-slate-200 ${b.credit_cost_ratio < 0.75 ? 'text-emerald-700' : b.credit_cost_ratio < 2 ? 'text-amber-700' : 'text-red-700'}`}>{b.credit_cost_ratio.toFixed(2)}%</td>
                <td className={`px-3 py-1.5 border border-slate-200 ${b.gnpa_ratio < 2 ? 'text-emerald-700' : b.gnpa_ratio < 4 ? 'text-amber-700' : 'text-red-700'}`}>{b.gnpa_ratio.toFixed(1)}%</td>
                <td className={`px-3 py-1.5 border border-slate-200 font-bold ${b.roa >= 1.5 ? 'text-emerald-700' : b.roa >= 0.75 ? 'text-amber-700' : 'text-red-700'}`}>{b.roa.toFixed(2)}%</td>
                <td className="px-3 py-1.5 border border-slate-200">{b.roe.toFixed(1)}%</td>
                <td className="px-3 py-1.5 border border-slate-200">{b.pb_ratio.toFixed(1)}×</td>
                <td className={`px-3 py-1.5 border border-slate-200 font-medium ${b.roe > b.coe ? 'text-emerald-700' : 'text-red-700'}`}>
                  {b.roe > b.coe ? `+${(b.roe - b.coe).toFixed(1)}%` : `−${(b.coe - b.roe).toFixed(1)}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg bg-blue-50 border border-blue-200 px-5 py-4 text-sm text-blue-900">
        <strong>The DCF link:</strong> A bank's terminal value in a dividend discount model = sustainable RoE × book value / (CoE − g).
        RoE is the end product of this NIM → CIR → credit cost chain. Improve CIR by 5 percentage points
        and credit cost falls by 0.3% — RoA lifts from 1.5% to ~2.1%, RoE lifts from 14% to ~19%,
        and the P/B multiple the market will pay can double. This is why bank investors obsess over
        these two ratios above all others.{' '}
        <a href="https://ganesh47.github.io/blog/operating-ratio-and-dcf-lending-efficiency-vs-realization/"
          target="_blank" rel="noopener noreferrer" className="underline">Part 3 of the DCF series →</a>
      </div>
    </div>
  )
}
