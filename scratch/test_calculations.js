/**
 * OPTS - Options Analytics Mathematical Verification Suite
 * Run this test file in a browser console or JS environment to verify the engine's arithmetic.
 */

import { calculateLegPnl, calculateStrategyPnl, analyzeStrategy } from '../modules/engine.js';

function runTests() {
  console.log("⚡ Starting Option Strategy Math Verification...");
  let passed = 0;
  let failed = 0;

  const assert = (condition, message) => {
    if (condition) {
      passed++;
      console.log(`✅ [PASS] ${message}`);
    } else {
      failed++;
      console.error(`❌ [FAIL] ${message}`);
    }
  };

  // ================= Test Case 1: Long Call Leg Payoff =================
  // Buy 1 lot 22000 CE at ₹100.
  const legLongCall = { strike: 22000, type: 'CE', action: 'BUY', premium: 100, qty: 1 };
  
  // At Spot 22100: Intrinsic = 100. Net PnL = 100 - 100 = 0.
  assert(calculateLegPnl(22100, legLongCall) === 0, "Long Call ATM breakeven leg profit");
  // At Spot 22200: Intrinsic = 200. Net PnL = 200 - 100 = 100.
  assert(calculateLegPnl(22200, legLongCall) === 100, "Long Call ITM leg profit");
  // At Spot 21900: Intrinsic = 0. Net PnL = 0 - 100 = -100.
  assert(calculateLegPnl(21900, legLongCall) === -100, "Long Call OTM leg loss");


  // ================= Test Case 2: Short Put Leg Payoff =================
  // Sell 1 lot 22000 PE at ₹120.
  const legShortPut = { strike: 22000, type: 'PE', action: 'SELL', premium: 120, qty: 1 };

  // At Spot 22100: Intrinsic = 0. Net PnL = 120 - 0 = 120.
  assert(calculateLegPnl(22100, legShortPut) === 120, "Short Put OTM premium collection");
  // At Spot 21800: Intrinsic = 200. Net PnL = 120 - 200 = -80.
  assert(calculateLegPnl(21800, legShortPut) === -80, "Short Put ITM assignment loss");


  // ================= Test Case 3: Bull Call Spread Aggregate P&L =================
  // Buy 1 lot 22000 CE at ₹150. Sell 1 lot 22100 CE at ₹80. Net Debit = ₹70.
  // Lot Size = 50. Net Debit Cash = ₹3,500.
  const spreadLegs = [
    { strike: 22000, type: 'CE', action: 'BUY', premium: 150, qty: 1 },
    { strike: 22100, type: 'CE', action: 'SELL', premium: 80, qty: 1 }
  ];

  // At Spot 21900 (Deep OTM): both Calls worth 0. Total loss = Net Debit = -70 * 50 = -₹3,500.
  assert(calculateStrategyPnl(21900, spreadLegs) === -3500, "Bull Call Spread deep OTM maximum loss");
  // At Spot 22070 (Exact Breakeven): 22000 CE worth 70, 22100 CE worth 0. Net PnL = 70 - 70 = 0.
  assert(calculateStrategyPnl(22070, spreadLegs) === 0, "Bull Call Spread exact breakeven spot profit");
  // At Spot 22200 (ITM for both): 22000 CE worth 200, 22100 CE short loses 100.
  // Net = (200 - 150) + (80 - 100) = 50 - 20 = 30 * 50 = +₹1,500.
  assert(calculateStrategyPnl(22200, spreadLegs) === 1500, "Bull Call Spread deep ITM maximum profit");


  // ================= Test Case 4: Complete Engine Analysis =================
  const analysis = analyzeStrategy(spreadLegs, 22000, 15, 7);
  
  assert(analysis.maxLoss === -3500, "Spread Analysis Max Loss extraction");
  assert(analysis.maxProfit === 1500, "Spread Analysis Max Profit extraction");
  assert(analysis.isHedged === true, "Spread Analysis Hedged status");
  assert(analysis.breakevens.length === 1 && analysis.breakevens[0] === 22070, "Spread Analysis Breakeven locator");
 
  // ================= Test Case 5: Falcon Spread (Ratio Strangle Calendar) =================
  // Sell 5 lots of 22000 PE at 25. Sell 5 lots of 22200 CE at 25.
  // Buy 3 lots of 22000 PE at 55. Buy 3 lots of 22200 CE at 55.
  // Lot size = 50. Net cash debit = (3 * 110 - 5 * 50) * 50 = (330 - 250) * 50 = 80 * 50 = -₹4,000.
  const falconLegs = [
    { strike: 22000, type: 'PE', action: 'SELL', premium: 25, qty: 5 },
    { strike: 22200, type: 'CE', action: 'SELL', premium: 25, qty: 5 },
    { strike: 22000, type: 'PE', action: 'BUY',  premium: 55, qty: 3 },
    { strike: 22200, type: 'CE', action: 'BUY',  premium: 55, qty: 3 }
  ];

  // Deep in the center at spot 22100:
  // CE and PE are both OTM. All worth 0.
  // PnL = (250 - 330) * 50 = -₹4,000.
  assert(calculateStrategyPnl(22100, falconLegs) === -4000, "Falcon Spread deep in center PnL equals net debit");

  console.log(`\n🏁 Test Results: ${passed} passed, ${failed} failed.`);
  return failed === 0;
}

// Auto-run in browser console if loaded
if (typeof window !== 'undefined') {
  window.runOptionsTests = runTests;
  console.log("Type 'window.runOptionsTests()' in the console to run calculations checks.");
}
export { runTests };
