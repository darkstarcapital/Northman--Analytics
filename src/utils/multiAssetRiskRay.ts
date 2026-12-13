import type {
  MultiAssetRiskRayAssessment,
  RiskRayBand,
  RiskRayFactorAssessment,
} from '../types/multiAsset';

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function bandFromScore(score: number | null, completenessPct: number): RiskRayBand {
  if (score === null || completenessPct < 40) return 'Incomplete Data';
  if (score <= 30) return 'Low';
  if (score <= 55) return 'Moderate';
  if (score <= 75) return 'Elevated';
  return 'High';
}

function aggregateFactors(factors: RiskRayFactorAssessment[]): {
  overallScore: number | null;
  dataCompletenessPct: number;
  status: MultiAssetRiskRayAssessment['status'];
} {
  let totalWeight = 0;
  let availableWeight = 0;
  let weightedSum = 0;

  for (const f of factors) {
    totalWeight += f.weight;
    if (f.status === 'AVAILABLE' && f.score !== null) {
      availableWeight += f.weight;
      weightedSum += f.score * f.weight;
    }
  }

  const completeness = totalWeight > 0 ? Math.round((availableWeight / totalWeight) * 100) : 0;
  if (availableWeight === 0) {
    return { overallScore: null, dataCompletenessPct: 0, status: 'UNAVAILABLE' };
  }

  const overallScore = Math.round(weightedSum / availableWeight);
  const status = completeness >= 85 ? 'AVAILABLE' : completeness > 0 ? 'PARTIAL' : 'UNAVAILABLE';
  return { overallScore, dataCompletenessPct: completeness, status };
}

export function evaluateMutualFundRiskRay(input: {
  schemeCode: string;
  broadCategory: string;
  volatilityPct: number | null;
  maxDrawdownPct: number | null;
  downsideCapturePct: number | null;
  sharpeRatio: number | null;
  expenseRatioPct: number | null;
  topHoldingsWeightPct: number | null;
  navAsOfDate: string | null;
  disclosureAsOfDate: string | null;
}): MultiAssetRiskRayAssessment {
  const isDebtFund = input.broadCategory === 'Debt';
  const volFactorScore =
    input.volatilityPct === null
      ? null
      : isDebtFund
        ? clampScore((input.volatilityPct / 6) * 85)
        : clampScore(((input.volatilityPct - 6) / 22) * 85 + 10);

  const ddAbs = input.maxDrawdownPct !== null ? Math.abs(input.maxDrawdownPct) : null;
  const ddScore =
    ddAbs === null
      ? null
      : isDebtFund
        ? clampScore((ddAbs / 8) * 85)
        : clampScore((ddAbs / 45) * 90);

  const downsideScore =
    input.downsideCapturePct === null
      ? null
      : clampScore(((input.downsideCapturePct - 55) / 75) * 80 + 10);

  const sharpeScore =
    input.sharpeRatio === null
      ? null
      : clampScore(85 - input.sharpeRatio * 35);

  const expenseScore =
    input.expenseRatioPct === null
      ? null
      : clampScore((input.expenseRatioPct / 2.25) * 85);

  const concScore =
    input.topHoldingsWeightPct === null
      ? null
      : clampScore(((input.topHoldingsWeightPct - 20) / 60) * 85 + 10);

  const factors: RiskRayFactorAssessment[] = [
    {
      id: 'mf-vol',
      name: 'Annualized NAV Volatility',
      category: 'Market Volatility',
      weight: 25,
      score: volFactorScore,
      valueDisplay: input.volatilityPct !== null ? `${input.volatilityPct.toFixed(2)}%` : 'UNAVAILABLE',
      status: volFactorScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: isDebtFund
        ? 'Measures interest-rate & credit spread sensitivity on daily NAV (scaled for fixed-income funds).'
        : 'Trailing annualized daily NAV standard deviation scaled to category dispersion.',
      source: 'AMFI / MFAPI Daily NAV History',
      asOfDate: input.navAsOfDate,
    },
    {
      id: 'mf-dd',
      name: 'Historical Maximum Drawdown',
      category: 'Tail & Drawdown Risk',
      weight: 25,
      score: ddScore,
      valueDisplay: input.maxDrawdownPct !== null ? `${input.maxDrawdownPct.toFixed(2)}%` : 'UNAVAILABLE',
      status: ddScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Peak-to-trough capital loss sustained across the trailing observation window.',
      source: 'AMFI / MFAPI Daily NAV History',
      asOfDate: input.navAsOfDate,
    },
    {
      id: 'mf-downside',
      name: 'Downside Capture vs Benchmark',
      category: 'Benchmark Protection',
      weight: 18,
      score: downsideScore,
      valueDisplay:
        input.downsideCapturePct !== null ? `${input.downsideCapturePct.toFixed(1)}%` : 'UNAVAILABLE',
      status: downsideScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Measures how severely the scheme participates during negative benchmark sessions (<100% is defensive).',
      source: 'MFAPI NAV vs Benchmark Index',
      asOfDate: input.navAsOfDate,
    },
    {
      id: 'mf-sharpe',
      name: 'Risk-Adjusted Return Efficiency (Sharpe)',
      category: 'Return Efficiency',
      weight: 15,
      score: sharpeScore,
      valueDisplay: input.sharpeRatio !== null ? input.sharpeRatio.toFixed(2) : 'UNAVAILABLE',
      status: sharpeScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Penalizes funds generating poor excess return per unit of realized volatility.',
      source: 'Calculated vs RBI Repo / Risk-Free Rate',
      asOfDate: input.navAsOfDate,
    },
    {
      id: 'mf-ter',
      name: 'Total Expense Ratio Drag',
      category: 'Cost Structure',
      weight: 7,
      score: expenseScore,
      valueDisplay:
        input.expenseRatioPct !== null ? `${input.expenseRatioPct.toFixed(2)}%` : 'UNAVAILABLE',
      status: expenseScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Compounding fee drag; absent unless explicitly disclosed by AMC.',
      source: 'AMC Monthly Scheme Factsheet',
      asOfDate: input.disclosureAsOfDate,
    },
    {
      id: 'mf-conc',
      name: 'Top-10 Portfolio Concentration',
      category: 'Concentration Risk',
      weight: 10,
      score: concScore,
      valueDisplay:
        input.topHoldingsWeightPct !== null ? `${input.topHoldingsWeightPct.toFixed(1)}%` : 'UNAVAILABLE',
      status: concScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Assesses idiosyncratic exposure to top holdings from latest monthly SEBI T+10 portfolio filing.',
      source: 'AMC / SEBI Monthly Portfolio Disclosure',
      asOfDate: input.disclosureAsOfDate,
    },
  ];

  const { overallScore, dataCompletenessPct, status } = aggregateFactors(factors);
  const riskBand = bandFromScore(overallScore, dataCompletenessPct);

  return {
    assetClass: 'mutual_fund',
    modelName: 'NorthMan RiskRay — Mutual Fund Model',
    modelVersion: 'MF-v1.0',
    overallScore,
    riskBand,
    dataCompletenessPct,
    status,
    summary:
      overallScore !== null
        ? `Scored ${overallScore}/100 (${riskBand} Risk) across ${dataCompletenessPct}% weighted factor coverage.`
        : 'Insufficient historical NAV or disclosure depth to compute composite RiskRay score.',
    factors,
    methodologyNote:
      'RiskRay Mutual Fund scores weight volatility, drawdown severity, downside capture, Sharpe efficiency, expense drag, and portfolio concentration separately from equities. Missing AMC disclosures remain UNAVAILABLE rather than defaulted to zero.',
    calculatedAt: new Date().toISOString(),
  };
}

export function evaluateEtfRiskRay(input: {
  symbol: string;
  trackingError1YPct: number | null;
  avgAbsPremiumDiscountPct: number | null;
  avgDailyTurnoverInr: number | null;
  volatilityPct: number | null;
  maxDrawdownPct: number | null;
  asOfDate: string | null;
}): MultiAssetRiskRayAssessment {
  const teScore =
    input.trackingError1YPct === null
      ? null
      : clampScore((input.trackingError1YPct / 2.5) * 85);

  const premScore =
    input.avgAbsPremiumDiscountPct === null
      ? null
      : clampScore((input.avgAbsPremiumDiscountPct / 1.5) * 90);

  // Lower turnover => higher liquidity risk
  const liqScore =
    input.avgDailyTurnoverInr === null
      ? null
      : input.avgDailyTurnoverInr >= 5_00_00_000 // >= ₹5 Cr/day
        ? 15
        : input.avgDailyTurnoverInr >= 1_00_00_000 // >= ₹1 Cr/day
          ? 35
          : input.avgDailyTurnoverInr >= 20_00_000 // >= ₹20L/day
            ? 60
            : 88;

  const volScore =
    input.volatilityPct === null
      ? null
      : clampScore(((input.volatilityPct - 4) / 24) * 85 + 10);

  const ddScore =
    input.maxDrawdownPct === null
      ? null
      : clampScore((Math.abs(input.maxDrawdownPct) / 40) * 90);

  const factors: RiskRayFactorAssessment[] = [
    {
      id: 'etf-te',
      name: 'Annualized Tracking Error vs Benchmark',
      category: 'Replication Fidelity',
      weight: 25,
      score: teScore,
      valueDisplay:
        input.trackingError1YPct !== null ? `${input.trackingError1YPct.toFixed(2)}%` : 'UNAVAILABLE',
      status: teScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Volatility of active NAV return differences against the underlying benchmark index.',
      source: 'AMFI NAV vs Benchmark Index',
      asOfDate: input.asOfDate,
    },
    {
      id: 'etf-prem',
      name: 'Market Price vs NAV Deviation',
      category: 'Arbitrage & Execution Efficiency',
      weight: 25,
      score: premScore,
      valueDisplay:
        input.avgAbsPremiumDiscountPct !== null
          ? `${input.avgAbsPremiumDiscountPct.toFixed(2)}% avg |Δ|`
          : 'UNAVAILABLE',
      status: premScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Measures persistent execution slippage caused by authorized participant creation/redemption friction.',
      source: 'NSE Exchange Price vs AMFI Official NAV',
      asOfDate: input.asOfDate,
    },
    {
      id: 'etf-liq',
      name: 'Exchange Liquidity & Turnover Depth',
      category: 'Liquidity Risk',
      weight: 20,
      score: liqScore,
      valueDisplay:
        input.avgDailyTurnoverInr !== null
          ? `₹${(input.avgDailyTurnoverInr / 1e7).toFixed(2)} Cr`
          : 'UNAVAILABLE',
      status: liqScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Low on-exchange rupee turnover widens bid-ask spreads and increases market impact.',
      source: 'Yahoo Finance / NSE Exchange Volume × Price',
      asOfDate: input.asOfDate,
    },
    {
      id: 'etf-vol',
      name: 'Underlying NAV Volatility',
      category: 'Market Risk',
      weight: 15,
      score: volScore,
      valueDisplay: input.volatilityPct !== null ? `${input.volatilityPct.toFixed(2)}%` : 'UNAVAILABLE',
      status: volScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Annualized daily standard deviation of NAV returns.',
      source: 'AMFI / Exchange Daily Series',
      asOfDate: input.asOfDate,
    },
    {
      id: 'etf-dd',
      name: 'Maximum Peak-to-Trough Drawdown',
      category: 'Tail Risk',
      weight: 15,
      score: ddScore,
      valueDisplay: input.maxDrawdownPct !== null ? `${input.maxDrawdownPct.toFixed(2)}%` : 'UNAVAILABLE',
      status: ddScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Worst cumulative loss observed over the trailing lookback period.',
      source: 'Exchange / AMFI Historical Series',
      asOfDate: input.asOfDate,
    },
  ];

  const { overallScore, dataCompletenessPct, status } = aggregateFactors(factors);
  const riskBand = bandFromScore(overallScore, dataCompletenessPct);

  return {
    assetClass: 'etf',
    modelName: 'NorthMan RiskRay — ETF Execution & Market Model',
    modelVersion: 'ETF-v1.0',
    overallScore,
    riskBand,
    dataCompletenessPct,
    status,
    summary:
      overallScore !== null
        ? `ETF risk index ${overallScore}/100 (${riskBand}) combining replication fidelity, price-to-NAV arbitrage friction, liquidity depth, and volatility.`
        : 'ETF market liquidity and NAV history insufficient for RiskRay scoring.',
    factors,
    methodologyNote:
      'ETF RiskRay evaluates secondary-market execution risks (premium/discount to NAV, turnover liquidity, tracking error) alongside underlying asset volatility.',
    calculatedAt: new Date().toISOString(),
  };
}

export function evaluateBondRiskRay(input: {
  isin: string;
  isSovereign: boolean;
  creditRating: string | null;
  modifiedDurationYears: number | null;
  convexity: number | null;
  creditSpreadBps: number | null;
  remainingYears: number | null;
  issuerDebtToEquity: number | null;
  issuerInterestCoverage: number | null;
  hasLiveSecondaryQuote: boolean;
  asOfDate: string | null;
}): MultiAssetRiskRayAssessment {
  const durScore =
    input.modifiedDurationYears === null
      ? null
      : clampScore((input.modifiedDurationYears / 12) * 85 + 5);

  const ratingUpper = (input.creditRating ?? '').toUpperCase();
  const creditRatingScore = input.isSovereign
    ? 5
    : !ratingUpper
      ? null
      : ratingUpper.includes('AAA') || ratingUpper.includes('SOV')
        ? 12
        : ratingUpper.includes('AA+') || ratingUpper.includes('AA')
          ? 28
          : ratingUpper.includes('AA-') || ratingUpper.includes('A+')
            ? 45
            : ratingUpper.includes('A')
              ? 60
              : ratingUpper.includes('BBB')
                ? 78
                : 92;

  const spreadScore = input.isSovereign
    ? 8
    : input.creditSpreadBps === null
      ? null
      : clampScore((Math.max(0, input.creditSpreadBps) / 350) * 90);

  const levScore = input.isSovereign
    ? null
    : input.issuerDebtToEquity === null
      ? null
      : clampScore((input.issuerDebtToEquity / 4) * 85);

  const covScore = input.isSovereign
    ? null
    : input.issuerInterestCoverage === null
      ? null
      : input.issuerInterestCoverage >= 6
        ? 15
        : input.issuerInterestCoverage >= 3
          ? 38
          : input.issuerInterestCoverage >= 1.5
            ? 65
            : 90;

  // OTC market liquidity / transparency
  const liquidityScore = input.isSovereign
    ? input.hasLiveSecondaryQuote
      ? 15
      : 35
    : input.hasLiveSecondaryQuote
      ? 40
      : 72;

  if (input.isSovereign) {
    const factors: RiskRayFactorAssessment[] = [
      {
        id: 'gov-dur',
        name: 'Interest Rate Sensitivity (Modified Duration)',
        category: 'Rate & Duration Risk',
        weight: 45,
        score: durScore,
        valueDisplay:
          input.modifiedDurationYears !== null
            ? `${input.modifiedDurationYears.toFixed(2)} yrs`
            : 'UNAVAILABLE',
        status: durScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
        explanation: 'Approximate % price change for a 100 bps parallel shift in sovereign yields.',
        source: 'NorthMan Bond Cash-Flow Engine',
        asOfDate: input.asOfDate,
      },
      {
        id: 'gov-conv',
        name: 'Term / Tenor Reinvestment Horizon',
        category: 'Yield Curve Exposure',
        weight: 25,
        score:
          input.remainingYears !== null
            ? clampScore((input.remainingYears / 25) * 85 + 5)
            : null,
        valueDisplay:
          input.remainingYears !== null ? `${input.remainingYears.toFixed(2)} yrs` : 'UNAVAILABLE',
        status: input.remainingYears !== null ? 'AVAILABLE' : 'UNAVAILABLE',
        explanation: 'Longer maturities experience amplified mark-to-market fluctuations during RBI rate cycles.',
        source: 'ISIN Maturity Schedule',
        asOfDate: input.asOfDate,
      },
      {
        id: 'gov-sov',
        name: 'Domestic Sovereign Credit Floor',
        category: 'Credit Risk',
        weight: 15,
        score: 5,
        valueDisplay: 'Sovereign (INR)',
        status: 'AVAILABLE',
        explanation: 'Backed by Government of India / RBI statutory guarantee; negligible default probability in INR.',
        source: 'RBI / Government of India Issuance',
        asOfDate: input.asOfDate,
      },
      {
        id: 'gov-liq',
        name: 'Secondary Market Quote Transparency',
        category: 'Liquidity Risk',
        weight: 15,
        score: liquidityScore,
        valueDisplay: input.hasLiveSecondaryQuote ? 'Quoted Benchmark' : 'OTC NDS-OM (No Direct Print)',
        status: 'AVAILABLE',
        explanation: 'Reflects availability of real-time secondary trade prints vs institutional OTC NDS-OM clearing.',
        source: 'NSE / RBI Reference Market',
        asOfDate: input.asOfDate,
      },
    ];

    const { overallScore, dataCompletenessPct, status } = aggregateFactors(factors);
    const riskBand = bandFromScore(overallScore, dataCompletenessPct);
    return {
      assetClass: 'gsec_tbill',
      modelName: 'NorthMan RiskRay — Sovereign G-Sec & T-Bill Model',
      modelVersion: 'SOV-v1.0',
      overallScore,
      riskBand,
      dataCompletenessPct,
      status,
      summary:
        overallScore !== null
          ? `Sovereign RiskRay ${overallScore}/100 (${riskBand}) driven primarily by Modified Duration & curve tenor.`
          : 'Insufficient maturity/duration data for Sovereign RiskRay.',
      factors,
      methodologyNote:
        'G-Secs and T-Bills carry near-zero INR credit default risk; RiskRay instead isolates interest-rate duration, tenor convexity, and secondary OTC liquidity.',
      calculatedAt: new Date().toISOString(),
    };
  }

  const factors: RiskRayFactorAssessment[] = [
    {
      id: 'bond-rating',
      name: 'Disclosed Credit Rating Tier',
      category: 'Credit & Default Risk',
      weight: 30,
      score: creditRatingScore,
      valueDisplay: input.creditRating ?? 'UNAVAILABLE',
      status: creditRatingScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Based strictly on disclosed agency rating tier; unrated issuances are never assumed AAA.',
      source: 'Exchange / Rating Agency Disclosure',
      asOfDate: input.asOfDate,
    },
    {
      id: 'bond-dur',
      name: 'Interest Rate Duration Exposure',
      category: 'Rate Risk',
      weight: 25,
      score: durScore,
      valueDisplay:
        input.modifiedDurationYears !== null
          ? `${input.modifiedDurationYears.toFixed(2)} yrs`
          : 'UNAVAILABLE',
      status: durScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Measures capital loss per 100 bps upward rate move via discounted cash-flow duration.',
      source: 'NorthMan Bond Cash-Flow Engine',
      asOfDate: input.asOfDate,
    },
    {
      id: 'bond-spread',
      name: 'Credit Spread Over Benchmark G-Sec',
      category: 'Spread Risk',
      weight: 15,
      score: spreadScore,
      valueDisplay:
        input.creditSpreadBps !== null ? `${input.creditSpreadBps} bps` : 'UNAVAILABLE',
      status: spreadScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Wider credit spreads reflect higher market-implied credit or illiquidity premia.',
      source: 'Estimated vs RBI G-Sec Benchmark',
      asOfDate: input.asOfDate,
    },
    {
      id: 'bond-lev',
      name: 'Issuer Leverage (Debt / Equity)',
      category: 'Issuer Balance Sheet',
      weight: 10,
      score: levScore,
      valueDisplay:
        input.issuerDebtToEquity !== null ? `${input.issuerDebtToEquity.toFixed(2)}x` : 'UNAVAILABLE',
      status: levScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Evaluated from verified listed issuer filings when issuer equity linkage exists.',
      source: 'Issuer Financial Filings',
      asOfDate: input.asOfDate,
    },
    {
      id: 'bond-cov',
      name: 'Issuer Interest Coverage Ratio',
      category: 'Debt Service Capacity',
      weight: 10,
      score: covScore,
      valueDisplay:
        input.issuerInterestCoverage !== null
          ? `${input.issuerInterestCoverage.toFixed(2)}x`
          : 'UNAVAILABLE',
      status: covScore !== null ? 'AVAILABLE' : 'UNAVAILABLE',
      explanation: 'Operating EBIT relative to annual interest obligations.',
      source: 'Issuer Financial Filings',
      asOfDate: input.asOfDate,
    },
    {
      id: 'bond-liq',
      name: 'Secondary Corporate Bond Liquidity',
      category: 'Liquidity Risk',
      weight: 10,
      score: liquidityScore,
      valueDisplay: input.hasLiveSecondaryQuote ? 'Exchange Quoted' : 'OTC RFQ / Thin Liquidity',
      status: 'AVAILABLE',
      explanation: 'Indian corporate NCDs frequently trade infrequently on OTC RFQ platforms, creating bid-ask exit risk.',
      source: 'NSE / BSE Debt Market Structure',
      asOfDate: input.asOfDate,
    },
  ];

  const { overallScore, dataCompletenessPct, status } = aggregateFactors(factors);
  const riskBand = bandFromScore(overallScore, dataCompletenessPct);

  return {
    assetClass: 'corporate_bond',
    modelName: 'NorthMan RiskRay — Corporate Debt & NCD Model',
    modelVersion: 'DEBT-v1.0',
    overallScore,
    riskBand,
    dataCompletenessPct,
    status,
    summary:
      overallScore !== null
        ? `Corporate Bond RiskRay ${overallScore}/100 (${riskBand}) across ${dataCompletenessPct}% factor coverage.`
        : 'Credit rating and valuation data unavailable for composite corporate bond RiskRay score.',
    factors,
    methodologyNote:
      'Corporate Debt RiskRay evaluates credit rating, duration sensitivity, spread over G-Sec, issuer leverage/coverage from verified filings, and OTC market liquidity without applying equity volatility metrics.',
    calculatedAt: new Date().toISOString(),
  };
}
