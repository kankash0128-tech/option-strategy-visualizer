/**
 * OPTS - Option Strategy Visualizer & Analyzer
 * Central Controller & UI Coordinator (Tabbed Redesign)
 */

import { parseOptionChainData, getDemoData } from './modules/parser.js';
import { calculateStrategyPnl, analyzeStrategy } from './modules/engine.js';
import { STRATEGY_TEMPLATES, generateStrategyLegs } from './modules/templates.js';
import { renderPayoffChart } from './modules/chart.js';
import { generateStrategyVariants } from './modules/variants.js';
import { runTests } from './scratch/test_calculations.js';
import { kotakNeo } from './modules/kotak_neo.js';

// --- APPLICATION GLOBAL STATE ---
let state = {
  // Core chain & strategy state
  optionChain: null,          // Primary (active) option chain: { spotPrice, expiryDate, data }
  activeLegs: [],
  activeStrategyId: "BULL_CALL_SPREAD",
  activeVariantId: "V1",
  globalIv: 15.0,
  daysToExpiry: 7,
  activeTab: "tab-data-matrix",
  selectedStrategyIds: new Set(),
  // Multi-underlying / multi-expiry chain state
  selectedUnderlying: "NIFTY",
  lotSize: 25,
  availableExpiries: [],       // Array of { date, label, timestamp, isWeekly, isMonthly }
  primaryExpiry: null,         // Selected primary expiry object
  secondaryExpiry: null,       // Selected secondary expiry (for calendar strategies)
  multiExpiryChains: {},       // Keyed by expiryLabel → option chain data
  scripContracts: [],          // Parsed contracts from scrip master
  chainLoadMode: "demo",       // "demo" | "live" | "scrip-model"
};

// --- GLOBAL FEATURE CONFIGURATION (STANDALONE / ONLINE HOSTING) ---
// Driven by URL query parameter '?kotak=true' or '?kotak'.
// Default is false to host the app as a clean public tool without broker references.
const urlParams = new URLSearchParams(window.location.search);
const ENABLE_KOTAK_INTEGRATION = urlParams.get('kotak') === 'true' || urlParams.has('kotak');

// --- INITIALIZE APPLICATION ---
document.addEventListener('DOMContentLoaded', () => {
  applyFeatureConfiguration();
  setupEventListeners();
  initMatrixControls();   // Fullscreen expand/multi-select system
  renderStrategyPresetsList();
  renderFullWidthPresetsList();
  
  // Auto-run math engine verification tests on startup
  runTests();
  
  // Auto-load Demo Data on first launch so the user sees a gorgeous active interface
  loadDemoData();
});

/**
 * Applies standalone vs. broker-integrated feature configurations dynamically.
 */
function applyFeatureConfiguration() {
  if (!ENABLE_KOTAK_INTEGRATION) {
    // Hide Connection button in navbar
    const btnConnect = document.getElementById("btn-header-connect");
    if (btnConnect) btnConnect.style.display = "none";

    // Hide Kotak Neo tab button in navbar
    const tabAlgo = document.getElementById("tab-btn-algo");
    if (tabAlgo) tabAlgo.style.display = "none";

    // Hide Execute Strategy Button inside sandbox legs configurator
    const btnExecute = document.getElementById("btn-execute-neo");
    if (btnExecute) btnExecute.style.display = "none";

    // Hide Fetch Live Chain Button in Tab 1
    const btnFetchLive = document.getElementById("btn-fetch-live-chain");
    if (btnFetchLive) btnFetchLive.style.display = "none";
  }
}

// --- SET UP INTERACTION LISTENERS ---
function setupEventListeners() {
  // Tab Switching Navigation listeners
  const tabBtns = document.querySelectorAll('.tab-nav-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const targetTab = e.currentTarget.getAttribute('data-tab');
      switchTab(targetTab);
    });
  });

  // Demo Data Button
  const btnLoadDemo = document.getElementById('btn-load-demo');
  if (btnLoadDemo) {
    btnLoadDemo.addEventListener('click', loadDemoData);
  }

  // Trigger File Upload Button
  const btnTriggerUpload = document.getElementById('btn-trigger-upload');
  const fileUpload = document.getElementById('file-upload');
  if (btnTriggerUpload && fileUpload) {
    btnTriggerUpload.addEventListener('click', () => fileUpload.click());
    fileUpload.addEventListener('change', handleFileUpload);
  }

  // Parse Pasted Text Button
  const btnParse = document.getElementById('btn-parse-pasted');
  if (btnParse) {
    btnParse.addEventListener('click', parsePastedData);
  }

  // Reset Strategy Button in Sandbox
  const btnReset = document.getElementById('btn-reset-strategy');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (state.activeStrategyId && state.activeStrategyId !== "CUSTOM") {
        // If we reset, reload the legs corresponding to the currently selected variant!
        const variants = generateStrategyVariants(state.activeStrategyId, state.optionChain, state.globalIv, state.daysToExpiry);
        const match = variants.find(v => v.id === state.activeVariantId);
        if (match) {
          state.activeLegs = JSON.parse(JSON.stringify(match.legs)); // Deep clone
        } else {
          state.activeLegs = generateStrategyLegs(state.activeStrategyId, state.optionChain);
        }
        updateAnalysis();
      }
    });
  }

  // Add Leg Button
  const btnAddLeg = document.getElementById('btn-add-leg');
  if (btnAddLeg) {
    btnAddLeg.addEventListener('click', addCustomLeg);
  }

  // Global IV Slider
  const ivSlider = document.getElementById('global-iv');
  const ivValue = document.getElementById('global-iv-value');
  if (ivSlider && ivValue) {
    ivSlider.addEventListener('input', (e) => {
      state.globalIv = parseFloat(e.target.value);
      ivValue.textContent = `${state.globalIv.toFixed(1)}%`;
      
      // Update everything dynamically
      updateAnalysis();
      renderMatrixBoard();
      renderFullWidthPresetsList();
      
      if (state.activeTab === "tab-strategy-explorer") {
        renderVariantsList();
      }
    });
  }

  // Days to Expiry Slider
  const expirySlider = document.getElementById('days-to-expiry');
  const expiryValue = document.getElementById('days-to-expiry-value');
  if (expirySlider && expiryValue) {
    expirySlider.addEventListener('input', (e) => {
      state.daysToExpiry = parseInt(e.target.value, 10);
      expiryValue.textContent = `${state.daysToExpiry} ${state.daysToExpiry === 1 ? 'Day' : 'Days'}`;
      
      // Update everything dynamically
      updateAnalysis();
      renderMatrixBoard();
      renderFullWidthPresetsList();
      
      if (state.activeTab === "tab-strategy-explorer") {
        renderVariantsList();
      }
    });
  }

  // 2x2 Matrix Filter Controls
  const filterHedged = document.getElementById('filter-hedged');
  const filterSentiment = document.getElementById('filter-sentiment');
  
  if (filterHedged) {
    filterHedged.addEventListener('change', () => {
      renderMatrixBoard();
      renderFullWidthPresetsList();
    });
  }
  if (filterSentiment) {
    filterSentiment.addEventListener('change', () => {
      renderMatrixBoard();
      renderFullWidthPresetsList();
    });
  }

  // Wire Kotak Securities listeners (new login drawer + legacy console)
  setupLoginDrawer();
  setupKotakListeners();

  // Wire new underlying selector
  const underlyingSelect = document.getElementById('underlying-select');
  if (underlyingSelect) {
    underlyingSelect.addEventListener('change', (e) => {
      state.selectedUnderlying = e.target.value;
      const config = kotakNeo.constructor.UNDERLYINGS[state.selectedUnderlying] || {};
      state.lotSize = config.lotSize || 25;
      // Re-load chain for new underlying (use existing spot/iv/dte from state)
      loadLiveOptionChain();
    });
  }

  // Wire primary expiry selector
  const primaryExpirySelect = document.getElementById('primary-expiry-select');
  if (primaryExpirySelect) {
    primaryExpirySelect.addEventListener('change', (e) => {
      const label = e.target.value;
      if (label && state.multiExpiryChains[label]) {
        state.primaryExpiry = state.availableExpiries.find(ex => ex.label === label) || null;
        state.optionChain = state.multiExpiryChains[label];
        state.daysToExpiry = state.primaryExpiry
          ? Math.max(1, Math.round((state.primaryExpiry.date - new Date()) / 86400000))
          : state.daysToExpiry;
        const dteSlider = document.getElementById('days-to-expiry');
        const dteVal = document.getElementById('days-to-expiry-value');
        if (dteSlider) dteSlider.value = state.daysToExpiry;
        if (dteVal) dteVal.textContent = `${state.daysToExpiry} Days`;
        document.getElementById('expiry-badge').textContent = label;
        renderOptionChainTable();
        renderMatrixBoard();
        renderFullWidthPresetsList();
        updateAnalysis();
        if (state.activeTab === 'tab-strategy-explorer') refreshExplorerTab();
      }
    });
  }

  // Wire secondary expiry selector
  const secondaryExpirySelect = document.getElementById('secondary-expiry-select');
  if (secondaryExpirySelect) {
    secondaryExpirySelect.addEventListener('change', (e) => {
      const label = e.target.value;
      state.secondaryExpiry = label ? (state.availableExpiries.find(ex => ex.label === label) || null) : null;
      // Re-generate legs for active calendar strategy with new secondary expiry
      const preset = STRATEGY_TEMPLATES.find(t => t.id === state.activeStrategyId);
      if (preset && preset.isCalendar && state.optionChain) {
        const secondaryChain = state.secondaryExpiry ? state.multiExpiryChains[state.secondaryExpiry.label] : null;
        state.activeLegs = generateStrategyLegs(state.activeStrategyId, state.optionChain, secondaryChain);
        updateAnalysis();
        showCalendarExpirySplit();
      }
    });
  }

  // Wire Fetch Live Chain button
  const btnFetchLive = document.getElementById('btn-fetch-live-chain');
  if (btnFetchLive) {
    btnFetchLive.addEventListener('click', loadLiveOptionChain);
  }
}

/**
 * Handles tab switching transitions
 * @param {string} tabId - ID of target tab
 */
function switchTab(tabId) {
  state.activeTab = tabId;

  // Stop polling interval if switching away from algo console
  if (tabId !== "tab-algo-console" && window.algoConsoleInterval) {
    clearInterval(window.algoConsoleInterval);
    window.algoConsoleInterval = null;
  }

  // Toggle button active state
  document.querySelectorAll('.tab-nav-btn').forEach(btn => {
    if (btn.getAttribute('data-tab') === tabId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // Toggle content active state
  document.querySelectorAll('.tab-content').forEach(content => {
    if (content.id === tabId) {
      content.classList.add('active');
    } else {
      content.classList.remove('active');
    }
  });

  // If entering the Explorer Tab, ensure the view is refreshed
  if (tabId === "tab-strategy-explorer") {
    refreshExplorerTab();
  } else if (tabId === "tab-algo-console") {
    refreshAlgoConsoleTab();
  } else {
    renderMatrixBoard(); // Ensure matrix is current
  }
}

// --- CONTROLLER ACTIONS ---

/**
 * Loads high-fidelity demo option chain and sets default strategy
 */
function loadDemoData() {
  try {
    const config = kotakNeo.constructor.UNDERLYINGS[state.selectedUnderlying] || {};
    const spot = config.demoSpot || 22000;
    const strikeInterval = config.strikeInterval || 50;
    state.lotSize = config.lotSize || 25;
    state.chainLoadMode = "demo";

    state.optionChain = getDemoData(spot, state.globalIv, state.daysToExpiry);
    state.multiExpiryChains = {};

    // Simulate 4 expiry demo chains for demo mode
    const demoExpiries = [
      { label: `${state.daysToExpiry}D Weekly`,  date: new Date(Date.now() + state.daysToExpiry * 86400000), isWeekly: true,  isMonthly: false, timestamp: Date.now() + state.daysToExpiry * 86400000 },
      { label: `${state.daysToExpiry + 7}D Weekly`, date: new Date(Date.now() + (state.daysToExpiry+7) * 86400000), isWeekly: true, isMonthly: false, timestamp: Date.now() + (state.daysToExpiry+7)*86400000 },
      { label: `${state.daysToExpiry + 14}D Weekly`, date: new Date(Date.now() + (state.daysToExpiry+14) * 86400000), isWeekly: true, isMonthly: false, timestamp: Date.now() + (state.daysToExpiry+14)*86400000 },
      { label: `${state.daysToExpiry + 28}D Monthly`, date: new Date(Date.now() + (state.daysToExpiry+28) * 86400000), isWeekly: false, isMonthly: true, timestamp: Date.now() + (state.daysToExpiry+28)*86400000 },
    ];
    demoExpiries.forEach(ex => {
      state.multiExpiryChains[ex.label] = getDemoData(spot, state.globalIv,
        Math.max(1, Math.round((ex.date - new Date()) / 86400000)));
      state.multiExpiryChains[ex.label].expiryDate = ex.label;
      state.multiExpiryChains[ex.label].isWeekly = ex.isWeekly;
      state.multiExpiryChains[ex.label].isMonthly = ex.isMonthly;
    });
    state.availableExpiries = demoExpiries;
    state.primaryExpiry = demoExpiries[0];
    state.secondaryExpiry = demoExpiries[3]; // default secondary = monthly

    // Populate expiry dropdowns
    populateExpiryDropdowns();

    // Set header
    const spotEl = document.getElementById('underlying-spot');
    if (spotEl) spotEl.textContent = `₹${spot.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    const expiryBadge = document.getElementById('expiry-badge');
    if (expiryBadge) expiryBadge.textContent = state.optionChain.expiryDate;

    // Render expiry tabs
    renderExpiryTabs();

    // Load active strategy legs from variants
    const variants = generateStrategyVariants(state.activeStrategyId, state.optionChain, state.globalIv, state.daysToExpiry);
    const initialVariant = variants.find(v => v.id === state.activeVariantId) || variants[0];
    if (initialVariant) {
      state.activeVariantId = initialVariant.id;
      state.activeLegs = JSON.parse(JSON.stringify(initialVariant.legs));
    } else {
      state.activeLegs = generateStrategyLegs(state.activeStrategyId, state.optionChain);
    }

    renderOptionChainTable();
    renderMatrixBoard();
    renderFullWidthPresetsList();
    updateAnalysis();
    if (state.activeTab === "tab-strategy-explorer") refreshExplorerTab();
  } catch (error) {
    console.error("Demo load error: ", error);
    alert("Failed to load demo option data.");
  }
}

/**
 * Processes copy-pasted NSE option chain values
 */
function parsePastedData() {
  const pasteBox = document.getElementById('pasted-data');
  if (!pasteBox) return;
  const rawText = pasteBox.value;

  try {
    const parsed = parseOptionChainData(rawText);
    state.optionChain = parsed;
    
    // Set spot price and headers
    const spotElP = document.getElementById('underlying-spot');
    if (spotElP) spotElP.textContent = `₹${state.optionChain.spotPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    const expiryBadgeP = document.getElementById('expiry-badge');
    if (expiryBadgeP) expiryBadgeP.textContent = state.optionChain.expiryDate || 'Pasted Expiry';
    
    // Reset variant to first V1
    state.activeVariantId = "V1";
    const variants = generateStrategyVariants(state.activeStrategyId, state.optionChain, state.globalIv, state.daysToExpiry);
    const match = variants[0];
    if (match) {
      state.activeLegs = JSON.parse(JSON.stringify(match.legs));
    } else {
      state.activeLegs = generateStrategyLegs(state.activeStrategyId, state.optionChain);
    }

    // Clear paste text area
    pasteBox.value = "";

    // Update UI elements
    renderOptionChainTable();
    renderMatrixBoard();
    renderFullWidthPresetsList();
    updateAnalysis();

    if (state.activeTab === "tab-strategy-explorer") {
      refreshExplorerTab();
    }
    
    alert("Successfully parsed option chain table! Calculated spot: ₹" + state.optionChain.spotPrice);
  } catch (error) {
    alert("Error parsing: " + error.message + "\nPlease verify that you are copying numerical rows.");
  }
}

/**
 * Handles uploading a CSV or text option chain file
 */
function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    const contents = evt.target.result;
    try {
      const parsed = parseOptionChainData(contents);
      state.optionChain = parsed;
      
      // Set spot price and headers
      const spotElU = document.getElementById('underlying-spot');
      if (spotElU) spotElU.textContent = `₹${state.optionChain.spotPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
      const expiryBadgeU = document.getElementById('expiry-badge');
      if (expiryBadgeU) expiryBadgeU.textContent = state.optionChain.expiryDate || 'Uploaded CSV';
      
      // Reset active legs to first variant
      state.activeVariantId = "V1";
      const variants = generateStrategyVariants(state.activeStrategyId, state.optionChain, state.globalIv, state.daysToExpiry);
      const match = variants[0];
      if (match) {
        state.activeLegs = JSON.parse(JSON.stringify(match.legs));
      } else {
        state.activeLegs = generateStrategyLegs(state.activeStrategyId, state.optionChain);
      }

      // Reset file input value
      e.target.value = "";

      // Update UI elements
      renderOptionChainTable();
      renderMatrixBoard();
      renderFullWidthPresetsList();
      updateAnalysis();

      if (state.activeTab === "tab-strategy-explorer") {
        refreshExplorerTab();
      }
      
      alert(`Successfully uploaded option chain file "${file.name}"! Calculated spot: ₹` + state.optionChain.spotPrice);
    } catch (error) {
      alert("Error parsing uploaded file: " + error.message + "\nPlease verify the CSV structure.");
    }
  };
  reader.readAsText(file);
}

/**
 * Refreshes the active Preset details, variants list, and highlights on the Explorer Tab
 */
function refreshExplorerTab() {
  if (!state.optionChain) return;

  // 1. Get preset details
  const preset = STRATEGY_TEMPLATES.find(t => t.id === state.activeStrategyId);
  if (!preset) return;

  // 2. Set headers (with safe element checks)
  const activeNameEl = document.getElementById('explorer-active-name');
  if (activeNameEl) activeNameEl.textContent = preset.name;

  const activeDescEl = document.getElementById('explorer-active-desc');
  if (activeDescEl) activeDescEl.textContent = preset.description;
  
  const sentimentEl = document.getElementById('explorer-active-sentiment');
  if (sentimentEl) {
    sentimentEl.textContent = preset.sentiment;
    sentimentEl.className = `strategy-badge ${preset.sentiment === 'BULLISH' ? 'badge-green' : preset.sentiment === 'BEARISH' ? 'badge-red' : 'badge-violet'}`;
  }

  // 3. Highlight presets list
  highlightExplorerPresetsList();

  // 4. Restore sandbox workspace directly below active card if it is open!
  const sandboxWorkspace = document.getElementById('variant-sandbox-workspace');
  if (sandboxWorkspace && sandboxWorkspace.classList.contains('expanded')) {
    const activeCard = document.querySelector(`.strategy-row-card[data-preset-id="${state.activeStrategyId}"]`);
    if (activeCard) {
      activeCard.after(sandboxWorkspace);
    }
  }

  // 5. Render 4 Variants
  renderVariantsList();
}

/**
 * Recalculates metrics, updates statistics panel, renders custom SVG chart, and rebuilds legs editor
 */
function updateAnalysis() {
  if (!state.optionChain) return;

  // Run core strategy analysis engine
  const analysis = analyzeStrategy(state.activeLegs, state.optionChain.spotPrice, state.globalIv, state.daysToExpiry);

  // 1. Update active strategy label tags in Sandbox Card
  const titleEl = document.getElementById('active-strategy-name');
  const tagEl = document.getElementById('active-strategy-tag');
  
  if (state.activeStrategyId === "CUSTOM") {
    titleEl.textContent = "Custom Strategy Sandbox";
    tagEl.textContent = "CUSTOM SANDBOX";
    tagEl.className = "strategy-badge badge-indigo";
  } else {
    const preset = STRATEGY_TEMPLATES.find(t => t.id === state.activeStrategyId);
    titleEl.textContent = preset ? `${preset.name} Sandbox` : "Active Sandbox";
    
    const sentiment = preset ? preset.sentiment : "NEUTRAL";
    tagEl.textContent = `CONFIGURED ${sentiment}`;
    tagEl.className = `strategy-badge ${sentiment === 'BULLISH' ? 'badge-green' : sentiment === 'BEARISH' ? 'badge-red' : 'badge-violet'}`;
  }

  // Show calendar expiry split header if active strategy is a calendar type
  showCalendarExpirySplit();

  const formatVal = (val, colorElId) => {
    const el = document.getElementById(colorElId);
    if (!el) return;

    if (val === Infinity) {
      el.textContent = "Unlimited";
      el.className = "stat-value text-green";
      return;
    }
    if (val === -Infinity) {
      el.textContent = "-Unlimited";
      el.className = "stat-value text-red";
      return;
    }
    
    const formatted = (val >= 0 ? '+' : '-') + `₹${Math.abs(Math.round(val)).toLocaleString('en-IN')}`;
    el.textContent = formatted;
    
    if (val > 0) el.className = "stat-value text-green";
    else if (val < 0) el.className = "stat-value text-red";
    else el.className = "stat-value";
  };

  formatVal(analysis.maxProfit, 'stat-max-profit');
  formatVal(analysis.maxLoss, 'stat-max-loss');
  
  const rrEl = document.getElementById('stat-risk-reward');
  if (rrEl) rrEl.textContent = analysis.riskRewardStr;
  
  // Probability of Profit Color coding
  const popEl = document.getElementById('stat-pop');
  if (popEl) {
    popEl.textContent = `${analysis.pop.toFixed(1)}%`;
    if (analysis.pop > 60) popEl.className = "stat-value text-green";
    else if (analysis.pop < 40) popEl.className = "stat-value text-red";
    else popEl.className = "stat-value text-indigo";
  }

  const capEl = document.getElementById('stat-capital');
  if (capEl) capEl.textContent = `₹${analysis.capital.toLocaleString('en-IN')}`;

  // 3. Render exact Breakevens list
  const bkEl = document.getElementById('breakeven-values');
  if (bkEl) {
    if (analysis.breakevens.length === 0) {
      bkEl.textContent = "None (No Spot intersection found)";
    } else {
      bkEl.textContent = analysis.breakevens.map(b => `₹${b.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`).join("  |  ");
    }
  }

  // 4. Update Greeks summary panel
  if (analysis.greeks) {
    const deltaVal = analysis.greeks.delta;
    const deltaEl = document.getElementById('greek-delta');
    if (deltaEl) {
      deltaEl.textContent = (deltaVal >= 0 ? '+' : '') + deltaVal.toFixed(2);
      deltaEl.className = deltaVal > 0.05 ? 'greek-value text-green' : deltaVal < -0.05 ? 'greek-value text-red' : 'greek-value';
    }

    const thetaVal = analysis.greeks.theta;
    const thetaEl = document.getElementById('greek-theta');
    if (thetaEl) {
      thetaEl.textContent = (thetaVal >= 0 ? '+' : '-') + `₹${Math.abs(Math.round(thetaVal)).toLocaleString('en-IN')} / day`;
      thetaEl.className = thetaVal > 0 ? 'greek-value text-green' : thetaVal < 0 ? 'greek-value text-red' : 'greek-value';
    }

    const vegaVal = analysis.greeks.vega;
    const vegaEl = document.getElementById('greek-vega');
    if (vegaEl) {
      vegaEl.textContent = (vegaVal >= 0 ? '+' : '-') + `₹${Math.abs(Math.round(vegaVal)).toLocaleString('en-IN')} / 1% IV`;
      vegaEl.className = vegaVal > 0 ? 'greek-value text-green' : vegaVal < 0 ? 'greek-value text-red' : 'greek-value';
    }

    const gammaVal = analysis.greeks.gamma;
    const gammaEl = document.getElementById('greek-gamma');
    if (gammaEl) {
      gammaEl.textContent = gammaVal.toFixed(4);
    }
  }

  // 5. Render Payoff Plot Chart
  renderPayoffChart(analysis.chartData, state.optionChain.spotPrice, analysis.breakevens);

  // 6. Render Active Legs List Editor
  renderLegsEditor();
}

// --- DOM RENDERERS ---

/**
 * Populates active option chain strikes and premium table
 */
function renderOptionChainTable() {
  const tbody = document.getElementById('chain-table-body');
  if (!tbody || !state.optionChain) return;

  tbody.innerHTML = '';

  const spot = state.optionChain.spotPrice;
  const rows = state.optionChain.data;

  // Let's locate the closest strike to spot for ATM highlight
  let minDiff = Infinity;
  let atmStrike = null;
  for (const row of rows) {
    const diff = Math.abs(row.strike - spot);
    if (diff < minDiff) {
      minDiff = diff;
      atmStrike = row.strike;
    }
  }

  rows.forEach(row => {
    const tr = document.createElement('tr');
    if (row.strike === atmStrike) {
      tr.className = 'atm-row';
    }

    tr.innerHTML = `
      <td>${row.callLtp.toFixed(2)}</td>
      <td>₹${row.strike.toLocaleString('en-IN')}</td>
      <td>${row.putLtp.toFixed(2)}</td>
    `;
    tbody.appendChild(tr);
  });
}

/**
 * Renders the presets as full-width row cards on Tab 2
 */
function renderFullWidthPresetsList() {
  const container = document.getElementById('explorer-presets-fullwidth-list');
  if (!container || !state.optionChain) return;

  const sandboxWorkspace = document.getElementById('variant-sandbox-workspace');
  if (sandboxWorkspace) {
    // Safely move sandbox back to explorer-workspace-layout so it is not destroyed!
    const explorerLayout = document.querySelector('.explorer-workspace-layout');
    if (explorerLayout && sandboxWorkspace.parentNode !== explorerLayout) {
      explorerLayout.appendChild(sandboxWorkspace);
    }
  }

  container.innerHTML = '';

  const filterHedgedEl = document.getElementById('filter-hedged');
  const filterSentimentEl = document.getElementById('filter-sentiment');
  
  const isHedgedOnly = filterHedgedEl ? filterHedgedEl.checked : true;
  const sentimentFilter = filterSentimentEl ? filterSentimentEl.value : 'ALL';

  STRATEGY_TEMPLATES.forEach(tmpl => {
    // Apply filters
    if (isHedgedOnly && !tmpl.isHedged) return;
    if (sentimentFilter !== 'ALL' && tmpl.sentiment !== sentimentFilter) return;

    // Generate default legs for calculations
    // Generate default legs for calculations
    const tempLegs = generateStrategyLegs(tmpl.id, state.optionChain);
    const analysis = analyzeStrategy(tempLegs, state.optionChain.spotPrice, state.globalIv, state.daysToExpiry);

    const card = document.createElement('div');
    card.className = 'strategy-row-card';
    if (tmpl.id === state.activeStrategyId) {
      card.classList.add('active-row');
    }
    card.setAttribute('data-preset-id', tmpl.id);

    const sentimentClass = tmpl.sentiment === 'BULLISH' ? 'badge-green' : tmpl.sentiment === 'BEARISH' ? 'badge-red' : 'badge-violet';
    const popColorClass = analysis.pop > 60 ? 'text-green' : analysis.pop < 40 ? 'text-red' : 'text-violet';
    const maxProfitStr = analysis.maxProfit === Infinity ? 'Unlimited' : `₹${Math.round(analysis.maxProfit).toLocaleString('en-IN')}`;

    card.innerHTML = `
      <div class="row-info">
        <h4>${tmpl.name}</h4>
        <span class="helper-text" style="font-size: 0.7rem; line-height: 1.2; white-space: normal;">${tmpl.description}</span>
      </div>
      <div class="row-sentiment">
        <span class="strategy-badge ${sentimentClass}">${tmpl.sentiment}</span>
      </div>
      <div class="row-metrics">
        <div class="row-metric-box">
          <span class="metric-lbl">Win Prob (PoP)</span>
          <span class="metric-val ${popColorClass}">${analysis.pop.toFixed(1)}%</span>
        </div>
        <div class="row-metric-box">
          <span class="metric-lbl">Max Profit</span>
          <span class="metric-val text-green">${maxProfitStr}</span>
        </div>
        <div class="row-metric-box">
          <span class="metric-lbl">Risk/Reward</span>
          <span class="metric-val">${analysis.riskRewardStr}</span>
        </div>
      </div>
      <div class="row-chart-box">
        <svg class="mini-chart-svg" id="row-mini-svg-${tmpl.id}" style="width: 145px; height: 60px;"></svg>
      </div>
      <div class="row-action">
        <button class="btn btn-secondary btn-sm" style="font-size: 0.7rem; padding: 0.25rem 0.5rem;">Explore &rarr;</button>
      </div>
    `;

    // Click handler to reveal collapsible workspace and drill down
    card.addEventListener('click', () => {
      const isActive = card.classList.contains('active-row');
      const sandboxWorkspace = document.getElementById('variant-sandbox-workspace');

      if (isActive && sandboxWorkspace && sandboxWorkspace.classList.contains('expanded')) {
        // Collapse it!
        card.classList.remove('active-row');
        sandboxWorkspace.classList.remove('expanded');
      } else {
        // Toggle active-row highlights
        document.querySelectorAll('.strategy-row-card').forEach(c => c.classList.remove('active-row'));
        card.classList.add('active-row');

        state.activeStrategyId = tmpl.id;
        
        // Auto-load first variant (V1) — for calendar strategies, use secondary expiry chain
        state.activeVariantId = "V1";
        const secondaryChain = (tmpl.isCalendar && state.secondaryExpiry)
          ? state.multiExpiryChains[state.secondaryExpiry.label]
          : null;
        const variants = generateStrategyVariants(tmpl.id, state.optionChain, state.globalIv, state.daysToExpiry);
        const match = variants[0];
        if (match) {
          state.activeLegs = JSON.parse(JSON.stringify(match.legs));
        } else {
          state.activeLegs = generateStrategyLegs(tmpl.id, state.optionChain, secondaryChain);
        }

        // Show/hide calendar split header
        showCalendarExpirySplit();

        // Show sandbox workspace directly under card!
        if (sandboxWorkspace) {
          card.after(sandboxWorkspace);
          // Wait a frame for DOM rendering, then trigger CSS grid transition
          requestAnimationFrame(() => {
            sandboxWorkspace.classList.add('expanded');
          });
        }

        // Update layout & scroll
        refreshExplorerTab();
        updateAnalysis();


        // Smooth scroll focus
        if (sandboxWorkspace) {
          sandboxWorkspace.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    });

    container.appendChild(card);

    // Render mini payoff vector line inside the row's compact SVG container
    renderMiniPayoffSVG(`row-mini-svg-${tmpl.id}`, analysis.chartData, state.optionChain.spotPrice, analysis.breakevens);
  });
}

function highlightExplorerPresetsList() {
  document.querySelectorAll('.strategy-row-card').forEach(card => {
    const id = card.getAttribute('data-preset-id');
    if (id === state.activeStrategyId) {
      card.classList.add('active-row');
    } else {
      card.classList.remove('active-row');
    }
  });

  // Highlight coordinate node on the 2x2 matrix as well!
  document.querySelectorAll('.matrix-node').forEach(node => {
    const id = node.getAttribute('data-preset-id');
    if (id === state.activeStrategyId) {
      node.classList.add('active-node');
    } else {
      node.classList.remove('active-node');
    }
  });
}

/**
 * Builds the 4 Sorted Strategy Variants horizontal cards (Explorer Workspace)
 */
function renderVariantsList() {
  const container = document.getElementById('variants-list-container');
  if (!container || !state.optionChain) return;

  container.innerHTML = '';

  // Generate variants sorted by max profit
  const variants = generateStrategyVariants(state.activeStrategyId, state.optionChain, state.globalIv, state.daysToExpiry);

  variants.forEach(v => {
    const card = document.createElement('div');
    card.className = 'variant-card';
    if (v.id === state.activeVariantId) {
      card.classList.add('active-variant');
    }

    // 1. Text Summary Column
    const metaCol = document.createElement('div');
    metaCol.className = 'variant-meta';
    
    // Format descriptive legs list
    const legsSummaryText = v.legs.map(l => {
      const direction = l.action === 'BUY' ? '+' : '-';
      return `${direction}${l.qty} lot ${l.strike} ${l.type}`;
    }).join('\n');

    metaCol.innerHTML = `
      <span class="variant-title-text">${v.variantName}</span>
      <span class="variant-legs-text">${legsSummaryText}</span>
    `;
    card.appendChild(metaCol);

    // 2. Stats Summary Column
    const statsCol = document.createElement('div');
    statsCol.className = 'variant-stats-row';

    const formatStat = (lbl, valStr, colorClass = '') => {
      return `
        <div class="variant-stat-box">
          <span class="variant-stat-lbl">${lbl}</span>
          <span class="variant-stat-val ${colorClass}">${valStr}</span>
        </div>
      `;
    };

    const profitValStr = v.analysis.maxProfit === Infinity ? 'Unlimited' : `₹${Math.round(v.analysis.maxProfit).toLocaleString('en-IN')}`;
    const lossValStr = v.analysis.maxLoss === -Infinity ? '-Unlimited' : `-₹${Math.abs(Math.round(v.analysis.maxLoss)).toLocaleString('en-IN')}`;
    const popColor = v.analysis.pop > 60 ? 'text-green' : v.analysis.pop < 40 ? 'text-red' : 'text-violet';

    statsCol.innerHTML = `
      ${formatStat("Max Profit", profitValStr, 'text-green')}
      ${formatStat("Max Loss", lossValStr, 'text-red')}
      ${formatStat("Win Prob (PoP)", `${v.analysis.pop.toFixed(1)}%`, popColor)}
      ${formatStat("Risk/Reward", v.analysis.riskRewardStr)}
      ${formatStat("Est. Capital", `₹${Math.round(v.analysis.capital / 1000)}k`)}
    `;
    card.appendChild(statsCol);

    // 3. Mini Payoff SVG chart
    const chartCol = document.createElement('div');
    chartCol.className = 'variant-mini-chart';
    chartCol.innerHTML = `<svg class="mini-chart-svg" id="mini-svg-${v.id}"></svg>`;
    card.appendChild(chartCol);

    // 4. Sandbox button CTA
    const actionCol = document.createElement('div');
    actionCol.innerHTML = `<button class="btn btn-secondary btn-sm">Sandbox ⚙️</button>`;
    card.appendChild(actionCol);

    // --- CARD CLICK HANDLER ---
    card.addEventListener('click', () => {
      state.activeVariantId = v.id;
      state.activeLegs = JSON.parse(JSON.stringify(v.legs)); // Load variant legs into sandbox
      
      // Update visual selection
      document.querySelectorAll('.variant-card').forEach(c => c.classList.remove('active-variant'));
      card.classList.add('active-variant');

      // Populate Legs configurator editor and large chart
      updateAnalysis();
    });

    container.appendChild(card);

    // Render mini payoff vector line inside the card's SVG viewport
    renderMiniPayoffSVG(`mini-svg-${v.id}`, v.analysis.chartData, state.optionChain.spotPrice, v.analysis.breakevens);
  });
}

/**
 * Draws a lightweight, gorgeous vector payoff line inside the variant's compact SVG container
 */
function renderMiniPayoffSVG(svgElementId, chartData, spotPrice, breakevens) {
  const svg = document.getElementById(svgElementId);
  if (!svg || !chartData || chartData.length === 0) return;

  svg.innerHTML = '';
  
  const w = 145;
  const h = 60;

  // Calculate coordinates min/max
  const spots = chartData.map(d => d.spot);
  const minX = Math.min(...spots);
  const maxX = Math.max(...spots);

  const pnls = chartData.map(d => d.pnl);
  const finitePnls = pnls.filter(y => isFinite(y));
  let minY = Math.min(...finitePnls);
  let maxY = Math.max(...finitePnls);

  if (minY === maxY) {
    minY -= 100;
    maxY += 100;
  }

  // Symmetric boundary scale
  const absY = Math.max(Math.abs(minY), Math.abs(maxY));
  const yMinBound = minY - (absY * 0.1);
  const yMaxBound = maxY + (absY * 0.1);

  const getX = (spotVal) => ((spotVal - minX) / (maxX - minX)) * w;
  const getY = (pnlVal) => h - (((pnlVal - yMinBound) / (yMaxBound - yMinBound)) * h);

  const zeroY = getY(0);

  // 1. Draw Zero-Axis line
  const axis = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  axis.setAttribute('x1', '0');
  axis.setAttribute('y1', zeroY.toString());
  axis.setAttribute('x2', w.toString());
  axis.setAttribute('y2', zeroY.toString());
  axis.setAttribute('class', 'mini-zero-axis');
  svg.appendChild(axis);

  // 2. Draw Mini Payoff Line
  let dPath = '';
  for (let i = 0; i < chartData.length; i++) {
    const x = getX(chartData[i].spot);
    const y = getY(chartData[i].pnl);
    if (i === 0) dPath = `M ${x} ${y}`;
    else dPath += ` L ${x} ${y}`;
  }

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', dPath);
  path.setAttribute('class', 'mini-payoff-line');
  svg.appendChild(path);

  // 3. Draw Spot marker dot
  const xSpot = getX(spotPrice);
  if (xSpot >= 0 && xSpot <= w) {
    // Interpolate spot P&L
    let spotPnl = 0;
    for (let i = 0; i < chartData.length - 1; i++) {
      if (spotPrice >= chartData[i].spot && spotPrice <= chartData[i+1].spot) {
        const frac = (spotPrice - chartData[i].spot) / (chartData[i+1].spot - chartData[i].spot);
        spotPnl = chartData[i].pnl + frac * (chartData[i+1].pnl - chartData[i].pnl);
        break;
      }
    }
    const ySpot = getY(spotPnl);

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', xSpot.toString());
    circle.setAttribute('cy', ySpot.toString());
    circle.setAttribute('r', '3');
    circle.setAttribute('class', 'mini-spot-dot');
    svg.appendChild(circle);
  }
}

/**
 * Builds the dynamic Option Legs Editor inside Sandbox Workspace
 */
function renderLegsEditor() {
  const container = document.getElementById('legs-container');
  if (!container) return;

  container.innerHTML = '';

  state.activeLegs.forEach((leg, idx) => {
    const card = document.createElement('div');
    card.className = 'leg-card';

    // 1. Buy/Sell toggle pills
    const buyActive = leg.action === 'BUY' ? 'active-buy' : '';
    const sellActive = leg.action === 'SELL' ? 'active-sell' : '';
    const actionGroup = `
      <div class="leg-action-group">
        <button class="leg-action-btn ${buyActive}" data-action="BUY">BUY</button>
        <button class="leg-action-btn ${sellActive}" data-action="SELL">SELL</button>
      </div>
    `;

    // 2. Leg Type CE/PE select
    const typeGroup = `
      <select class="leg-type-select">
        <option value="CE" ${leg.type === 'CE' ? 'selected' : ''}>CALL</option>
        <option value="PE" ${leg.type === 'PE' ? 'selected' : ''}>PUT</option>
      </select>
    `;

    // 3. Strike Price select
    let strikeOptions = '';
    if (state.optionChain && state.optionChain.data) {
      state.optionChain.data.forEach(row => {
        strikeOptions += `<option value="${row.strike}" ${row.strike === leg.strike ? 'selected' : ''}>${row.strike}</option>`;
      });
    } else {
      strikeOptions = `<option value="${leg.strike}" selected>${leg.strike}</option>`;
    }
    
    const strikeGroup = `
      <div class="leg-strike-group">
        <span class="leg-input-label">STRIKE</span>
        <select class="leg-strike-input">
          ${strikeOptions}
        </select>
      </div>
    `;

    // 4. Premium numerical input
    const premiumGroup = `
      <div class="leg-premium-group">
        <span class="leg-input-label">PREMIUM (₹)</span>
        <input type="number" class="leg-premium-input" value="${leg.premium.toFixed(1)}" step="0.5" min="0.1">
      </div>
    `;

    // 5. Quantity/Lots modifier
    const qtyGroup = `
      <div class="leg-qty-group">
        <span class="leg-input-label">LOTS</span>
        <input type="number" class="leg-qty-input" value="${leg.qty}" min="1" max="100" step="1">
      </div>
    `;

    // Show expiry badge for calendar strategy legs
    const expiryBadgeHtml = leg.legExpiry
      ? `<span class="leg-expiry-badge ${leg.legExpiry === 'WEEKLY' ? 'weekly' : 'monthly'}">${leg.legExpiry === 'WEEKLY' ? '📅 NEAR' : '🗓️ FAR'} ${leg.expiryLabel || ''}</span>`
      : '';

    card.innerHTML = `
      ${expiryBadgeHtml ? `<div style="margin-bottom:0.35rem;">${expiryBadgeHtml}</div>` : ''}
      ${actionGroup}
      ${typeGroup}
      ${strikeGroup}
      ${premiumGroup}
      ${qtyGroup}
      <button class="leg-remove-btn" title="Delete Leg">🗑️</button>
    `;

    // --- LEG INTERACTION EVENT LISTENERS ---
    
    // Action Toggle Listener
    card.querySelectorAll('.leg-action-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const action = e.target.getAttribute('data-action');
        state.activeLegs[idx].action = action;
        state.activeStrategyId = "CUSTOM";
        highlightActivePresetButton();
        updateAnalysis();
      });
    });

    // Option Type Select Listener
    const typeSelect = card.querySelector('.leg-type-select');
    typeSelect.addEventListener('change', (e) => {
      state.activeLegs[idx].type = e.target.value;
      
      // Auto-update premium from Option Chain
      syncPremiumFromChain(idx);
      
      state.activeStrategyId = "CUSTOM";
      highlightActivePresetButton();
      updateAnalysis();
    });

    // Strike Select Listener
    const strikeSelect = card.querySelector('.leg-strike-input');
    strikeSelect.addEventListener('change', (e) => {
      state.activeLegs[idx].strike = parseFloat(e.target.value);
      
      // Auto-update premium from Option Chain
      syncPremiumFromChain(idx);

      state.activeStrategyId = "CUSTOM";
      highlightActivePresetButton();
      updateAnalysis();
    });

    // Premium Input Listener
    const premiumInput = card.querySelector('.leg-premium-input');
    premiumInput.addEventListener('change', (e) => {
      state.activeLegs[idx].premium = Math.max(0.1, parseFloat(e.target.value) || 0.1);
      state.activeStrategyId = "CUSTOM";
      highlightActivePresetButton();
      updateAnalysis();
    });

    // Qty/Lot Input Listener
    const qtyInput = card.querySelector('.leg-qty-input');
    qtyInput.addEventListener('change', (e) => {
      state.activeLegs[idx].qty = Math.max(1, parseInt(e.target.value, 10) || 1);
      state.activeStrategyId = "CUSTOM";
      highlightActivePresetButton();
      updateAnalysis();
    });

    // Delete Leg Listener
    const removeBtn = card.querySelector('.leg-remove-btn');
    removeBtn.addEventListener('click', () => {
      state.activeLegs.splice(idx, 1);
      state.activeStrategyId = "CUSTOM";
      highlightActivePresetButton();
      updateAnalysis();
    });

    container.appendChild(card);
  });
}

/**
 * Synchronizes leg premium with values from Option Chain when strike or type changes
 */
function syncPremiumFromChain(legIdx) {
  const leg = state.activeLegs[legIdx];
  if (!state.optionChain) return;

  const matchRow = state.optionChain.data.find(r => r.strike === leg.strike);
  if (matchRow) {
    leg.premium = leg.type === 'CE' ? matchRow.callLtp : matchRow.putLtp;
  }
}

/**
 * Appends a new customized ATM BUY Call leg to the workspace
 */
function addCustomLeg() {
  if (!state.optionChain) return;

  const spot = state.optionChain.spotPrice;
  // Find ATM strike in option chain
  let atmStrike = state.optionChain.data[Math.floor(state.optionChain.data.length / 2)].strike;
  let atmPremium = 100;

  const match = state.optionChain.data.find(r => Math.abs(r.strike - spot) < 25);
  if (match) {
    atmStrike = match.strike;
    atmPremium = match.callLtp;
  }

  const newLeg = {
    strike: atmStrike,
    type: "CE",
    action: "BUY",
    premium: atmPremium,
    qty: 1
  };

  state.activeLegs.push(newLeg);
  state.activeStrategyId = "CUSTOM";
  
  highlightActivePresetButton();
  updateAnalysis();
}

/**
 * Renders presets in Tab 1 (just in case needed, or maps matrix clicks)
 */
function renderStrategyPresetsList() {
  // Not used in main explorer sidebar, but kept as a helper for cross-matrix mappings
}

function highlightActivePresetButton() {
  // Helper for cross-tab mapping triggers
}

// --- 2x2 STRATEGY MATRIX BOARD ---

/**
 * Dynamically computes risk profiles for all preset strategies
 * and maps their node locations on the 2x2 grid coordinate wrapper
 */
function renderMatrixBoard() {
  if (!state.optionChain) return;

  const tlContainer = document.getElementById('quad-nodes-TL');
  const trContainer = document.getElementById('quad-nodes-TR');
  const blContainer = document.getElementById('quad-nodes-BL');
  const brContainer = document.getElementById('quad-nodes-BR');

  // Clear existing nodes
  if (tlContainer) tlContainer.innerHTML = '';
  if (trContainer) trContainer.innerHTML = '';
  if (blContainer) blContainer.innerHTML = '';
  if (brContainer) brContainer.innerHTML = '';

  const filterHedgedEl = document.getElementById('filter-hedged');
  const filterSentimentEl = document.getElementById('filter-sentiment');
  
  const isHedgedOnly = filterHedgedEl ? filterHedgedEl.checked : true;
  const sentimentFilter = filterSentimentEl ? filterSentimentEl.value : 'ALL';

  // Evaluate each blueprint virtually
  STRATEGY_TEMPLATES.forEach(tmpl => {
    // Apply filters
    if (isHedgedOnly && !tmpl.isHedged) return;
    if (sentimentFilter !== 'ALL' && tmpl.sentiment !== sentimentFilter) return;

    // Virtually analyze strategy legs
    const tempLegs = generateStrategyLegs(tmpl.id, state.optionChain);
    const analysis = analyzeStrategy(tempLegs, state.optionChain.spotPrice, state.globalIv, state.daysToExpiry);

    // Coordinate mapping (PoP: 20% to 80%)
    let relativeY = 50;
    const pop = analysis.pop;
    if (pop >= 50) {
      relativeY = 100 - (((pop - 50) / 40) * 80 + 10);
    } else {
      relativeY = ((50 - pop) / 40) * 80 + 10;
    }
    relativeY = Math.max(10, Math.min(90, relativeY));

    // Coordinate mapping (R:R: 0 to 3)
    let relativeX = 50;
    const rr = analysis.riskRewardRatio;
    
    if (tmpl.isHedged) {
      if (rr >= 1) {
        relativeX = 100 - (((rr - 1) / 3) * 35 + 55); // X: 10% - 45%
      } else {
        relativeX = (((1 - rr) / 1) * 35 + 55); // X: 55% - 90%
      }
    } else {
      relativeX = 85 + Math.random() * 8; // Offset unhedged to extreme right
    }
    relativeX = Math.max(10, Math.min(90, relativeX));

    // Target quadrant selection
    let targetContainer = brContainer;
    let quadrantCode = "BR";
    
    if (pop >= 50 && rr >= 1) {
      targetContainer = tlContainer;
      quadrantCode = "TL";
    } else if (pop >= 50 && rr < 1) {
      targetContainer = trContainer;
      quadrantCode = "TR";
    } else if (pop < 50 && rr >= 1) {
      targetContainer = blContainer;
      quadrantCode = "BL";
    }

    if (!targetContainer) return;

    // Build Node
    const node = document.createElement('div');
    node.className = `matrix-node ${tmpl.isHedged ? 'node-hedged' : 'node-unhedged'}`;
    node.setAttribute('data-preset-id', tmpl.id); // Tag node for dynamic highlights
    if (state.activeStrategyId === tmpl.id) {
      node.classList.add('active-node');
    }

    let localX = 50;
    let localY = 50;

    if (quadrantCode === "TL") {
      localX = (relativeX / 50) * 100;
      localY = (relativeY / 50) * 100;
    } else if (quadrantCode === "TR") {
      localX = ((relativeX - 50) / 50) * 100;
      localY = (relativeY / 50) * 100;
    } else if (quadrantCode === "BL") {
      localX = (relativeX / 50) * 100;
      localY = ((relativeY - 50) / 50) * 100;
    } else if (quadrantCode === "BR") {
      localX = ((relativeX - 50) / 50) * 100;
      localY = ((relativeY - 50) / 50) * 100;
    }

    node.style.left = `${localX}%`;
    node.style.top = `${localY}%`;
    node.textContent = tmpl.name.split(" ")[0];
    node.title = `${tmpl.name} (PoP: ${pop.toFixed(1)}%, R:R: ${analysis.riskRewardStr})`;

    // Clicking Matrix Node: fullscreen = multi-select toggle; compact = open sandbox
    node.addEventListener('click', (e) => {
      e.stopPropagation();

      const section = document.getElementById('matrix-dashboard-section');
      const isFullscreen = section && section.classList.contains('matrix-fullscreen');

      if (isFullscreen) {
        // --- FULLSCREEN: toggle selection ---
        if (state.selectedStrategyIds.has(tmpl.id)) {
          state.selectedStrategyIds.delete(tmpl.id);
          node.classList.remove('selected-node');
        } else {
          state.selectedStrategyIds.add(tmpl.id);
          node.classList.add('selected-node');
        }
        updateMatrixSelectionBar();
      } else {
        // --- COMPACT: open sandbox as before ---
        const targetCard = document.querySelector(`.strategy-row-card[data-preset-id="${tmpl.id}"]`);
        if (targetCard) {
          if (targetCard.classList.contains('active-row')) {
            const sandboxWorkspace = document.getElementById('variant-sandbox-workspace');
            if (sandboxWorkspace && sandboxWorkspace.classList.contains('expanded')) {
              sandboxWorkspace.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              return;
            }
          }
          targetCard.click();
        }
      }
    });

    targetContainer.appendChild(node);
  });
}

// ============================================================
//  MATRIX FULLSCREEN + MULTI-SELECT CONTROLLER
// ============================================================

/**
 * Wires up expand/collapse buttons, Escape key, and selection action bar CTAs.
 * Called once on DOMContentLoaded.
 */
function initMatrixControls() {
  const section       = document.getElementById('matrix-dashboard-section');
  const btnExpand     = document.getElementById('btn-expand-matrix');
  const btnCollapse   = document.getElementById('btn-collapse-matrix');
  const btnClearSel   = document.getElementById('btn-clear-selection');
  const btnViewSel    = document.getElementById('btn-view-selected');
  const btnClearFilt  = document.getElementById('btn-clear-matrix-filter');

  if (!section) return;

  // ── Expand ──────────────────────────────────────────────
  if (btnExpand) {
    btnExpand.addEventListener('click', () => {
      section.classList.add('matrix-fullscreen');
      document.body.style.overflow = 'hidden';
      // Re-apply selected-node class on any already-selected nodes
      updateMatrixSelectionBar();
    });
  }

  // ── Collapse (✕ button) ──────────────────────────────────
  const collapseMatrix = () => {
    section.classList.remove('matrix-fullscreen', 'has-selection');
    document.body.style.overflow = '';
  };

  if (btnCollapse) {
    btnCollapse.addEventListener('click', collapseMatrix);
  }

  // ── Escape key ───────────────────────────────────────────
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && section.classList.contains('matrix-fullscreen')) {
      collapseMatrix();
    }
  });

  // ── Clear selection ──────────────────────────────────────
  if (btnClearSel) {
    btnClearSel.addEventListener('click', () => {
      state.selectedStrategyIds.clear();
      // Remove selected-node class from all nodes
      document.querySelectorAll('.matrix-node').forEach(n => n.classList.remove('selected-node'));
      section.classList.remove('has-selection');
      updateMatrixSelectionBar();
    });
  }

  // ── View selected strategies → filter presets list ───────
  if (btnViewSel) {
    btnViewSel.addEventListener('click', () => {
      if (state.selectedStrategyIds.size === 0) return;
      collapseMatrix();
      filterPresetsBySelection();
    });
  }

  // ── Clear matrix filter chip ─────────────────────────────
  if (btnClearFilt) {
    btnClearFilt.addEventListener('click', clearMatrixFilter);
  }
}

/**
 * Updates the selection action bar text and visibility
 * based on the current state.selectedStrategyIds set.
 */
function updateMatrixSelectionBar() {
  const bar     = document.getElementById('matrix-selection-bar');
  const count   = document.getElementById('matrix-selection-count');
  const section = document.getElementById('matrix-dashboard-section');

  if (!bar || !count) return;

  const n = state.selectedStrategyIds.size;

  if (n > 0) {
    count.textContent = `${n} ${n === 1 ? 'strategy' : 'strategies'} selected`;
    bar.classList.add('visible');
    if (section) section.classList.add('has-selection');
  } else {
    bar.classList.remove('visible');
    if (section) section.classList.remove('has-selection');
  }
}

/**
 * Filters the strategy presets list to show only selected strategies,
 * shows the filter chip in the presets header, and scrolls to the list.
 */
function filterPresetsBySelection() {
  const chip = document.getElementById('btn-clear-matrix-filter');

  document.querySelectorAll('.strategy-row-card').forEach(card => {
    const id = card.getAttribute('data-preset-id');
    if (state.selectedStrategyIds.has(id)) {
      card.classList.remove('matrix-filtered-out');
    } else {
      card.classList.add('matrix-filtered-out');
    }
  });

  // Show filter chip
  if (chip) chip.style.display = 'flex';

  // Scroll presets section into view
  const presetsSection = document.getElementById('strategy-presets-section');
  if (presetsSection) {
    // Small delay so the fullscreen close animation completes first
    setTimeout(() => {
      presetsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 320);
  }
}

/**
 * Clears the matrix selection filter and restores all preset rows.
 */
function clearMatrixFilter() {
  state.selectedStrategyIds.clear();

  document.querySelectorAll('.strategy-row-card').forEach(card => {
    card.classList.remove('matrix-filtered-out');
  });

  // Remove selected-node ring from all matrix nodes
  document.querySelectorAll('.matrix-node').forEach(n => n.classList.remove('selected-node'));

  // Hide filter chip
  const chip = document.getElementById('btn-clear-matrix-filter');
  if (chip) chip.style.display = 'none';

  // Reset selection bar
  updateMatrixSelectionBar();
}

// ==========================================
// KOTAK NEO ALGORITHMIC TRADING INTEGRATION
// ==========================================

window.algoConsoleInterval = null;

/**
 * Handles Tab 3 Algo Console display logic
 */
function refreshAlgoConsoleTab() {
  renderPositionsTable();
  updateConnectionBadge();
  
  // Clear any existing polling loop
  if (window.algoConsoleInterval) {
    clearInterval(window.algoConsoleInterval);
  }
  
  // Asynchronously poll LTP quotes and positions every 5s
  window.algoConsoleInterval = setInterval(() => {
    pollLTPQuotesAndPositions();
  }, 5000);
}

/**
 * Background polling loop: pulls daily positions and updates active LTP valuations
 */
async function pollLTPQuotesAndPositions() {
  const res = await kotakNeo.fetchPositions();
  if (res.status === "success" && Array.isArray(res.data)) {
    const positions = res.data;
    
    // Gather all unique open symbol names
    const symbols = [...new Set(positions.map(p => p.trdSym))];
    
    // Fetch bulk quote LTPs
    const quotes = await kotakNeo.fetchLTPQuotes(symbols);
    
    // Refresh table and summary bar
    renderPositionsTable(positions, quotes);
  }
}

/**
 * Renders the live Positions portfolio book
 */
async function renderPositionsTable(positions = null, quotes = {}) {
  const tableBody = document.getElementById("positions-table-body");
  const countEl = document.getElementById("total-positions-count");
  const totalPnlEl = document.getElementById("total-pnl-value");
  
  if (!tableBody) return;

  if (!positions) {
    const res = await kotakNeo.fetchPositions();
    if (res.status === "success") {
      positions = res.data;
    }
  }

  if (!positions || positions.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="8" class="empty-state">No Active Positions. Try placing orders from Tab 2 Strategy Sandbox.</td>
      </tr>
    `;
    if (countEl) countEl.textContent = "0";
    if (totalPnlEl) {
      totalPnlEl.textContent = "₹0.00";
      totalPnlEl.className = "summary-value";
    }
    return;
  }

  let totalPnl = 0.0;
  tableBody.innerHTML = "";

  positions.forEach(pos => {
    const netQty = parseInt(pos.qty, 10) || 0;
    const buyAmt = parseFloat(pos.buyAmt) || 0;
    const sellAmt = parseFloat(pos.sellAmt) || 0;
    
    // Calculate average price
    let avgPrice = 0.0;
    if (netQty > 0) { // buying (long)
      const flBuyQty = parseFloat(pos.flBuyQty) || 1;
      avgPrice = buyAmt / flBuyQty;
    } else if (netQty < 0) { // selling (short)
      const flSellQty = parseFloat(pos.flSellQty) || 1;
      avgPrice = sellAmt / flSellQty;
    }

    // Get live Last Traded Price (LTP)
    const ltp = quotes[pos.trdSym] || avgPrice;
    
    // Net Position Value = Qty * LTP
    const currentValue = netQty * ltp;
    
    // Realtime P&L formula: (sellAmt - buyAmt) + (netQty * LTP)
    const pnl = (sellAmt - buyAmt) + currentValue;
    totalPnl += pnl;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="badge ${pos.prod === 'MIS' ? 'badge-indigo' : 'badge-cyan'}">${pos.prod}</span></td>
      <td><strong>${pos.trdSym}</strong></td>
      <td style="color: ${netQty >= 0 ? '#10b981' : '#ef4444'}; font-weight:600;">${netQty > 0 ? '+' : ''}${netQty}</td>
      <td>₹${avgPrice.toFixed(2)}</td>
      <td class="live-ltp-cell">₹${ltp.toFixed(2)}</td>
      <td>₹${Math.abs(currentValue).toFixed(2)}</td>
      <td class="${pnl >= 0 ? 'pnl-profit' : 'pnl-loss'}">${pnl >= 0 ? '+' : ''}₹${pnl.toFixed(2)}</td>
      <td>
        <button class="btn-squareoff" data-symbol="${pos.trdSym}" data-prod="${pos.prod}">⚡ Square Off</button>
      </td>
    `;
    
    // Attach square-off action
    const btnSq = tr.querySelector(".btn-squareoff");
    btnSq.addEventListener("click", async () => {
      btnSq.disabled = true;
      btnSq.textContent = "Closing...";
      const exitRes = await kotakNeo.squareOffPosition(pos);
      if (exitRes.status === "success") {
        pollLTPQuotesAndPositions(); // immediately refresh
      } else {
        btnSq.disabled = false;
        btnSq.textContent = "⚡ Square Off";
        alert("Failed to close position: " + exitRes.error);
      }
    });

    tableBody.appendChild(tr);
  });

  if (countEl) countEl.textContent = positions.length.toString();
  if (totalPnlEl) {
    totalPnlEl.textContent = `${totalPnl >= 0 ? '+' : ''}₹${totalPnl.toFixed(2)}`;
    totalPnlEl.className = "summary-value " + (totalPnl >= 0 ? "pnl-profit" : "pnl-loss");
  }
}

/**
 * Updates status indicator lights in both navigation and credentials console cards
 */
function updateConnectionBadge() {
  const badgeConsole = document.getElementById("connection-status-badge");
  const headerConnectBtn = document.getElementById("btn-header-connect");
  const headerDot = document.getElementById("header-dot");
  const headerLabel = document.getElementById("header-connect-label");

  const isPaper = kotakNeo.session.isPaperTrading;
  const isAuth = kotakNeo.session.isAuthenticated;

  const text = isPaper ? "Paper Mode" : (isAuth ? "Connected Live" : "Connect Neo");
  const badgeClass = isPaper ? "badge-paper" : (isAuth ? "badge-live" : "badge-paper");

  if (badgeConsole) {
    badgeConsole.className = `badge ${badgeClass}`;
    badgeConsole.textContent = isPaper ? "Paper Trading" : (isAuth ? "Live Connected" : "Disconnected");
  }

  if (headerConnectBtn) {
    if (isAuth || isPaper) {
      headerConnectBtn.classList.add("connected");
    } else {
      headerConnectBtn.classList.remove("connected");
    }
  }
  if (headerLabel) headerLabel.textContent = text;
  if (headerDot) {
    headerDot.style.background = isPaper ? "#8b5cf6" : (isAuth ? "#10b981" : "rgba(255,255,255,0.3)");
    headerDot.style.boxShadow = isPaper ? "0 0 6px #8b5cf6" : (isAuth ? "0 0 6px #10b981" : "none");
  }

  // Tab 3 session info
  const tab3Summary = document.getElementById('neo-session-summary');
  const tab3UCC = document.getElementById('tab3-ucc');
  const tab3Mode = document.getElementById('tab3-mode');
  const tab3Underlying = document.getElementById('tab3-underlying');
  const tab3Lot = document.getElementById('tab3-lotsize');
  if (tab3Summary) tab3Summary.style.display = (isAuth || isPaper) ? 'block' : 'none';
  if (tab3UCC) tab3UCC.textContent = kotakNeo.session.ucc || (isPaper ? 'PAPER MODE' : '—');
  if (tab3Mode) tab3Mode.textContent = isPaper ? 'Paper Trading' : 'Live Trading';
  if (tab3Underlying) tab3Underlying.textContent = state.selectedUnderlying;
  if (tab3Lot) tab3Lot.textContent = state.lotSize;
}

/**
 * Setup the slide-in login drawer with full step wizard
 */
function setupLoginDrawer() {
  const btnOpenDrawer = document.getElementById('btn-header-connect');
  const btnOpenFromTab3 = document.getElementById('btn-neo-connect');
  const btnCloseDrawer = document.getElementById('btn-close-drawer');
  const overlay = document.getElementById('neo-drawer-overlay');
  const drawer = document.getElementById('neo-login-drawer');

  const openDrawer = () => {
    if (drawer) drawer.classList.add('open');
    if (overlay) overlay.classList.add('open');
    // Restore step UI based on current session
    syncDrawerToSession();
  };
  const closeDrawer = () => {
    if (drawer) drawer.classList.remove('open');
    if (overlay) overlay.classList.remove('open');
  };

  if (btnOpenDrawer) btnOpenDrawer.addEventListener('click', openDrawer);
  if (btnOpenFromTab3) btnOpenFromTab3.addEventListener('click', openDrawer);
  if (btnCloseDrawer) btnCloseDrawer.addEventListener('click', closeDrawer);
  if (overlay) overlay.addEventListener('click', closeDrawer);

  // Mode radio toggle (Paper / Live)
  const radioPaper = document.getElementById('drawer-radio-paper');
  const radioLive  = document.getElementById('drawer-radio-live');
  const stepWizard = document.getElementById('drawer-step-wizard');
  const actionBtn  = document.getElementById('drawer-action-btn');
  const btnLabel   = document.getElementById('drawer-btn-label');

  const syncMode = () => {
    const isPaper = radioPaper && radioPaper.checked;
    if (stepWizard) stepWizard.style.display = isPaper ? 'none' : 'block';
    if (btnLabel) btnLabel.textContent = isPaper ? 'Launch Paper Trading' : 'Authenticate TOTP';
    kotakNeo.setPaperTrading(isPaper);
  };

  if (radioPaper) radioPaper.addEventListener('change', syncMode);
  if (radioLive)  radioLive.addEventListener('change', syncMode);

  // Action button (step-aware)
  if (actionBtn) {
    actionBtn.addEventListener('click', async () => {
      const isPaper = radioPaper && radioPaper.checked;
      const spinner = document.getElementById('drawer-btn-spinner');
      const errorEl = document.getElementById('drawer-error');
      const errorMsg = document.getElementById('drawer-error-msg');

      if (errorEl) errorEl.style.display = 'none';

      // ── PAPER TRADING ──────────────────────────────────────
      if (isPaper) {
        if (spinner) spinner.style.display = 'inline-block';
        actionBtn.disabled = true;
        await new Promise(r => setTimeout(r, 800));
        kotakNeo.session.isAuthenticated = true;
        kotakNeo.session.ucc = 'PAPER MODE';
        kotakNeo.saveToStorage();
        kotakNeo.log('Paper Trading session started.', 'success');
        if (spinner) spinner.style.display = 'none';
        actionBtn.disabled = false;
        syncDrawerToSession();
        updateConnectionBadge();
        closeDrawer();
        return;
      }

      // ── LIVE TRADING STEP 1: TOTP auth ──────────────────────
      const step1El = document.getElementById('drawer-step-1');
      const step2El = document.getElementById('drawer-step-2');
      const isStep1 = step1El && step1El.style.display !== 'none';

      if (isStep1) {
        const token  = (document.getElementById('drawer-access-token') || {}).value || '';
        const ucc    = (document.getElementById('drawer-ucc') || {}).value || '';
        const mobile = (document.getElementById('drawer-mobile') || {}).value || '';
        const totp   = (document.getElementById('drawer-totp') || {}).value || '';

        if (!token || !ucc || !mobile || !totp) {
          if (errorEl) errorEl.style.display = 'flex';
          if (errorMsg) errorMsg.textContent = 'All fields required for Step 1 (Token, UCC, Mobile, TOTP).';
          return;
        }

        if (spinner) spinner.style.display = 'inline-block';
        actionBtn.disabled = true;
        if (btnLabel) btnLabel.textContent = 'Authenticating...';

        try {
          const res = await kotakNeo.loginWithTOTP(mobile, ucc, token, totp);
          if (res && res.status === 'success') {
            // Advance to step 2
            if (step1El) step1El.style.display = 'none';
            if (step2El) step2El.style.display = 'block';
            const pill1 = document.getElementById('step-pill-1');
            const pill2 = document.getElementById('step-pill-2');
            if (pill1) { pill1.classList.remove('active'); pill1.classList.add('done'); }
            if (pill2) pill2.classList.add('active');
            if (btnLabel) btnLabel.textContent = 'Validate MPIN';
            actionBtn.disabled = false;
            if (spinner) spinner.style.display = 'none';
            return;
          }
        } catch (e) { /* falls through to error */ }

        actionBtn.disabled = false;
        if (spinner) spinner.style.display = 'none';
        if (btnLabel) btnLabel.textContent = 'Authenticate TOTP';
        if (errorEl) errorEl.style.display = 'flex';
        if (errorMsg) errorMsg.textContent = 'TOTP authentication failed. Check your credentials and code.';
        return;
      }

      // ── LIVE TRADING STEP 2: MPIN validation ────────────────
      const mpin = (document.getElementById('drawer-mpin') || {}).value || '';
      if (!mpin || mpin.length !== 6) {
        if (errorEl) errorEl.style.display = 'flex';
        if (errorMsg) errorMsg.textContent = 'Please enter your 6-digit MPIN.';
        return;
      }

      if (spinner) spinner.style.display = 'inline-block';
      actionBtn.disabled = true;
      if (btnLabel) btnLabel.textContent = 'Validating...';

      try {
        const res = await kotakNeo.loginWithMPIN(mpin);
        if (res && res.status === 'success') {
          kotakNeo.session.isAuthenticated = true;
          kotakNeo.saveToStorage();
          kotakNeo.log('Live session authenticated successfully!', 'success');
          syncDrawerToSession();
          updateConnectionBadge();
          actionBtn.disabled = false;
          if (spinner) spinner.style.display = 'none';
          closeDrawer();
          return;
        }
      } catch (e) { /* falls through */ }

      actionBtn.disabled = false;
      if (spinner) spinner.style.display = 'none';
      if (btnLabel) btnLabel.textContent = 'Validate MPIN';
      if (errorEl) errorEl.style.display = 'flex';
      if (errorMsg) errorMsg.textContent = 'MPIN validation failed. Please try again.';
    });
  }

  // Disconnect button
  const btnDisconnect = document.getElementById('drawer-disconnect-btn');
  if (btnDisconnect) {
    btnDisconnect.addEventListener('click', () => {
      kotakNeo.logout();
      updateConnectionBadge();
      syncDrawerToSession();
      renderPositionsTable();
    });
  }

  // Init
  syncDrawerToSession();
}

/**
 * Sync the drawer UI state to the current kotakNeo session
 */
function syncDrawerToSession() {
  const isAuth  = kotakNeo.session.isAuthenticated;
  const isPaper = kotakNeo.session.isPaperTrading;

  const sessionInfoEl   = document.getElementById('drawer-session-info');
  const step1El         = document.getElementById('drawer-step-1');
  const step2El         = document.getElementById('drawer-step-2');
  const stepWizardEl    = document.getElementById('drawer-step-wizard');
  const actionBtn       = document.getElementById('drawer-action-btn');
  const btnLabel        = document.getElementById('drawer-btn-label');
  const disconnectBtn   = document.getElementById('drawer-disconnect-btn');
  const modeToggle      = document.querySelector('.drawer-mode-toggle');

  if (isAuth) {
    // Show connected state
    if (sessionInfoEl)  sessionInfoEl.style.display  = 'flex';
    if (stepWizardEl)   stepWizardEl.style.display   = 'none';
    if (actionBtn)      actionBtn.style.display       = 'none';
    if (disconnectBtn)  disconnectBtn.style.display   = 'block';
    if (modeToggle)     modeToggle.style.opacity      = '0.5';
    if (modeToggle)     modeToggle.style.pointerEvents = 'none';

    const sessionMode = document.getElementById('session-mode-label');
    const sessionUCC  = document.getElementById('session-ucc-label');
    const sessionTime = document.getElementById('session-time-label');
    const sessionUnderlying = document.getElementById('session-underlying-label');
    if (sessionMode) sessionMode.textContent = isPaper ? 'Paper Trading' : 'Live Trading';
    if (sessionUCC)  sessionUCC.textContent  = kotakNeo.session.ucc || '—';
    if (sessionTime) sessionTime.textContent = new Date().toLocaleTimeString('en-IN');
    if (sessionUnderlying) sessionUnderlying.textContent = state.selectedUnderlying;
  } else {
    // Show auth form
    if (sessionInfoEl)  sessionInfoEl.style.display  = 'none';
    if (disconnectBtn)  disconnectBtn.style.display   = 'none';
    if (actionBtn)      actionBtn.style.display       = 'flex';
    if (modeToggle)     modeToggle.style.opacity      = '1';
    if (modeToggle)     modeToggle.style.pointerEvents = 'auto';

    // Reset step wizard
    if (step1El)        step1El.style.display         = 'block';
    if (step2El)        step2El.style.display         = 'none';
    if (stepWizardEl)   stepWizardEl.style.display    = isPaper ? 'none' : 'block';

    const pill1 = document.getElementById('step-pill-1');
    const pill2 = document.getElementById('step-pill-2');
    if (pill1) { pill1.className = 'step-pill active'; }
    if (pill2) { pill2.className = 'step-pill'; }

    if (btnLabel) btnLabel.textContent = isPaper ? 'Launch Paper Trading' : 'Authenticate TOTP';
    const radioPaper = document.getElementById('drawer-radio-paper');
    const radioLive  = document.getElementById('drawer-radio-live');
    if (isPaper && radioPaper) radioPaper.checked = true;
    else if (!isPaper && radioLive) radioLive.checked = true;
  }
}

/**
 * Populate the primary and secondary expiry dropdowns from availableExpiries
 */
function populateExpiryDropdowns() {
  const primaryEl   = document.getElementById('primary-expiry-select');
  const secondaryEl = document.getElementById('secondary-expiry-select');
  const secCard     = document.getElementById('secondary-expiry-card');

  if (!primaryEl) return;

  // Rebuild primary options
  primaryEl.innerHTML = '';
  state.availableExpiries.forEach(ex => {
    const opt = document.createElement('option');
    opt.value = ex.label;
    opt.textContent = `${ex.label} ${ex.isMonthly ? '(M)' : '(W)'}`;
    if (state.primaryExpiry && state.primaryExpiry.label === ex.label) opt.selected = true;
    primaryEl.appendChild(opt);
  });

  // Rebuild secondary options
  if (secondaryEl) {
    secondaryEl.innerHTML = '<option value="">— None —</option>';
    state.availableExpiries.forEach(ex => {
      if (state.primaryExpiry && ex.label === state.primaryExpiry.label) return; // skip primary
      const opt = document.createElement('option');
      opt.value = ex.label;
      opt.textContent = `${ex.label} ${ex.isMonthly ? '(M)' : '(W)'}`;
      if (state.secondaryExpiry && state.secondaryExpiry.label === ex.label) opt.selected = true;
      secondaryEl.appendChild(opt);
    });
  }

  // Show secondary card only if multiple expiries available
  if (secCard) secCard.style.display = state.availableExpiries.length > 1 ? 'flex' : 'none';
}

/**
 * Render expiry tabs row in Tab 1 chain table card
 */
function renderExpiryTabs() {
  const tabsRow = document.getElementById('expiry-tabs-row');
  if (!tabsRow) return;

  if (!state.availableExpiries || state.availableExpiries.length === 0) {
    tabsRow.style.display = 'none';
    return;
  }

  tabsRow.style.display = 'flex';
  tabsRow.innerHTML = '';

  state.availableExpiries.forEach(ex => {
    const pill = document.createElement('button');
    pill.className = `expiry-tab-pill ${ex.isMonthly ? 'monthly-pill' : ''}`;
    if (state.primaryExpiry && state.primaryExpiry.label === ex.label) pill.classList.add('active');
    pill.innerHTML = `${ex.label} <span class="expiry-pill-type">${ex.isMonthly ? 'M' : 'W'}</span>`;
    pill.addEventListener('click', () => {
      if (!state.multiExpiryChains[ex.label]) return;
      state.primaryExpiry = ex;
      state.optionChain = state.multiExpiryChains[ex.label];
      state.daysToExpiry = Math.max(1, Math.round((ex.date - new Date()) / 86400000));
      const dteSlider = document.getElementById('days-to-expiry');
      const dteVal = document.getElementById('days-to-expiry-value');
      if (dteSlider) dteSlider.value = state.daysToExpiry;
      if (dteVal) dteVal.textContent = `${state.daysToExpiry} Days`;
      document.getElementById('expiry-badge').textContent = ex.label;
      // Sync primary expiry dropdown
      const primaryEl = document.getElementById('primary-expiry-select');
      if (primaryEl) primaryEl.value = ex.label;
      renderExpiryTabs();
      renderOptionChainTable();
      renderMatrixBoard();
      renderFullWidthPresetsList();
      updateAnalysis();
    });
    tabsRow.appendChild(pill);
  });
}

/**
 * Show/hide the calendar weekly/monthly expiry split header in the sandbox
 */
function showCalendarExpirySplit() {
  const preset = STRATEGY_TEMPLATES.find(t => t.id === state.activeStrategyId);
  const splitEl = document.getElementById('calendar-expiry-split');
  if (!splitEl) return;

  if (preset && preset.isCalendar) {
    splitEl.style.display = 'flex';
    const weeklyLeg   = state.activeLegs.find(l => l.legExpiry === 'WEEKLY');
    const monthlyLeg  = state.activeLegs.find(l => l.legExpiry === 'MONTHLY');
    const weeklyLabel  = document.getElementById('calendar-weekly-label');
    const monthlyLabel = document.getElementById('calendar-monthly-label');
    if (weeklyLabel)  weeklyLabel.textContent  = weeklyLeg  ? weeklyLeg.expiryLabel  : (state.primaryExpiry   ? state.primaryExpiry.label   : 'Near-Term');
    if (monthlyLabel) monthlyLabel.textContent = monthlyLeg ? monthlyLeg.expiryLabel : (state.secondaryExpiry ? state.secondaryExpiry.label : 'Far-Term');
  } else {
    splitEl.style.display = 'none';
  }
}

/**
 * Load live option chain for the currently selected underlying.
 * Downloads scrip master, parses contracts, fetches spot & multi-expiry chain.
 * Falls back gracefully to Black-Scholes model pricing.
 */
async function loadLiveOptionChain() {
  const underlying = state.selectedUnderlying;
  const config = kotakNeo.constructor.UNDERLYINGS[underlying] || {};
  state.lotSize = config.lotSize || 25;

  // Show loading state
  const statusEl  = document.getElementById('chain-load-status');
  const statusMsg = document.getElementById('chain-load-msg');
  const fetchBtn  = document.getElementById('btn-fetch-live-chain');
  if (statusEl)  statusEl.style.display = 'flex';
  if (fetchBtn)  { fetchBtn.disabled = true; fetchBtn.textContent = '⏳ Fetching...'; }
  if (statusMsg) statusMsg.textContent = `Fetching ${underlying} option chain...`;

  try {
    // 1. Download scrip master (public URL, 24h cached)
    if (statusMsg) statusMsg.textContent = 'Downloading scrip master CSV...';
    const csvText = await kotakNeo.fetchScripMaster();

    // 2. Parse contracts for this underlying
    if (statusMsg) statusMsg.textContent = `Parsing ${underlying} F&O contracts...`;
    state.scripContracts = csvText ? kotakNeo.parseScripMasterForUnderlying(csvText, underlying) : [];

    // 3. Get sorted expiries
    const expiries = state.scripContracts.length > 0
      ? kotakNeo.getOptionExpiries(state.scripContracts)
      : _buildDemoExpiries();

    if (expiries.length === 0) {
      throw new Error('No upcoming expiries found for ' + underlying);
    }

    state.availableExpiries = expiries;
    state.primaryExpiry   = expiries[0];
    // Default secondary = first monthly, or last weekly
    state.secondaryExpiry = expiries.find(e => e.isMonthly) || expiries[expiries.length - 1];

    // 4. Fetch live spot price (or demo)
    if (statusMsg) statusMsg.textContent = `Fetching ${underlying} spot price...`;
    const spotPrice = await kotakNeo.fetchLiveSpotPrice(underlying);

    // Update header
    const spotEl = document.getElementById('underlying-spot');
    if (spotEl) spotEl.textContent = `₹${spotPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    // 5. Build multi-expiry chain data
    if (statusMsg) statusMsg.textContent = `Building ${expiries.length} expiry chains...`;
    const chains = await kotakNeo.fetchMultiExpiryChain(underlying, state.scripContracts, expiries, spotPrice);
    state.multiExpiryChains = chains;

    // 6. Set primary optionChain
    state.optionChain = chains[state.primaryExpiry.label];
    state.daysToExpiry = Math.max(1, Math.round((state.primaryExpiry.date - new Date()) / 86400000));
    state.chainLoadMode = state.scripContracts.length > 0 ? 'scrip-model' : 'demo';
    if (kotakNeo.session.isAuthenticated && !kotakNeo.session.isPaperTrading) state.chainLoadMode = 'live';

    // 7. Update DTE slider
    const dteSlider = document.getElementById('days-to-expiry');
    const dteVal    = document.getElementById('days-to-expiry-value');
    if (dteSlider) dteSlider.value = state.daysToExpiry;
    if (dteVal) dteVal.textContent = `${state.daysToExpiry} Days`;

    // 8. Update expiry badge
    const expiryBadge = document.getElementById('expiry-badge');
    if (expiryBadge) expiryBadge.textContent = state.primaryExpiry.label;

    // 9. Populate dropdowns & tabs
    populateExpiryDropdowns();
    renderExpiryTabs();

    // 10. Re-load default strategy legs
    const variants = generateStrategyVariants(state.activeStrategyId, state.optionChain, state.globalIv, state.daysToExpiry);
    const v0 = variants[0];
    if (v0) {
      state.activeVariantId = v0.id;
      state.activeLegs = JSON.parse(JSON.stringify(v0.legs));
    } else {
      state.activeLegs = generateStrategyLegs(state.activeStrategyId, state.optionChain);
    }

    // 11. Re-render all views
    renderOptionChainTable();
    renderMatrixBoard();
    renderFullWidthPresetsList();
    updateAnalysis();
    if (state.activeTab === 'tab-strategy-explorer') refreshExplorerTab();

    kotakNeo.log(`${underlying} chain loaded: ${expiries.length} expiries, spot ₹${spotPrice.toFixed(0)}.`, 'success');

  } catch (err) {
    console.error('Chain load error:', err);
    kotakNeo.log(`Chain load error: ${err.message}. Falling back to demo.`, 'error');
    loadDemoData(); // graceful fallback
  } finally {
    if (statusEl)  statusEl.style.display = 'none';
    if (fetchBtn)  { fetchBtn.disabled = false; fetchBtn.innerHTML = '<span class="btn-icon">🔴</span> Fetch Live'; }
  }
}

/** Build demo expiry stubs for when scrip master is unavailable */
function _buildDemoExpiries() {
  const base = Date.now();
  const day = 86400000;
  return [
    { label: 'W1 Near-Term',  date: new Date(base + 7*day),  timestamp: base+7*day,  isWeekly: true,  isMonthly: false },
    { label: 'W2 +7D',        date: new Date(base + 14*day), timestamp: base+14*day, isWeekly: true,  isMonthly: false },
    { label: 'W3 +14D',       date: new Date(base + 21*day), timestamp: base+21*day, isWeekly: true,  isMonthly: false },
    { label: 'M1 Far-Term',   date: new Date(base + 35*day), timestamp: base+35*day, isWeekly: false, isMonthly: true  },
  ];
}

/**
 * Set up algorithmic console user interface element action bindings
 */
function setupKotakListeners() {
  const radioPaper = document.getElementById("radio-paper");
  const radioLive = document.getElementById("radio-live");
  const formLive = document.getElementById("live-credentials-form");
  const btnConnect = document.getElementById("btn-neo-connect");
  const btnClearLogs = document.getElementById("btn-clear-logs");
  const btnRefresh = document.getElementById("btn-refresh-positions");
  
  // Sandbox Order triggers
  const btnExecute = document.getElementById("btn-execute-neo");
  const modalClose = document.getElementById("btn-close-execution-modal");

  // Radio button toggles
  if (radioPaper && radioLive && formLive) {
    radioPaper.addEventListener("change", () => {
      formLive.style.display = "none";
      kotakNeo.setPaperTrading(true);
      updateConnectionBadge();
    });

    radioLive.addEventListener("change", () => {
      formLive.style.display = "flex";
      kotakNeo.setPaperTrading(false);
      updateConnectionBadge();
      
      // Auto-toggle TOTP step input based on cached viewToken presence
      const totpGroup = document.getElementById("totp-group");
      if (totpGroup) {
        totpGroup.style.display = kotakNeo.session.viewToken ? "none" : "block";
      }
    });
  }

  // Connect button trigger
  if (btnConnect) {
    btnConnect.addEventListener("click", async () => {
      const isPaper = kotakNeo.session.isPaperTrading;
      const isAuth = kotakNeo.session.isAuthenticated;

      if (isPaper) {
        kotakNeo.log("Simulator Activated: Connected successfully.", "success");
        kotakNeo.session.isAuthenticated = true;
        updateConnectionBadge();
        renderPositionsTable();
        return;
      }

      if (isAuth) {
        // Disconnect
        kotakNeo.logout();
        updateConnectionBadge();
        renderPositionsTable();
        return;
      }

      // Collect Live Credentials inputs
      const token = document.getElementById("neo-access-token").value;
      const ucc = document.getElementById("neo-ucc").value;
      const mobile = document.getElementById("neo-mobile").value;
      const mpin = document.getElementById("neo-mpin").value;
      const totp = document.getElementById("neo-totp").value;

      if (!token || !ucc || !mobile || !mpin) {
        alert("Please enter all required API login fields (Access Token, UCC, Mobile, and MPIN).");
        return;
      }

      btnConnect.disabled = true;
      btnConnect.textContent = "Authenticating...";

      let res = { status: "success" };
      // Step 1: Login TOTP if token is missing
      if (!kotakNeo.session.viewToken) {
        if (!totp) {
          btnConnect.disabled = false;
          btnConnect.textContent = "Authenticate & Connect";
          alert("A TOTP code is required for initial login. Please input the current code from Authenticator.");
          const totpGroup = document.getElementById("totp-group");
          if (totpGroup) totpGroup.style.display = "block";
          return;
        }
        res = await kotakNeo.loginWithTOTP(mobile, ucc, token, totp);
      }

      // Step 2: Validate MPIN
      if (res.status === "success") {
        const mpinRes = await kotakNeo.loginWithMPIN(mpin);
        if (mpinRes.status === "success") {
          updateConnectionBadge();
          renderPositionsTable();
          
          // Clear form fields
          document.getElementById("neo-mpin").value = "";
          document.getElementById("neo-totp").value = "";
          const totpGroup = document.getElementById("totp-group");
          if (totpGroup) totpGroup.style.display = "none";
        } else {
          alert("Step 2 Auth Error: " + mpinRes.message);
        }
      } else {
        alert("Step 1 Auth Error: " + res.message);
      }

      btnConnect.disabled = false;
      updateConnectionBadge();
    });
  }

  // Clear Logger Button
  if (btnClearLogs) {
    btnClearLogs.addEventListener("click", () => {
      const term = document.getElementById("api-console-terminal");
      if (term) term.innerHTML = `<div class="terminal-line system-line">[NEO API] Console logs cleared.</div>`;
    });
  }

  // Refresh Positions Button
  if (btnRefresh) {
    btnRefresh.addEventListener("click", () => {
      pollLTPQuotesAndPositions();
    });
  }

  // Live Console Event listener triggers
  document.addEventListener("neo-log", (e) => {
    const term = document.getElementById("api-console-terminal");
    if (term) {
      const log = e.detail;
      let cl = "info-line";
      if (log.type === "success") cl = "success-line";
      if (log.type === "error") cl = "error-line";
      if (log.type === "info" && log.message.startsWith("[NEO")) cl = "system-line";
      
      const line = document.createElement("div");
      line.className = `terminal-line ${cl}`;
      line.textContent = `[${log.timestamp}] ${log.message}`;
      term.appendChild(line);
      term.scrollTop = term.scrollHeight;
    }
  });

  // Sandbox executing trigger
  if (btnExecute) {
    btnExecute.addEventListener("click", async () => {
      if (state.activeLegs.length === 0) {
        alert("No options legs are configured in the sandbox workspace to execute!");
        return;
      }

      // Show overlay modal
      const modal = document.getElementById("execution-modal");
      const list = document.getElementById("execution-legs-progress-list");
      const statusEl = document.getElementById("execution-modal-status");
      
      if (!modal || !list || !statusEl) return;

      modal.style.display = "flex";
      list.innerHTML = "";
      statusEl.textContent = "Transmitting...";
      statusEl.className = "execution-badge badge-paper";
      
      if (modalClose) modalClose.style.display = "none";

      // Render leg rows inside modal progress list
      state.activeLegs.forEach((leg, index) => {
        const symbol = kotakNeo.compileTradingSymbol(leg.underlying || "NIFTY 50", leg.strike, leg.type);
        const row = document.createElement("div");
        row.className = "execution-leg-row sending";
        row.id = `exec-leg-${index}`;
        row.innerHTML = `
          <div class="leg-info">
            <span class="badge ${leg.action === 'BUY' ? 'badge-indigo' : 'badge-rose'}" style="font-size: 0.65rem; padding: 0.15rem 0.35rem;">${leg.action}</span>
            <strong>${symbol}</strong> (Strike: ${leg.strike})
          </div>
          <div class="leg-status">
            <span class="leg-status-dot"></span>
            <span class="leg-status-text">Initializing...</span>
          </div>
        `;
        list.appendChild(row);
      });

      // Execute in parallel
      const results = await kotakNeo.executeStrategy(state.activeLegs, 50, "NRML", (idx, status, msg) => {
        const row = document.getElementById(`exec-leg-${idx}`);
        if (row) {
          row.className = `execution-leg-row ${status}`;
          const text = row.querySelector(".leg-status-text");
          if (text) text.textContent = msg;
        }
      });

      // Check results
      const failed = results.filter(r => !r.success);
      if (failed.length === 0) {
        statusEl.textContent = "Execution Successful";
        statusEl.className = "execution-badge badge-live";
      } else {
        statusEl.textContent = `${failed.length} Leg(s) Failed`;
        statusEl.className = "execution-badge badge-paper";
        statusEl.style.borderColor = "rgba(239,68,68,0.4)";
        statusEl.style.color = "var(--accent-rose)";
      }

      if (modalClose) modalClose.style.display = "block";
      
      // Update position book
      pollLTPQuotesAndPositions();
    });
  }

  if (modalClose) {
    modalClose.addEventListener("click", () => {
      const modal = document.getElementById("execution-modal");
      if (modal) modal.style.display = "none";
    });
  }
}


