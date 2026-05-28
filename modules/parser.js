/**
 * OPTS Option Chain Parser & Demo Data Generator
 */

/**
 * Parses raw text copy-pasted from NSE Option Chain website or CSV.
 * Standard NSE row layout (21 columns):
 * Calls (indices 0-9): OI, Chg OI, Vol, IV, LTP, Net Chg, Bid Qty, Bid, Ask, Ask Qty
 * Strike: index 10
 * Puts (indices 11-20): Bid Qty, Bid, Ask, Ask Qty, LTP, Net Chg, IV, Vol, Chg OI, OI
 * 
 * Also supports simple 3-column formats (Call LTP, Strike, Put LTP) or TSV.
 * 
 * @param {string} rawText 
 * @returns {Object} { spotPrice, expiryDate, data: [{ strike, callLtp, putLtp, callOi, putOi }] }
 */
export function parseOptionChainData(rawText) {
  if (!rawText || rawText.trim() === '') {
    throw new Error("Pasted data is empty.");
  }

  const lines = rawText.split(/\r?\n/);
  const parsedRows = [];
  let estimatedSpot = null;
  let expiryDate = "Weekly Expiry";

  // --- 1. DYNAMIC HEADER COLUMN DETECTION ---
  let strikeColIdx = -1;
  let callLtpColIdx = -1;
  let putLtpColIdx = -1;
  let callOiColIdx = -1;
  let putOiColIdx = -1;

  // Scan early lines to find headers
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const lineText = lines[i].trim();
    if (!lineText) continue;

    // Detect Underlying spot price directly from file metadata headers if available!
    // E.g. "Underlying Index: NIFTY 50  22012.30", "Underlying Value: 22012.30"
    const spotRegex = /(?:Underlying|Spot|Index|Asset|Value|Price)[\s\w]*[:\s\t-]*([0-9,.]+)/i;
    const spotMatch = lineText.match(spotRegex);
    if (spotMatch && !estimatedSpot) {
      const val = parseFloat(spotMatch[1].replace(/,/g, ''));
      if (!isNaN(val) && val > 1000) {
        estimatedSpot = val;
      }
    }

    // Detect Expiry Date if listed
    const expiryRegex = /(?:Expiry|Date)[\s:]*([0-9]{1,2}[-\s\w]+[0-9]{4})/i;
    const expiryMatch = lineText.match(expiryRegex);
    if (expiryMatch) {
      expiryDate = expiryMatch[1].trim();
    }

    let cells = [];
    if (lineText.includes('\t')) {
      cells = lineText.split('\t');
    } else if (lineText.includes(',')) {
      cells = lineText.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
    } else {
      cells = lineText.split(/ {2,}/);
    }

    const cleanedCells = cells.map(c => c.replace(/^["']|["']$/g, '').trim().toUpperCase());

    // Search for Strike Column
    const stIdx = cleanedCells.findIndex(c => c.includes("STRIKE") || c === "STRIKE PRICE" || c.includes("STRIKE_PRICE"));
    if (stIdx !== -1) {
      strikeColIdx = stIdx;
      
      // Call LTP is the first "LTP" column to the left of Strike
      // Put LTP is the first "LTP" column to the right of Strike
      // OI Columns flank the extremes
      const ltpIndices = [];
      const oiIndices = [];

      cleanedCells.forEach((cell, idx) => {
        if (cell === "LTP" || cell.includes("LAST TRADED") || cell.includes("LAST_TRADED")) {
          ltpIndices.push(idx);
        }
        if (cell === "OI" || cell === "OPEN INTEREST" || cell.includes("OPEN_INTEREST")) {
          oiIndices.push(idx);
        }
      });

      const leftLtps = ltpIndices.filter(idx => idx < strikeColIdx);
      const rightLtps = ltpIndices.filter(idx => idx > strikeColIdx);
      if (leftLtps.length > 0) callLtpColIdx = leftLtps[leftLtps.length - 1];
      if (rightLtps.length > 0) putLtpColIdx = rightLtps[0];

      const leftOis = oiIndices.filter(idx => idx < strikeColIdx);
      const rightOis = oiIndices.filter(idx => idx > strikeColIdx);
      if (leftOis.length > 0) callOiColIdx = leftOis[leftOis.length - 1];
      if (rightOis.length > 0) putOiColIdx = rightOis[0];

      break;
    }
  }

  // --- 2. DATA ROW PARSING ---
  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    // Split line cleanly ignoring commas inside quotes
    let cols = [];
    if (line.includes('\t')) {
      cols = line.split('\t');
    } else if (line.includes(',')) {
      cols = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
    } else {
      cols = line.split(/ {2,}/);
    }

    // Clean cells (strip outer quotes and commas inside numbers)
    const cleanedCols = cols.map(c => c.replace(/^["']|["']$/g, '').trim().replace(/,/g, ''));
    if (cleanedCols.length < 3) continue;

    // Parse numeric values
    const nums = cleanedCols.map(c => {
      // Map hyphens or empty strings to 0
      if (c === '-' || c === '' || c.toUpperCase() === 'NIL') return 0;
      return parseFloat(c);
    });

    // Check if we can parse using discovered column indices
    if (strikeColIdx !== -1) {
      const strike = nums[strikeColIdx];
      
      // Skip row if Strike is not a valid large number
      if (isNaN(strike) || strike <= 100) continue;

      const callLtp = callLtpColIdx !== -1 ? (nums[callLtpColIdx] || 0) : 0;
      const putLtp = putLtpColIdx !== -1 ? (nums[putLtpColIdx] || 0) : 0;
      
      const callOi = callOiColIdx !== -1 ? (nums[callOiColIdx] || 0) : 0;
      const putOi = putOiColIdx !== -1 ? (nums[putOiColIdx] || 0) : 0;

      // Only add rows that have at least some options premium activity
      if (callLtp > 0 || putLtp > 0) {
        parsedRows.push({ strike, callLtp, putLtp, callOi, putOi });
      }
    } 
    // Fallback Heuristics if Strike Header column wasn't explicitly matched
    else {
      // Heuristic A: 21-column NSE layout
      if (cleanedCols.length >= 19 && cleanedCols.length <= 22) {
        const strikeIdx = Math.floor(cleanedCols.length / 2);
        const strike = nums[strikeIdx];
        const callLtp = nums[strikeIdx - 6] || nums[4] || 0;
        const putLtp = nums[strikeIdx + 5] || nums[15] || 0;
        const callOi = nums[0] || 0;
        const putOi = nums[cleanedCols.length - 1] || 0;

        if (!isNaN(strike) && strike > 100 && (callLtp > 0 || putLtp > 0)) {
          parsedRows.push({ strike, callLtp, putLtp, callOi, putOi });
        }
      }
      // Heuristic B: Simple 3-column format [CallLtp, Strike, PutLtp]
      else if (cleanedCols.length >= 3 && cleanedCols.length <= 5) {
        let strike = nums[1];
        let callLtp = nums[0];
        let putLtp = nums[2];

        if (isNaN(strike) || (strike < callLtp && strike < putLtp)) {
          const possibleIdx = nums.findIndex(n => n > 1000);
          if (possibleIdx !== -1) {
            strike = nums[possibleIdx];
            callLtp = possibleIdx > 0 ? nums[possibleIdx - 1] : 0;
            putLtp = possibleIdx < nums.length - 1 ? nums[possibleIdx + 1] : 0;
          }
        }

        if (!isNaN(strike) && strike > 100 && (callLtp > 0 || putLtp > 0)) {
          parsedRows.push({ strike, callLtp, putLtp, callOi: 0, putOi: 0 });
        }
      }
    }
  }

  if (parsedRows.length === 0) {
    throw new Error("Failed to parse options pricing values. Make sure columns contain valid Strike Prices and premiums (LTP).");
  }

  // Deduplicate and sort rows ascending by Strike Price
  const uniqueRowsMap = new Map();
  parsedRows.forEach(row => uniqueRowsMap.set(row.strike, row));
  const uniqueRows = Array.from(uniqueRowsMap.values()).sort((a, b) => a.strike - b.strike);

  // --- 3. ESTIMATE SPOT PRICE (IF NOT EXPLICITLY FOUND) ---
  if (!estimatedSpot && uniqueRows.length > 0) {
    let minDiff = Infinity;
    let closestRow = uniqueRows[0];
    
    for (const row of uniqueRows) {
      if (row.callLtp > 0 && row.putLtp > 0) {
        const diff = Math.abs(row.callLtp - row.putLtp);
        if (diff < minDiff) {
          minDiff = diff;
          closestRow = row;
        }
      }
    }
    
    estimatedSpot = closestRow.strike;
    if (closestRow.callLtp > 0 && closestRow.putLtp > 0) {
      estimatedSpot = closestRow.strike + (closestRow.callLtp - closestRow.putLtp);
    }
  }

  // Round spot price to 2 decimal places
  estimatedSpot = Math.round((estimatedSpot || 22000) * 100) / 100;

  return {
    spotPrice: estimatedSpot,
    expiryDate: expiryDate,
    data: uniqueRows
  };
}

/**
 * Generates highly realistic Nifty 50 option chain data at ₹22,000 spot price
 * using a standard options pricing model curve.
 * 
 * @param {number} spot - Underlying spot price (default 22000)
 * @param {number} iv - Annual implied volatility (e.g. 0.15 for 15%)
 * @param {number} daysToExpiry - Days left (e.g. 7)
 * @returns {Object} Parsed Option Chain format
 */
export function getDemoData(spot = 22000, iv = 15, daysToExpiry = 7) {
  const parsedRows = [];
  const strikeInterval = 50;
  const numStrikes = 20; // 10 ITM, 10 OTM
  
  // Spot parameters
  const r = 0.07; // 7% risk free rate
  const t = daysToExpiry / 365;
  const sig = iv / 100;
  
  // Start strike 10 steps below spot
  const centerStrike = Math.round(spot / strikeInterval) * strikeInterval;
  const startStrike = centerStrike - (numStrikes / 2) * strikeInterval;

  for (let i = 0; i <= numStrikes; i++) {
    const strike = startStrike + i * strikeInterval;
    
    // Black-Scholes premium estimation for Calls and Puts
    const { call, put } = blackScholes(spot, strike, t, r, sig);
    
    // Create realistic open interest values (OI peaks at round strikes)
    const isRoundStrike = strike % 100 === 0;
    const callOi = Math.round((isRoundStrike ? 120000 : 45000) * Math.exp(-Math.pow(strike - spot, 2) / (2 * Math.pow(400, 2))));
    const putOi = Math.round((isRoundStrike ? 140000 : 38000) * Math.exp(-Math.pow(strike - spot, 2) / (2 * Math.pow(400, 2))));

    parsedRows.push({
      strike,
      callLtp: Math.round(call * 100) / 100,
      putLtp: Math.round(put * 100) / 100,
      callOi,
      putOi
    });
  }

  return {
    spotPrice: spot,
    expiryDate: "Weekly Expiry (NIFTY 50 Demo)",
    data: parsedRows
  };
}

/**
 * Standard Black-Scholes options pricing formula
 */
function blackScholes(S, K, T, r, sig) {
  if (T <= 0) {
    return {
      call: Math.max(0, S - K),
      put: Math.max(0, K - S)
    };
  }

  const d1 = (Math.log(S / K) + (r + (sig * sig) / 2) * T) / (sig * Math.sqrt(T));
  const d2 = d1 - sig * Math.sqrt(T);

  const call = S * stdNormCdf(d1) - K * Math.exp(-r * T) * stdNormCdf(d2);
  // Put-Call Parity: P = C + K*e^(-rT) - S
  const put = call + K * Math.exp(-r * T) - S;

  return {
    call: Math.max(0.05, call),
    put: Math.max(0.05, put)
  };
}

/**
 * Cumulative standard normal distribution function (CDF)
 * Accurate approximation for option calculations
 */
export function stdNormCdf(x) {
  const b1 = 0.319381530;
  const b2 = -0.356563782;
  const b3 = 1.781477937;
  const b4 = -1.821255978;
  const b5 = 1.330274429;
  const p = 0.2316419;
  const c = 0.39894228;

  if (x >= 0.0) {
    const k = 1.0 / (1.0 + p * x);
    return 1.0 - c * Math.exp(-x * x / 2.0) * k *
      (b1 + k * (b2 + k * (b3 + k * (b4 + k * b5))));
  } else {
    const k = 1.0 / (1.0 - p * x);
    return c * Math.exp(-x * x / 2.0) * k *
      (b1 + k * (b2 + k * (b3 + k * (b4 + k * b5))));
  }
}
