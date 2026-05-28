/**
 * OPTS - Kotak Securities Neo API Integration Module
 * Handles authentication (TOTP + MPIN), order execution, position tracking,
 * and contains a full high-fidelity simulated "Paper Trading" engine.
 */

class KotakNeo {
  constructor() {
    this.session = {
      isAuthenticated: false,
      isPaperTrading: true, // Defaults to simulated paper trading for safety
      accessToken: "",
      ucc: "",
      mobile: "",
      viewToken: "",
      tradeToken: "",
      sid: "",
      baseUrl: "https://napi.kotaksecurities.com/quick", // default base URL
      dataCenter: "",
      logs: []
    };
    
    // Attempt to load credentials from localStorage
    this.loadFromStorage();
  }

  /**
   * Log an event to our internal console
   */
  log(message, type = "info") {
    const timestamp = new Date().toLocaleTimeString();
    const logEntry = { timestamp, message, type };
    this.session.logs.unshift(logEntry);
    
    // Limit to 200 logs
    if (this.session.logs.length > 200) {
      this.session.logs.pop();
    }
    
    // Dispatch event so UI can update
    const event = new CustomEvent("neo-log", { detail: logEntry });
    document.dispatchEvent(event);
    console.log(`[KotakNeo ${type.toUpperCase()}] ${message}`);
  }

  /**
   * Loads session/credentials from localStorage
   */
  loadFromStorage() {
    try {
      const stored = localStorage.getItem("opts_kotak_neo_session");
      if (stored) {
        const parsed = JSON.parse(stored);
        this.session = { ...this.session, ...parsed };
        this.log("Credentials and session loaded from LocalStorage.", "info");
      }
    } catch (e) {
      this.log("Failed to load session from local storage: " + e.message, "error");
    }
  }

  /**
   * Saves credentials and active session token to localStorage
   */
  saveToStorage() {
    try {
      const { logs, ...toSave } = this.session; // Do not persist logs
      localStorage.setItem("opts_kotak_neo_session", JSON.stringify(toSave));
    } catch (e) {
      this.log("Failed to save session to local storage: " + e.message, "error");
    }
  }

  /**
   * Clears saved session and logs out
   */
  logout() {
    this.session = {
      isAuthenticated: false,
      isPaperTrading: true,
      accessToken: "",
      ucc: "",
      mobile: "",
      viewToken: "",
      tradeToken: "",
      sid: "",
      baseUrl: "https://napi.kotaksecurities.com/quick",
      dataCenter: "",
      logs: []
    };
    localStorage.removeItem("opts_kotak_neo_session");
    this.log("Logged out and credentials cleared from LocalStorage.", "info");
  }

  /**
   * Toggle between live trading and safe paper trading simulator
   */
  setPaperTrading(enabled) {
    this.session.isPaperTrading = enabled;
    this.saveToStorage();
    this.log(`Switched to ${enabled ? "Paper Trading Mode" : "Production Live Mode"}`, "info");
  }

  /**
   * Authentication Step 1: Login with TOTP to get the View Token
   */
  async loginWithTOTP(mobile, ucc, accessToken, totpCode) {
    this.session.mobile = mobile;
    this.session.ucc = ucc;
    this.session.accessToken = accessToken;
    
    this.log(`Initiating authentication Step 1 for UCC: ${ucc}...`, "info");

    if (this.session.isPaperTrading) {
      // Simulate Step 1 login
      await new Promise(resolve => setTimeout(resolve, 1000));
      this.session.viewToken = "mock_view_token_" + Math.random().toString(36).substring(2);
      this.session.sid = "mock_sid_" + Math.random().toString(36).substring(2);
      this.log("SIMULATOR: Step 1 Login Success! Generated view token.", "success");
      this.saveToStorage();
      return { status: "success", step: 1 };
    }

    // Live API Order Placement flow
    try {
      const headers = {
        "Authorization": accessToken,
        "neo-fin-key": "neotradeapi",
        "Content-Type": "application/json"
      };

      const body = JSON.stringify({
        mobileNumber: mobile,
        ucc: ucc,
        totp: totpCode
      });

      // The step 1 endpoint is usually at base login domain
      const response = await fetch("https://mis.kotaksecurities.com/login/1.0/login/totp", {
        method: "POST",
        headers,
        body
      });

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}: ${response.statusText}`);
      }

      const res = await response.json();
      if (res.status === "success" || (res.data && res.data.token)) {
        const data = res.data || res;
        this.session.viewToken = data.token;
        this.session.sid = data.sid;
        this.log("Live API: Step 1 Login Success! View token acquired.", "success");
        this.saveToStorage();
        return { status: "success", step: 1 };
      } else {
        throw new Error(res.emsg || "Step 1 Login failed.");
      }
    } catch (err) {
      this.log(`Step 1 Login Error: ${err.message}`, "error");
      return { status: "error", message: err.message };
    }
  }

  /**
   * Authentication Step 2: Validate MPIN to acquire the final Trade session token
   */
  async loginWithMPIN(mpin) {
    this.log("Initiating authentication Step 2 (Validate MPIN)...", "info");

    if (this.session.isPaperTrading) {
      // Simulate Step 2 MPIN validation
      await new Promise(resolve => setTimeout(resolve, 1000));
      this.session.tradeToken = "mock_trade_token_" + Math.random().toString(36).substring(2);
      this.session.isAuthenticated = true;
      this.log("SIMULATOR: MPIN validated! Connected to Neo Console.", "success");
      this.saveToStorage();
      return { status: "success", step: 2 };
    }

    try {
      const headers = {
        "Authorization": this.session.accessToken,
        "neo-fin-key": "neotradeapi",
        "Content-Type": "application/json",
        "sid": this.session.sid,
        "Auth": this.session.viewToken
      };

      const body = JSON.stringify({
        mpin: mpin
      });

      const response = await fetch("https://mis.kotaksecurities.com/login/1.0/login/mpin", {
        method: "POST",
        headers,
        body
      });

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}: ${response.statusText}`);
      }

      const res = await response.json();
      if (res.status === "success" || (res.data && res.data.token)) {
        const data = res.data || res;
        this.session.tradeToken = data.token;
        this.session.sid = data.sid;
        this.session.baseUrl = data.baseUrl || "https://napi.kotaksecurities.com/quick";
        this.session.dataCenter = data.dataCenter || "";
        this.session.isAuthenticated = true;
        
        this.log("Live API: MPIN validation successful! Session authenticated.", "success");
        this.saveToStorage();
        return { status: "success", step: 2 };
      } else {
        throw new Error(res.emsg || "MPIN validation failed.");
      }
    } catch (err) {
      this.log(`Step 2 MPIN Error: ${err.message}`, "error");
      return { status: "error", message: err.message };
    }
  }

  /**
   * Compiles active sandbox legs into Kotak Neo's standard trading symbol format (pTrdSymbol)
   * Example: NIFTY2652822000CE (weekly) or NIFTY26MAY22000CE (monthly)
   */
  compileTradingSymbol(underlying, strikePrice, optionType) {
    // Basic symbol compiler
    const base = underlying.includes("NIFTY") ? "NIFTY" : underlying.toUpperCase();
    
    // Simulate/Format an expiry date. Real F&O requires fetching from CSV Scrip Master,
    // but for our algorithmic UI flows we can dynamically generate a standard monthly/weekly contract format.
    const today = new Date();
    const year = today.getFullYear().toString().substring(2); // "26"
    
    // Monthly contract compilation
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const month = months[today.getMonth()];
    
    // Round strike to nearest integer
    const strike = Math.round(strikePrice).toString();
    const type = optionType.toUpperCase() === "CALL" || optionType === "CE" ? "CE" : "PE";
    
    // Output standard monthly contract symbol e.g., NIFTY26MAY22000CE
    return `${base}${year}${month}${strike}${type}`;
  }

  /**
   * Places a single option leg order on Kotak Neo API
   */
  async placeOrder(leg, quantity = 50, productType = "NRML") {
    const symbol = this.compileTradingSymbol(leg.underlying || "NIFTY 50", leg.strike, leg.type);
    const side = leg.action === "BUY" ? "B" : "S";
    
    this.log(`Placing order: ${side === 'B' ? 'BUY' : 'SELL'} ${quantity} Qty ${symbol} via ${productType}...`, "info");

    if (this.session.isPaperTrading) {
      await new Promise(resolve => setTimeout(resolve, 800));
      const orderNo = "2507" + Math.floor(1000000000 + Math.random() * 9000000000).toString();
      this.log(`SIMULATOR: Order Placed! No: ${orderNo}`, "success");
      
      // Save order to our paper positions tracker in localStorage
      this.addPaperPosition(symbol, side, quantity, leg.premium || 100, productType, leg.strike, leg.type);
      
      return { status: "success", orderNo };
    }

    try {
      const headers = {
        "Accept": "application/json",
        "neo-fin-key": "neotradeapi",
        "Sid": this.session.sid,
        "Auth": this.session.tradeToken,
        "Content-Type": "application/x-www-form-urlencoded"
      };

      const jDataObj = {
        am: "NO",
        dq: "0",
        es: "nse_fo",
        mp: "0",
        pc: productType,
        pf: "N",
        pr: "0", // Market order
        pt: "MKT", 
        qt: quantity.toString(),
        rt: "DAY",
        tp: "0",
        ts: symbol,
        tt: side
      };

      // Formulate urlencoded body jData=urlencoded_json_string
      const body = "jData=" + encodeURIComponent(JSON.stringify(jDataObj));
      const url = `${this.session.baseUrl}/quick/order/rule/ms/place`;

      const response = await fetch(url, {
        method: "POST",
        headers,
        body
      });

      if (!response.ok) {
        throw new Error(`HTTP Order Error ${response.status}: ${response.statusText}`);
      }

      const res = await response.json();
      if (res.stat === "Ok" || res.stCode === 200) {
        this.log(`Live Order Success! Order No: ${res.nOrdNo}`, "success");
        return { status: "success", orderNo: res.nOrdNo };
      } else {
        throw new Error(res.emsg || "Order placement rejected by server.");
      }
    } catch (err) {
      this.log(`Order Placement Error: ${err.message}`, "error");
      return { status: "error", message: err.message };
    }
  }

  /**
   * Asynchronously places all strategy option legs in parallel
   */
  async executeStrategy(legs, quantity = 50, productType = "NRML", onProgressCallback = null) {
    this.log(`Executing strategy order with ${legs.length} legs...`, "info");
    const results = [];
    
    // Execute all orders in parallel (Promise.all)
    const promises = legs.map(async (leg, index) => {
      const symbol = this.compileTradingSymbol(leg.underlying || "NIFTY 50", leg.strike, leg.type);
      if (onProgressCallback) {
        onProgressCallback(index, "sending", `Sending leg ${index + 1}...`);
      }
      
      const res = await this.placeOrder(leg, quantity, productType);
      
      if (res.status === "success") {
        if (onProgressCallback) {
          onProgressCallback(index, "success", `Success! Order No: ${res.orderNo}`);
        }
        results.push({ index, leg, success: true, orderNo: res.orderNo, symbol });
      } else {
        if (onProgressCallback) {
          onProgressCallback(index, "error", `Failed: ${res.message}`);
        }
        results.push({ index, leg, success: false, error: res.message, symbol });
      }
    });

    await Promise.all(promises);
    
    const failed = results.filter(r => !r.success);
    if (failed.length === 0) {
      this.log("All strategy legs executed successfully!", "success");
    } else {
      this.log(`Strategy execution completed with ${failed.length} failed legs.`, "error");
    }
    
    return results;
  }

  /**
   * Fetches open and closed positions for the current session
   */
  async fetchPositions() {
    this.log("Fetching active positions...", "info");

    if (this.session.isPaperTrading) {
      await new Promise(resolve => setTimeout(resolve, 400));
      const paperPositions = this.getPaperPositions();
      this.log(`Fetched ${paperPositions.length} active paper positions.`, "info");
      return { status: "success", data: paperPositions };
    }

    try {
      const headers = {
        "Accept": "application/json",
        "neo-fin-key": "neotradeapi",
        "Sid": this.session.sid,
        "Auth": this.session.tradeToken
      };

      const url = `${this.session.baseUrl}/quick/user/positions`;
      const response = await fetch(url, {
        method: "GET",
        headers
      });

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}: ${response.statusText}`);
      }

      const res = await response.json();
      if (res.stat === "Ok" || res.stCode === 200) {
        this.log("Live positions fetched successfully.", "info");
        return { status: "success", data: res.data || [] };
      } else {
        throw new Error(res.emsg || "Failed to fetch positions.");
      }
    } catch (err) {
      this.log(`Fetch Positions Error: ${err.message}`, "error");
      return { status: "error", message: err.message };
    }
  }

  /**
   * Bulk quotes API: Fetch Last Traded Price (LTP) for specified symbol arrays
   */
  async fetchLTPQuotes(symbols) {
    if (symbols.length === 0) return {};
    this.log(`Fetching quotes for ${symbols.length} instruments...`, "info");

    if (this.session.isPaperTrading) {
      // Simulate real-time fluctuating price quotes!
      // Fluctuate quotes within +/- 5% of their starting values
      const quotes = {};
      symbols.forEach(sym => {
        const basePrice = this.getPaperBaseLTP(sym);
        const fluctuation = (Math.random() - 0.5) * 0.04; // +/- 2%
        const ltp = basePrice * (1 + fluctuation);
        quotes[sym] = parseFloat(ltp.toFixed(2));
      });
      return quotes;
    }

    try {
      const queries = symbols.map(sym => `nse_fo|${sym}`).join(",");
      const headers = {
        "Content-Type": "application/json",
        "Authorization": this.session.accessToken
      };

      const url = `${this.session.baseUrl}/script-details/1.0/quotes/neosymbol/${queries}/ltp`;
      const response = await fetch(url, {
        method: "GET",
        headers
      });

      if (!response.ok) {
        throw new Error(`HTTP Quotes Error ${response.status}: ${response.statusText}`);
      }

      const res = await response.json();
      const quotes = {};
      
      // The API returns an array of quote objects
      if (Array.isArray(res)) {
        res.forEach(item => {
          if (item.exchange_token) {
            quotes[item.exchange_token] = parseFloat(item.ltp) || 0.0;
          }
        });
      } else if (res.data) {
        // Fallback structure
        const list = res.data.quotes || res.data;
        if (Array.isArray(list)) {
          list.forEach(item => {
            quotes[item.exchange_token] = parseFloat(item.ltp) || 0.0;
          });
        }
      }
      return quotes;
    } catch (err) {
      this.log(`Fetch Quotes Error: ${err.message}`, "error");
      return {};
    }
  }

  /**
   * One-click Square-off (Exit) position
   * Exits an open position by placing a counter order!
   */
  async squareOffPosition(position) {
    const symbol = position.trdSym;
    const qty = Math.abs(parseInt(position.qty, 10) || 0);
    const currentSide = parseInt(position.qty, 10) > 0 ? "BUY" : "SELL";
    
    // Placing counter trade
    const counterSide = currentSide === "BUY" ? "SELL" : "BUY";
    
    this.log(`SQUARING OFF: Placing ${counterSide} order for ${qty} shares of ${symbol} to close position...`, "info");

    const leg = {
      underlying: symbol.startsWith("NIFTY") ? "NIFTY 50" : symbol.split(/[0-9]/)[0],
      strike: parseFloat(symbol.match(/[0-9]+/)?.[0] || 22000),
      type: symbol.endsWith("CE") ? "CE" : "PE",
      action: counterSide,
      premium: 0
    };

    const res = await this.placeOrder(leg, qty, position.prod || "NRML");
    if (res.status === "success") {
      this.log(`Successfully squared off position: ${symbol}! Closed by order #${res.orderNo}`, "success");
      return { status: "success", orderNo: res.orderNo };
    } else {
      this.log(`Failed to square off position: ${res.message}`, "error");
      return { status: "error", message: res.message };
    }
  }

  // ==========================================
  // UNDERLYING & LIVE OPTION CHAIN FETCHING
  // ==========================================

  /**
   * All supported underlyings — indices and F&O stocks
   * strikeInterval: standard strike gap for that underlying
   * lotSize: standard lot size (will be overridden by scrip master if available)
   */
  static UNDERLYINGS = {
    // Indices
    NIFTY:      { label: "NIFTY 50",      lotSize: 25,   exchange: "nse_fo", indexQuery: "nse_cm|Nifty 50",           strikeInterval: 50,  type: "index",  demoSpot: 24500  },
    BANKNIFTY:  { label: "BANK NIFTY",    lotSize: 15,   exchange: "nse_fo", indexQuery: "nse_cm|Nifty Bank",         strikeInterval: 100, type: "index",  demoSpot: 52500  },
    FINNIFTY:   { label: "FIN NIFTY",     lotSize: 25,   exchange: "nse_fo", indexQuery: "nse_cm|Nifty Fin Service",  strikeInterval: 50,  type: "index",  demoSpot: 24200  },
    MIDCPNIFTY: { label: "MIDCAP NIFTY",  lotSize: 50,   exchange: "nse_fo", indexQuery: "nse_cm|NIFTY MID SELECT",   strikeInterval: 25,  type: "index",  demoSpot: 12800  },
    SENSEX:     { label: "SENSEX",        lotSize: 10,   exchange: "bse_fo", indexQuery: "bse_cm|SENSEX",             strikeInterval: 200, type: "index",  demoSpot: 81500  },
    // Stocks
    RELIANCE:   { label: "RELIANCE",      lotSize: 250,  exchange: "nse_fo", strikeInterval: 20,  type: "stock", demoSpot: 1380  },
    HDFCBANK:   { label: "HDFCBANK",      lotSize: 550,  exchange: "nse_fo", strikeInterval: 10,  type: "stock", demoSpot: 1760  },
    TCS:        { label: "TCS",           lotSize: 150,  exchange: "nse_fo", strikeInterval: 50,  type: "stock", demoSpot: 3500  },
    INFY:       { label: "INFY",          lotSize: 300,  exchange: "nse_fo", strikeInterval: 20,  type: "stock", demoSpot: 1620  },
    ICICIBANK:  { label: "ICICIBANK",     lotSize: 700,  exchange: "nse_fo", strikeInterval: 10,  type: "stock", demoSpot: 920   },
    WIPRO:      { label: "WIPRO",         lotSize: 1500, exchange: "nse_fo", strikeInterval: 5,   type: "stock", demoSpot: 470   },
    SBIN:       { label: "SBIN",          lotSize: 1500, exchange: "nse_fo", strikeInterval: 5,   type: "stock", demoSpot: 790   },
    BHARTIARTL: { label: "BHARTIARTL",    lotSize: 475,  exchange: "nse_fo", strikeInterval: 10,  type: "stock", demoSpot: 1680  },
    AXISBANK:   { label: "AXISBANK",      lotSize: 625,  exchange: "nse_fo", strikeInterval: 10,  type: "stock", demoSpot: 1150  },
    LT:         { label: "LT",            lotSize: 175,  exchange: "nse_fo", strikeInterval: 25,  type: "stock", demoSpot: 3650  },
    KOTAKBANK:  { label: "KOTAKBANK",     lotSize: 400,  exchange: "nse_fo", strikeInterval: 20,  type: "stock", demoSpot: 2020  },
    BAJFINANCE: { label: "BAJFINANCE",    lotSize: 125,  exchange: "nse_fo", strikeInterval: 50,  type: "stock", demoSpot: 6900  },
    MARUTI:     { label: "MARUTI",        lotSize: 50,   exchange: "nse_fo", strikeInterval: 100, type: "stock", demoSpot: 12600 },
    TITAN:      { label: "TITAN",         lotSize: 175,  exchange: "nse_fo", strikeInterval: 25,  type: "stock", demoSpot: 3350  },
    HINDUNILVR: { label: "HINDUNILVR",    lotSize: 300,  exchange: "nse_fo", strikeInterval: 25,  type: "stock", demoSpot: 2520  },
    TATAMOTORS: { label: "TATAMOTORS",    lotSize: 1425, exchange: "nse_fo", strikeInterval: 5,   type: "stock", demoSpot: 740   },
    SUNPHARMA:  { label: "SUNPHARMA",     lotSize: 350,  exchange: "nse_fo", strikeInterval: 20,  type: "stock", demoSpot: 1720  },
    ASIANPAINT: { label: "ASIANPAINT",    lotSize: 200,  exchange: "nse_fo", strikeInterval: 25,  type: "stock", demoSpot: 2480  },
    ULTRACEMCO: { label: "ULTRACEMCO",    lotSize: 100,  exchange: "nse_fo", strikeInterval: 50,  type: "stock", demoSpot: 11500 },
  };

  /**
   * Download the Kotak NSE F&O Scrip Master CSV (public URL, no auth required)
   * Caches result in localStorage for 24 hours to avoid redundant downloads
   */
  async fetchScripMaster() {
    this.log("Fetching NSE F&O Scrip Master CSV...", "info");

    const CACHE_KEY = "opts_scrip_master_nse_fo";
    const CACHE_TS_KEY = "opts_scrip_master_ts";
    const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

    // Check local cache first
    try {
      const cachedTs = localStorage.getItem(CACHE_TS_KEY);
      const cachedData = localStorage.getItem(CACHE_KEY);
      if (cachedTs && cachedData && (Date.now() - parseInt(cachedTs, 10)) < TTL_MS) {
        this.log(`Using cached scrip master (${(cachedData.length / 1024).toFixed(0)} KB). Valid for 24h.`, "info");
        return cachedData;
      }
    } catch (_e) {}

    // Build candidate URLs (try today, then yesterday — file is published daily by market open)
    const urlsToTry = [];
    for (let offset = 0; offset <= 2; offset++) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const dateStr = d.toISOString().split('T')[0];
      urlsToTry.push(`https://lapi.kotaksecurities.com/wso2-scripmaster/v1/prod/${dateStr}/transformed/nse_fo.csv`);
    }

    for (const url of urlsToTry) {
      try {
        this.log(`Attempting scrip master: ${url.split('/prod/')[1]}`, "info");
        const response = await fetch(url);
        if (response.ok) {
          const text = await response.text();
          if (text.length > 1000) { // sanity check — a valid CSV will be large
            try {
              localStorage.setItem(CACHE_KEY, text);
              localStorage.setItem(CACHE_TS_KEY, Date.now().toString());
            } catch (_e) { /* storage full - that's ok */ }
            this.log(`Scrip master downloaded: ${(text.length / 1024).toFixed(0)} KB, ${text.split('\n').length - 1} instruments.`, "success");
            return text;
          }
        }
      } catch (e) {
        this.log(`Scrip master URL failed: ${e.message}`, "error");
      }
    }

    this.log("Could not fetch scrip master from Kotak servers. Live chain unavailable — using model pricing.", "error");
    return null;
  }

  /**
   * Parse the scrip master CSV and return all option contracts for a given underlying
   * Filters to next 70 days (approx 10 weekly expiries)
   * @returns {Array} of { pSymbol, pTrdSymbol, strike, type, expiry (Date), expiryLabel, expiryTimestamp, lotSize }
   */
  parseScripMasterForUnderlying(csvText, underlying) {
    if (!csvText) return [];
    const lines = csvText.split('\n');
    if (lines.length < 2) return [];

    // Parse CSV header row
    const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
    const idx = (name) => headers.findIndex(h => h === name);

    const pSymbolIdx     = idx('pSymbol');
    const pTrdSymbolIdx  = idx('pTrdSymbol');
    const lLotSizeIdx    = idx('lLotSize');
    const lExpiryDateIdx = idx('lExpiryDate');
    const pOptionTypeIdx = idx('pOptionType');
    const lStrikePriceIdx = ['lStrikePrice', 'dStrikePrice'].reduce((found, n) => found >= 0 ? found : idx(n), -1);
    const pInstTypeIdx   = idx('pInstType');

    if (pSymbolIdx < 0 || pTrdSymbolIdx < 0) {
      this.log("Scrip master CSV format unrecognised — missing key columns.", "error");
      return [];
    }

    const upperUnderlying = underlying.toUpperCase();
    const now = new Date();
    const contracts = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));

      // Only option instruments
      const instType = pInstTypeIdx >= 0 ? cols[pInstTypeIdx] : '';
      if (instType !== 'OPTSTK' && instType !== 'OPTIDX') continue;

      // Match underlying by pTrdSymbol prefix
      const trdSym = pTrdSymbolIdx >= 0 ? cols[pTrdSymbolIdx] : '';
      if (!trdSym.toUpperCase().startsWith(upperUnderlying)) continue;

      // Parse expiry epoch — for nse_fo: add 315511200 to epoch for IST offset
      const epochRaw = lExpiryDateIdx >= 0 ? parseInt(cols[lExpiryDateIdx], 10) : 0;
      if (!epochRaw || isNaN(epochRaw)) continue;
      const expiryDate = new Date((epochRaw + 315511200) * 1000);

      // Only next 70 days (approx 10 weekly expiries)
      const daysAway = (expiryDate - now) / 86400000;
      if (daysAway < 0 || daysAway > 70) continue;

      // Parse strike — some CSVs store strike * 100
      let strike = lStrikePriceIdx >= 0 ? parseFloat(cols[lStrikePriceIdx]) : 0;
      if (strike > 100000) strike = strike / 100; // de-scale

      const optType = pOptionTypeIdx >= 0 ? cols[pOptionTypeIdx] : (trdSym.endsWith('CE') ? 'CE' : 'PE');
      if (optType !== 'CE' && optType !== 'PE') continue;
      if (!strike || isNaN(strike)) continue;

      const lotSize = lLotSizeIdx >= 0 ? (parseInt(cols[lLotSizeIdx], 10) || 25) : 25;
      const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      const expiryLabel = `${String(expiryDate.getDate()).padStart(2,'0')}-${MONTHS[expiryDate.getMonth()]}-${expiryDate.getFullYear()}`;

      contracts.push({
        pSymbol: pSymbolIdx >= 0 ? cols[pSymbolIdx] : '',
        pTrdSymbol: trdSym,
        strike,
        type: optType,
        expiry: expiryDate,
        expiryLabel,
        expiryTimestamp: expiryDate.getTime(),
        lotSize,
      });
    }

    this.log(`Parsed ${contracts.length} ${underlying} option contracts from scrip master.`, "info");
    return contracts;
  }

  /**
   * From a list of parsed contracts, extract sorted unique expiry dates
   * Tags each expiry as weekly or monthly (last expiry of the calendar month = monthly)
   * @returns {Array} of { date, label, timestamp, isWeekly, isMonthly }
   */
  getOptionExpiries(contracts) {
    const map = new Map();
    for (const c of contracts) {
      if (!map.has(c.expiryTimestamp)) {
        map.set(c.expiryTimestamp, { date: c.expiry, label: c.expiryLabel, timestamp: c.expiryTimestamp });
      }
    }
    const sorted = Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);

    // Tag: if the next expiry is in a different month, this one is the monthly
    for (let i = 0; i < sorted.length; i++) {
      const next = sorted[i + 1];
      sorted[i].isMonthly = !next || sorted[i].date.getMonth() !== next.date.getMonth();
      sorted[i].isWeekly  = !sorted[i].isMonthly;
    }
    return sorted;
  }

  /**
   * Fetch live spot price for the underlying from Kotak Quotes API
   * Falls back to config demo price when paper trading or unauthenticated
   */
  async fetchLiveSpotPrice(underlying) {
    const config = KotakNeo.UNDERLYINGS[underlying];
    if (!config) return 22000;

    if (this.session.isPaperTrading || !this.session.isAuthenticated) {
      return config.demoSpot || 22000;
    }

    try {
      const query = config.indexQuery || `nse_cm|${underlying}`;
      const url = `${this.session.baseUrl}/script-details/1.0/quotes/neosymbol/${encodeURIComponent(query)}/ltp`;
      const res = await fetch(url, {
        headers: { "Authorization": this.session.accessToken, "Content-Type": "application/json" }
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data[0] && data[0].ltp) {
          return parseFloat(data[0].ltp);
        }
      }
    } catch (e) {
      this.log(`Spot price fetch error: ${e.message}`, "error");
    }
    return config.demoSpot || 22000;
  }

  /**
   * Build a complete multi-expiry option chain.
   * For each expiry: tries live LTP from Kotak API, falls back to Black-Scholes.
   * @param {string} underlying
   * @param {Array} contracts  — from parseScripMasterForUnderlying()
   * @param {Array} expiries   — from getOptionExpiries()
   * @param {number} spotPrice
   * @returns {Object} keyed by expiryLabel → { spotPrice, expiryDate, isWeekly, isMonthly, data: [...] }
   */
  async fetchMultiExpiryChain(underlying, contracts, expiries, spotPrice) {
    this.log(`Assembling ${expiries.length} expiry chains for ${underlying} @ ₹${spotPrice.toFixed(0)}...`, "info");
    const config = KotakNeo.UNDERLYINGS[underlying] || {};
    const strikeInterval = config.strikeInterval || 50;
    const numStrikes = 18; // 9 each side of ATM
    const result = {};

    for (const expiry of expiries) {
      const exContracts = contracts.filter(c => c.expiryTimestamp === expiry.timestamp);

      // Build strike range
      const atm = Math.round(spotPrice / strikeInterval) * strikeInterval;
      const minS = atm - (numStrikes / 2) * strikeInterval;
      const maxS = atm + (numStrikes / 2) * strikeInterval;
      const allStrikes = [...new Set(exContracts.map(c => c.strike))]
        .filter(s => s >= minS && s <= maxS)
        .sort((a, b) => a - b);

      if (allStrikes.length === 0) {
        // No contracts found — pure Black-Scholes chain
        result[expiry.label] = this._buildBSChain(spotPrice, expiry, strikeInterval, numStrikes);
        continue;
      }

      // Build lookup maps
      const ceMap = {}, peMap = {};
      exContracts.forEach(c => {
        if (c.type === 'CE' && allStrikes.includes(c.strike)) ceMap[c.strike] = c;
        if (c.type === 'PE' && allStrikes.includes(c.strike)) peMap[c.strike] = c;
      });

      // Attempt live LTP fetch from Kotak Quotes API (requires auth + no CORS block)
      let ltpMap = {};
      if (this.session.isAuthenticated && !this.session.isPaperTrading) {
        const allPSymbols = [
          ...Object.values(ceMap).map(c => `nse_fo|${c.pSymbol}`),
          ...Object.values(peMap).map(c => `nse_fo|${c.pSymbol}`),
        ].filter(Boolean);

        for (let i = 0; i < allPSymbols.length; i += 100) {
          const batch = allPSymbols.slice(i, i + 100);
          try {
            const url = `${this.session.baseUrl}/script-details/1.0/quotes/neosymbol/${batch.join(',')}/ltp`;
            const res = await fetch(url, {
              headers: { "Authorization": this.session.accessToken, "Content-Type": "application/json" }
            });
            if (res.ok) {
              const data = await res.json();
              if (Array.isArray(data)) {
                data.forEach(item => { ltpMap[item.exchange_token] = parseFloat(item.ltp) || 0; });
              }
            }
          } catch (e) {
            this.log(`LTP batch error (expiry ${expiry.label}): ${e.message}`, "error");
            break;
          }
        }
      }

      const daysToExpiry = Math.max(1, Math.round((expiry.date - new Date()) / 86400000));
      const chainData = allStrikes.map(strike => {
        const ce = ceMap[strike], pe = peMap[strike];
        const callLtp = (ce && ltpMap[ce.pSymbol] !== undefined && ltpMap[ce.pSymbol] > 0)
          ? ltpMap[ce.pSymbol]
          : this._bsPrice(spotPrice, strike, daysToExpiry, 15, 'CE');
        const putLtp = (pe && ltpMap[pe.pSymbol] !== undefined && ltpMap[pe.pSymbol] > 0)
          ? ltpMap[pe.pSymbol]
          : this._bsPrice(spotPrice, strike, daysToExpiry, 15, 'PE');

        return {
          strike,
          callLtp: Math.round(callLtp * 100) / 100,
          putLtp:  Math.round(putLtp  * 100) / 100,
          callOi: 0, putOi: 0,
          callPSymbol: ce ? ce.pSymbol : '',
          putPSymbol:  pe ? pe.pSymbol : '',
          callTrdSym:  ce ? ce.pTrdSymbol : this.compileTradingSymbol(underlying, strike, 'CE'),
          putTrdSym:   pe ? pe.pTrdSymbol : this.compileTradingSymbol(underlying, strike, 'PE'),
        };
      });

      result[expiry.label] = {
        spotPrice,
        expiryDate: expiry.label,
        expiryTimestamp: expiry.timestamp,
        isWeekly:  expiry.isWeekly,
        isMonthly: expiry.isMonthly,
        data: chainData,
      };
    }

    const liveCount = Object.values(result).filter(c => c.data.some(r => r.callPSymbol)).length;
    this.log(`Chain assembly complete: ${Object.keys(result).length} expiries, ${liveCount > 0 ? liveCount + ' with live data' : 'all B-S model'}.`, "success");
    return result;
  }

  /**
   * Generate a full option chain using Black-Scholes model (no live data needed)
   */
  _buildBSChain(spotPrice, expiry, strikeInterval, numStrikes) {
    const atm = Math.round(spotPrice / strikeInterval) * strikeInterval;
    const startStrike = atm - (numStrikes / 2) * strikeInterval;
    const daysToExpiry = Math.max(1, Math.round((expiry.date - new Date()) / 86400000));
    const data = [];
    for (let i = 0; i <= numStrikes; i++) {
      const strike = startStrike + i * strikeInterval;
      data.push({
        strike,
        callLtp: Math.round(this._bsPrice(spotPrice, strike, daysToExpiry, 15, 'CE') * 100) / 100,
        putLtp:  Math.round(this._bsPrice(spotPrice, strike, daysToExpiry, 15, 'PE') * 100) / 100,
        callOi: 0, putOi: 0, callPSymbol: '', putPSymbol: '',
      });
    }
    return { spotPrice, expiryDate: expiry.label, expiryTimestamp: expiry.timestamp,
             isWeekly: expiry.isWeekly, isMonthly: expiry.isMonthly, data };
  }

  /**
   * Black-Scholes option price for a single contract
   */
  _bsPrice(S, K, dte, ivPct, type) {
    const T = Math.max(0.001, dte / 365), r = 0.07, sig = ivPct / 100;
    const d1 = (Math.log(S / K) + (r + sig * sig / 2) * T) / (sig * Math.sqrt(T));
    const d2 = d1 - sig * Math.sqrt(T);
    const N = x => {
      const b=[0.319381530,-0.356563782,1.781477937,-1.821255978,1.330274429], p=0.2316419, c=0.39894228;
      if (x >= 0) { const k=1/(1+p*x); return 1-c*Math.exp(-x*x/2)*k*(b[0]+k*(b[1]+k*(b[2]+k*(b[3]+k*b[4])))); }
      else { const k=1/(1-p*x); return c*Math.exp(-x*x/2)*k*(b[0]+k*(b[1]+k*(b[2]+k*(b[3]+k*b[4])))); }
    };
    if (type === 'CE') return Math.max(0.05, S*N(d1) - K*Math.exp(-r*T)*N(d2));
    return Math.max(0.05, K*Math.exp(-r*T)*N(-d2) - S*N(-d1));
  }

  // ==========================================
  // PAPER TRADING LOCAL DATABASE METHODS
  // ==========================================


  getPaperPositions() {
    try {
      const stored = localStorage.getItem("opts_paper_positions");
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  }

  savePaperPositions(positions) {
    try {
      localStorage.setItem("opts_paper_positions", JSON.stringify(positions));
    } catch (e) {}
  }

  addPaperPosition(symbol, side, qty, premium, product, strike, type) {
    const positions = this.getPaperPositions();
    const qtySign = side === "B" ? 1 : -1;
    const netQty = qty * qtySign;
    const amount = qty * premium;
    
    // Check if position already exists
    const idx = positions.findIndex(p => p.trdSym === symbol && p.prod === product);
    if (idx !== -1) {
      const pos = positions[idx];
      const oldQty = parseInt(pos.qty, 10);
      const newQty = oldQty + netQty;
      
      if (newQty === 0) {
        // Position fully closed!
        positions.splice(idx, 1);
        this.log(`SIMULATOR: Closed entire position for ${symbol}.`, "info");
      } else {
        // Adjust existing position averages
        pos.qty = newQty.toString();
        if (netQty > 0) { // buying more
          pos.buyAmt = (parseFloat(pos.buyAmt) + amount).toFixed(2);
          pos.flBuyQty = (parseInt(pos.flBuyQty, 10) + qty).toString();
        } else { // selling/shorting more
          pos.sellAmt = (parseFloat(pos.sellAmt) + amount).toFixed(2);
          pos.flSellQty = (parseInt(pos.flSellQty, 10) + qty).toString();
        }
        pos.hsUpTm = new Date().toLocaleString();
      }
    } else {
      // New position
      const newPos = {
        actId: "SIM1004",
        prod: product,
        exSeg: "nse_fo",
        trdSym: symbol,
        sym: "NIFTY",
        qty: netQty.toString(),
        buyAmt: side === "B" ? amount.toFixed(2) : "0.00",
        sellAmt: side === "S" ? amount.toFixed(2) : "0.00",
        flBuyQty: side === "B" ? qty.toString() : "0",
        flSellQty: side === "S" ? qty.toString() : "0",
        brdLtQty: 50,
        posFlg: "true",
        sqrFlg: "Y",
        lotSz: "50",
        stkPrc: strike.toString(),
        type: type,
        hsUpTm: new Date().toLocaleString()
      };
      positions.push(newPos);
      
      // Store starting price (LTP) in localStorage for simulation consistency
      this.setPaperBaseLTP(symbol, premium);
    }
    this.savePaperPositions(positions);
  }

  getPaperBaseLTP(symbol) {
    try {
      const stored = localStorage.getItem("opts_paper_ltps");
      const ltps = stored ? JSON.parse(stored) : {};
      return ltps[symbol] || 100.0;
    } catch (e) {
      return 100.0;
    }
  }

  setPaperBaseLTP(symbol, ltp) {
    try {
      const stored = localStorage.getItem("opts_paper_ltps");
      const ltps = stored ? JSON.parse(stored) : {};
      ltps[symbol] = parseFloat(ltp);
      localStorage.setItem("opts_paper_ltps", JSON.stringify(ltps));
    } catch (e) {}
  }
}

// Export singleton instance
export const kotakNeo = new KotakNeo();
