export interface Company {
  ticker: string
  name: string
  sector: string
  isin: string
  market_cap_cr: number
  exchange_listing: string
}

export interface Financials {
  ticker: string
  year: number
  revenue_cr: number
  ebit_cr: number
  ebitda_cr: number
  da_cr: number
  capex_cr: number
  delta_nwc_cr: number
  pat_cr: number
  total_debt_cr: number
  total_equity_cr: number
  roe: number
  roce: number
  fcf_cr: number
  data_quality: 'live' | 'estimated' | 'synthetic'
}

export interface SectorWACC {
  sector: string
  beta: number
  ke: number
  kd: number
  equity_weight: number
  debt_weight: number
  wacc: number
  median_ev_ebitda: number
  avg_terminal_g: number
}

export interface Rate {
  date: string
  gsec_10y: number
  repo_rate: number
  cpi_inflation: number
}

export interface BankingEntity {
  ticker: string
  name: string
  entity_type: 'bank' | 'nbfc'
  nim: number
  cost_of_funds: number
  yield_on_assets: number
  casa_ratio: number
  roe: number
  pb_ratio: number
  coe: number
  cir: number            // cost-to-income ratio, %
  credit_cost_ratio: number  // provisions / avg advances, %
  roa: number            // return on assets, %
  gnpa_ratio: number     // gross NPA / gross advances, %
}

export interface ValuationEntity {
  ticker: string
  name: string
  entity_type: 'bank' | 'nbfc'
  as_of: string
  market_cap_cr: number
  book_value_per_share: number
  cmp: number                    // current market price (₹)

  // Valuation
  pb_ratio: number               // actual market P/BV
  roe: number                    // return on equity %, FY25
  ke: number                     // cost of equity % (CAPM-derived)
  sustainable_growth: number     // long-run sustainable g %
  implied_pb: number             // Gordon fair-value: (RoE-g)/(Ke-g)
  premium_discount_pct: number   // (pb_ratio/implied_pb - 1) × 100

  // Excess Returns Model
  excess_return_pct: number      // RoE - Ke (in %)
  equity_capital_cr: number      // total equity (book value of equity)

  // Financial fundamentals
  nim: number
  gnpa_ratio: number
  crar_pct: number
  roa: number
  cir: number
  credit_cost: number

  franchise_quality: 'premium' | 'solid' | 'turnaround' | 'stressed'
  note: string
}

export interface LiquidityEntity {
  ticker: string
  name: string
  entity_type: 'bank' | 'nbfc'
  status: 'stable' | 'improving' | 'recovering' | 'at_risk' | 'historical_crisis'
  as_of: string
  total_assets_cr: number
  funding_bank_pct: number        // bank term loans / borrowings %
  funding_ncd_pct: number         // NCDs / borrowings %
  funding_cp_pct: number          // commercial paper / borrowings % — rollover risk indicator
  funding_retail_pct: number      // retail deposits or retail NCDs %
  funding_ecb_pct: number         // external commercial borrowings %
  funding_securitisation_pct: number
  alm_st_liab_pct: number         // short-term liabilities (<1yr) as % of total liabilities
  alm_st_asset_pct: number        // short-term assets (<1yr) as % of total assets
  alm_gap_pct: number             // alm_st_liab_pct − alm_st_asset_pct: positive = mismatch (risky)
  gnpa_ratio: number
  credit_cost: number
  crar_pct: number
  rbi_action: string
  liquidity_risk_score: number    // composite: 0 (safest) to 10 (crisis)
  note: string
}
