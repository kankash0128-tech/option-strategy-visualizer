/**
 * OPTS Option Strategy Templates Definition
 */

/**
 * All available strategy blueprints.
 * isCalendar: true indicates the strategy needs TWO expiries (weekly + monthly legs)
 */
export const STRATEGY_TEMPLATES = [
  {
    id: "BULL_CALL_SPREAD",
    name: "Bull Call Spread",
    sentiment: "BULLISH",
    isHedged: true,
    description: "Buy ATM Call, Sell OTM Call. Low cost, capped risk, capped reward.",
  },
  {
    id: "BEAR_PUT_SPREAD",
    name: "Bear Put Spread",
    sentiment: "BEARISH",
    isHedged: true,
    description: "Buy ATM Put, Sell OTM Put. Profitable in falling markets with limited risk.",
  },
  {
    id: "IRON_CONDOR",
    name: "Iron Condor",
    sentiment: "NEUTRAL",
    isHedged: true,
    description: "Sell OTM Put spread and OTM Call spread. Captures theta decay in range-bound markets.",
  },
  {
    id: "IRON_BUTTERFLY",
    name: "Iron Butterfly",
    sentiment: "NEUTRAL",
    isHedged: true,
    description: "Sell ATM Straddle, Buy OTM Strangle. High risk/reward ratio with narrow profitable range.",
  },
  {
    id: "SHORT_STRADDLE",
    name: "Short Straddle",
    sentiment: "NEUTRAL",
    isHedged: false,
    description: "Sell ATM Call and ATM Put. High premium collection, unlimited risk.",
  },
  {
    id: "SHORT_STRANGLE",
    name: "Short Strangle",
    sentiment: "NEUTRAL",
    isHedged: false,
    description: "Sell OTM Call and OTM Put. Wider safe range than straddle, unlimited risk.",
  },
  {
    id: "BATMAN",
    name: "Batman Double Ratio",
    sentiment: "NEUTRAL",
    isHedged: true,
    description: "A dual-peak butterfly variation. Symmetrical wings, double profit peaks, capped max loss.",
  },
  // ── Calendar Strategies (require Weekly + Monthly expiry chains) ──────────────
  {
    id: "CALENDAR_CALL",
    name: "Calendar Call Spread",
    sentiment: "NEUTRAL",
    isHedged: true,
    isCalendar: true,
    description: "SELL near-term (Weekly) ATM Call, BUY far-term (Monthly) ATM Call at same strike. Profits from accelerated near-term time decay. Market-neutral with positive Vega.",
  },
  {
    id: "CALENDAR_PUT",
    name: "Calendar Put Spread",
    sentiment: "NEUTRAL",
    isHedged: true,
    isCalendar: true,
    description: "SELL near-term (Weekly) ATM Put, BUY far-term (Monthly) ATM Put at same strike. Profits from accelerated near-term time decay. Neutral with positive Vega.",
  },
  {
    id: "DIAGONAL_BULL",
    name: "Diagonal Bull Spread",
    sentiment: "BULLISH",
    isHedged: true,
    isCalendar: true,
    description: "BUY far-term (Monthly) slightly ITM Call, SELL near-term (Weekly) ATM Call. Directional calendar — lower net debit, profits from rally + theta differential.",
  },
  {
    id: "DIAGONAL_BEAR",
    name: "Diagonal Bear Spread",
    sentiment: "BEARISH",
    isHedged: true,
    isCalendar: true,
    description: "BUY far-term (Monthly) slightly ITM Put, SELL near-term (Weekly) ATM Put. Bearish calendar variant — profits from decline + faster near-term theta.",
  },
  {
    id: "FALCON_SPREAD",
    name: "Falcon Spread",
    sentiment: "NEUTRAL",
    isHedged: true,
    isCalendar: true,
    description: "5:3 Ratio Strangle Calendar. SELL 5 lots near-term (Weekly) strangle, BUY 3 lots far-term (Secondary Weekly) strangle at similar premium (target ~25). Capped tail risk with accelerated theta harvest.",
  },
];

/**
 * Helper to find the closest strike in the parsed option chain data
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
 * Builds legs for a strategy based on the active option chain.
 *
 * For calendar strategies (isCalendar: true) pass a secondaryChain (the monthly expiry).
 * Each leg is annotated with: legExpiry ("WEEKLY" | "MONTHLY"), expiryLabel
 *
 * @param {string} templateId
 * @param {Object} optionChain        - primary (weekly) chain: { spotPrice, expiryDate, data }
 * @param {Object} [secondaryChain]   - secondary (monthly) chain: { spotPrice, expiryDate, data }
 * @returns {Array} List of Option Legs with pricing mapped from the option chain(s)
 */
export function generateStrategyLegs(templateId, optionChain, secondaryChain = null) {
  const spot = optionChain.spotPrice;
  const rows = optionChain.data;

  // Find step intervals (typically 50 or 100 for Nifty)
  const strikeInterval = rows.length > 1 ? rows[1].strike - rows[0].strike : 50;

  // Annotate a leg as belonging to the weekly (primary) expiry
  const weeklyLeg = (leg) => ({
    ...leg,
    legExpiry: "WEEKLY",
    expiryLabel: optionChain.expiryDate || "Near-Term",
  });

  // Annotate a leg as belonging to the monthly (secondary) expiry
  const monthlyLeg = (leg, chain) => ({
    ...leg,
    legExpiry: "MONTHLY",
    expiryLabel: chain ? chain.expiryDate : "Far-Term",
  });

  switch (templateId) {
    case "BULL_CALL_SPREAD": {
      const atm = findClosestStrikeRow(spot, rows);
      const otm = findClosestStrikeRow(spot + strikeInterval * 2, rows);
      return [
        weeklyLeg({ strike: atm.strike, type: "CE", action: "BUY",  premium: atm.callLtp, qty: 1 }),
        weeklyLeg({ strike: otm.strike, type: "CE", action: "SELL", premium: otm.callLtp, qty: 1 }),
      ];
    }

    case "BEAR_PUT_SPREAD": {
      const atm = findClosestStrikeRow(spot, rows);
      const otm = findClosestStrikeRow(spot - strikeInterval * 2, rows);
      return [
        weeklyLeg({ strike: atm.strike, type: "PE", action: "BUY",  premium: atm.putLtp, qty: 1 }),
        weeklyLeg({ strike: otm.strike, type: "PE", action: "SELL", premium: otm.putLtp, qty: 1 }),
      ];
    }

    case "IRON_CONDOR": {
      const otmPutSell  = findClosestStrikeRow(spot - strikeInterval * 2, rows);
      const otmPutBuy   = findClosestStrikeRow(spot - strikeInterval * 4, rows);
      const otmCallSell = findClosestStrikeRow(spot + strikeInterval * 2, rows);
      const otmCallBuy  = findClosestStrikeRow(spot + strikeInterval * 4, rows);
      return [
        weeklyLeg({ strike: otmPutBuy.strike,   type: "PE", action: "BUY",  premium: otmPutBuy.putLtp,    qty: 1 }),
        weeklyLeg({ strike: otmPutSell.strike,  type: "PE", action: "SELL", premium: otmPutSell.putLtp,   qty: 1 }),
        weeklyLeg({ strike: otmCallSell.strike, type: "CE", action: "SELL", premium: otmCallSell.callLtp, qty: 1 }),
        weeklyLeg({ strike: otmCallBuy.strike,  type: "CE", action: "BUY",  premium: otmCallBuy.callLtp,  qty: 1 }),
      ];
    }

    case "IRON_BUTTERFLY": {
      const atm     = findClosestStrikeRow(spot, rows);
      const otmPut  = findClosestStrikeRow(spot - strikeInterval * 3, rows);
      const otmCall = findClosestStrikeRow(spot + strikeInterval * 3, rows);
      return [
        weeklyLeg({ strike: otmPut.strike,  type: "PE", action: "BUY",  premium: otmPut.putLtp,   qty: 1 }),
        weeklyLeg({ strike: atm.strike,     type: "PE", action: "SELL", premium: atm.putLtp,      qty: 1 }),
        weeklyLeg({ strike: atm.strike,     type: "CE", action: "SELL", premium: atm.callLtp,     qty: 1 }),
        weeklyLeg({ strike: otmCall.strike, type: "CE", action: "BUY",  premium: otmCall.callLtp, qty: 1 }),
      ];
    }

    case "SHORT_STRADDLE": {
      const atm = findClosestStrikeRow(spot, rows);
      return [
        weeklyLeg({ strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 }),
        weeklyLeg({ strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp,  qty: 1 }),
      ];
    }

    case "SHORT_STRANGLE": {
      const otmPut  = findClosestStrikeRow(spot - strikeInterval * 2, rows);
      const otmCall = findClosestStrikeRow(spot + strikeInterval * 2, rows);
      return [
        weeklyLeg({ strike: otmPut.strike,  type: "PE", action: "SELL", premium: otmPut.putLtp,   qty: 1 }),
        weeklyLeg({ strike: otmCall.strike, type: "CE", action: "SELL", premium: otmCall.callLtp, qty: 1 }),
      ];
    }

    case "BATMAN": {
      const putInnerBuy   = findClosestStrikeRow(spot - strikeInterval * 2, rows);
      const putMiddleSell = findClosestStrikeRow(spot - strikeInterval * 4, rows);
      const putOuterBuy   = findClosestStrikeRow(spot - strikeInterval * 6, rows);
      const callInnerBuy  = findClosestStrikeRow(spot + strikeInterval * 2, rows);
      const callMiddleSell = findClosestStrikeRow(spot + strikeInterval * 4, rows);
      const callOuterBuy  = findClosestStrikeRow(spot + strikeInterval * 6, rows);
      return [
        weeklyLeg({ strike: putOuterBuy.strike,    type: "PE", action: "BUY",  premium: putOuterBuy.putLtp,     qty: 1 }),
        weeklyLeg({ strike: putMiddleSell.strike,  type: "PE", action: "SELL", premium: putMiddleSell.putLtp,   qty: 2 }),
        weeklyLeg({ strike: putInnerBuy.strike,    type: "PE", action: "BUY",  premium: putInnerBuy.putLtp,     qty: 1 }),
        weeklyLeg({ strike: callInnerBuy.strike,   type: "CE", action: "BUY",  premium: callInnerBuy.callLtp,   qty: 1 }),
        weeklyLeg({ strike: callMiddleSell.strike, type: "CE", action: "SELL", premium: callMiddleSell.callLtp, qty: 2 }),
        weeklyLeg({ strike: callOuterBuy.strike,   type: "CE", action: "BUY",  premium: callOuterBuy.callLtp,   qty: 1 }),
      ];
    }

    // ── CALENDAR STRATEGIES ─────────────────────────────────────────────────────
    case "CALENDAR_CALL": {
      const atm = findClosestStrikeRow(spot, rows);
      const monthlyRows = secondaryChain ? secondaryChain.data : null;
      const atmM = monthlyRows ? findClosestStrikeRow(spot, monthlyRows) : null;
      const monthlyCallLtp = atmM ? atmM.callLtp : Math.round(atm.callLtp * 2.2 * 100) / 100;
      return [
        weeklyLeg( { strike: atm.strike, type: "CE", action: "SELL", premium: atm.callLtp,    qty: 1 }),
        monthlyLeg({ strike: atm.strike, type: "CE", action: "BUY",  premium: monthlyCallLtp, qty: 1 }, secondaryChain),
      ];
    }

    case "CALENDAR_PUT": {
      const atm = findClosestStrikeRow(spot, rows);
      const monthlyRows = secondaryChain ? secondaryChain.data : null;
      const atmM = monthlyRows ? findClosestStrikeRow(spot, monthlyRows) : null;
      const monthlyPutLtp = atmM ? atmM.putLtp : Math.round(atm.putLtp * 2.2 * 100) / 100;
      return [
        weeklyLeg( { strike: atm.strike, type: "PE", action: "SELL", premium: atm.putLtp,    qty: 1 }),
        monthlyLeg({ strike: atm.strike, type: "PE", action: "BUY",  premium: monthlyPutLtp, qty: 1 }, secondaryChain),
      ];
    }

    case "DIAGONAL_BULL": {
      const atm = findClosestStrikeRow(spot, rows);
      const monthlyRows = secondaryChain ? secondaryChain.data : null;
      const itmStrike = spot - strikeInterval;
      const itmM = monthlyRows ? findClosestStrikeRow(itmStrike, monthlyRows) : findClosestStrikeRow(itmStrike, rows);
      const monthlyLtp = monthlyRows ? itmM.callLtp : Math.round(itmM.callLtp * 2.2 * 100) / 100;
      return [
        weeklyLeg( { strike: atm.strike,  type: "CE", action: "SELL", premium: atm.callLtp, qty: 1 }),
        monthlyLeg({ strike: itmM.strike, type: "CE", action: "BUY",  premium: monthlyLtp,  qty: 1 }, secondaryChain),
      ];
    }

    case "DIAGONAL_BEAR": {
      const atm = findClosestStrikeRow(spot, rows);
      const monthlyRows = secondaryChain ? secondaryChain.data : null;
      const itmStrike = spot + strikeInterval;
      const itmM = monthlyRows ? findClosestStrikeRow(itmStrike, monthlyRows) : findClosestStrikeRow(itmStrike, rows);
      const monthlyLtp = monthlyRows ? itmM.putLtp : Math.round(itmM.putLtp * 2.2 * 100) / 100;
      return [
        weeklyLeg( { strike: atm.strike,  type: "PE", action: "SELL", premium: atm.putLtp, qty: 1 }),
        monthlyLeg({ strike: itmM.strike, type: "PE", action: "BUY",  premium: monthlyLtp, qty: 1 }, secondaryChain),
      ];
    }

    case "FALCON_SPREAD": {
      const targetPrem = 25;
      const primaryCall = findClosestPremiumRow(targetPrem, rows, "CE");
      const primaryPut  = findClosestPremiumRow(targetPrem, rows, "PE");
      
      const monthlyRows = secondaryChain ? secondaryChain.data : null;
      let secondaryCall, secondaryPut;
      
      if (monthlyRows) {
        secondaryCall = findClosestPremiumRow(targetPrem, monthlyRows, "CE");
        secondaryPut  = findClosestPremiumRow(targetPrem, monthlyRows, "PE");
      } else {
        secondaryCall = { strike: primaryCall.strike, callLtp: Math.round(primaryCall.callLtp * 2.2 * 100) / 100 };
        secondaryPut  = { strike: primaryPut.strike,  putLtp:  Math.round(primaryPut.putLtp  * 2.2 * 100) / 100 };
      }
      
      return [
        weeklyLeg( { strike: primaryPut.strike,   type: "PE", action: "SELL", premium: primaryPut.putLtp,           qty: 5 }),
        weeklyLeg( { strike: primaryCall.strike,  type: "CE", action: "SELL", premium: primaryCall.callLtp,         qty: 5 }),
        monthlyLeg({ strike: secondaryPut.strike,  type: "PE", action: "BUY",  premium: secondaryPut.putLtp || 25,  qty: 3 }, secondaryChain),
        monthlyLeg({ strike: secondaryCall.strike, type: "CE", action: "BUY",  premium: secondaryCall.callLtp || 25, qty: 3 }, secondaryChain),
      ];
    }

    default:
      return [];
  }
}
