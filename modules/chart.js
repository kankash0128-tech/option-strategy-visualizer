/**
 * OPTS Interactive SVG Payoff Charting Module
 */

/**
 * Renders the options strategy payoff curve in the SVG container.
 * 
 * @param {Array} chartData - List of { spot, pnl } from engine
 * @param {number} currentSpot - Current spot price
 * @param {Array} breakevens - List of breakeven spots
 */
export function renderPayoffChart(chartData, currentSpot, breakevens) {
  const svg = document.getElementById('payoff-svg');
  const tooltip = document.getElementById('chart-tooltip');
  
  if (!svg || !chartData || chartData.length === 0) return;

  // Clear previous SVG contents
  svg.innerHTML = '';

  // Get SVG dimensions
  const svgWidth = 800;
  const svgHeight = 400;
  
  // Calculate X bounds
  const spots = chartData.map(d => d.spot);
  const minX = Math.min(...spots);
  const maxX = Math.max(...spots);

  // Calculate Y bounds (P&L)
  const pnls = chartData.map(d => d.pnl);
  let minY = Math.min(...pnls);
  let maxY = Math.max(...pnls);

  // Buffer Y range to avoid clipping at borders (add 15% padding)
  // If strategy has infinite/huge limits, engine might report Infinity, which is already handled
  // Let's filter out infinite values for bounds calculation
  const finitePnls = pnls.filter(y => isFinite(y));
  if (finitePnls.length > 0) {
    minY = Math.min(...finitePnls);
    maxY = Math.max(...finitePnls);
  } else {
    minY = -5000;
    maxY = 5000;
  }

  // Prevent flat division by zero
  if (minY === maxY) {
    minY -= 1000;
    maxY += 1000;
  }

  // Add symmetric padding so Y=0 stays relatively centered if possible
  const absMaxY = Math.max(Math.abs(minY), Math.abs(maxY));
  // If strategy is highly biased, let's keep it realistic
  let yMinBound = minY - (absMaxY * 0.15);
  let yMaxBound = maxY + (absMaxY * 0.15);

  // Coordinate conversion helper functions
  const getX = (spotVal) => {
    return ((spotVal - minX) / (maxX - minX)) * svgWidth;
  };

  const getY = (pnlVal) => {
    // In SVG, Y=0 is at the top, so we invert it
    return svgHeight - (((pnlVal - yMinBound) / (yMaxBound - yMinBound)) * svgHeight);
  };

  const zeroY = getY(0);

  // --- SVG DEFINITIONS (Gradients and Filters) ---
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  defs.innerHTML = `
    <!-- Glowing Line Shadows -->
    <filter id="glow-line" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#8b5cf6" flood-opacity="0.35" />
    </filter>
    <filter id="glow-spot" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="3" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>

    <!-- Glowing Profit & Loss Fills -->
    <linearGradient id="profit-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.18" />
      <stop offset="100%" stop-color="#10b981" stop-opacity="0.0" />
    </linearGradient>
    <linearGradient id="loss-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ef4444" stop-opacity="0.0" />
      <stop offset="100%" stop-color="#ef4444" stop-opacity="0.18" />
    </linearGradient>
  `;
  svg.appendChild(defs);

  // --- GRIDLINES ---
  // Horizontal gridlines
  const numGridLinesY = 8;
  for (let i = 1; i < numGridLinesY; i++) {
    const yVal = yMinBound + (i * (yMaxBound - yMinBound) / numGridLinesY);
    const yCoord = getY(yVal);
    
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '0');
    line.setAttribute('y1', yCoord.toString());
    line.setAttribute('x2', svgWidth.toString());
    line.setAttribute('y2', yCoord.toString());
    line.setAttribute('class', 'grid-line');
    svg.appendChild(line);
    
    // Label
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', '10');
    text.setAttribute('y', (yCoord - 4).toString());
    text.setAttribute('fill', '#4b5563');
    text.setAttribute('font-size', '9');
    text.setAttribute('font-family', 'JetBrains Mono');
    text.textContent = (yVal >= 0 ? '+' : '') + Math.round(yVal).toLocaleString('en-IN');
    svg.appendChild(text);
  }

  // Vertical gridlines
  const numGridLinesX = 10;
  for (let i = 1; i < numGridLinesX; i++) {
    const xVal = minX + (i * (maxX - minX) / numGridLinesX);
    const xCoord = getX(xVal);
    
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', xCoord.toString());
    line.setAttribute('y1', '0');
    line.setAttribute('x2', xCoord.toString());
    line.setAttribute('y2', svgHeight.toString());
    line.setAttribute('class', 'grid-line');
    svg.appendChild(line);

    // Label
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', (xCoord + 4).toString());
    text.setAttribute('y', (svgHeight - 10).toString());
    text.setAttribute('fill', '#4b5563');
    text.setAttribute('font-size', '9');
    text.setAttribute('font-family', 'JetBrains Mono');
    text.textContent = Math.round(xVal).toLocaleString('en-IN');
    svg.appendChild(text);
  }

  // --- ZERO AXIS ---
  const zeroAxis = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  zeroAxis.setAttribute('x1', '0');
  zeroAxis.setAttribute('y1', zeroY.toString());
  zeroAxis.setAttribute('x2', svgWidth.toString());
  zeroAxis.setAttribute('y2', zeroY.toString());
  zeroAxis.setAttribute('class', 'axis-line');
  svg.appendChild(zeroAxis);

  // --- GLOWING FILL REGIONS (Profit & Loss) ---
  // To draw the fill regions properly, we construct polygon shapes closed by the zero line.
  // We'll walk the chart points and split them into profit and loss polygons.
  let currentProfitPolygon = [];
  let currentLossPolygon = [];

  const drawFillPath = (points, isProfit) => {
    if (points.length < 2) return;
    const startPt = points[0];
    const endPt = points[points.length - 1];

    let pathD = `M ${getX(startPt.spot)} ${zeroY} `;
    for (const pt of points) {
      pathD += `L ${getX(pt.spot)} ${getY(pt.pnl)} `;
    }
    pathD += `L ${getX(endPt.spot)} ${zeroY} Z`;

    const fillPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    fillPath.setAttribute('d', pathD);
    fillPath.setAttribute('fill', isProfit ? 'url(#profit-grad)' : 'url(#loss-grad)');
    svg.appendChild(fillPath);
  };

  for (let i = 0; i < chartData.length; i++) {
    const d = chartData[i];
    
    if (d.pnl >= 0) {
      // If we were in loss, close out the loss polygon
      if (currentLossPolygon.length > 0) {
        currentLossPolygon.push({ spot: d.spot, pnl: 0 }); // Close at crossing
        drawFillPath(currentLossPolygon, false);
        currentLossPolygon = [];
      }
      if (currentProfitPolygon.length === 0 && i > 0) {
        currentProfitPolygon.push({ spot: chartData[i-1].spot, pnl: 0 });
      }
      currentProfitPolygon.push(d);
    } else {
      // If we were in profit, close out the profit polygon
      if (currentProfitPolygon.length > 0) {
        currentProfitPolygon.push({ spot: d.spot, pnl: 0 }); // Close at crossing
        drawFillPath(currentProfitPolygon, true);
        currentProfitPolygon = [];
      }
      if (currentLossPolygon.length === 0 && i > 0) {
        currentLossPolygon.push({ spot: chartData[i-1].spot, pnl: 0 });
      }
      currentLossPolygon.push(d);
    }
  }

  // Draw any remaining open polygons
  if (currentProfitPolygon.length > 0) drawFillPath(currentProfitPolygon, true);
  if (currentLossPolygon.length > 0) drawFillPath(currentLossPolygon, false);

  // --- MAIN PAYOFF LINE ---
  let lineD = '';
  for (let i = 0; i < chartData.length; i++) {
    const x = getX(chartData[i].spot);
    const y = getY(chartData[i].pnl);
    if (i === 0) {
      lineD = `M ${x} ${y}`;
    } else {
      lineD += ` L ${x} ${y}`;
    }
  }

  const payoffPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  payoffPath.setAttribute('d', lineD);
  payoffPath.setAttribute('class', 'payoff-line');
  payoffPath.setAttribute('filter', 'url(#glow-line)');
  svg.appendChild(payoffPath);

  // --- BREAKEVEN MARKERS ---
  for (const be of breakevens) {
    const xBe = getX(be);
    if (xBe >= 0 && xBe <= svgWidth) {
      // Breakeven dashed vertical line
      const beLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      beLine.setAttribute('x1', xBe.toString());
      beLine.setAttribute('y1', '0');
      beLine.setAttribute('x2', xBe.toString());
      beLine.setAttribute('y2', svgHeight.toString());
      beLine.setAttribute('class', 'marker-breakeven');
      svg.appendChild(beLine);

      // Breakeven node indicator
      const beCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      beCircle.setAttribute('cx', xBe.toString());
      beCircle.setAttribute('cy', zeroY.toString());
      beCircle.setAttribute('r', '5');
      beCircle.setAttribute('fill', '#f59e0b');
      beCircle.setAttribute('stroke', '#050811');
      beCircle.setAttribute('stroke-width', '1.5');
      svg.appendChild(beCircle);
    }
  }

  // --- CURRENT SPOT MARKER ---
  const xSpot = getX(currentSpot);
  if (xSpot >= 0 && xSpot <= svgWidth) {
    // Dashed vertical line
    const spotLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    spotLine.setAttribute('x1', xSpot.toString());
    spotLine.setAttribute('y1', '0');
    spotLine.setAttribute('x2', xSpot.toString());
    spotLine.setAttribute('y2', svgHeight.toString());
    spotLine.setAttribute('class', 'marker-spot');
    svg.appendChild(spotLine);

    // Dynamic dot at active curve intersection
    // Let's interpolate current spot P&L
    let spotPnl = 0;
    for (let i = 0; i < chartData.length - 1; i++) {
      if (currentSpot >= chartData[i].spot && currentSpot <= chartData[i+1].spot) {
        const fraction = (currentSpot - chartData[i].spot) / (chartData[i+1].spot - chartData[i].spot);
        spotPnl = chartData[i].pnl + fraction * (chartData[i+1].pnl - chartData[i].pnl);
        break;
      }
    }

    const ySpot = getY(spotPnl);

    const spotCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    spotCircle.setAttribute('cx', xSpot.toString());
    spotCircle.setAttribute('cy', ySpot.toString());
    spotCircle.setAttribute('r', '7');
    spotCircle.setAttribute('fill', '#06b6d4');
    spotCircle.setAttribute('stroke', '#050811');
    spotCircle.setAttribute('stroke-width', '2');
    spotCircle.setAttribute('filter', 'url(#glow-spot)');
    svg.appendChild(spotCircle);
  }

  // --- HOVER CROSSHAIR INTERACTIVITY ---
  // Create hidden crosshair elements
  const crosshairX = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  crosshairX.setAttribute('stroke', 'rgba(255, 255, 255, 0.25)');
  crosshairX.setAttribute('stroke-width', '1');
  crosshairX.setAttribute('stroke-dasharray', '3 3');
  crosshairX.setAttribute('visibility', 'hidden');
  svg.appendChild(crosshairX);

  const crosshairY = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  crosshairY.setAttribute('stroke', 'rgba(255, 255, 255, 0.25)');
  crosshairY.setAttribute('stroke-width', '1');
  crosshairY.setAttribute('stroke-dasharray', '3 3');
  crosshairY.setAttribute('visibility', 'hidden');
  svg.appendChild(crosshairY);

  const hoverCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  hoverCircle.setAttribute('r', '6');
  hoverCircle.setAttribute('fill', '#8b5cf6');
  hoverCircle.setAttribute('stroke', '#ffffff');
  hoverCircle.setAttribute('stroke-width', '1.5');
  hoverCircle.setAttribute('visibility', 'hidden');
  svg.appendChild(hoverCircle);

  // Set up mouse events on SVG container
  svg.addEventListener('mousemove', (e) => {
    // Get mouse coords relative to SVG
    const rect = svg.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    
    // Scale back to spot price
    const spotVal = minX + (mouseX / svgWidth) * (maxX - minX);
    
    // Find nearest data point
    let closestPt = chartData[0];
    let minDiff = Infinity;
    for (const d of chartData) {
      const diff = Math.abs(d.spot - spotVal);
      if (diff < minDiff) {
        minDiff = diff;
        closestPt = d;
      }
    }

    const cx = getX(closestPt.spot);
    const cy = getY(closestPt.pnl);

    // Update crosshair positions
    crosshairX.setAttribute('x1', cx.toString());
    crosshairX.setAttribute('y1', '0');
    crosshairX.setAttribute('x2', cx.toString());
    crosshairX.setAttribute('y2', svgHeight.toString());
    crosshairX.setAttribute('visibility', 'visible');

    crosshairY.setAttribute('x1', '0');
    crosshairY.setAttribute('y1', cy.toString());
    crosshairY.setAttribute('x2', svgWidth.toString());
    crosshairY.setAttribute('y2', cy.toString());
    crosshairY.setAttribute('visibility', 'visible');

    hoverCircle.setAttribute('cx', cx.toString());
    hoverCircle.setAttribute('cy', cy.toString());
    hoverCircle.setAttribute('visibility', 'visible');

    // Position and populate floating HTML tooltip
    tooltip.style.opacity = '1';
    tooltip.style.left = `${e.clientX - rect.left + 15}px`;
    tooltip.style.top = `${e.clientY - rect.top + 15}px`;
    
    document.getElementById('tooltip-spot').textContent = `₹${Math.round(closestPt.spot).toLocaleString('en-IN')}`;
    const pnlEl = document.getElementById('tooltip-pnl');
    pnlEl.textContent = (closestPt.pnl >= 0 ? '+' : '') + `₹${Math.round(closestPt.pnl).toLocaleString('en-IN')}`;
    
    if (closestPt.pnl >= 0) {
      pnlEl.className = 'text-green';
    } else {
      pnlEl.className = 'text-red';
    }
  });

  svg.addEventListener('mouseleave', () => {
    crosshairX.setAttribute('visibility', 'hidden');
    crosshairY.setAttribute('visibility', 'hidden');
    hoverCircle.setAttribute('visibility', 'hidden');
    tooltip.style.opacity = '0';
  });
}
