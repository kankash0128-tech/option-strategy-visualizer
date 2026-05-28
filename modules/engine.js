/**
 * OPTS Option Analytics & Strategy Calculation Engine
 */

import { stdNormCdf } from './parser.js';

// Standard Nifty Lot Size
const LOT_SIZE = 50;

/**
 * Standard Normal Probability Density Function (PDF)
 */
function normPdf(x) {
  return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
}

/**
 * Calculates options Greeks (Delta, Gamma, Vega, Theta) for a single leg.
 * 
 * @returns {Object} { delta, gamma, vega, theta }
 */
export function calculateLegGreeks(S, strike, T, r, sig, type, action, qty) {
  const direction = action === 'BUY' ? 1 : -1;
  const lotQty = qty * direction;

  if (T <= 0 || sig <= 0) {
    return { delta: 0, gamma: 0, vega: 0, theta: 0 };
  }

  const d1 = (Math.log(S / strike) + (r + (sig * sig) / 2) * T) / (sig * Math.sqrt(T));
  const d2 = d1 - sig * Math.sqrt(T);

  const nPrimeD1 = normPdf(d1);

  let delta = 0;
  let theta = 0;

  if (type === 'CE') {
    delta = stdNormCdf(d1);
    theta = -(S * nPrimeD1 * sig) / (2 * Math.sqrt(T)) - r * strike * Math.exp(-r * T) * stdNormCdf(d2);
  } else {
    delta = stdNormCdf(d1) - 1;
    theta = -(S * nPrimeD1 * sig) / (2 * Math.sqrt(T)) + r * strike * Math.exp(-r * T) * stdNormCdf(-d2);
  }

  const gamma = nPrimeD1 / (S * sig * Math.sqrt(T));
  const vega = (S * Math.sqrt(T) * nPrimeD1) / 100;

  return {
    delta: delta * lotQty,
    gamma: gamma * lotQty,
    // Cash Greeks: multiply per-unit Greeks by LOT_SIZE (50) to represent cash impact
    vega: vega * lotQty * LOT_SIZE,
    theta: (theta / 365) * lotQty * LOT_SIZE // Daily cash time decay
  };
}

/**
 * Calculates the Profit & Loss for a single option leg at a given underlying spot price at expiry.
 * 
 * @param {number} S - Spot price at expiry
 * @param {Object} leg - Option leg { strike, type ('CE'|'PE'), action ('BUY'|'SELL'), premium, qty }
 * @returns {number} Net P&L per unit (to get actual cash, multiply by LOT_SIZE)
 */
export function calculateLegPnl(S, leg) {
  const { strike, type, action, premium, qty } = leg;
  let pnl = 0;

  if (type === 'CE') {
    // Call Option
    const intrinsic = Math.max(0, S - strike);
    if (action === 'BUY') {
      pnl = intrinsic - premium;
    } else {
      pnl = premium - intrinsic;
    }
  } else {
    // Put Option
    const intrinsic = Math.max(0, strike - S);
    if (action === 'BUY') {
      pnl = intrinsic - premium;
    } else {
      pnl = premium - intrinsic;
    }
  }

  return pnl * qty;
}

/**
 * Calculates the aggregated strategy P&L over a list of legs at a specific spot price.
 * 
 * @param {number} S 
 * @param {Array} legs 
 * @returns {number} Aggregate P&L in currency (multiplied by LOT_SIZE)
 */
export function calculateStrategyPnl(S, legs) {
  let totalPnlPerUnit = 0;
  for (const leg of legs) {
    totalPnlPerUnit += calculateLegPnl(S, leg);
  }
  return totalPnlPerUnit * LOT_SIZE;
}

/**
 * Performs a comprehensive mathematical analysis of an options strategy configuration.
 * 
 * @param {Array} legs - Array of active option legs
 * @param {number} spot - Current spot price of the underlying
 * @param {number} iv - Annual implied volatility in percent (e.g. 15)
 * @param {number} daysToExpiry - Days remaining
 * @returns {Object} Strategy Analysis Report
 */
export function analyzeStrategy(legs, spot, iv, daysToExpiry) {
  if (!legs || legs.length === 0) {
    return {
      maxProfit: 0,
      maxLoss: 0,
      riskRewardStr: "N/A",
      riskRewardRatio: 0,
      breakevens: [],
      pop: 0,
      capital: 0,
      qualityScore: 0,
      chartData: []
    };
  }

  // Determine pricing scan bounds: standard 2.5 Standard Deviations around spot
  const sig = iv / 100;
  const t = daysToExpiry / 365;
  const sd = spot * sig * Math.sqrt(t || 1/365);
  
  const scanMin = Math.max(0, spot - 2.5 * sd);
  const scanMax = spot + 2.5 * sd;
  const scanStep = (scanMax - scanMin) / 160; // 160 increments

  // Build key evaluation points (including exact spot, strikes, and grid values for precision)
  const evaluationPointsSet = new Set([spot, scanMin, scanMax]);
  
  // Always include standard steps
  for (let i = 0; i <= 160; i++) {
    evaluationPointsSet.add(scanMin + i * scanStep);
  }
  // Always include exact strikes of the legs to capture the sharp bends (vertices) in the payoff
  for (const leg of legs) {
    evaluationPointsSet.add(leg.strike);
  }

  // Convert to sorted array
  const evaluationPoints = Array.from(evaluationPointsSet).sort((a, b) => a - b);
  
  // Calculate P&L for all points
  const chartData = evaluationPoints.map(S => ({
    spot: S,
    pnl: calculateStrategyPnl(S, legs)
  }));

  // Analyze bounds to identify Max Profit and Max Loss
  // Check critical points: leg strikes and extreme values
  const extremeLow = 0;
  const extremeHigh = spot * 2; // Check deep OTM high price
  
  const criticalPoints = [...legs.map(l => l.strike), extremeLow, extremeHigh, spot];
  const pnlValues = criticalPoints.map(S => calculateStrategyPnl(S, legs));
  
  let maxProfit = -Infinity;
  let maxLoss = Infinity;
  
  // Also scan all chart data points for high precision
  for (const item of chartData) {
    if (item.pnl > maxProfit) maxProfit = item.pnl;
    if (item.pnl < maxLoss) maxLoss = item.pnl;
  }

  // Detect unlimited bounds
  const pnlAtZero = calculateStrategyPnl(0, legs);
  const pnlAtFarHigh = calculateStrategyPnl(spot * 4, legs);
  
  // Heuristics for unlimited profiles
  const isProfitUnlimited = (pnlAtFarHigh > maxProfit + 1000) || (legs.some(l => l.action === 'BUY' && l.type === 'CE') && !legs.some(l => l.action === 'SELL' && l.type === 'CE'));
  const isLossUnlimited = (pnlAtFarHigh < maxLoss - 1000) || (legs.some(l => l.action === 'SELL' && l.type === 'CE') && !legs.some(l => l.action === 'BUY' && l.type === 'CE'));

  // Refine outcomes based on boundaries
  if (isProfitUnlimited) maxProfit = Infinity;
  if (isLossUnlimited) maxLoss = -Infinity;
  
  // Cap zero boundary losses if they don't go below
  if (pnlAtZero < maxLoss && !isLossUnlimited) maxLoss = pnlAtZero;

  // Extract Breakeven Points (exact crossings of P&L = 0)
  const breakevens = [];
  for (let i = 0; i < chartData.length - 1; i++) {
    const p1 = chartData[i];
    const p2 = chartData[i + 1];
    
    if ((p1.pnl < 0 && p2.pnl >= 0) || (p1.pnl > 0 && p2.pnl <= 0)) {
      // Linear interpolation for exact strike crossing
      const fraction = (0 - p1.pnl) / (p2.pnl - p1.pnl);
      const strikeCrossing = p1.spot + fraction * (p2.spot - p1.spot);
      breakevens.push(Math.round(strikeCrossing * 100) / 100);
    }
  }

  // Calculate Risk-to-Reward ratio
  let riskRewardStr = "N/A";
  let riskRewardRatio = 0;
  
  if (maxProfit === Infinity) {
    riskRewardStr = "1 : Unlimited";
    riskRewardRatio = 10; // high score proxy
  } else if (maxLoss === -Infinity) {
    riskRewardStr = "Unlimited : 1";
    riskRewardRatio = 0.1;
  } else if (maxLoss >= 0) {
    riskRewardStr = "Risk-Free";
    riskRewardRatio = 100;
  } else {
    const absLoss = Math.abs(maxLoss);
    const ratio = maxProfit / absLoss;
    riskRewardRatio = ratio;
    riskRewardStr = `1 : ${ratio.toFixed(1)}`;
  }

  // Determine Hedged status
  const isHedged = (maxLoss !== -Infinity);

  // Calculate Indicative Capital Requirement
  let capital = 0;
  let buyPremiums = 0;
  let shortLegsCount = 0;
  
  for (const leg of legs) {
    const cost = leg.premium * leg.qty * LOT_SIZE;
    if (leg.action === 'BUY') {
      buyPremiums += cost;
    } else {
      shortLegsCount += leg.qty;
    }
  }

  if (shortLegsCount === 0) {
    // Debit strategy (just buying): Capital = Net Premium Paid
    capital = buyPremiums;
  } else {
    // Credit or Short strategy: Short margin is required
    // Indian Market Heuristic:
    // Base short margin ≈ ₹1,20,000 per short lot.
    // If hedged (maxLoss is finite), base margin drops to ₹40,000 per lot + Max Potential Loss.
    const baseShortMargin = isHedged ? 42000 : 120000;
    capital = (shortLegsCount * baseShortMargin) + buyPremiums;
    if (isHedged && maxLoss < 0) {
      capital += Math.abs(maxLoss);
    }
  }
  
  // Minimum capital floor to represent standard broker accounts
  capital = Math.max(5000, Math.round(capital));

  // Compute Probability of Profit (PoP)
  const pop = calculatePop(breakevens, chartData, spot, sd);

  // Calculate Net Greeks
  let netDelta = 0;
  let netGamma = 0;
  let netTheta = 0;
  let netVega = 0;
  
  const rG = 0.07; // 7% rate
  const tG = daysToExpiry / 365;
  const sigG = iv / 100;

  for (const leg of legs) {
    const g = calculateLegGreeks(spot, leg.strike, tG, rG, sigG, leg.type, leg.action, leg.qty);
    netDelta += g.delta;
    netGamma += g.gamma;
    netTheta += g.theta;
    netVega += g.vega;
  }

  // Evaluate Strategy Quality Score (0 to 100)
  let qualityScore = 0;
  if (legs.length > 0) {
    // 1. Contribution from PoP (40% weight)
    const popScore = pop * 40;
    
    // 2. Contribution from Risk/Reward (40% weight)
    let rrScore = 0;
    if (maxLoss >= 0) {
      rrScore = 40;
    } else if (isLossUnlimited) {
      rrScore = 5;
    } else if (maxProfit === Infinity) {
      rrScore = 30;
    } else {
      const ratio = maxProfit / Math.abs(maxLoss);
      rrScore = Math.min(40, Math.max(0, ratio * 20)); // Capped at 40
    }

    // 3. Contribution from Hedge Safety (20% weight)
    const hedgeScore = isHedged ? 20 : 0;

    qualityScore = Math.round(popScore + rrScore + hedgeScore);
    qualityScore = Math.min(99, Math.max(1, qualityScore));
  }

  return {
    maxProfit,
    maxLoss,
    riskRewardStr,
    riskRewardRatio,
    breakevens,
    pop: Math.round(pop * 1000) / 10, // Convert to % (e.g. 54.2)
    capital,
    qualityScore,
    chartData,
    isHedged,
    greeks: {
      delta: netDelta,
      gamma: netGamma,
      theta: netTheta,
      vega: netVega
    }
  };
}

/**
 * Calculates Probability of Profit (PoP) based on Normal Distribution CDF.
 */
function calculatePop(breakevens, chartData, spot, sd) {
  // If no breakevens, check if the entire strategy is profitable or loss-making
  if (breakevens.length === 0) {
    const samplePnl = chartData[Math.floor(chartData.length / 2)].pnl;
    return samplePnl >= 0 ? 0.99 : 0.01;
  }

  // Identify Profitable Intervals:
  // We can scan the chart range and check which sub-segments are profitable
  const profitableIntervals = [];
  let inProfit = false;
  let intervalStart = null;

  // Let's create virtual endpoints
  const boundaryLeft = spot - 4 * sd;
  const boundaryRight = spot + 4 * sd;

  // Merge breakevens and boundaries to define segments
  const segments = [boundaryLeft, ...breakevens, boundaryRight].sort((a, b) => a - b);

  for (let i = 0; i < segments.length - 1; i++) {
    const midPoint = (segments[i] + segments[i+1]) / 2;
    const midPnl = getInterpolatedPnl(midPoint, chartData);
    
    if (midPnl >= 0) {
      profitableIntervals.push({
        low: segments[i] === boundaryLeft ? -Infinity : segments[i],
        high: segments[i+1] === boundaryRight ? Infinity : segments[i+1]
      });
    }
  }

  // Calculate Cumulative Probability across all profitable intervals
  let totalProb = 0;
  for (const interval of profitableIntervals) {
    let pHigh = 1.0;
    let pLow = 0.0;

    if (interval.high !== Infinity) {
      const zHigh = (interval.high - spot) / sd;
      pHigh = stdNormCdf(zHigh);
    }
    
    if (interval.low !== -Infinity) {
      const zLow = (interval.low - spot) / sd;
      pLow = stdNormCdf(zLow);
    }

    totalProb += Math.max(0, pHigh - pLow);
  }

  return Math.min(0.99, Math.max(0.01, totalProb));
}

/**
 * Helper to interpolate P&L from chartData for any arbitrary spot price
 */
function getInterpolatedPnl(S, chartData) {
  if (S <= chartData[0].spot) return chartData[0].pnl;
  if (S >= chartData[chartData.length - 1].spot) return chartData[chartData.length - 1].pnl;

  // Find surrounding points
  for (let i = 0; i < chartData.length - 1; i++) {
    const p1 = chartData[i];
    const p2 = chartData[i+1];
    if (S >= p1.spot && S <= p2.spot) {
      const fraction = (S - p1.spot) / (p2.spot - p1.spot);
      return p1.pnl + fraction * (p2.pnl - p1.pnl);
    }
  }
  return 0;
}
