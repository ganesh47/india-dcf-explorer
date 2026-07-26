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

interface BusinessProfile {
  segment: string
  funding: string
  nimDriver: string
  cirDriver: string
  creditCostDriver: string
  tradeoff: string
}

const BUSINESS_PROFILES: Record<string, BusinessProfile> = {
  'HDFCBANK.NS': {
    segment: 'Diversified retail + wholesale',
    funding: 'CASA 37% · term deposits · bonds',
    nimDriver: 'HDFC Ltd merger absorbed a large low-yield mortgage book; blended NIM compressed from 4.3% (FY23) to 3.6% (FY24). Merger drag is a 2–3 year structural feature, not a run-rate.',
    cirDriver: 'Scale leader: ₹25L cr assets amortise fixed costs that barely grow. iMobile and UPI digital stack displaced branch transaction costs at scale.',
    creditCostDriver: 'Secured retail focus (home loans, auto, credit cards with proven underwriting). Book has been through 2016–18 corporate NPA cycle and COVID without blowout.',
    tradeoff: 'Merger NIM drag is clearing; market now watches whether rapid retail expansion (especially unsecured) holds credit cost below 0.5% as the book seasons.',
  },
  'ICICIBANK.NS': {
    segment: 'Retail-led private banking',
    funding: 'CASA 42% · term deposits · international branches',
    nimDriver: 'Deliberate pivot post-2016: exited low-yield corporate loans, grew credit cards, personal loans, kisan loans. NIM rebuilt from ~3.2% (FY19) to 4.3% (FY25).',
    cirDriver: 'Best-in-class efficiency for a large bank. iMobile has 16M+ active users; digital origination cost per account is a fraction of branch. Fixed costs amortised over rapid asset growth.',
    creditCostDriver: 'Decade of underwriting discipline after the 2016–18 corporate NPA writedown. Retail portfolio now well-seasoned; PCR at 82%+ provides forward buffer.',
    tradeoff: 'Retail transformation is largely complete. Next test: do unsecured retail vintages (credit cards, personal loans) hold through a credit cycle, or does credit cost normalise higher?',
  },
  'KOTAKBANK.NS': {
    segment: 'Premium banking + capital markets',
    funding: 'CASA 43% · high-quality term deposits · conservative ALM',
    nimDriver: 'Smaller balance sheet (₹5L cr vs HDFC\'s ₹25L cr) stays focused on SME and high-yield retail. No large low-yield infrastructure or agri book dragging NIM down.',
    cirDriver: 'Less scale-efficient than HDFC/ICICI; premium franchise-building costs weigh against a smaller asset denominator. Uday Kotak-era conservatism kept headcount lean.',
    creditCostDriver: 'Historical best-in-class credit culture. Conservative LTV on secured loans, tight screening on unsecured. Cleanest book among large private banks over any 10-year period.',
    tradeoff: 'Premium positioning caps growth rate vs aggressive peers. Post-RBI embargo on digital onboarding and succession uncertainty have clouded the medium-term story.',
  },
  'AXISBANK.NS': {
    segment: 'Retail + SME (post-transformation)',
    funding: 'CASA 39% · term deposits · Citi India portfolio (2023)',
    nimDriver: 'Citi India credit card acquisition added ₹26,000 cr of high-yield prime unsecured book. Retail mix improving after 2016–20 corporate NPA cleanup.',
    cirDriver: 'Elevated by one-time Citi integration (technology, HR, branch consolidation costs). Expected to compress 300–400 bps as synergies materialise over FY25–26.',
    creditCostDriver: 'Clean after aggressive write-offs FY17–21. Citi acquisition portfolio is prime quality (high CIBIL, high income borrowers). Normalised below peer levels.',
    tradeoff: 'Integration cost drag is transient. If retail NIM holds post-rate compression, Axis is positioned for a CIR + RoA re-rating cycle — but the timeline is uncertain.',
  },
  'SBIN.NS': {
    segment: 'Universal bank (government + retail + corporate)',
    funding: 'CASA 41% · term deposits · government float balances',
    nimDriver: 'Priority sector mandates (agriculture lent at below-market MCLR) and large government-entity loan exposure structurally compress NIM. Cannot be solved without mandate change.',
    cirDriver: '~2.3 lakh employees, defined benefit pensions, 22,000 branches, union agreements. Cost structure cannot be rapidly restructured unlike a private bank.',
    creditCostDriver: 'Decade of IBC-driven resolution and write-offs. GNPA has halved since the March 2018 peak (14.6% → ~2.2%). Credit cost at multi-year low — this is the cyclical upside.',
    tradeoff: 'Credit cost recovery is real but cyclical. CIR gap vs private banks is structural. P/B discount (1.8× vs 3–3.5× for top private banks) reflects permanently higher CIR — not fixable without privatisation.',
  },
  'INDUSINDBK.NS': {
    segment: 'Vehicle finance + microfinance + retail banking',
    funding: 'CASA 37% · term deposits · bulk deposits (market-sensitive)',
    nimDriver: 'Vehicle finance and BFIL microfinance (18–22% yields) carry the NIM. Q4FY25 NIM collapsed to 2.25% as forex derivatives mis-marking (Rs 1,959.98 crore) reversed prior-quarter accrued income. FY25 average ~3.80%.',
    cirDriver: 'Two operating models in one balance sheet (BFIL MFI + conventional banking) raise the base cost ratio. Q4FY25 credit surge and NIM compression drove CIR to ~54% for FY25 — above the level the franchise size should support.',
    creditCostDriver: 'Double shock FY25: (1) BFIL MFI sector stress — PAR 30+ reached 7%+ in key geographies, slippages Rs 5,014 crore in Q4FY25 alone (>70% from MFI); (2) Rs 1,959.98 crore derivatives mis-marking concealed December 2023, disclosed March 2025 — 15 months later. Q4FY25 net loss: Rs 2,329 crore.',
    tradeoff: 'Recovery underway: Q1FY27 net profit Rs 1,037 crore; CRAR 17.15%. But CRISIL AA+ Negative Outlook and Moody\'s BCA at ba2 (Negative) remain. The open question: does RoA normalise to 1.5%+ as MFI seasons, or does the compound governance + credit stress reveal a permanently higher through-cycle cost?',
  },
  'BANDHANBNK.NS': {
    segment: 'Microfinance → universal bank (conversion in progress)',
    funding: 'CASA 34% (building) · term deposits · RBI liquidity',
    nimDriver: 'Core MFI loans at 18–22% annual rates. Highest structural NIM in the bank universe — the MFI model requires high yield to cover field collection intensity and default risk.',
    cirDriver: 'Simultaneously running two businesses: an MFI field collection network AND a full banking infrastructure (branches, ATMs, tech stack, CASA products). Opex for both, NIM primarily from MFI.',
    creditCostDriver: 'West Bengal geography concentration + COVID disruption + borrower over-leverage → GNPA peaked above 10% in FY22. Still normalising toward structural level.',
    tradeoff: 'If MFI credit stabilises AND bank franchise matures (as Equitas/AU SFB shows is possible), the operating leverage payoff is enormous. But MFI is structurally more cyclical than secured retail.',
  },
  'IDFCFIRSTB.NS': {
    segment: 'Retail banking (transformed from infrastructure debt fund)',
    funding: 'CASA 45% (actively built) · term deposits · residual bonds',
    nimDriver: 'NIM rebuilt from ~2.5% (FY18) to 6.4% (FY25) by exiting low-yield infra loans and growing personal finance, vehicle, and MSME books. Deliberate 7-year transformation.',
    cirDriver: 'Building an entire retail bank from a wholesale-only base: new branches, new technology, new talent — all at once. Every rupee of incremental NIM arrives with high upfront fixed cost.',
    creditCostDriver: 'Transformation creates two simultaneous credit cost streams: legacy infrastructure NPAs resolving AND new retail book vintages seasoning. Both hit P&L together.',
    tradeoff: 'The thesis: CIR compresses as CASA franchise matures and fixed costs are amortised over a growing book. The risk: does NIM hold while credit cost normalises, or does cycle timing work against the transformation?',
  },
  'BAJFINANCE.NS': {
    segment: 'Consumer finance NBFC (EMI cards, consumer durables, personal loans)',
    funding: 'NCDs · bank credit lines · commercial paper (no CASA; CoF ~8%)',
    nimDriver: 'Must charge 18–28% on consumer and personal loans to cover: (a) 8% wholesale cost of funds, (b) ~1.8% expected credit loss, (c) lean operating costs, and still earn 4%+ RoA.',
    cirDriver: 'Pure-play lending — no deposit branch network. Tech-led origination (Bajaj Finserv app), digital KYC, automated collections. Cost per loan kept lean despite 80M+ customer relationships.',
    creditCostDriver: 'Unsecured consumer finance inherently carries expected credit loss. 1.8% is well-managed via vintage exposure limits and early-warning scoring — better than most peers at equivalent NIM.',
    tradeoff: 'Wholesale funding is the structural Achilles\' heel: any NBFC funding stress (IL&FS event replay) spikes CoF right when loan book is stressed. High NIM only works with tightly controlled credit cost.',
  },
  'SHRIRAMFIN.NS': {
    segment: 'Used commercial vehicle (CV) finance',
    funding: 'NCDs · bank borrowings · retail NCD mobilisation (no deposit access)',
    nimDriver: 'Used CVs (trucks, buses) financed to self-employed truckers with no formal credit history — secured on vehicle at 16–20%. Shriram\'s 50-year relationship with the trucking community IS the underwriting model.',
    cirDriver: 'Field agents who know local truckers personally replace credit bureaus and income documents. Very low tech overhead; collection relationships built over decades. Simplest operating model in the sample.',
    creditCostDriver: 'CV finance is IIP/freight cycle dependent: economic slowdown → trucks idle → EMIs missed. 2% is the through-cycle normalised cost; spikes in downturns but recoverable via vehicle repossession.',
    tradeoff: 'Low-tech, high-touch field model is the durable moat — hard to replicate digitally. Must maintain underwriting discipline through freight downturns when growth temptation is highest.',
  },
  'M&MFIN.NS': {
    segment: 'Rural vehicle + tractor + equipment finance',
    funding: 'NCDs · bank borrowings · partial NHB refinance for housing',
    nimDriver: 'Serves agricultural households with limited formal credit access; slightly lower yield than pure-CV peers because of Mahindra vehicle captive relationship and tractor financing norms.',
    cirDriver: 'Rural distribution requires local branch presence and field agents — higher cost per loan than urban peers, but necessary for geographic market access in tier 3–5 towns.',
    creditCostDriver: 'Kharif and rabi crop outcomes directly drive repayment capacity. Tractor demand is pro-cyclical with agricultural income. Elevated credit cost in drought years is structural, not a management failure.',
    tradeoff: 'A leveraged bet on rural India income growth and monsoon normalcy. Good monsoon + crop price support = low credit cost; bad monsoon = elevated losses regardless of underwriting quality.',
  },
  'LTIM.NS': {
    segment: 'Retail finance NBFC (divesting infrastructure exposure)',
    funding: 'NCDs · bank borrowings · securitisation of retail pools',
    nimDriver: 'Farm equipment, rural consumer, and two-wheeler loans carry 14–18% yield — structurally higher than the infrastructure debt being exited at 9–11%.',
    cirDriver: 'Classic transformation inefficiency: wholesale infra book is shrinking (reducing denominator) faster than retail builds (growing denominator), widening the CIR ratio temporarily.',
    creditCostDriver: 'Two credit cost streams simultaneously: legacy infra NPAs resolving AND new retail book vintages seasoning — the NBFC-level version of IDFC First Bank\'s transformation pattern.',
    tradeoff: 'Retailisation direction is correct; the open question is execution speed. How quickly can new book profits offset legacy drag before wholesale borrowing headwinds compound?',
  },
  'MUTHOOTFIN.NS': {
    segment: 'Gold loan NBFC',
    funding: 'NCDs · bank borrowings (retail NCD issuance strength)',
    nimDriver: 'Lends at 24–28% to borrowers who have gold but no formal credit history, income proof, or property. The yield compensates for expensive wholesale CoF and the borrower\'s credit invisibility.',
    cirDriver: 'Simplest underwriting in all of Indian finance: assay the gold, weigh it, apply RBI-mandated 75% LTV, disburse in 15 minutes. No income verification, no employment check, no documentation complexity.',
    creditCostDriver: 'Gold is the most liquid and price-stable collateral in India. At 75% LTV with active monitoring, auction proceeds nearly always cover outstanding principal even in a 20–25% gold price drawdown.',
    tradeoff: 'Business is structurally simple but entirely dependent on two externalities: gold prices (collateral value) and RBI LTV regulations. A regulatory cap on LTV or interest rates materially changes unit economics.',
  },
  'AUBANK.NS': {
    segment: 'Small Finance Bank (vehicle → full-service retail bank)',
    funding: 'CASA 33% (actively building) · term deposits · SLR-exempt borrowings',
    nimDriver: 'Vehicle and MSME roots carry higher yields (11–15%). SFB mandate: 75% of loans must be to priority sector — this naturally skews toward higher-yield sub-₹25L ticket retail.',
    cirDriver: 'Building a full banking franchise from vehicle-only NBFC roots: new branches (350+), new tech stack, new liability products, new talent. CIR is high because the investment phase is ongoing.',
    creditCostDriver: 'Tight underwriting culture from vehicle finance heritage maintained through rapid asset growth. GNPA under control despite 25–30% annual loan book CAGR. The rare case of scale with discipline.',
    tradeoff: 'If CIR compresses as franchise matures (the small finance bank playbook that Equitas and Ujjivan have begun showing), operating leverage is the significant payoff. But timeline to maturity is uncertain.',
  },
  'AAVAS.NS': {
    segment: 'Affordable housing finance (HFC)',
    funding: 'NCDs · NHB refinancing · bank term loans · securitisation',
    nimDriver: 'Targets self-employed informal sector homebuyers (contractors, traders, farmers) who cannot meet PSU bank income documentation norms. Charges 10–12% vs 8.5% at a public bank — the informality premium.',
    cirDriver: 'Housing loan servicing model is structurally lean: long-tenure fixed amortising loans, property collateral, rule-based EMI collection. Per-loan servicing cost is low once originated.',
    creditCostDriver: 'Conservative LTV (often <60% vs RBI maximum 90%). For low-income borrowers, the home loan is the single most protected repayment — social and cultural priority above other obligations.',
    tradeoff: 'Growth ceiling is embedded: as borrowers build credit history and income documentation, they become eligible for cheaper bank mortgages. Customer success = customer graduation = NIM compression.',
  },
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

      {/* Business model map */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-700 mb-1">Business Model Map</h2>
        <p className="text-xs text-slate-400 mb-3">
          Each lender's NIM, CIR, and credit cost profile is a consequence of its business model — not a management choice in isolation.
          Click any row to select that entity in the charts above.
        </p>
        <div className="overflow-x-auto">
          <table className="text-xs border-collapse min-w-[1100px] w-full">
            <thead>
              <tr className="bg-slate-50 border-b-2 border-slate-200">
                <th className="px-3 py-2.5 text-left font-semibold text-slate-600 w-48 whitespace-nowrap">Entity &amp; Segment</th>
                <th className="px-3 py-2.5 text-left font-semibold text-amber-700">
                  Why this NIM?
                  <span className="font-normal text-amber-600 ml-1">(revenue rate)</span>
                </th>
                <th className="px-3 py-2.5 text-left font-semibold text-blue-700">
                  Why this CIR?
                  <span className="font-normal text-blue-600 ml-1">(operating cost drain)</span>
                </th>
                <th className="px-3 py-2.5 text-left font-semibold text-red-700">
                  Why this credit cost?
                  <span className="font-normal text-red-600 ml-1">(cash realization drain)</span>
                </th>
                <th className="px-3 py-2.5 text-left font-semibold text-slate-600 whitespace-nowrap">
                  Strategic trade-off / watchpoint
                </th>
              </tr>
            </thead>
            <tbody>
              {banks.map((b) => {
                const p = BUSINESS_PROFILES[b.ticker]
                if (!p) return null
                const isSelected = b.ticker === selected
                return (
                  <tr
                    key={b.ticker}
                    onClick={() => setSelected(b.ticker)}
                    className={`cursor-pointer border-b border-slate-100 hover:bg-amber-50 align-top transition-colors ${isSelected ? 'bg-amber-50 border-l-2 border-l-amber-400' : ''}`}
                  >
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-800 leading-tight">{b.name}</div>
                      <div className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${b.entity_type === 'bank' ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
                        {b.entity_type.toUpperCase()}
                      </div>
                      <div className="text-slate-500 mt-1 leading-tight">{p.segment}</div>
                      <div className="text-slate-400 mt-1 leading-tight">{p.funding}</div>
                    </td>
                    <td className="px-3 py-3 text-slate-700 leading-relaxed" style={{ maxWidth: '220px' }}>
                      <span className="font-semibold text-amber-700">{b.nim.toFixed(2)}%</span>
                      <span className="mx-1 text-slate-300">·</span>
                      {p.nimDriver}
                    </td>
                    <td className="px-3 py-3 text-slate-700 leading-relaxed" style={{ maxWidth: '220px' }}>
                      <span className="font-semibold text-blue-700">{b.cir.toFixed(1)}%</span>
                      <span className="mx-1 text-slate-300">·</span>
                      {p.cirDriver}
                    </td>
                    <td className="px-3 py-3 text-slate-700 leading-relaxed" style={{ maxWidth: '220px' }}>
                      <span className="font-semibold text-red-700">{b.credit_cost_ratio.toFixed(2)}%</span>
                      <span className="mx-1 text-slate-300">·</span>
                      {p.creditCostDriver}
                    </td>
                    <td className="px-3 py-3 text-slate-600 leading-relaxed italic" style={{ maxWidth: '220px' }}>
                      {p.tradeoff}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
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
