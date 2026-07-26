"""Generate liquidity_risk.parquet — NBFC/bank funding structure and ALM data.

Sources: RBI Annual Reports, MFIN Micrometer Q4FY26, company annual reports/investor
presentations, CARE/ICRA rating press releases, SEBI orders, Business Standard.
Data covers FY24–FY26 depending on entity; historical snapshots for crisis cases.

Fields:
  alm_gap_pct:  positive = short-term liabilities > short-term assets (mismatch/risky)
                negative = short-term assets > liabilities (asset-heavy on short end, safer)
  liquidity_risk_score: 0 (safest) to 10 (crisis). Qualitative composite.
"""

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
from pathlib import Path

LIQUIDITY_DATA = [
    # ── Historical crisis cases ─────────────────────────────────────────────
    {
        # Total debt Rs 91,000–94,000 crore; short-term CP rolling continuously.
        # Simultaneously rated AAA → D by ICRA, CARE, India Ratings on Sep 17, 2018.
        'ticker': 'ILFS_2018',
        'name': 'IL&FS (Sep 2018)',
        'entity_type': 'nbfc',
        'status': 'historical_crisis',
        'as_of': '2018-09',
        'total_assets_cr': 91000,
        'funding_bank_pct': 18.0,
        'funding_ncd_pct': 38.0,
        'funding_cp_pct': 35.0,      # 90-day CPs rolled continuously; the fatal instrument
        'funding_retail_pct': 0.0,
        'funding_ecb_pct': 7.0,
        'funding_securitisation_pct': 2.0,
        'alm_st_liab_pct': 52.0,    # CPs + near-term maturities = >50% of liabilities
        'alm_st_asset_pct': 8.0,    # 25-30yr infra concessions; almost nothing short-term
        'alm_gap_pct': 44.0,        # extreme mismatch — structural vulnerability
        'gnpa_ratio': 0.5,           # hidden at time of default; emerged post-moratorium
        'credit_cost': 0.3,
        'crar_pct': 8.5,
        'rbi_action': 'Board superseded Oct 2018; NCLAT moratorium; SFIO criminal charges',
        'liquidity_risk_score': 9.5,
        'note': (
            'Rs 91,000–94,000 crore total debt across 302 entities. '
            'Funded 25-30yr infrastructure concessions (toll roads, tunnels, power) with 90-day CPs '
            'rolled over continuously. Rs 9,000 crore locked in government PPP payment disputes. '
            'CP market grew Rs 46,200 cr (Mar 2014) → Rs 1,26,700 cr (Mar 2017) — 48% CAGR. '
            'Sep 10, 2018: Rs 1,000 cr SIDBI default. Sep 17: ICRA, CARE, India Ratings all cut '
            'AAA → D in a single step, skipping seven intermediate grades. '
            'Board superseded Oct 1; Uday Kotak appointed. '
            '93% of Rs 61,000 cr resolution target achieved by Sep 2022.'
        ),
    },
    {
        # Rs 87,905.6 crore in creditor claims; 70,000 creditors.
        # Piramal acquisition Jun 2021: Rs 34,250 cr (~43 paise per rupee recovery).
        'ticker': 'DHFL_2019',
        'name': 'DHFL (Jun 2019)',
        'entity_type': 'nbfc',
        'status': 'historical_crisis',
        'as_of': '2019-06',
        'total_assets_cr': 87906,
        'funding_bank_pct': 45.0,
        'funding_ncd_pct': 45.0,    # heavy wholesale NCD (no granular retail deposit base)
        'funding_cp_pct': 10.0,
        'funding_retail_pct': 0.0,
        'funding_ecb_pct': 0.0,
        'funding_securitisation_pct': 0.0,
        'alm_st_liab_pct': 38.0,   # near-term NCD maturities + bank repayments
        'alm_st_asset_pct': 5.0,   # 15-20yr housing mortgages; almost nothing liquid
        'alm_gap_pct': 33.0,
        'gnpa_ratio': 2.74,          # FY19; disguised by classification evergreening
        'credit_cost': 1.5,
        'crar_pct': 11.0,
        'rbi_action': 'RBI administrator Nov 2019; IBC resolution Jun 2021 (first ever for NBFC)',
        'liquidity_risk_score': 9.0,
        'note': (
            'Rs 87,905.6 crore creditor claims; ~70,000 creditors (bond holders + banks). '
            '15-20yr housing loans funded entirely by wholesale CPs and NCDs — no retail deposit base. '
            'D/E 8.23x at March 2019. Post-IL&FS, DHFL was next in line as wholesale markets froze. '
            '87 "Bandra Book Entities" diverted Rs 12,700 crore to promoter-linked firms (ED). '
            'Piramal resolution Jun 2021: Rs 34,250 crore total (Rs 14,700 cr cash + '
            'Rs 19,550 cr 10yr NCDs at 6.75%) — 43 paise per rupee. '
            'First successful IBC resolution of a financial services company in India.'
        ),
    },

    # ── Recently stressed / recovering ────────────────────────────────────
    {
        # Q4FY25 net loss Rs 2,329 crore (largest ever quarterly loss).
        # Derivatives mis-marking known internally Dec 2023; disclosed Mar 2025 — 15 months gap.
        # Recovery: Q1FY27 net profit Rs 1,037 crore; CRAR 17.15%.
        'ticker': 'INDUSINDBK.NS',
        'name': 'IndusInd Bank',
        'entity_type': 'bank',
        'status': 'recovering',
        'as_of': '2025-03',
        'total_assets_cr': 390000,
        'funding_bank_pct': 8.0,
        'funding_ncd_pct': 22.0,
        'funding_cp_pct': 5.0,
        'funding_retail_pct': 55.0,  # CASA + term deposits
        'funding_ecb_pct': 5.0,
        'funding_securitisation_pct': 5.0,
        'alm_st_liab_pct': 30.0,
        'alm_st_asset_pct': 25.0,   # MFI (short) + vehicle (2-5yr) + corporate
        'alm_gap_pct': 5.0,
        'gnpa_ratio': 3.13,           # Q4FY25 peak; improving to 3.25% Q1FY27
        'credit_cost': 2.50,          # elevated FY25 including MFI write-offs + derivatives
        'crar_pct': 16.24,            # Q4FY25
        'rbi_action': 'Enhanced supervision; SEBI insider trading action (May 2025)',
        'liquidity_risk_score': 6.5,
        'note': (
            'A governance failure compounding a credit stress event. '
            'Derivatives mis-marking of Rs 1,959.98 crore known internally December 2023; '
            'disclosed to exchanges March 10, 2025 — 15 months later. '
            'CEO Sumant Kathpalia and Deputy CEO Arun Khurana sold shares during this period; '
            'SEBI disgorgement order: Rs 19.78 crore. '
            'Q4FY25: net loss Rs 2,329 crore (largest quarterly loss ever); '
            'GNPA 3.13% (+88 bps QoQ); NIM collapsed to 2.25%. '
            'Moody\'s BCA downgraded ba1 → ba2 (May 2025). CRISIL AA+ Negative Outlook. '
            'Recovery: Q1FY27 net profit Rs 1,037 crore (+72% YoY); CRAR 17.15%. '
            'New CEO Rajiv Anand (ex-Axis Bank Deputy MD) appointed August 2025.'
        ),
    },
    {
        # RBI gold loan ban March 4 – September 19, 2024 (6 months).
        # Gold loan AUM recovered to Rs 43,432 crore (Q3FY26, +18.94% QoQ).
        'ticker': 'IIFLFINANCE.NS',
        'name': 'IIFL Finance',
        'entity_type': 'nbfc',
        'status': 'recovering',
        'as_of': '2025-12',
        'total_assets_cr': 90122,
        'funding_bank_pct': 37.74,
        'funding_ncd_pct': 26.18,
        'funding_cp_pct': 17.35,    # meaningful CP exposure — moderate wholesale risk
        'funding_retail_pct': 0.0,
        'funding_ecb_pct': 10.72,
        'funding_securitisation_pct': 8.01,
        'alm_st_liab_pct': 35.0,
        'alm_st_asset_pct': 52.0,  # gold loans reprice/mature frequently — asset-light on short end
        'alm_gap_pct': -17.0,       # assets actually more liquid than liabilities
        'gnpa_ratio': 1.60,
        'credit_cost': 1.2,
        'crar_pct': 15.5,
        'rbi_action': 'Gold loan ban Mar–Sep 2024 (lifted). Assay deviations, LTV breach, cash limits.',
        'liquidity_risk_score': 4.5,
        'note': (
            'RBI gold loan ban March 4 – September 19, 2024 (6 months). '
            'Violations: gold purity assaying deviations, cash disbursals exceeding statutory limits, LTV breach. '
            'Gold loan AUM at ban: Rs 23,354 crore → recovered to Rs 43,432 crore (Q3FY26, +18.94% QoQ). '
            'Total loan AUM Rs 90,122 crore (Q2FY26, +35% YoY); portfolio now 74% secured '
            '(gold 38% + home 36%). GNPA improved 2.32% (Mar 2024) → 1.60% (Dec 2025). '
            'CP represents 17.35% of borrowings — moderate but manageable wholesale exposure '
            'given gold loans\' inherent short tenure and high collateral liquidity.'
        ),
    },
    {
        # Oct 17, 2024 disbursal ban — lifted Jan 3, 2025 (11 weeks).
        # WALR 26-28% deemed usurious by RBI.
        'ticker': 'AROHAN.NS',
        'name': 'Arohan Financial Services',
        'entity_type': 'nbfc',
        'status': 'recovering',
        'as_of': '2025-12',
        'total_assets_cr': 8500,
        'funding_bank_pct': 55.0,
        'funding_ncd_pct': 30.0,
        'funding_cp_pct': 5.0,
        'funding_retail_pct': 0.0,
        'funding_ecb_pct': 5.0,
        'funding_securitisation_pct': 5.0,
        'alm_st_liab_pct': 38.0,
        'alm_st_asset_pct': 72.0,  # MFI loans 12-24 month cycle — assets mature quickly
        'alm_gap_pct': -34.0,      # assets short, liabilities longer — less mismatch
        'gnpa_ratio': 1.69,         # Q3FY26; peaked at 2.86% Dec 2024
        'credit_cost': 3.5,
        'crar_pct': 16.0,
        'rbi_action': 'Disbursal ban Oct 17 – Jan 3, 2025. WALR 26-28% (usurious); CARE downgraded A-.',
        'liquidity_risk_score': 5.5,
        'note': (
            'One of four NBFCs hit by RBI in a single day (October 17, 2024). '
            'Violation: WALR of 26-28% deemed usurious; inadequate household income assessment; '
            'Fair Practices Code violations. Ban lifted January 3, 2025 (11 weeks). '
            'CARE downgraded to A-. GNPA peaked at 2.86% (Dec 2024); improved to 1.69% (Q3FY26). '
            'Sector context: microfinance industry PAR 30+ reached 6.2% (FY25); '
            '25% of borrowers had 3+ lenders simultaneously. '
            'Q4FY26 saw first portfolio growth in 7 consecutive quarters — sector turning.'
        ),
    },

    # ── Improving / integration ─────────────────────────────────────────────
    {
        # Acquired DHFL Jun 2021 (Rs 34,250 crore). Legacy wholesale real estate book running off.
        # AUM Rs 85,756 crore (FY25) → crossed Rs 1 lakh crore (FY26). PAT +210% FY26.
        'ticker': 'PIRAMALFIN.NS',
        'name': 'Piramal Finance',
        'entity_type': 'nbfc',
        'status': 'improving',
        'as_of': '2025-03',
        'total_assets_cr': 85756,
        'funding_bank_pct': 40.0,
        'funding_ncd_pct': 35.0,
        'funding_cp_pct': 8.0,
        'funding_retail_pct': 0.0,
        'funding_ecb_pct': 10.0,
        'funding_securitisation_pct': 7.0,
        'alm_st_liab_pct': 30.0,
        'alm_st_asset_pct': 20.0,   # legacy wholesale real estate longer-tenor
        'alm_gap_pct': 10.0,
        'gnpa_ratio': 2.80,
        'credit_cost': 1.8,
        'crar_pct': 17.0,
        'rbi_action': 'None (acquirer of DHFL, the prior crisis entity)',
        'liquidity_risk_score': 4.0,
        'note': (
            'Post-DHFL acquisition integration since June 2021. '
            'Took on DHFL\'s book at a steep discount (Rs 34,250 crore consideration for Rs 87,906 crore claims). '
            'AUM Rs 85,756 crore (FY25); crossed Rs 1 lakh crore (FY26). '
            'Credit cost declining: 1.8% (FY25) → 1.4% (Q1FY26). '
            'PAT: Rs 485 crore (FY25) → Rs 1,506 crore (FY26, +210%). '
            'Legacy wholesale real estate creates some ALM tension (long assets vs shorter liabilities). '
            'Retailisation of book is the strategic direction — reduces both credit cost and ALM mismatch.'
        ),
    },

    # ── Stable reference cases ──────────────────────────────────────────────
    {
        # The structural antidote: retail public deposits (24-28% of borrowings).
        # Insulates against wholesale market freezes unlike DHFL's entirely wholesale model.
        'ticker': 'SHRIRAMFIN.NS',
        'name': 'Shriram Finance',
        'entity_type': 'nbfc',
        'status': 'stable',
        'as_of': '2025-03',
        'total_assets_cr': 263190,
        'funding_bank_pct': 19.0,
        'funding_ncd_pct': 17.0,
        'funding_cp_pct': 0.0,       # no CP — the key structural difference
        'funding_retail_pct': 26.0,  # retail public deposits: sticky, granular, long-duration
        'funding_ecb_pct': 18.0,
        'funding_securitisation_pct': 16.0,
        'alm_st_liab_pct': 22.0,    # retail deposits are stickier and roll more gradually
        'alm_st_asset_pct': 30.0,   # used CVs 2-5yr average
        'alm_gap_pct': -8.0,         # slight asset surplus on short end
        'gnpa_ratio': 4.55,           # gross; used CV is inherently higher GNPA segment
        'credit_cost': 1.7,
        'crar_pct': 20.30,
        'rbi_action': 'None',
        'liquidity_risk_score': 3.0,
        'note': (
            '24-28% retail public deposits — the structural antidote to rollover risk. '
            'No CP issuance. When wholesale markets froze in Sep 2018, Shriram\'s retail deposit base '
            'provided a stable, non-withdrawable funding floor. DHFL had no such buffer. '
            'ECBs (18%) diversify beyond Indian markets. Securitisation (16%) accesses bank '
            'balance sheets at market rates without CP rollover risk. '
            'CRAR 20.30% (Tier I 19.55%); yield on advances 16.74%; CoF 8.79%. '
            'FY25 AUM Rs 2,63,190 crore (+17.05% YoY). GNPA declining trend from peak.'
        ),
    },
    {
        # Best-in-class ALM: 1-12 month gold loans aligned with 1-3yr NCD funding.
        # AUM crossed Rs 1 lakh crore (standalone FY25). GNPA 1.10% (down from 1.88% FY24).
        'ticker': 'MUTHOOTFIN.NS',
        'name': 'Muthoot Finance',
        'entity_type': 'nbfc',
        'status': 'stable',
        'as_of': '2025-12',
        'total_assets_cr': 147552,
        'funding_bank_pct': 30.0,
        'funding_ncd_pct': 50.0,    # mostly retail NCD base — granular and long-dated
        'funding_cp_pct': 5.0,
        'funding_retail_pct': 0.0,  # no deposit access (NBFC), but retail NCD base functions similarly
        'funding_ecb_pct': 10.0,
        'funding_securitisation_pct': 5.0,
        'alm_st_liab_pct': 25.0,
        'alm_st_asset_pct': 75.0,  # gold loans 1-12 months: assets are far more liquid than liabilities
        'alm_gap_pct': -50.0,       # extreme asset surplus on short end — the gold loan structural advantage
        'gnpa_ratio': 1.10,
        'credit_cost': 0.5,
        'crar_pct': 21.96,
        'rbi_action': 'None',
        'liquidity_risk_score': 2.5,
        'note': (
            'Best-in-class ALM: gold loans mature in 1-12 months, aligning naturally with NCD funding. '
            'At 75% LTV with active monitoring, gold collateral covers outstanding principal '
            'even in a 20-25% gold price drawdown. '
            'The structural advantage: in any funding stress, maturing gold loans generate '
            'cash receipts that can repay liabilities without needing to roll over CPs. '
            'Standalone loan AUM crossed Rs 1 lakh crore (FY25); Q3FY26: Rs 1,47,552 crore (+51% YoY). '
            'GNPA 1.10% (from 1.88% FY24). CRAR 21.96%. '
            'The only external risk is RBI regulation of LTV or interest rate caps.'
        ),
    },
    {
        # Wholesale-funded NBFC — the structural Achilles' heel is CP (17% of borrowings).
        # But scale, diversified bank lines, and strong ratings provide a buffer IL&FS lacked.
        'ticker': 'BAJFINANCE.NS',
        'name': 'Bajaj Finance',
        'entity_type': 'nbfc',
        'status': 'stable',
        'as_of': '2025-03',
        'total_assets_cr': 416661,
        'funding_bank_pct': 41.0,
        'funding_ncd_pct': 32.0,
        'funding_cp_pct': 17.0,    # wholesale CP — elevated but manageable via diversification
        'funding_retail_pct': 0.0,
        'funding_ecb_pct': 0.0,
        'funding_securitisation_pct': 10.0,
        'alm_st_liab_pct': 32.0,
        'alm_st_asset_pct': 55.0,  # consumer durables, personal loans — short average tenure
        'alm_gap_pct': -23.0,      # assets more liquid than liabilities
        'gnpa_ratio': 1.10,
        'credit_cost': 1.8,
        'crar_pct': 22.0,
        'rbi_action': 'None',
        'liquidity_risk_score': 3.5,
        'note': (
            'Wholesale-funded (no CASA), so CoF ~8% vs yield ~18% = 10% NIM. '
            'CP at 17% is the Achilles\' heel: an IL&FS-style market freeze would spike CoF '
            'precisely when the consumer loan book is stressed. '
            'Mitigated by: diversified bank lines (41%), strong AAA/AA+ ratings, '
            'large committed undrawn credit facilities, and short consumer loan tenures '
            '(assets mature faster than liabilities, generating cash for repayment). '
            'The cp% is a risk to watch — any NBFC funding stress scenario '
            'should be stress-tested with CoF at 10-11% instead of the current 8%.'
        ),
    },
]


def generate_liquidity_risk(output_dir: Path) -> None:
    df = pd.DataFrame(LIQUIDITY_DATA)
    # Ensure string columns are clean
    for col in ['rbi_action', 'note', 'as_of', 'status', 'entity_type']:
        df[col] = df[col].fillna('')
    path = output_dir / 'liquidity_risk.parquet'
    pq.write_table(pa.Table.from_pandas(df, preserve_index=False), path)
    print(f"  ✓ liquidity_risk.parquet — {len(df)} rows")


if __name__ == '__main__':
    out = Path(__file__).parent.parent / 'public' / 'data'
    out.mkdir(parents=True, exist_ok=True)
    generate_liquidity_risk(out)
