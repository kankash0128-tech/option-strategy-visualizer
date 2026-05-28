/**
 * OPTS Option Strategy Variants Generator
 * Computes 4 distinct strike configurations for each preset strategy,
 * analyzes their metrics, and sorts them in descending order of Max Profit.
 */

import { analyzeStrategy } from './engine.js';

// Standard weekly lot multiplier
const LOT_SIZE = 50;

/**
 * Helper to find the closest strike row in the active option chain data
 */
function findClosestStrikeRow(strikeTarget, chainRows) {
  let closestRow = chainRows[0];
  let minDiff = Infinity;
  for (const row of chainRows) {
    const diff = Math.abs(row.strike - strikeTarget);
    if (diff < minDiff) {
      minDiff = diff;
      closestRow = row;
    }
  }
  return closestRow;
}

/**
 * Helper to find the option row whose LTP is closest to a target premium value
 */
function findClosestPremiumRow(targetPremium, chainRows, type) {
  let closestRow = chainRows[0];
  let minDiff = Infinity;
  for (const row of chainRows) {
    const premium = type === "CE" ? row.callLtp : row.putLtp;
    const diff = Math.abs(premium - targetPremium);
    if (diff < minDiff) {
      minDiff = diff;
      closestRow = row;
    }
  }
  return closestRow;
}

/**
 * Generates 4 dynamic variant configurations for a selected preset strategy,
 * computes metrics using the options engine, and sorts them by Max Profit descending.
 * 
 * @param {string} templateId - Strategy Preset ID (e.g. 'BULL_CALL_SPREAD')
 * @param {Object} optionChain - Loaded option chain { spotPrice, data }
 * @param {number} iv - Annual implied volatility in %
 * @param {number} daysToExpiry - Time left
 * @returns {Array} List of 4 variants sorted in descending order of Max Profit
 */
export function generateStrategyVariants(templateId, optionChain, iv, daysToExpiry) {
  if (!optionChain || !optionChain.data || optionChain.data.length === 0) {
    return [];
  }

  const spot = optionChain.spotPrice;
  const rows = optionChain.data;
  
  // Find step intervals (typically 50 or 100 for Nifty)
  const step = rows.length > 1 ? rows[1].strike - rows[0].strike : 50;

  const rawVariants = [];

  switch (templateId) {
    case "BULL_CALL_SPREAD": {
      rawVariants.push({
        id: "V1",
        variantName: "Conservative ATM Spread",
        description: " ATM Entry. Capped risk, high win probability.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otm = findClosestStrikeRow(spot + step, rows);
          return [
            { strike: atm.strike, type: "CE", action: "BUY", premium: atm.callLtp, qty: 1 },
            { strike: otm.strike, type: "CE", action: "SELL", premium: otm.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Standard Yield Spread",
        description: "Classic strike offset. Balanced risk-to-reward.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otm = findClosestStrikeRow(spot + step * 2, rows);
          return [
            { strike: atm.strike, type: "CE", action: "BUY", premium: atm.callLtp, qty: 1 },
            { strike: otm.strike, type: "CE", action: "SELL", premium: otm.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Aggressive High-Yield",
        description: "ATM entry with wider short offset. Higher maximum profit.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otm = findClosestStrikeRow(spot + step * 4, rows);
          return [
            { strike: atm.strike, type: "CE", action: "BUY", premium: atm.callLtp, qty: 1 },
            { strike: otm.strike, type: "CE", action: "SELL", premium: otm.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "Leveraged OTM Spread",
        description: "Enter above the market price for low premium cost, high ROI.",
        getLegs: () => {
          const buyL = findClosestStrikeRow(spot + step, rows);
          const sellH = findClosestStrikeRow(spot + step * 3, rows);
          return [
            { strike: buyL.strike, type: "CE", action: "BUY", premium: buyL.callLtp, qty: 1 },
            { strike: sellH.strike, type: "CE", action: "SELL", premium: sellH.callLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "BEAR_PUT_SPREAD": {
      rawVariants.push({
        id: "V1",
        variantName: "Conservative ATM Spread",
        description: "ATM entry. Solid bearish protection with high probability.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otm = findClosestStrikeRow(spot - step, rows);
          return [
            { strike: atm.strike, type: "PE", action: "BUY", premium: atm.putLtp, qty: 1 },
            { strike: otm.strike, type: "PE", action: "SELL", premium: otm.putLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Standard Yield Spread",
        description: "Classic bearish hedge. Balanced risk-to-reward.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otm = findClosestStrikeRow(spot - step * 2, rows);
          return [
            { strike: atm.strike, type: "PE", action: "BUY", premium: atm.putLtp, qty: 1 },
            { strike: otm.strike, type: "PE", action: "SELL", premium: otm.putLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Aggressive High-Yield",
        description: "ATM entry with wider put spread. Maximizes bearish profits.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otm = findClosestStrikeRow(spot - step * 4, rows);
          return [
            { strike: atm.strike, type: "PE", action: "BUY", premium: atm.putLtp, qty: 1 },
            { strike: otm.strike, type: "PE", action: "SELL", premium: otm.putLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "Leveraged OTM Spread",
        description: "Bought put below spot. Safe budget entry with high leverage.",
        getLegs: () => {
          const buyH = findClosestStrikeRow(spot - step, rows);
          const sellL = findClosestStrikeRow(spot - step * 3, rows);
          return [
            { strike: buyH.strike, type: "PE", action: "BUY", premium: buyH.putLtp, qty: 1 },
            { strike: sellL.strike, type: "PE", action: "SELL", premium: sellL.putLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "IRON_CONDOR": {
      rawVariants.push({
        id: "V1",
        variantName: "Tight Conservative Condor",
        description: "Collects higher premiums. Tight bounds, high ROI, moderate range.",
        getLegs: () => {
          const otmPutSell = findClosestStrikeRow(spot - step * 2, rows);
          const otmPutBuy = findClosestStrikeRow(spot - step * 3, rows);
          const otmCallSell = findClosestStrikeRow(spot + step * 2, rows);
          const otmCallBuy = findClosestStrikeRow(spot + step * 3, rows);
          return [
            { strike: otmPutBuy.strike, type: "PE", action: "BUY", premium: otmPutBuy.putLtp, qty: 1 },
            { strike: otmPutSell.strike, type: "PE", action: "SELL", premium: otmPutSell.putLtp, qty: 1 },
            { strike: otmCallSell.strike, type: "CE", action: "SELL", premium: otmCallSell.callLtp, qty: 1 },
            { strike: otmCallBuy.strike, type: "CE", action: "BUY", premium: otmCallBuy.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Standard Iron Condor",
        description: "Wide wings. Professional standard neutral play.",
        getLegs: () => {
          const otmPutSell = findClosestStrikeRow(spot - step * 3, rows);
          const otmPutBuy = findClosestStrikeRow(spot - step * 4, rows);
          const otmCallSell = findClosestStrikeRow(spot + step * 3, rows);
          const otmCallBuy = findClosestStrikeRow(spot + step * 4, rows);
          return [
            { strike: otmPutBuy.strike, type: "PE", action: "BUY", premium: otmPutBuy.putLtp, qty: 1 },
            { strike: otmPutSell.strike, type: "PE", action: "SELL", premium: otmPutSell.putLtp, qty: 1 },
            { strike: otmCallSell.strike, type: "CE", action: "SELL", premium: otmCallSell.callLtp, qty: 1 },
            { strike: otmCallBuy.strike, type: "CE", action: "BUY", premium: otmCallBuy.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Safe Wide Condor",
        description: "Extremely wide ranges. Extremely high win probability, small max profit.",
        getLegs: () => {
          const otmPutSell = findClosestStrikeRow(spot - step * 4, rows);
          const otmPutBuy = findClosestStrikeRow(spot - step * 5, rows);
          const otmCallSell = findClosestStrikeRow(spot + step * 4, rows);
          const otmCallBuy = findClosestStrikeRow(spot + step * 5, rows);
          return [
            { strike: otmPutBuy.strike, type: "PE", action: "BUY", premium: otmPutBuy.putLtp, qty: 1 },
            { strike: otmPutSell.strike, type: "PE", action: "SELL", premium: otmPutSell.putLtp, qty: 1 },
            { strike: otmCallSell.strike, type: "CE", action: "SELL", premium: otmCallSell.callLtp, qty: 1 },
            { strike: otmCallBuy.strike, type: "CE", action: "BUY", premium: otmCallBuy.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "High Leverage Condor",
        description: "Sells tight strikes with wider wings. Maximizes collected premium.",
        getLegs: () => {
          const otmPutSell = findClosestStrikeRow(spot - step * 2, rows);
          const otmPutBuy = findClosestStrikeRow(spot - step * 4, rows);
          const otmCallSell = findClosestStrikeRow(spot + step * 2, rows);
          const otmCallBuy = findClosestStrikeRow(spot + step * 4, rows);
          return [
            { strike: otmPutBuy.strike, type: "PE", action: "BUY", premium: otmPutBuy.putLtp, qty: 1 },
            { strike: otmPutSell.strike, type: "PE", action: "SELL", premium: otmPutSell.putLtp, qty: 1 },
            { strike: otmCallSell.strike, type: "CE", action: "SELL", premium: otmCallSell.callLtp, qty: 1 },
            { strike: otmCallBuy.strike, type: "CE", action: "BUY", premium: otmCallBuy.callLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "IRON_BUTTERFLY": {
      rawVariants.push({
        id: "V1",
        variantName: "Tight Fly (2-Step Wings)",
        description: "Capped risk, narrow peak. Very high maximum yield if spot closes ATM.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otmPut = findClosestStrikeRow(spot - step * 2, rows);
          const otmCall = findClosestStrikeRow(spot + step * 2, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "BUY", premium: otmPut.putLtp, qty: 1 },
            { strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp, qty: 1 },
            { strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "BUY", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Standard Fly (3-Step Wings)",
        description: "Balanced risk profile. Capped wings with solid center collection.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otmPut = findClosestStrikeRow(spot - step * 3, rows);
          const otmCall = findClosestStrikeRow(spot + step * 3, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "BUY", premium: otmPut.putLtp, qty: 1 },
            { strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp, qty: 1 },
            { strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "BUY", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Safe Wide Fly (4-Step Wings)",
        description: "Wider profitable zone. Increases win rate, lowers leverage.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otmPut = findClosestStrikeRow(spot - step * 4, rows);
          const otmCall = findClosestStrikeRow(spot + step * 4, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "BUY", premium: otmPut.putLtp, qty: 1 },
            { strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp, qty: 1 },
            { strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "BUY", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "Skewed Wing Fly",
        description: "ATM Sell, but biased wing purchase. Profitable in neutral-to-bullish zones.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          const otmPut = findClosestStrikeRow(spot - step * 2, rows); // closer Put wing
          const otmCall = findClosestStrikeRow(spot + step * 4, rows); // wider Call wing
          return [
            { strike: otmPut.strike, type: "PE", action: "BUY", premium: otmPut.putLtp, qty: 1 },
            { strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp, qty: 1 },
            { strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "BUY", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "SHORT_STRADDLE": {
      rawVariants.push({
        id: "V1",
        variantName: "Exact ATM Straddle",
        description: "Collection at spot ATM. Captures maximum potential decay.",
        getLegs: () => {
          const atm = findClosestStrikeRow(spot, rows);
          return [
            { strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 },
            { strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Skewed ATM Call (1-Step High)",
        description: "ATM+1 Straddle entry. Collects bias on neutral-to-bearish zones.",
        getLegs: () => {
          const high = findClosestStrikeRow(spot + step, rows);
          return [
            { strike: high.strike, type: "CE", action: "SELL", premium: high.callLtp, qty: 1 },
            { strike: high.strike, type: "PE", action: "SELL", premium: high.putLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Skewed ATM Put (1-Step Low)",
        description: "ATM-1 Straddle entry. Collects bias on neutral-to-bullish zones.",
        getLegs: () => {
          const low = findClosestStrikeRow(spot - step, rows);
          return [
            { strike: low.strike, type: "CE", action: "SELL", premium: low.callLtp, qty: 1 },
            { strike: low.strike, type: "PE", action: "SELL", premium: low.putLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "ITM Premium Collector (2-Step High)",
        description: "Sells higher strike straddle. Pure premium play.",
        getLegs: () => {
          const high2 = findClosestStrikeRow(spot + step * 2, rows);
          return [
            { strike: high2.strike, type: "CE", action: "SELL", premium: high2.callLtp, qty: 1 },
            { strike: high2.strike, type: "PE", action: "SELL", premium: high2.putLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "SHORT_STRANGLE": {
      rawVariants.push({
        id: "V1",
        variantName: "Tight Strangle (1-Step Out)",
        description: "Collection closer to ATM. High premium collection, narrower breakevens.",
        getLegs: () => {
          const otmPut = findClosestStrikeRow(spot - step, rows);
          const otmCall = findClosestStrikeRow(spot + step, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "SELL", premium: otmPut.putLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "SELL", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Standard Strangle (2-Steps Out)",
        description: "Safe professional strangle. Solid buffer zones.",
        getLegs: () => {
          const otmPut = findClosestStrikeRow(spot - step * 2, rows);
          const otmCall = findClosestStrikeRow(spot + step * 2, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "SELL", premium: otmPut.putLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "SELL", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Safe Wide Strangle (3-Steps Out)",
        description: "Extremely wide margins of safety. Win rate near 75-80%, smaller profits.",
        getLegs: () => {
          const otmPut = findClosestStrikeRow(spot - step * 3, rows);
          const otmCall = findClosestStrikeRow(spot + step * 3, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "SELL", premium: otmPut.putLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "SELL", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "Deep OTM Collector (4-Steps Out)",
        description: "Farthest possible wings. Safe range-bound defense play.",
        getLegs: () => {
          const otmPut = findClosestStrikeRow(spot - step * 4, rows);
          const otmCall = findClosestStrikeRow(spot + step * 4, rows);
          return [
            { strike: otmPut.strike, type: "PE", action: "SELL", premium: otmPut.putLtp, qty: 1 },
            { strike: otmCall.strike, type: "CE", action: "SELL", premium: otmCall.callLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "CALENDAR_CALL": {
      // 4 variants: ATM, OTM-1 call, OTM+1 call, ITM-1 call
      [0, 1, -1, 2].forEach((offset, i) => {
        rawVariants.push({
          id: `V${i+1}`,
          variantName: i === 0 ? "ATM Calendar Call" : i === 1 ? "OTM+1 Calendar Call" : i === 2 ? "OTM-1 Calendar Call" : "OTM+2 Calendar Call",
          description: i === 0 ? "Sell near-term ATM Call, Buy far-term ATM Call. Classic neutral theta play."
            : i === 1 ? "OTM+1 strike. Slightly bullish bias, lower debit."
            : i === 2 ? "OTM-1 strike. Slightly bearish bias."
            : "OTM+2 strike. Leveraged bullish calendar.",
          getLegs: () => {
            const r = findClosestStrikeRow(spot + step * offset, rows);
            return [
              { strike: r.strike, type: "CE", action: "SELL", premium: r.callLtp, qty: 1, legExpiry: "WEEKLY", expiryLabel: "Near-Term" },
              { strike: r.strike, type: "CE", action: "BUY",  premium: Math.round(r.callLtp * 2.2 * 100) / 100, qty: 1, legExpiry: "MONTHLY", expiryLabel: "Far-Term" },
            ];
          }
        });
      });
      break;
    }

    case "CALENDAR_PUT": {
      [0, -1, 1, -2].forEach((offset, i) => {
        rawVariants.push({
          id: `V${i+1}`,
          variantName: i === 0 ? "ATM Calendar Put" : i === 1 ? "OTM-1 Calendar Put" : i === 2 ? "OTM+1 Calendar Put" : "OTM-2 Calendar Put",
          description: i === 0 ? "Sell near-term ATM Put, Buy far-term ATM Put. Classic neutral theta play."
            : i === 1 ? "OTM-1 strike. Slightly bearish bias."
            : i === 2 ? "OTM+1 strike. Slightly bullish bias."
            : "OTM-2 strike. Leveraged bearish calendar.",
          getLegs: () => {
            const r = findClosestStrikeRow(spot + step * offset, rows);
            return [
              { strike: r.strike, type: "PE", action: "SELL", premium: r.putLtp, qty: 1, legExpiry: "WEEKLY", expiryLabel: "Near-Term" },
              { strike: r.strike, type: "PE", action: "BUY",  premium: Math.round(r.putLtp * 2.2 * 100) / 100, qty: 1, legExpiry: "MONTHLY", expiryLabel: "Far-Term" },
            ];
          }
        });
      });
      break;
    }

    case "DIAGONAL_BULL": {
      [0, 1, -1, 2].forEach((offset, i) => {
        rawVariants.push({
          id: `V${i+1}`,
          variantName: i === 0 ? "ATM Short / ITM-1 Long" : i === 1 ? "OTM+1 Short / ATM Long" : i === 2 ? "OTM-1 Short / ITM-2 Long" : "OTM+2 Short / OTM+1 Long",
          description: "Sell near-term Call, Buy far-term slightly lower-strike Call. Bullish + theta differential.",
          getLegs: () => {
            const shortR  = findClosestStrikeRow(spot + step * offset, rows);
            const longR   = findClosestStrikeRow(spot + step * (offset - 1), rows);
            return [
              { strike: shortR.strike, type: "CE", action: "SELL", premium: shortR.callLtp, qty: 1, legExpiry: "WEEKLY", expiryLabel: "Near-Term" },
              { strike: longR.strike,  type: "CE", action: "BUY",  premium: Math.round(longR.callLtp * 2.2 * 100) / 100, qty: 1, legExpiry: "MONTHLY", expiryLabel: "Far-Term" },
            ];
          }
        });
      });
      break;
    }

    case "DIAGONAL_BEAR": {
      [0, -1, 1, -2].forEach((offset, i) => {
        rawVariants.push({
          id: `V${i+1}`,
          variantName: i === 0 ? "ATM Short / ITM+1 Long" : i === 1 ? "OTM-1 Short / ATM Long" : i === 2 ? "OTM+1 Short / ITM+2 Long" : "OTM-2 Short / OTM-1 Long",
          description: "Sell near-term Put, Buy far-term slightly higher-strike Put. Bearish + theta differential.",
          getLegs: () => {
            const shortR  = findClosestStrikeRow(spot + step * offset, rows);
            const longR   = findClosestStrikeRow(spot + step * (offset + 1), rows);
            return [
              { strike: shortR.strike, type: "PE", action: "SELL", premium: shortR.putLtp, qty: 1, legExpiry: "WEEKLY", expiryLabel: "Near-Term" },
              { strike: longR.strike,  type: "PE", action: "BUY",  premium: Math.round(longR.putLtp * 2.2 * 100) / 100, qty: 1, legExpiry: "MONTHLY", expiryLabel: "Far-Term" },
            ];
          }
        });
      });
      break;
    }

    case "BATMAN": {
      rawVariants.push({
        id: "V1",
        variantName: "Standard Batman Double Ratio",
        description: "Symmetrical butterfly ears. Collects huge premiums with balanced peaks.",
        getLegs: () => {
          const putInner = findClosestStrikeRow(spot - step * 2, rows);
          const putMiddle = findClosestStrikeRow(spot - step * 4, rows);
          const putOuter = findClosestStrikeRow(spot - step * 6, rows);

          const callInner = findClosestStrikeRow(spot + step * 2, rows);
          const callMiddle = findClosestStrikeRow(spot + step * 4, rows);
          const callOuter = findClosestStrikeRow(spot + step * 6, rows);

          return [
            { strike: putOuter.strike, type: "PE", action: "BUY", premium: putOuter.putLtp, qty: 1 },
            { strike: putMiddle.strike, type: "PE", action: "SELL", premium: putMiddle.putLtp, qty: 2 },
            { strike: putInner.strike, type: "PE", action: "BUY", premium: putInner.putLtp, qty: 1 },
            { strike: callInner.strike, type: "CE", action: "BUY", premium: callInner.callLtp, qty: 1 },
            { strike: callMiddle.strike, type: "CE", action: "SELL", premium: callMiddle.callLtp, qty: 2 },
            { strike: callOuter.strike, type: "CE", action: "BUY", premium: callOuter.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V2",
        variantName: "Tight Ears Symmetrical",
        description: "Closer profit humps. Tight body bounds, higher yield inside center.",
        getLegs: () => {
          const putInner = findClosestStrikeRow(spot - step * 2, rows);
          const putMiddle = findClosestStrikeRow(spot - step * 3, rows);
          const putOuter = findClosestStrikeRow(spot - step * 4, rows);

          const callInner = findClosestStrikeRow(spot + step * 2, rows);
          const callMiddle = findClosestStrikeRow(spot + step * 3, rows);
          const callOuter = findClosestStrikeRow(spot + step * 4, rows);

          return [
            { strike: putOuter.strike, type: "PE", action: "BUY", premium: putOuter.putLtp, qty: 1 },
            { strike: putMiddle.strike, type: "PE", action: "SELL", premium: putMiddle.putLtp, qty: 2 },
            { strike: putInner.strike, type: "PE", action: "BUY", premium: putInner.putLtp, qty: 1 },
            { strike: callInner.strike, type: "CE", action: "BUY", premium: callInner.callLtp, qty: 1 },
            { strike: callMiddle.strike, type: "CE", action: "SELL", premium: callMiddle.callLtp, qty: 2 },
            { strike: callOuter.strike, type: "CE", action: "BUY", premium: callOuter.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V3",
        variantName: "Skewed Bearish Batman",
        description: "Closer put ears with wide call wings. High win rate in neutral-to-bearish zones.",
        getLegs: () => {
          const putInner = findClosestStrikeRow(spot - step * 2, rows);
          const putMiddle = findClosestStrikeRow(spot - step * 4, rows);
          const putOuter = findClosestStrikeRow(spot - step * 6, rows);

          const callInner = findClosestStrikeRow(spot + step * 3, rows);
          const callMiddle = findClosestStrikeRow(spot + step * 5, rows);
          const callOuter = findClosestStrikeRow(spot + step * 7, rows);

          return [
            { strike: putOuter.strike, type: "PE", action: "BUY", premium: putOuter.putLtp, qty: 1 },
            { strike: putMiddle.strike, type: "PE", action: "SELL", premium: putMiddle.putLtp, qty: 2 },
            { strike: putInner.strike, type: "PE", action: "BUY", premium: putInner.putLtp, qty: 1 },
            { strike: callInner.strike, type: "CE", action: "BUY", premium: callInner.callLtp, qty: 1 },
            { strike: callMiddle.strike, type: "CE", action: "SELL", premium: callMiddle.callLtp, qty: 2 },
            { strike: callOuter.strike, type: "CE", action: "BUY", premium: callOuter.callLtp, qty: 1 }
          ];
        }
      });

      rawVariants.push({
        id: "V4",
        variantName: "Defensive Wide Batman",
        description: "Distant wings and ears. Capped low profits with massive protection ranges.",
        getLegs: () => {
          const putInner = findClosestStrikeRow(spot - step * 3, rows);
          const putMiddle = findClosestStrikeRow(spot - step * 5, rows);
          const putOuter = findClosestStrikeRow(spot - step * 7, rows);

          const callInner = findClosestStrikeRow(spot + step * 3, rows);
          const callMiddle = findClosestStrikeRow(spot + step * 5, rows);
          const callOuter = findClosestStrikeRow(spot + step * 7, rows);

          return [
            { strike: putOuter.strike, type: "PE", action: "BUY", premium: putOuter.putLtp, qty: 1 },
            { strike: putMiddle.strike, type: "PE", action: "SELL", premium: putMiddle.putLtp, qty: 2 },
            { strike: putInner.strike, type: "PE", action: "BUY", premium: putInner.putLtp, qty: 1 },
            { strike: callInner.strike, type: "CE", action: "BUY", premium: callInner.callLtp, qty: 1 },
            { strike: callMiddle.strike, type: "CE", action: "SELL", premium: callMiddle.callLtp, qty: 2 },
            { strike: callOuter.strike, type: "CE", action: "BUY", premium: callOuter.callLtp, qty: 1 }
          ];
        }
      });
      break;
    }

    case "FALCON_SPREAD": {
      const targets = [
        { id: "V1", name: "Standard Falcon - 25 Premium", prem: 25, desc: "Standard entry at 25 points. Balanced neutral premium harvesting." },
        { id: "V2", name: "Aggressive Falcon - 40 Premium", prem: 40, desc: "Sells closer to ATM at 40 points. Higher yield, increased trend vulnerability." },
        { id: "V3", name: "Conservative Falcon - 15 Premium", prem: 15, desc: "Sells far OTM at 15 points. Smaller yield, massive safety cushion." },
        { id: "V4", name: "Ultra-Conservative Falcon - 10 Premium", prem: 10, desc: "Sells deep OTM at 10 points. Maximum directional defense." }
      ];
      
      targets.forEach(t => {
        rawVariants.push({
          id: t.id,
          variantName: t.name,
          description: t.desc,
          getLegs: () => {
            const primaryCall = findClosestPremiumRow(t.prem, rows, "CE");
            const primaryPut  = findClosestPremiumRow(t.prem, rows, "PE");
            const primaryCallLtp = primaryCall.callLtp;
            const primaryPutLtp  = primaryPut.putLtp;
            
            return [
              { strike: primaryPut.strike,  type: "PE", action: "SELL", premium: primaryPutLtp, qty: 5, legExpiry: "WEEKLY", expiryLabel: "Near-Term" },
              { strike: primaryCall.strike, type: "CE", action: "SELL", premium: primaryCallLtp, qty: 5, legExpiry: "WEEKLY", expiryLabel: "Near-Term" },
              { strike: primaryPut.strike,  type: "PE", action: "BUY",  premium: Math.round(primaryPutLtp * 2.2 * 100) / 100, qty: 3, legExpiry: "MONTHLY", expiryLabel: "Far-Term" },
              { strike: primaryCall.strike, type: "CE", action: "BUY",  premium: Math.round(primaryCallLtp * 2.2 * 100) / 100, qty: 3, legExpiry: "MONTHLY", expiryLabel: "Far-Term" }
            ];
          }
        });
      });
      break;
    }

    default:
      return [];
  }

  // --- 3. EVALUATE & SORT ALL VARIANTS ---
  const evaluatedVariants = rawVariants.map(v => {
    const legs = v.getLegs();
    const analysis = analyzeStrategy(legs, spot, iv, daysToExpiry);
    return {
      id: v.id,
      variantName: v.variantName,
      description: v.description,
      legs,
      analysis
    };
  });

  // Sort variants in descending order of Max Profit
  // Infinite profit first, followed by numeric descending
  evaluatedVariants.sort((a, b) => {
    const pA = a.analysis.maxProfit;
    const pB = b.analysis.maxProfit;

    if (pA === Infinity && pB !== Infinity) return -1;
    if (pB === Infinity && pA !== Infinity) return 1;
    if (pA === Infinity && pB === Infinity) {
      // Sub-sort by lesser max loss (lesser loss is better)
      return b.analysis.maxLoss - a.analysis.maxLoss;
    }

    return pB - pA;
  });

  return evaluatedVariants;
}
