/* ======================================================================
   AgriSetu — Dashboard Application
   WebSocket → live state → charts, topology, tables, Q-table heatmap
   ====================================================================== */

const API  = 'http://localhost:8000';
const WS_URL = 'ws://localhost:8000/ws';

// ── Global state ─────────────────────────────────────────────────────────────
let state       = null;   // latest snapshot from backend
let ws          = null;
let reconnectTimer = null;

// ── Sparkline history ─────────────────────────────────────────────────────────
const hist = {
  pdr:    [], cr: [], energy: [], crit: [], nodes: [],
  pdrTime: [], alohaTime: [], crTime: [], energyTime: [],
  reward: [],
};
const MAX_HIST = 60;

function pushHist(key, val) {
  hist[key].push(val);
  if (hist[key].length > MAX_HIST) hist[key].shift();
}

// ── Chart instances ───────────────────────────────────────────────────────────
let pdrTimeChart, energyChart, benchmarkChart, rewardChart, actionPieChart;
let sparkPDR, sparkCR, sparkEnergy, sparkCrit, sparkNodes;
let qtableCtx;

// ── Date/time header ──────────────────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  document.getElementById('headerDate').textContent =
    now.toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) +
    ' • ' +
    now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit', hour12:true });
}
setInterval(updateClock, 1000);
updateClock();

// ═════════════════════════════════════════════════════════════════════════════
//  WEBSOCKET
// ═════════════════════════════════════════════════════════════════════════════
function connectWS() {
  setWsStatus('connecting');
  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    setWsStatus('connected');
    clearTimeout(reconnectTimer);
  };

  ws.onmessage = (e) => {
    try {
      state = JSON.parse(e.data);
      updateAll(state);
    } catch (_) {}
  };

  ws.onclose = () => {
    setWsStatus('error');
    reconnectTimer = setTimeout(connectWS, 3000);
  };

  ws.onerror = () => ws.close();
}

function setWsStatus(s) {
  const dot   = document.getElementById('wsDot');
  const label = document.getElementById('wsLabel');
  dot.className = 'ws-dot ' + (s === 'connected' ? 'connected' : s === 'error' ? 'error' : '');
  label.textContent = { connected:'Live', error:'Reconnecting…', connecting:'Connecting…' }[s] || s;
}

// ═════════════════════════════════════════════════════════════════════════════
//  MASTER UPDATE
// ═════════════════════════════════════════════════════════════════════════════
function updateAll(s) {
  updateStats(s.metrics);
  updateGateway(s.gateway);
  updateChannel(s.channel);
  updateTopology(s.nodes);
  updateAlerts(s.alerts, s.metrics.critical_alerts);
  updateNodeGrid(s.nodes);
  updateAnalytics(s.metrics);
  updateBenchmark(s.benchmark);
  updateRL(s.rl, s.channel);
  updateLogs(s.logs);
}

// ═════════════════════════════════════════════════════════════════════════════
//  STATS CARDS
// ═════════════════════════════════════════════════════════════════════════════
function updateStats(m) {
  setText('statActiveNodes', m.active_nodes);
  setText('statTotalNodes',  m.total_nodes);
  setText('statNodesPct',    `${Math.round(m.active_nodes/m.total_nodes*100)}% Online`);
  setText('statPDR',         m.pdr.toFixed(1));
  setText('statCR',          m.collision_rate.toFixed(1));
  setText('statEnergy',      m.avg_energy.toFixed(1));
  setText('statCritical',    m.critical_alerts);
  setText('critCount',       m.critical_alerts);
  setText('alertBadge',      m.critical_alerts);

  const pdrDelta = m.pdr_delta || 0;
  const crDelta  = m.cr_delta  || 0;
  setDelta('statPDRDelta', pdrDelta, true,  `+${pdrDelta.toFixed(1)}% vs ALOHA`);
  setDelta('statCRDelta',  crDelta,  true,  `↓${crDelta.toFixed(1)}% vs ALOHA`);

  pushHist('pdr',   m.pdr);
  pushHist('cr',    m.collision_rate);
  pushHist('energy',m.avg_energy);
  pushHist('nodes', m.active_nodes);

  updateSparkline(sparkPDR,    hist.pdr,    '#3B82F6');
  updateSparkline(sparkCR,     hist.cr,     '#F59E0B');
  updateSparkline(sparkEnergy, hist.energy, '#8B5CF6');
  updateSparkline(sparkNodes,  hist.nodes,  '#22C55E');
}

function setDelta(id, val, positiveIsGood, txt) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = txt;
  el.className   = 'stat-delta ' + (val >= 0 ? (positiveIsGood ? 'up' : 'down') : (positiveIsGood ? 'down' : 'up'));
}

// ═════════════════════════════════════════════════════════════════════════════
//  GATEWAY
// ═════════════════════════════════════════════════════════════════════════════
function updateGateway(gw) {
  setText('gwStatus', gw.online ? 'Online' : 'Offline');
  setText('gwUptime', 'Uptime: ' + gw.uptime_str);
}

// ═════════════════════════════════════════════════════════════════════════════
//  CHANNEL CONDITIONS
// ═════════════════════════════════════════════════════════════════════════════
const BADGE_CLASS = { Good:'badge-good', Medium:'badge-medium', High:'badge-high',
                      Poor:'badge-poor', Low:'badge-low', VeryHigh:'badge-veryhigh' };

function updateChannel(ch) {
  setText('chRSSI',    ch.rssi + ' dBm');
  setText('chSF',      ch.sf);
  setText('chCR',      ch.cr);
  setText('chEntropy', ch.entropy);

  setBadge('chRSSIBadge',    ch.rssi_label);
  setBadge('chSFBadge',      ch.sf_label);
  setBadge('chCRBadge',      ch.cr_label);
  setBadge('chEntropyBadge', ch.entropy_label);
}

function setBadge(id, label) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent  = label;
  el.className    = 'channel-badge ' + (BADGE_CLASS[label] || 'badge-medium');
}

// ═════════════════════════════════════════════════════════════════════════════
//  NETWORK TOPOLOGY CANVAS
// ═════════════════════════════════════════════════════════════════════════════
const topoCanvas = document.getElementById('topoCanvas');
const topoCtx    = topoCanvas.getContext('2d');

function updateTopology(nodes) {
  const dpr = window.devicePixelRatio || 1;
  const W   = topoCanvas.clientWidth;
  const H   = topoCanvas.clientHeight;
  if (!W || !H) return;
  topoCanvas.width  = W * dpr;
  topoCanvas.height = H * dpr;
  const ctx = topoCtx;
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, W, H);

  // Draw links first
  const gx = W * 0.5, gy = H * 0.5;
  nodes.forEach(n => {
    const nx = n.x * W, ny = n.y * H;
    const pdr = n.pdr / 100;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(nx, ny);
    ctx.strokeStyle = `rgba(${lerp(239,34,pdr)},${lerp(68,197,pdr)},${lerp(68,68,pdr)},0.35)`;
    ctx.lineWidth   = n.online ? 1.5 : 0.5;
    ctx.setLineDash(n.online ? [] : [4,4]);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // Draw nodes
  nodes.forEach(n => {
    const nx  = n.x * W, ny = n.y * H;
    const clr = nodeColor(n);
    // Shadow
    ctx.shadowColor = clr; ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(nx, ny, 9, 0, Math.PI*2);
    ctx.fillStyle = clr;
    ctx.fill();
    ctx.shadowBlur = 0;
    // Label
    ctx.fillStyle   = '#1A2E22';
    ctx.font        = 'bold 9px Inter';
    ctx.textAlign   = 'center';
    ctx.textBaseline= 'middle';
    ctx.fillText(`N${n.node_id}`, nx, ny + 18);
  });

  // Draw gateway
  ctx.shadowColor = '#40916C'; ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(gx, gy, 18, 0, Math.PI*2);
  ctx.fillStyle = '#1B4332';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle  = '#B7E4C7';
  ctx.font       = 'bold 9px Inter';
  ctx.textAlign  = 'center';
  ctx.textBaseline= 'middle';
  ctx.fillText('GW', gx, gy);
}

function nodeColor(n) {
  if (!n.online)        return '#CBD5E1';
  if (n.pdr < 50)       return '#EF4444';
  if (n.battery < 20)   return '#F59E0B';
  return '#22C55E';
}
function lerp(a, b, t) { return Math.round(a + (b - a) * t); }

// ═════════════════════════════════════════════════════════════════════════════
//  ALERTS TABLE
// ═════════════════════════════════════════════════════════════════════════════
const ACTION_NAMES = ['TX Now', 'Wait 1', 'Wait 2', 'Wait 4', 'Wait 8'];
const SEV_CLASS    = { critical:'sev-critical', high:'sev-high', medium:'sev-medium', low:'sev-low' };

function updateAlerts(alerts, critCount) {
  const tbody = document.getElementById('alertsTableBody');
  setText('alertCountBadge', `${alerts.length} alerts`);
  if (!alerts.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px">No alerts — system normal</td></tr>';
    return;
  }
  tbody.innerHTML = alerts.slice(0, 20).map(a => `
    <tr>
      <td>${a.time}</td>
      <td><strong>Node ${a.node_id}</strong></td>
      <td>${a.type}</td>
      <td><span class="severity-badge ${SEV_CLASS[a.severity] || 'sev-low'}">${a.severity}</span></td>
      <td>${a.message}</td>
    </tr>
  `).join('');
}

// ═════════════════════════════════════════════════════════════════════════════
//  NODE GRID
// ═════════════════════════════════════════════════════════════════════════════
function updateNodeGrid(nodes) {
  const grid = document.getElementById('nodeGrid');
  grid.innerHTML = nodes.map(n => {
    const bat  = n.battery;
    const batC = bat > 60 ? '#22C55E' : bat > 30 ? '#F59E0B' : '#EF4444';
    const cls  = n.online ? '' : 'offline';
    return `
    <div class="node-card ${cls}" title="Node ${n.node_id}">
      <div class="node-card-header">
        <div class="node-id">Node ${n.node_id < 10 ? '0' : ''}${n.node_id}</div>
        <div class="node-status-dot ${n.online ? 'dot-online' : 'dot-offline'}"></div>
      </div>
      <div class="node-battery-bar">
        <div class="node-battery-fill" style="width:${bat}%;background:${batC}"></div>
      </div>
      <div class="node-stat-row">
        <span class="node-stat-label">Battery</span>
        <span class="node-stat-val" style="color:${batC}">${bat.toFixed(0)}%</span>
      </div>
      <div class="node-stat-row">
        <span class="node-stat-label">RSSI</span>
        <span class="node-stat-val">${n.rssi} dBm</span>
      </div>
      <div class="node-stat-row">
        <span class="node-stat-label">PDR</span>
        <span class="node-stat-val" style="color:${n.pdr>80?'var(--success)':n.pdr>50?'var(--warning)':'var(--danger)'}">${n.pdr}%</span>
      </div>
      <div class="node-stat-row">
        <span class="node-stat-label">SF / CR</span>
        <span class="node-stat-val">SF${n.sf} / ${n.cr}</span>
      </div>
      <div class="node-stat-row">
        <span class="node-stat-label">Sent / OK</span>
        <span class="node-stat-val">${n.packets_sent} / ${n.packets_success}</span>
      </div>
    </div>`;
  }).join('');
}

// ═════════════════════════════════════════════════════════════════════════════
//  ANALYTICS CHARTS
// ═════════════════════════════════════════════════════════════════════════════
function updateAnalytics(m) {
  pushHist('pdrTime',    m.pdr);
  pushHist('alohaTime',  m.pdr_aloha);
  pushHist('crTime',     m.collision_rate);
  pushHist('energyTime', m.avg_energy);

  const labels = hist.pdrTime.map((_, i) => i);

  if (!pdrTimeChart) {
    pdrTimeChart = new Chart(document.getElementById('pdrTimeChart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          lineDS('AgriSetu (Q-Learning)', hist.pdrTime,   '#40916C', false),
          lineDS('ALOHA Baseline',         hist.alohaTime, '#94A3B8', true),
        ]
      },
      options: chartOpts('PDR (%)', 0, 100),
    });
  } else {
    pdrTimeChart.data.labels   = labels;
    pdrTimeChart.data.datasets[0].data = [...hist.pdrTime];
    pdrTimeChart.data.datasets[1].data = [...hist.alohaTime];
    pdrTimeChart.update('none');
  }

  if (!energyChart) {
    energyChart = new Chart(document.getElementById('energyChart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          lineDS('Energy (mWh)',     hist.energyTime, '#8B5CF6', false),
          lineDS('Collision Rate (%)',hist.crTime,     '#F59E0B', false),
        ]
      },
      options: chartOpts('Value', 0),
    });
  } else {
    energyChart.data.labels   = labels;
    energyChart.data.datasets[0].data = [...hist.energyTime];
    energyChart.data.datasets[1].data = [...hist.crTime];
    energyChart.update('none');
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  BENCHMARK CHART
// ═════════════════════════════════════════════════════════════════════════════
function updateBenchmark(bm) {
  if (benchmarkChart) return;  // only draw once (static data)
  benchmarkChart = new Chart(document.getElementById('benchmarkChart'), {
    type: 'line',
    data: {
      labels: bm.densities,
      datasets: [
        lineDS('AgriSetu (Q-Learning)', bm.agrisetu_pdr, '#40916C', false),
        lineDS('Standard ALOHA',        bm.aloha_pdr,    '#94A3B8', true),
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { labels: { font: { family:'Inter', size:12 }, color:'#3D6350' } },
        tooltip: { mode:'index', intersect:false },
      },
      scales: {
        x: {
          title: { display:true, text:'Node Density (Nodes)', color:'#7A9E8A', font:{size:11} },
          grid:  { color:'#EAF4EC' },
          ticks: { color:'#7A9E8A', font:{size:11} },
          type: 'logarithmic',
        },
        y: {
          min: 0, max: 100,
          title: { display:true, text:'PDR (%)', color:'#7A9E8A', font:{size:11} },
          grid:  { color:'#EAF4EC' },
          ticks: { color:'#7A9E8A', font:{size:11}, callback: v => v+'%' },
        }
      },
      elements: { point: { radius:4, hoverRadius:6 } },
      interaction: { mode:'nearest', axis:'x', intersect:false },
    },
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  Q-LEARNING PANEL
// ═════════════════════════════════════════════════════════════════════════════
function updateRL(rl, ch) {
  setText('rlAvgReward', rl.avg_reward > 0 ? '+' + rl.avg_reward : rl.avg_reward);
  setText('rlUpdates',   rl.update_count.toLocaleString());
  setText('rlEpsilon2',  rl.epsilon.toFixed(3));
  setText('rlAlpha',     rl.alpha);

  // Live state vector display
  setText('qlStateVec',   `${ch.rssi_label[0]},${ch.sf_label[0]},${ch.cr_label[0]},${ch.entropy_label[0]}`);
  const bestAction = (rl.action_counts.indexOf(Math.max(...rl.action_counts)));
  setText('qlActionName', ACTION_NAMES[bestAction] || '—');
  setText('qlEpsilon',    rl.epsilon.toFixed(3));

  // Reward chart
  pushHist('reward', rl.avg_reward);
  const rLabels = hist.reward.map((_, i) => i);
  if (!rewardChart) {
    rewardChart = new Chart(document.getElementById('rewardChart'), {
      type: 'line',
      data: {
        labels: rLabels,
        datasets: [lineDS('Avg Reward', hist.reward, '#40916C', false)],
      },
      options: chartOpts('Avg Reward'),
    });
  } else {
    rewardChart.data.labels   = rLabels;
    rewardChart.data.datasets[0].data = [...hist.reward];
    rewardChart.update('none');
  }

  // Action distribution pie
  const totalActions = rl.action_counts.reduce((a, b) => a + b, 0) || 1;
  const pieData      = rl.action_counts.map(c => Math.round(c / totalActions * 100));
  if (!actionPieChart) {
    actionPieChart = new Chart(document.getElementById('actionPieChart'), {
      type: 'doughnut',
      data: {
        labels: ACTION_NAMES,
        datasets: [{
          data: pieData,
          backgroundColor: ['#40916C','#52B788','#74C69D','#95D5B2','#B7E4C7'],
          borderWidth: 2, borderColor: '#fff',
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { position:'bottom', labels:{ font:{family:'Inter',size:10}, color:'#3D6350', boxWidth:10 } },
        },
        cutout: '65%',
      },
    });
  } else {
    actionPieChart.data.datasets[0].data = pieData;
    actionPieChart.update('none');
  }

  // Action bars
  const bars = document.getElementById('actionBars');
  bars.innerHTML = ACTION_NAMES.map((name, i) => {
    const pct = Math.round(rl.action_counts[i] / totalActions * 100);
    return `
    <div class="action-bar-row">
      <span class="action-bar-label">A${i}</span>
      <div class="action-bar-track">
        <div class="action-bar-fill" style="width:${pct}%"></div>
      </div>
      <span class="action-bar-pct">${pct}%</span>
    </div>`;
  }).join('');

  // Q-table heatmap
  drawQTable(rl.q_table);
}

function drawQTable(qtable) {
  const canvas = document.getElementById('qtableCanvas');
  const dpr    = window.devicePixelRatio || 1;
  const W      = canvas.clientWidth;
  const H      = canvas.clientHeight || 200;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  if (!qtable || !qtable.length) return;

  const rows    = qtable.length;    // 108
  const cols    = qtable[0].length; // 5
  const cW      = W / cols;
  const cH      = H / rows;

  // Find global min/max for colour scale
  let mn = Infinity, mx = -Infinity;
  qtable.forEach(row => row.forEach(v => { if (v < mn) mn = v; if (v > mx) mx = v; }));
  const range = mx - mn || 1;

  qtable.forEach((row, r) => {
    row.forEach((val, c) => {
      const t   = (val - mn) / range;
      const red = Math.round(255 * (1 - t));
      const grn = Math.round(180 + 75 * t);
      const blu = Math.round(100 * (1 - t));
      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.fillRect(c * cW, r * cH, cW, cH);
    });
  });

  // Column labels
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.font      = 'bold 10px Inter';
  ctx.textAlign = 'center';
  ACTION_NAMES.forEach((name, c) => {
    ctx.fillText(name, c * cW + cW / 2, 14);
  });

  // Hover tooltip
  canvas.onmousemove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx   = e.clientX - rect.left;
    const my   = e.clientY - rect.top;
    const col  = Math.floor(mx / (W / cols));
    const row  = Math.floor(my / (H / rows));
    if (row >= 0 && row < rows && col >= 0 && col < cols) {
      const v = qtable[row][col];
      setText('qtableHover', `State #${row} | Action: ${ACTION_NAMES[col]} | Q-value: ${v.toFixed(4)}`);
    }
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  LOGS TABLE
// ═════════════════════════════════════════════════════════════════════════════
let logsCache = [];

function updateLogs(logs) {
  logsCache = logs;
  const tbody = document.getElementById('logsTableBody');
  if (!logs.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px">No packets yet</td></tr>';
    return;
  }
  tbody.innerHTML = logs.slice(0, 50).map(l => {
    const cls    = l.success ? 'log-row-success' : 'log-row-collision';
    const result = l.success
      ? '<span style="color:var(--success);font-weight:600">✓ Success</span>'
      : '<span style="color:var(--danger);font-weight:600">✗ Collision</span>';
    const priBg  = { normal:'#DCFCE7', warning:'#FEF3C7', critical:'#FEE2E2' }[l.priority] || '#F3F4F6';
    const priClr = { normal:'#16A34A', warning:'#D97706', critical:'#DC2626' }[l.priority] || '#6B7280';
    const ts     = new Date(l.timestamp * 1000).toLocaleTimeString('en-IN', { hour12:true });
    return `
    <tr class="${cls}">
      <td>#${l.pkt_id}</td>
      <td>Node ${l.node_id}</td>
      <td><span style="background:${priBg};color:${priClr};padding:2px 8px;border-radius:99px;font-size:10px;font-weight:600">${l.priority}</span></td>
      <td>${ACTION_NAMES[l.action] || l.action}</td>
      <td>${result}</td>
      <td>${(l.energy * 1000).toFixed(2)}</td>
      <td>${l.latency.toFixed(1)}</td>
      <td>${ts}</td>
    </tr>`;
  }).join('');
}

function exportLogs() {
  const headers = ['pkt_id','node_id','priority','action','success','energy','latency','timestamp'];
  const rows    = logsCache.map(l => headers.map(h => l[h]).join(','));
  const csv     = [headers.join(','), ...rows].join('\n');
  const blob    = new Blob([csv], { type:'text/csv' });
  const url     = URL.createObjectURL(blob);
  const a       = Object.assign(document.createElement('a'), { href:url, download:'agrisetu_logs.csv' });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  toast('Logs exported as CSV', 'success');
}

// ═════════════════════════════════════════════════════════════════════════════
//  SPARKLINES (mini inline charts)
// ═════════════════════════════════════════════════════════════════════════════
function makeSparkline(id, color) {
  return new Chart(document.getElementById(id), {
    type: 'line',
    data: { labels: [], datasets: [{ data: [], borderColor: color, borderWidth: 1.5,
      fill: true, backgroundColor: color + '22', tension: 0.4,
      pointRadius: 0, pointHoverRadius: 0 }] },
    options: {
      responsive: false, maintainAspectRatio: false,
      animation: false,
      plugins: { legend:{ display:false }, tooltip:{ enabled:false } },
      scales: { x:{ display:false }, y:{ display:false } },
    }
  });
}

function updateSparkline(chart, data, color) {
  if (!chart) return;
  chart.data.labels   = data.map((_, i) => i);
  chart.data.datasets[0].data          = [...data];
  chart.data.datasets[0].borderColor   = color;
  chart.data.datasets[0].backgroundColor = color + '22';
  chart.update('none');
}

// ═════════════════════════════════════════════════════════════════════════════
//  CHART HELPERS
// ═════════════════════════════════════════════════════════════════════════════
function lineDS(label, data, color, dashed) {
  return {
    label, data: [...data], borderColor: color, borderWidth: 2,
    backgroundColor: color + '18',
    fill: true, tension: 0.4,
    pointRadius: 0, pointHoverRadius: 4,
    borderDash: dashed ? [5,5] : [],
  };
}

function chartOpts(yLabel, yMin = undefined, yMax = undefined) {
  const yScale = {
    grid:  { color:'#EAF4EC' },
    ticks: { color:'#7A9E8A', font:{ family:'Inter', size:11 } },
    title: { display:!!yLabel, text:yLabel, color:'#7A9E8A', font:{size:11} },
  };
  if (yMin !== undefined) yScale.min = yMin;
  if (yMax !== undefined) yScale.max = yMax;
  return {
    responsive: true, maintainAspectRatio: false,
    animation: { duration: 200 },
    plugins: {
      legend: { labels:{ font:{ family:'Inter', size:11 }, color:'#3D6350', boxWidth:12 } },
      tooltip: { mode:'index', intersect:false, bodyFont:{ family:'Inter', size:11 } },
    },
    scales: {
      x: { grid:{ color:'#EAF4EC' }, ticks:{ color:'#7A9E8A', font:{ family:'Inter', size:10 }, maxTicksLimit:8 } },
      y: yScale,
    },
    interaction: { mode:'nearest', axis:'x', intersect:false },
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  HARDWARE / ESP32 SERIAL BRIDGE
// ═════════════════════════════════════════════════════════════════════════════

// Update HW status badge from every snapshot
function updateHardwareStatus(hw) {
  if (!hw) return;
  const badge = document.getElementById('hwStatusBadge');
  const info  = document.getElementById('hwStatusInfo');
  const btnC  = document.getElementById('btnHwConnect');
  const btnD  = document.getElementById('btnHwDisconnect');

  if (badge) {
    badge.textContent = hw.connected ? 'Connected' : 'Disconnected';
    badge.style.background = hw.connected ? '#DCFCE7' : '#FEE2E2';
    badge.style.color      = hw.connected ? '#16A34A' : '#DC2626';
  }
  if (info) {
    info.style.display = hw.connected ? 'block' : 'none';
    setText('hwInfoPort', hw.port || '—');
    setText('hwInfoBaud', hw.baud || '—');
    setText('hwInfoRx',   hw.rx_count ?? 0);
    setText('hwInfoLast', hw.last_rx_sec != null ? `${hw.last_rx_sec}s ago` : '—');
    setText('hwInfoErr',  hw.err_count ?? 0);
    setText('hwInfoQ',    hw.queue_depth ?? 0);
    const errEl = document.getElementById('hwInfoError');
    if (errEl) {
      errEl.style.display = hw.error ? 'block' : 'none';
      errEl.textContent   = hw.error || '';
    }
  }
  if (btnC) btnC.style.display = hw.connected ? 'none'  : '';
  if (btnD) btnD.style.display = hw.connected ? ''      : 'none';
}

async function scanPorts() {
  const sel = document.getElementById('sComPort');
  if (!sel) return;
  toast('Scanning serial ports…');
  try {
    const r    = await fetch(API + '/api/hardware/ports');
    const data = await r.json();
    const ports = data.ports || [];
    sel.innerHTML = '<option value="">-- Select Port --</option>' +
      ports.map(p => `<option value="${p.port}">${p.port} — ${p.description}</option>`).join('');
    toast(ports.length ? `${ports.length} port(s) found` : 'No serial ports found', ports.length ? 'success' : 'warning');
  } catch (_) {
    toast('Cannot reach backend', 'error');
  }
}

async function hwConnect() {
  const port    = document.getElementById('sComPort')?.value;
  const baud    = parseInt(document.getElementById('sBaud')?.value) || 115200;
  const hwMode  = document.getElementById('sHwMode')?.checked || false;
  if (!port) { toast('Select a COM port first', 'warning'); return; }

  const r = await apiPost('/api/hardware/connect', { port, baud, hw_mode: hwMode });
  if (r?.ok) {
    toast(`Connected to ${port} at ${baud} baud`, 'success');
    updateHardwareStatus(r.status);
  } else {
    toast(`Connection failed: ${r?.status?.error || 'Unknown error'}`, 'error');
  }
}

async function hwDisconnect() {
  const r = await apiPost('/api/hardware/disconnect', {});
  if (r?.ok) {
    toast('ESP32 disconnected', 'warning');
    updateHardwareStatus(r.status);
  }
}

// Patch updateAll to also handle hardware field
const _origUpdateAll = updateAll;
window.updateAll = function(s) {
  _origUpdateAll(s);
  if (s.hardware) updateHardwareStatus(s.hardware);
};


async function apiPost(path, body) {
  try {
    const r = await fetch(API + path, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(body)
    });
    return await r.json();
  } catch (e) {
    toast('Backend not reachable', 'error');
  }
}

function ctrlStart()  { apiPost('/api/control', {action:'start'}).then(() => toast('Simulation started','success')); }
function ctrlStop()   { apiPost('/api/control', {action:'stop'}).then(() => toast('Simulation paused','warning')); }
function ctrlReset()  { apiPost('/api/control', {action:'reset'}).then(() => toast('Simulation reset','warning')); }

function triggerCritical() {
  apiPost('/api/trigger/critical', {}).then(() => toast('Critical alert injected!','error'));
}

function saveSettings() {
  const nodeCount = parseInt(document.getElementById('sNodeCount').value) || 20;
  const speed     = parseFloat(document.getElementById('sSimSpeed').value) || 1.0;

  apiPost('/api/control', {action:'set_nodes', count: nodeCount});
  apiPost('/api/control', {action:'set_speed', speed});
  apiPost('/api/settings/rl', {
    alpha:         parseFloat(document.getElementById('sAlpha').value),
    gamma:         parseFloat(document.getElementById('sGamma').value),
    epsilon_decay: parseFloat(document.getElementById('sEpsDecay').value),
    w_delivery:    parseFloat(document.getElementById('sWDelivery').value),
    w_energy:      parseFloat(document.getElementById('sWEnergy').value),
    w_urgency:     parseFloat(document.getElementById('sWUrgency').value),
  }).then(() => toast('Settings saved!','success'));
}

// ═════════════════════════════════════════════════════════════════════════════
//  SIDEBAR NAVIGATION — active state on scroll
// ═════════════════════════════════════════════════════════════════════════════
const SECTIONS = ['overview','network','alerts','nodes','analytics','benchmark','qlearning','logs','settings'];

function scrollTo(id) {
  document.getElementById(id)?.scrollIntoView({ behavior:'smooth', block:'start' });
  setActiveNav(id);
  return false;
}

function setActiveNav(id) {
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('href') === '#' + id);
  });
}

// Intersection Observer for active nav
const observer = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (e.isIntersecting) setActiveNav(e.target.id);
  });
}, { rootMargin: '-50% 0px -50% 0px' });

SECTIONS.forEach(id => {
  const el = document.getElementById(id);
  if (el) observer.observe(el);
});

// ═════════════════════════════════════════════════════════════════════════════
//  TOAST
// ═════════════════════════════════════════════════════════════════════════════
function toast(msg, type = '') {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className   = `toast ${type}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity='0'; t.style.transition='opacity .3s'; setTimeout(()=>t.remove(), 300); }, 3000);
}

// ═════════════════════════════════════════════════════════════════════════════
//  HELPERS
// ═════════════════════════════════════════════════════════════════════════════
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

// ═════════════════════════════════════════════════════════════════════════════
//  INIT
// ═════════════════════════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
  // Init sparklines
  sparkPDR    = makeSparkline('sparkPDR',    '#3B82F6');
  sparkCR     = makeSparkline('sparkCR',     '#F59E0B');
  sparkEnergy = makeSparkline('sparkEnergy', '#8B5CF6');
  sparkNodes  = makeSparkline('sparkNodes',  '#22C55E');

  // Connect WebSocket
  connectWS();

  // Sidebar toggle
  const sidebarToggle = document.getElementById('sidebarToggle');
  const sidebar = document.getElementById('sidebar');
  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
      document.body.classList.toggle('sidebar-collapsed');
    });
  }

  // Fallback polling if WS fails after 5s
  setTimeout(() => {
    if (!state) {
      fetch(API + '/api/snapshot')
        .then(r => r.json())
        .then(d => { state = d; updateAll(d); })
        .catch(() => {});
    }
  }, 5000);

  toast('Dashboard loaded — connecting to backend…');
});

// Expose globals for inline onclick
window.scrollTo    = scrollTo;
window.ctrlStart   = ctrlStart;
window.ctrlStop    = ctrlStop;
window.ctrlReset   = ctrlReset;
window.saveSettings    = saveSettings;
window.exportLogs      = exportLogs;
window.triggerCritical = triggerCritical;
window.toast           = toast;
window.scanPorts       = scanPorts;
window.hwConnect       = hwConnect;
window.hwDisconnect    = hwDisconnect;
