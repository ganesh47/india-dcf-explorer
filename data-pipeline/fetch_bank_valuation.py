"""Generate bank_valuation.parquet — P/BV vs RoE valuation data for Indian banks and NBFCs.

Sources: Company FY25 annual reports, Q4FY25 earnings releases,
RBI Annual Report FY25, NSE/BSE exchange data.

Data vintage: FY25 full year (April 2024 – March 2025) unless noted otherwise.

Valuation model:
  Implied P/BV (Gordon Growth) = (RoE − g) / (Ke − g)
  where:
    g  = sustainable long-run growth (nominal, differs by franchise quality)
    Ke = cost of equity via CAPM: Rf + β × ERP
         Rf  = 6.7% (India 10Y G-Sec yield, mid-2025)
         ERP = 7.0% (India ERP, IncWert / April 2025)
         β varies by franchise quality and regulatory category

  Excess Return = (RoE − Ke) × equity_capital_cr
  premium_discount_pct = (actual_pb / implied_pb − 1) × 100
  When implied_pb ≤ 0 (RoE ≤ g), premium_discount_pct = 999 (recovery/optionality pricing).
"""

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
from pathlib import Path

RF = 6.7      # 10Y G-Sec yield, mid-2025
ERP = 7.0     # India equity risk premium, April 2025 (IncWert)


def _ke(beta: float) -> float:
    return round(RF + beta * ERP, 2)


def _implied_pb(roe: float, g: float, ke: float) -> float:
    denom = ke - g
    if denom <= 0:
        return 0.0
    val = (roe - g) / denom
    return round(max(val, 0.0), 2)


def _premium(pb: float, implied: float) -> float:
    if implied <= 0:
        return 999.0   # sentinel: RoE ≤ g → formula undefined; market prices recovery
    return round((pb / implied - 1) * 100, 1)


VALUATION_DATA = [
    # ── Premium franchise banks ──────────────────────────────────────────────
    {
        # FY25 standalone. HDFC Ltd merger (Apr 2023) absorbed large low-yield mortgage book.
        # NIM compressed from 4.3% (FY23) to 3.46% (FY25 total-assets basis).
        # RoE: 14.4% (FY25 Q4 annualised) vs 16.1% pre-merger FY22.
        # CRAR 19.6% (CET1 17.2%), GNPA 1.33%, RoA 1.94%.
        # β ~ 0.90 (Nifty-adjusted; large-cap defensive). g = 9%.
        'ticker': 'HDFCBANK.NS',
        'name': 'HDFC Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 1220000,
        'book_value_per_share': 578.0,
        'cmp': 1647.0,
        'pb_ratio': 2.85,
        'roe': 14.4,
        'ke': _ke(0.90),
        'sustainable_growth': 9.0,
        'implied_pb': _implied_pb(14.4, 9.0, _ke(0.90)),
        'premium_discount_pct': _premium(2.85, _implied_pb(14.4, 9.0, _ke(0.90))),
        'excess_return_pct': round(14.4 - _ke(0.90), 2),
        'equity_capital_cr': 350000,
        'nim': 3.46,
        'gnpa_ratio': 1.33,
        'crar_pct': 19.6,
        'roa': 1.94,
        'cir': 40.1,
        'credit_cost': 0.42,
        'franchise_quality': 'premium',
        'note': (
            'India\'s largest private bank by assets (₹25+ lakh crore). '
            'HDFC Ltd merger (April 2023) brought ₹7+ lakh crore mortgage assets funded by '
            'market borrowings at 7.5–8.5%, compressing blended NIM from 4.3% (FY23) to 3.46% (FY25). '
            'RoE declined from 16.1% (FY22) to 14.4% (FY25) as the merged balance sheet normalises. '
            'The merger drag is a transitional 3–5 year feature, not a run-rate NIM. '
            'GNPA 1.33%, CRAR 19.6% (CET1 17.2%), credit cost 0.42% — structurally best-in-class. '
            'P/BV compressing from 4.2x (FY19) to 2.85x reflects RoE dilution. '
            'Recovery path: NIM should stabilise at 3.6–3.8% as legacy HDFC borrowings roll off '
            'and CASA franchise delivers its structural advantage.'
        ),
    },
    {
        # FY25 standalone. Transformation complete: exit corporate, pivot to retail.
        # NIM 4.41% (up from 3.2% FY19). RoE 16.3%. GNPA 1.67%, PCR 82%+.
        # β ~1.0 (mid-point private bank). g = 9%.
        'ticker': 'ICICIBANK.NS',
        'name': 'ICICI Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 900000,
        'book_value_per_share': 420.0,
        'cmp': 1120.0,
        'pb_ratio': 2.66,
        'roe': 16.3,
        'ke': _ke(1.00),
        'sustainable_growth': 9.0,
        'implied_pb': _implied_pb(16.3, 9.0, _ke(1.00)),
        'premium_discount_pct': _premium(2.66, _implied_pb(16.3, 9.0, _ke(1.00))),
        'excess_return_pct': round(16.3 - _ke(1.00), 2),
        'equity_capital_cr': 255000,
        'nim': 4.41,
        'gnpa_ratio': 1.67,
        'crar_pct': 16.55,
        'roa': 2.20,
        'cir': 39.5,
        'credit_cost': 0.42,
        'franchise_quality': 'premium',
        'note': (
            'Highest RoA (2.20%) among large Indian banks. A decade of transformation: '
            'GNPA cleaned from 9.97% (FY18 peak) to 1.67% (FY25). '
            'Retail pivot drove NIM from 3.2% (FY19) to 4.41% (FY25). '
            'PCR 82%+ provides forward buffer against credit deterioration. '
            'CIR 39.5% — best-in-class for a large bank (HDFC-level efficiency). '
            'iMobile 16M+ active users; digital origination cost fraction of branch. '
            'P/BV 2.66x vs Gordon implied ~1.55x = ~72% premium. '
            'The premium reflects the demonstrated transformation and sustainable NIM advantage. '
            'Next test: unsecured retail vintage (FY24–26 originations) holding through the credit cycle.'
        ),
    },
    {
        # FY25. Conservative ALM, SME + premium retail. RoE 13.1% ex-KGI divestment gains.
        # P/BV compressed from 5x (FY22) to 2.56x after RoE dilution + RBI digital ban + leadership change.
        # β ~0.80 (historically defensive). g = 8%.
        'ticker': 'KOTAKBANK.NS',
        'name': 'Kotak Mahindra Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 408000,
        'book_value_per_share': 792.0,
        'cmp': 2030.0,
        'pb_ratio': 2.56,
        'roe': 13.1,
        'ke': _ke(0.80),
        'sustainable_growth': 8.0,
        'implied_pb': _implied_pb(13.1, 8.0, _ke(0.80)),
        'premium_discount_pct': _premium(2.56, _implied_pb(13.1, 8.0, _ke(0.80))),
        'excess_return_pct': round(13.1 - _ke(0.80), 2),
        'equity_capital_cr': 185000,
        'nim': 4.96,
        'gnpa_ratio': 1.42,
        'crar_pct': 22.2,
        'roa': 2.36,
        'cir': 47.8,
        'credit_cost': 0.46,
        'franchise_quality': 'premium',
        'note': (
            'NIM 4.96% — highest among large banks. GNPA 1.42% — best-in-class credit culture '
            'through every credit cycle since IPO (FY10). CRAR 22.2% reflects ultra-conservative capital. '
            'P/BV compressed from 5x (FY22 peak) to 2.56x as three factors converged: '
            '(1) RoE fell to 13.1% ex-KGI gains (from 17–18% historical), '
            '(2) RBI digital onboarding restrictions (Apr 2023) forced costlier branch acquisition, '
            '(3) Uday Kotak founder departure (Sep 2023) removed the premium for his stewardship. '
            'Gordon implied P/BV ~1.19x (with Ke 12.3%, g 8%) = 115% franchise premium. '
            'The market is pricing an eventual normalisation of RoE to 16%+ under Ashok Vaswani — '
            'if that materialises, 2.56x looks cheap relative to a historical 3.5–5x range.'
        ),
    },

    # ── Solid franchise banks ────────────────────────────────────────────────
    {
        # FY25. Citi India acquisition adds high-yield credit card book (₹26,000 cr). CIR elevated.
        # β ~1.0. g = 8%. GNPA 1.28%, CRAR 17.07%.
        'ticker': 'AXISBANK.NS',
        'name': 'Axis Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 355000,
        'book_value_per_share': 570.0,
        'cmp': 1148.0,
        'pb_ratio': 2.02,
        'roe': 15.1,
        'ke': _ke(1.00),
        'sustainable_growth': 8.0,
        'implied_pb': _implied_pb(15.1, 8.0, _ke(1.00)),
        'premium_discount_pct': _premium(2.02, _implied_pb(15.1, 8.0, _ke(1.00))),
        'excess_return_pct': round(15.1 - _ke(1.00), 2),
        'equity_capital_cr': 192000,
        'nim': 3.98,
        'gnpa_ratio': 1.28,
        'crar_pct': 17.07,
        'roa': 1.80,
        'cir': 46.2,
        'credit_cost': 0.55,
        'franchise_quality': 'solid',
        'note': (
            'Post-transformation franchise with improving fundamentals. '
            'Citi India acquisition added prime credit card book — high-yield, low-risk borrowers. '
            'GNPA 1.28% = cleanest among large private banks outside ICICI/Kotak. '
            'P/BV 2.02x vs Gordon implied ~1.25x = 62% premium. '
            'Premium reflects successful cleanup of FY17–21 corporate NPA cycle '
            'and Citi acquisition quality. '
            'CIR 46.2% elevated by integration costs; expected to compress to 43–44% by FY26 '
            'as Citi synergies materialise. '
            'The gap vs HDFC/ICICI P/BV (2.0x vs 2.7–2.9x) at comparable RoE '
            'reflects Axis\'s shorter premium track record, not current execution.'
        ),
    },
    {
        # FY25. India's largest bank. Structural drag: 22,000 branches, PSL mandates, CRR/SLR.
        # Reported RoE 19.87% is leverage-inflated (equity base thin); normalised RoA 1.10%.
        # Using normalised RoE ~14% for Gordon formula. β ~1.15. g = 6%.
        'ticker': 'SBIN.NS',
        'name': 'SBI',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 710000,
        'book_value_per_share': 530.0,
        'cmp': 793.0,
        'pb_ratio': 1.50,
        'roe': 14.0,   # normalised: RoA 1.1% × leverage ~14x (excludes leverage-inflation of 19.87%)
        'ke': _ke(1.15),
        'sustainable_growth': 6.0,
        'implied_pb': _implied_pb(14.0, 6.0, _ke(1.15)),
        'premium_discount_pct': _premium(1.50, _implied_pb(14.0, 6.0, _ke(1.15))),
        'excess_return_pct': round(14.0 - _ke(1.15), 2),
        'equity_capital_cr': 380000,
        'nim': 3.22,
        'gnpa_ratio': 1.80,
        'crar_pct': 14.3,
        'roa': 1.10,
        'cir': 55.4,
        'credit_cost': 0.42,
        'franchise_quality': 'solid',
        'note': (
            'Reported RoE 19.87% (FY25) is leverage-inflated; RoA of 1.10% is the cleaner metric. '
            'PSL mandates (40% of ANBC), CRR (3.0% earning 0%), SLR (18% at G-sec yields) '
            'create ~100 bps structural NIM drag vs private banks. '
            'CIR 55.4% vs HDFC\'s 40% = structural gap from 22,000 branches + 2.3 lakh employees. '
            'GNPA recovery from 14.6% peak (FY18) to 1.80% (FY25) is the credit cost bull case. '
            'P/BV 1.50x vs Gordon implied ~0.89x with Ke 14.75%, g 6% = 69% premium. '
            'The premium reflects scale (₹60+ lakh crore assets), government backing, '
            'and deep credit cycle improvement. '
            'Historical P/BV range FY15–FY25: 0.86x (trough FY16) to 1.51x (FY25 peak). '
            'The permanent PSU discount vs HDFC/ICICI (1.5x vs 2.7–2.9x) '
            'reflects CIR structural drag + government ownership constraints.'
        ),
    },
    {
        # AU SFB FY25. High NIM SFB with growth premium. β 1.05. g = 8%.
        'ticker': 'AUBANK.NS',
        'name': 'AU Small Finance Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 62000,
        'book_value_per_share': 215.0,
        'cmp': 610.0,
        'pb_ratio': 2.84,
        'roe': 12.0,
        'ke': _ke(1.05),
        'sustainable_growth': 8.0,
        'implied_pb': _implied_pb(12.0, 8.0, _ke(1.05)),
        'premium_discount_pct': _premium(2.84, _implied_pb(12.0, 8.0, _ke(1.05))),
        'excess_return_pct': round(12.0 - _ke(1.05), 2),
        'equity_capital_cr': 16800,
        'nim': 5.80,
        'gnpa_ratio': 1.88,
        'crar_pct': 20.83,
        'roa': 1.72,
        'cir': 63.0,
        'credit_cost': 1.10,
        'franchise_quality': 'solid',
        'note': (
            'High-NIM Small Finance Bank (SFB) with aspirations for universal banking licence. '
            'NIM 5.8% from predominantly SME/vehicle/affordable housing book. '
            'P/BV 2.84x despite only 12% RoE = large growth premium. '
            'The SFB model: heavy branch + digital investment in years 1–10 (CIR 63% elevated) '
            'to build retail deposits from zero; then leverage kicks in and RoE accelerates. '
            'Gordon implied P/BV ~0.67x (Ke 14.05%, g 8%) → actual 2.84x = 325% franchise premium. '
            'The premium is almost entirely a trajectory bet: '
            'if CIR falls to 50% and credit cost to 0.7% (as book matures), '
            'RoE could reach 18–20% → then 2.84x would look cheap retroactively.'
        ),
    },

    # ── Turnaround / recovering banks ────────────────────────────────────────
    {
        # Q4FY25. Double shock: derivatives mis-marking ₹1,979 cr + MFI credit stress.
        # Full-year RoE 4.0% (Q4FY25 net loss ₹2,329 cr). Recovery Q1FY27: profit ₹1,037 cr.
        # β ~1.4 (high idiosyncratic risk). g = 6%.
        'ticker': 'INDUSINDBK.NS',
        'name': 'IndusInd Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 78000,
        'book_value_per_share': 843.0,
        'cmp': 870.0,
        'pb_ratio': 1.03,
        'roe': 4.0,
        'ke': _ke(1.40),
        'sustainable_growth': 6.0,
        'implied_pb': _implied_pb(4.0, 6.0, _ke(1.40)),
        'premium_discount_pct': _premium(1.03, _implied_pb(4.0, 6.0, _ke(1.40))),
        'excess_return_pct': round(4.0 - _ke(1.40), 2),
        'equity_capital_cr': 46000,
        'nim': 3.93,
        'gnpa_ratio': 3.10,
        'crar_pct': 16.5,
        'roa': 0.46,
        'cir': 54.0,
        'credit_cost': 2.50,
        'franchise_quality': 'turnaround',
        'note': (
            'Double shock: ₹1,979 crore derivatives mis-marking (known Dec 2023, disclosed Mar 2025) '
            'compounding MFI sector stress (PAR 30+ peaked at 7%+ in key geographies). '
            'Q4FY25 net loss ₹2,329 crore; full-year RoE 4.0%. '
            'GNPA 3.10% (+88 bps QoQ in Q4FY25), NIM 3.93% (fallen from 4.26% early FY25). '
            'Gordon formula gives negative implied P/BV (RoE 4% < g 6%) — '
            'the 1.03x market price is pure recovery option, not current-return valuation. '
            'Market is pricing normalised RoE of ~14% in FY27: '
            '(14 − 6) / (16.5 − 6) = 8/10.5 = 0.76x → at 1.03x, '
            'market prices ~35% premium to even the recovery fair value = governance + execution risk. '
            'Recovery evidence: Q1FY27 net profit ₹1,037 crore; CRAR 17.15%; '
            'new CEO Rajiv Anand (ex-Axis Deputy MD). '
            'The open question: does compound governance + credit stress imply permanent franchise impairment?'
        ),
    },
    {
        # FY25. Reconstruction scheme survivor. AT1 write-off ₹8,415 cr (Mar 2020).
        # NIM 2.70% (rebuilt from near-zero). RoE 5.1%. P/BV 1.33x = recovery optionality.
        # β ~1.5 (high residual uncertainty). g = 5%.
        'ticker': 'YESBANK.NS',
        'name': 'Yes Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 65000,
        'book_value_per_share': 15.8,
        'cmp': 21.0,
        'pb_ratio': 1.33,
        'roe': 5.1,
        'ke': _ke(1.50),
        'sustainable_growth': 5.0,
        'implied_pb': _implied_pb(5.1, 5.0, _ke(1.50)),
        'premium_discount_pct': _premium(1.33, _implied_pb(5.1, 5.0, _ke(1.50))),
        'excess_return_pct': round(5.1 - _ke(1.50), 2),
        'equity_capital_cr': 43000,
        'nim': 2.70,
        'gnpa_ratio': 1.60,
        'crar_pct': 17.0,
        'roa': 0.50,
        'cir': 74.0,
        'credit_cost': 0.80,
        'franchise_quality': 'turnaround',
        'note': (
            'Peak P/BV: ~4x (Aug 2018 at stock price ₹404). '
            'Trough: ~0.03x (Mar 2020 at ₹5.55 moratorium price). '
            'AT1 bond write-down: ₹8,415 crore (Mar 2020) — at a stroke wiped out AT1 holders. '
            'RBI reconstruction: SBI consortium infused ₹10,000 crore; stock diluted 8x. '
            'FY25 recovery: GNPA 1.60% (the book is genuinely clean now), NIM 2.70% (rebuilding). '
            'CIR 74% = 30+ points above a healthy franchise; fixed cost on a shrinking asset base. '
            'Gordon formula: RoE (5.1%) ≈ g (5%) → formula gives ~0.01x; actual 1.33x = optionality premium. '
            'P/BV 1.33x is NOT value — it is the market pricing: '
            '(a) probability-weighted recovery to 12–14% RoE over 5 years, '
            '(b) franchise option value (name, branches, customers). '
            'The 2020 AT1 write-down is a permanent reminder: RBI can use AT1 as a bail-in tool.'
        ),
    },
    {
        # FY25. High-NIM SFB with MFI concentration. Credit cost spike FY22 → GNPA 4.71%.
        # β ~1.3. g = 7%.
        'ticker': 'BANDHANBNK.NS',
        'name': 'Bandhan Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 22000,
        'book_value_per_share': 110.0,
        'cmp': 158.0,
        'pb_ratio': 0.97,  # below book: credit cost absorption + franchise uncertainty
        'roe': 11.6,
        'ke': _ke(1.30),
        'sustainable_growth': 7.0,
        'implied_pb': _implied_pb(11.6, 7.0, _ke(1.30)),
        'premium_discount_pct': _premium(0.97, _implied_pb(11.6, 7.0, _ke(1.30))),
        'excess_return_pct': round(11.6 - _ke(1.30), 2),
        'equity_capital_cr': 14000,
        'nim': 6.70,
        'gnpa_ratio': 4.71,
        'crar_pct': 19.0,
        'roa': 1.50,
        'cir': 44.5,
        'credit_cost': 4.00,
        'franchise_quality': 'turnaround',
        'note': (
            'NIM 6.70% — highest nominal spread in the bank universe — '
            'but credit cost 4.00% absorbs most of the advantage. '
            'Q2FY22 net loss ₹3,008 crore on provisions ₹5,578 crore (from ₹380 crore a year prior). '
            'GNPA peaked at 10.8% (Q2FY22) from MFI stress in Assam + West Bengal. '
            'Peak P/BV: 3.13x (FY21). Current: 0.97x — below book. '
            'Gordon implied ~0.52x (Ke 15.8%, g 7%): actual 0.97x = 87% premium over even the stressed implied. '
            'The market is pricing recovery of credit cost from 4% → 2%, which would lift RoE to 14–16%. '
            'FY25 NPA sale to ARCs: ₹6,931 crore (approved Nov 2025) — book cleanup in progress. '
            'The turnaround thesis: NIM 6.7% can absorb 5% credit cost and still earn positive spread; '
            'diversification into housing and micro-LAP reduces MFI concentration over time.'
        ),
    },
    {
        # FY25. High NIM, high CIR, low RoE. RoE 3.9% < g 8% = negative implied P/BV.
        # Market prices recovery to 10%+ RoE as deposit franchise matures.
        # β ~1.25. g = 8%.
        'ticker': 'IDFCFIRSTB.NS',
        'name': 'IDFC First Bank',
        'entity_type': 'bank',
        'as_of': '2025-03',
        'market_cap_cr': 46000,
        'book_value_per_share': 82.0,
        'cmp': 69.0,
        'pb_ratio': 0.85,  # below book
        'roe': 3.9,
        'ke': _ke(1.25),
        'sustainable_growth': 8.0,
        'implied_pb': _implied_pb(3.9, 8.0, _ke(1.25)),
        'premium_discount_pct': _premium(0.85, _implied_pb(3.9, 8.0, _ke(1.25))),
        'excess_return_pct': round(3.9 - _ke(1.25), 2),
        'equity_capital_cr': 30000,
        'nim': 6.09,
        'gnpa_ratio': 1.87,
        'crar_pct': 16.0,
        'roa': 0.43,
        'cir': 72.0,
        'credit_cost': 2.00,
        'franchise_quality': 'turnaround',
        'note': (
            'Below-book at 0.85x P/BV. RoE 3.9% < g 8% → Gordon formula gives negative implied P/BV. '
            'The market price is not a current-return valuation but a trajectory bet. '
            'NIM 6.09% is structurally strong (consumer loans + housing + MSME mix). '
            'CIR 72% = investment phase: building retail deposits from zero after IDFC Ltd merger '
            'requires heavy branch + digital spending that precedes the revenue harvest. '
            'Credit cost 2.0% elevated by MFI/consumer stress in FY25. '
            'The recovery requires: CIR falling to 55–60% (3–5 years) + credit cost normalising to ~1%. '
            'At 12% normalised RoE: (12−8)/(15.45−8) = 4/7.45 = 0.54x implied. '
            'At 0.85x actual, market prices 57% premium above even the recovery-state implied value — '
            'which is the optionality premium for the high-NIM franchise if execution delivers.'
        ),
    },

    # ── NBFCs ────────────────────────────────────────────────────────────────
    {
        # FY25. Consumer durables + personal loans + housing. AUM Rs 4.16 lakh crore (+26% YoY).
        # Net profit ₹16,779 crore (+16.1% YoY). GNPA 0.96%. RoE ~19.1% (Q4 annualised).
        # β ~0.95 (diversified consumer NBFC). g = 10%.
        'ticker': 'BAJFINANCE.NS',
        'name': 'Bajaj Finance',
        'entity_type': 'nbfc',
        'as_of': '2025-03',
        'market_cap_cr': 605000,
        'book_value_per_share': 1412.0,
        'cmp': 8620.0,
        'pb_ratio': 6.11,
        'roe': 19.1,
        'ke': _ke(0.95),
        'sustainable_growth': 10.0,
        'implied_pb': _implied_pb(19.1, 10.0, _ke(0.95)),
        'premium_discount_pct': _premium(6.11, _implied_pb(19.1, 10.0, _ke(0.95))),
        'excess_return_pct': round(19.1 - _ke(0.95), 2),
        'equity_capital_cr': 92000,
        'nim': 11.0,
        'gnpa_ratio': 0.96,
        'crar_pct': 22.0,
        'roa': 4.40,
        'cir': 33.0,
        'credit_cost': 1.80,
        'franchise_quality': 'premium',
        'note': (
            'Highest P/BV in the Indian financial universe at 6.11x. '
            'AUM ₹4.16 lakh crore (FY25, +26% YoY); 100M+ customer relationships. '
            'Net profit ₹16,779 crore (+16.1% YoY). GNPA 0.96% — lowest among large-scale lenders. '
            'CIR 33% unmatched: 300+ product categories on a shared technology platform; '
            'marginal cost of adding a new product is near zero. '
            'NIM 11% from high-yield consumer book (consumer durables, personal loans, EMI). '
            'Gordon implied P/BV at g=10%, Ke=13.4%: (19.1−10)/(13.4−10) = 9.1/3.4 = 2.68x. '
            'Actual 6.11x = 128% premium. The premium encodes: '
            '(1) Duration of excess returns (market expects 15+ years of outperformance), '
            '(2) Platform moat (proprietary scoring, 300+ products), '
            '(3) RoE durability through multiple credit cycles. '
            'Risk: CP 17% of borrowings — a wholesale market freeze spikes CoF 100–150 bps. '
            'FY26 guidance: RoA 4.4–4.6%, RoE 19–20%.'
        ),
    },
    {
        # Q3FY26 (Dec 2025). Gold loans 1-12 month tenure. Best-in-class ALM. No CP.
        # AUM ₹1.47 lakh crore (+51% YoY). GNPA ~0% (gold collateral covers 100% of principal at 75% LTV).
        # RoE 18.2%. β ~0.90. g = 9%.
        'ticker': 'MUTHOOTFIN.NS',
        'name': 'Muthoot Finance',
        'entity_type': 'nbfc',
        'as_of': '2025-12',
        'market_cap_cr': 108000,
        'book_value_per_share': 696.0,
        'cmp': 2020.0,
        'pb_ratio': 2.90,
        'roe': 18.2,
        'ke': _ke(0.90),
        'sustainable_growth': 9.0,
        'implied_pb': _implied_pb(18.2, 9.0, _ke(0.90)),
        'premium_discount_pct': _premium(2.90, _implied_pb(18.2, 9.0, _ke(0.90))),
        'excess_return_pct': round(18.2 - _ke(0.90), 2),
        'equity_capital_cr': 38000,
        'nim': 10.3,
        'gnpa_ratio': 0.0,    # gold collateral fully covers principal at 75% LTV
        'crar_pct': 21.96,
        'roa': 5.50,
        'cir': 25.0,
        'credit_cost': 0.50,
        'franchise_quality': 'premium',
        'note': (
            'Best-in-class ALM: 1-12 month gold loans match NCD liabilities in duration. '
            'At 75% LTV, gold collateral covers principal even in a 20–25% gold price drawdown. '
            'AUM ₹1.47 lakh crore (Q3FY26, +51% YoY). Standalone loan AUM crossed ₹1L cr in FY25. '
            'GNPA effectively 0%: gold collateral self-liquidates at auction with RBI mandate. '
            'CIR 25% = most efficient NBFC in India (lower than Bajaj Finance). '
            'RoE 18.2%, RoA 5.5% — both sector-leading for a lender of scale. '
            'Gordon implied P/BV: (18.2−9)/(13.0−9) = 9.2/4.0 = 2.30x. '
            'Actual 2.90x = 26% premium — modest vs Bajaj (128%) because '
            'gold lending is a single-product concentration (RBI LTV cap risk, interest rate cap risk). '
            'The only external risk: RBI imposing lower LTV (currently 75%) or rate caps on gold loans.'
        ),
    },
    {
        # FY25. Retail public deposits 26%. No CP. Used CVs. AUM ₹2.63 lakh crore.
        # β ~1.0 (NBFC; CV cycle risk). g = 8%.
        'ticker': 'SHRIRAMFIN.NS',
        'name': 'Shriram Finance',
        'entity_type': 'nbfc',
        'as_of': '2025-03',
        'market_cap_cr': 108000,
        'book_value_per_share': 585.0,
        'cmp': 630.0,
        'pb_ratio': 2.87,
        'roe': 16.7,
        'ke': _ke(1.00),
        'sustainable_growth': 8.0,
        'implied_pb': _implied_pb(16.7, 8.0, _ke(1.00)),
        'premium_discount_pct': _premium(2.87, _implied_pb(16.7, 8.0, _ke(1.00))),
        'excess_return_pct': round(16.7 - _ke(1.00), 2),
        'equity_capital_cr': 52000,
        'nim': 8.9,
        'gnpa_ratio': 4.55,
        'crar_pct': 20.3,
        'roa': 3.25,
        'cir': 35.0,
        'credit_cost': 1.70,
        'franchise_quality': 'solid',
        'note': (
            '24–28% retail public deposits — structural antidote to rollover risk. '
            'No CP issuance. When wholesale markets froze (Sep 2018), '
            'Shriram\'s deposit base provided a non-withdrawable funding floor that DHFL lacked. '
            'AUM ₹2.63 lakh crore (FY25, +17% YoY). RoE 16.7%, RoA 3.25%. '
            'GNPA 4.55% reflects the inherently higher default rate in used CV segment '
            '(first-time owners, lower CIBIL) — priced into yield (WALR ~16.7%). '
            'NIM 8.9% from used CV + gold-backed + MSME mix. CIR 35%. '
            'Gordon implied P/BV: (16.7−8)/(13.7−8) = 8.7/5.7 = 1.53x. '
            'Actual 2.87x = 88% premium — reflecting unique retail deposit franchise '
            'and used CV segment dominance (high barriers to entry, stable market share). '
            'CRAR 20.3% (Tier I 19.55%) provides capital flexibility.'
        ),
    },
]


def generate_bank_valuation(output_dir: Path) -> None:
    df = pd.DataFrame(VALUATION_DATA)
    for col in ['note', 'franchise_quality', 'as_of', 'entity_type']:
        df[col] = df[col].fillna('')
    path = output_dir / 'bank_valuation.parquet'
    pq.write_table(pa.Table.from_pandas(df, preserve_index=False), path)
    print(f'  ✓ bank_valuation.parquet — {len(df)} rows')


if __name__ == '__main__':
    out = Path(__file__).parent.parent / 'public' / 'data'
    out.mkdir(parents=True, exist_ok=True)
    generate_bank_valuation(out)
