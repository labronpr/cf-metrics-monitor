/**
 * Staffing Deviations - Control Room
 * Multi-site monitoring with inline graphs for WIP, Scanned, Pick deviations.
 */
(function() {
  'use strict';

  // ─── State ───
  var state = {
    sites: [],
    region: 'NA',
    siteData: {},       // { SITE: { activePlan, kpiMetrics, timestamp, history[] } }
    running: false,
    refreshInterval: null,
    refreshSeconds: 300, // 5 min default
    countdown: 0
  };

  var $id = document.getElementById.bind(document);

  // ─── Toast ───
  function toast(msg, type) {
    var container = $id('toastContainer');
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(function() { el.remove(); }, 4000);
  }

  // ─── Modal ───
  function openModal() { $id('siteModal').style.display = 'flex'; renderFcGrid(); updateFcCount(); }
  function closeModal() { $id('siteModal').style.display = 'none'; }

  $id('btnSelectSites').addEventListener('click', openModal);
  $id('btnGetStarted').addEventListener('click', openModal);
  $id('modalClose').addEventListener('click', closeModal);
  $id('btnCancel').addEventListener('click', closeModal);

  // ─── FC Master List (NA AR sortable sites) ───
  var FC_LIST = [
    'ABQ1','ACY1','AGS1','AKC1','ATL2','AUS2','AUS3','AVP3',
    'BDL2','BDL3','BDL4','BFI4','BFL1','BHM1','BOI2','BOS3',
    'BTR1','BWI2','CLE2','CLE3','CLT4','CMH1','CMH4','DAB2',
    'DAL3','DCA1','DEN3','DEN4','DEN9','DET3','DET6','DFW7',
    'DSM5','DTW1','ELP1','EWR4','EWR9','FAT1','FSD1','FTW6',
    'FTY3','FWA6','GEG1','GRR1','GSP1','HOU2','HOU8','IAH1',
    'ICT2','IND2','IND9','JAX2','JAX3','JFK8','JVL1','LAS2',
    'LAX9','LFT1','LGA9','LIT1','LUK2','MCI5','MCO2','MDT1',
    'MDW2','MDW7','MEM5','MIA5','MKE5','MLI1','MSP4','OAK3',
    'OKC1','OMA2','ONT2','ONT6','ORF3','ORF4','PHL4','PHL6',
    'PHX3','PHX5','PIT2','RDU1','RIC4','RNO4','ROC1','SAT2',
    'SAV3','SBD1','SCK4','SDF4','SDF8','SJC7','SLC2','SMF3',
    'STL4','SYR1','TEB3','TPA1','TPA2','TUL2','TUS2'
  ].sort();

  var selectedFcs = new Set(state.sites);

  function renderFcGrid(filter) {
    var grid = $id('fcGrid');
    var search = (filter || '').toUpperCase();
    var html = '';
    FC_LIST.forEach(function(fc) {
      if (search && fc.indexOf(search) === -1) return;
      var checked = selectedFcs.has(fc) ? 'checked' : '';
      var selClass = selectedFcs.has(fc) ? ' selected' : '';
      html += '<label class="fc-item' + selClass + '"><input type="checkbox" value="' + fc + '" ' + checked + '><span>' + fc + '</span></label>';
    });
    grid.innerHTML = html;

    // Attach change listeners
    grid.querySelectorAll('input[type="checkbox"]').forEach(function(cb) {
      cb.addEventListener('change', function() {
        if (cb.checked) selectedFcs.add(cb.value);
        else selectedFcs.delete(cb.value);
        cb.parentElement.classList.toggle('selected', cb.checked);
        updateFcCount();
      });
    });
  }

  function updateFcCount() {
    $id('fcSelectedCount').textContent = selectedFcs.size + ' selected';
  }

  $id('fcSearch').addEventListener('input', function() { renderFcGrid(this.value); });

  $id('btnSelectAll').addEventListener('click', function() {
    FC_LIST.forEach(function(fc) { selectedFcs.add(fc); });
    renderFcGrid($id('fcSearch').value);
    updateFcCount();
  });

  $id('btnClearAll').addEventListener('click', function() {
    selectedFcs.clear();
    renderFcGrid($id('fcSearch').value);
    updateFcCount();
  });

  $id('btnApply').addEventListener('click', function() {
    state.sites = Array.from(selectedFcs).sort();
    closeModal();
    saveSites();
    fetchAllSites();
  });

  // Paste FCs
  $id('btnApplyText').addEventListener('click', function() {
    var text = $id('pasteFcs').value.trim().toUpperCase();
    if (!text) return;
    var fcs = text.split(/[,\s\n]+/).filter(function(s) { return s.length >= 3 && s.length <= 4; });
    fcs.forEach(function(fc) { selectedFcs.add(fc); });
    $id('pasteFcs').value = '';
    renderFcGrid($id('fcSearch').value);
    updateFcCount();
  });

  // ─── Presets ───
  function getPresets() {
    try { return JSON.parse(localStorage.getItem('sd_presets') || '{}'); } catch(e) { return {}; }
  }
  function savePresets(presets) { localStorage.setItem('sd_presets', JSON.stringify(presets)); }

  function renderPresetDropdown() {
    var presets = getPresets();
    var sel = $id('presetSelect');
    sel.innerHTML = '<option value="">— Select Preset —</option>';
    Object.keys(presets).sort().forEach(function(name) {
      sel.innerHTML += '<option value="' + name + '">' + name + ' (' + presets[name].length + ')</option>';
    });
  }

  $id('btnSavePreset').addEventListener('click', function() {
    var name = $id('presetName').value.trim();
    if (!name) { toast('Enter a preset name', 'error'); return; }
    var presets = getPresets();
    presets[name] = Array.from(selectedFcs);
    savePresets(presets);
    $id('presetName').value = '';
    renderPresetDropdown();
    toast('Preset "' + name + '" saved', 'success');
  });

  $id('btnLoadPreset').addEventListener('click', function() {
    var name = $id('presetSelect').value;
    if (!name) return;
    var presets = getPresets();
    if (presets[name]) {
      selectedFcs = new Set(presets[name]);
      renderFcGrid($id('fcSearch').value);
      updateFcCount();
      toast('Loaded "' + name + '"', 'success');
    }
  });

  $id('btnDeletePreset').addEventListener('click', function() {
    var name = $id('presetSelect').value;
    if (!name) return;
    var presets = getPresets();
    delete presets[name];
    savePresets(presets);
    renderPresetDropdown();
    toast('Deleted "' + name + '"', 'info');
  });

  renderPresetDropdown();

  // ─── Persistence ───
  function saveSites() {
    localStorage.setItem('sd_sites', JSON.stringify(state.sites));
    localStorage.setItem('sd_region', state.region);
  }
  function loadSites() {
    try {
      var saved = localStorage.getItem('sd_sites');
      if (saved) state.sites = JSON.parse(saved);
      var region = localStorage.getItem('sd_region');
      if (region) { state.region = region; $id('cfgRegion').value = region; }
    } catch(e) {}
  }

  // ─── Start/Stop ───
  $id('btnStartStop').addEventListener('click', function() {
    if (state.running) {
      stopAutoRefresh();
    } else {
      startAutoRefresh();
    }
  });

  function startAutoRefresh() {
    if (state.sites.length === 0) {
      toast('Select FCs first', 'error');
      return;
    }
    state.running = true;
    var btn = $id('btnStartStop');
    btn.textContent = 'STOP';
    btn.className = 'btn btn-danger btn-sm';
    fetchAllSites();
    state.countdown = state.refreshSeconds;
    state.refreshInterval = setInterval(function() {
      state.countdown--;
      updateTimer();
      if (state.countdown <= 0) {
        state.countdown = state.refreshSeconds;
        fetchAllSites();
      }
    }, 1000);
  }

  function stopAutoRefresh() {
    state.running = false;
    var btn = $id('btnStartStop');
    btn.textContent = 'START';
    btn.className = 'btn btn-success btn-sm';
    if (state.refreshInterval) {
      clearInterval(state.refreshInterval);
      state.refreshInterval = null;
    }
    $id('refreshTimer').textContent = 'NEXT REFRESH: --:--';
  }

  function updateTimer() {
    var m = Math.floor(state.countdown / 60);
    var s = state.countdown % 60;
    $id('refreshTimer').textContent = 'NEXT REFRESH: ' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
  }

  // ─── Fetch All Sites ───
  function fetchAllSites() {
    if (state.sites.length === 0) return;
    state.region = $id('cfgRegion').value;
    saveSites();

    $id('cntSites').textContent = state.sites.length;

    state.sites.forEach(function(site) {
      fetchSiteData(site);
    });

    renderGrid();
  }

  function fetchSiteData(site) {
    if (!window.StaffBridge.isReady()) {
      toast('Bridge not connected', 'error');
      return;
    }

    // Mark as loading
    if (!state.siteData[site]) {
      state.siteData[site] = { loading: true, error: null, activePlan: null, kpiMetrics: null, timestamp: null, history: [] };
    } else {
      state.siteData[site].loading = true;
      state.siteData[site].error = null;
    }
    renderSiteCard(site);

    // Fetch data with staggered calls to avoid Chrome connection throttling
    var fetchPromises = [
      window.StaffBridge.call('SD_GET_ACTIVE_PLAN', { siteId: site, region: state.region }, 45000),
      window.StaffBridge.call('SD_GET_KPI_METRICS', { siteId: site, region: state.region }, 45000)
    ];

    Promise.all(fetchPromises).then(function(coreResults) {
      var sd = state.siteData[site];
      sd.activePlan = coreResults[0];
      sd.kpiMetrics = coreResults[1];
      sd.timestamp = new Date();
      sd.loading = false;
      sd.error = null;

      // Render immediately with core data
      var metrics = extractAllMetrics(sd);
      sd.history.push({ time: sd.timestamp, metrics: metrics });
      if (sd.history.length > 30) sd.history.shift();
      renderSiteCard(site);
      updateTopCounters();

      // Then fetch secondary data (scanned, pick, risk) without blocking render
      window.StaffBridge.call('SD_RODEO_SCANNED', { siteId: site, region: state.region }, 30000)
        .then(function(r) { sd.rodeoScanned = r; renderSiteCard(site); })
        .catch(function() {});

      window.StaffBridge.call('SD_PICK_DEVIATION', { siteId: site, region: state.region }, 30000)
        .then(function(r) { sd.pickDeviation = r; renderSiteCard(site); })
        .catch(function() {});

      window.StaffBridge.call('SD_CRISP_RISK', { siteId: site, region: state.region }, 30000)
        .then(function(r) { sd.crispRisk = r; renderSiteCard(site); })
        .catch(function() {});

    }).catch(function(err) {
      var sd = state.siteData[site];
      sd.loading = false;
      sd.error = err.message;
      renderSiteCard(site);
    });
  }

  // ─── Metrics Extraction ───
  function extractAllMetrics(sd) {
    var plan = sd.activePlan || {};
    var kpi = sd.kpiMetrics || {};

    // Extract planned headcounts from processPathCapacities (current interval)
    var plannedByCategory = extractPlannedFromCapacities(plan.processPathCapacities || []);

    // Extract backlog/buffer data from KPI metrics
    var bufferData = extractBufferData(kpi);

    var wip = {
      planned: plannedByCategory.wip.totalHc,
      actual: plannedByCategory.wip.totalHc + (bufferData.wipDeviation || 0), // Approximate actual from buffer state
      deviation: bufferData.wipDeviation || 0,
      groups: plannedByCategory.wip.groups,
      bufferData: bufferData
    };
    var scanned = {
      planned: plannedByCategory.scanned.totalHc,
      actual: plannedByCategory.scanned.totalHc, // FMC doesn't give actual scanned HC directly
      deviation: 0,
      groups: plannedByCategory.scanned.groups
    };
    var pick = {
      planned: plannedByCategory.pick.totalHc,
      actual: plannedByCategory.pick.totalHc, // Will be updated if we get actual data
      deviation: 0,
      groups: plannedByCategory.pick.groups
    };

    return { wip: wip, scanned: scanned, pick: pick, bufferData: bufferData };
  }

  /**
   * Extract planned headcounts from FMC processPathCapacities.
   * Finds the current time interval and returns HC for each process.
   * Categories:
   *   PICK = PICK_AR, PICK_MANUAL
   *   WIP = INDUCT, AFE_REBIN, REBIN
   *   SCANNED = AFE_PACK, PACK
   */
  function extractPlannedFromCapacities(capacities) {
    var now = new Date();
    var result = {
      pick: { totalHc: 0, groups: [] },
      wip: { totalHc: 0, groups: [] },
      scanned: { totalHc: 0, groups: [] }
    };

    if (!Array.isArray(capacities)) return result;

    capacities.forEach(function(ppCap) {
      var ppName = ppCap.name || '';
      var processes = ppCap.processes || [];

      processes.forEach(function(proc) {
        var procName = proc.name || '';
        var caps = proc.capacity || [];
        var currentCap = findCurrentInterval(caps, now);
        if (!currentCap) {
          currentCap = caps.find(function(c) { return c.headcount > 0; }) || caps[0];
        }
        if (!currentCap) return;

        var hc = currentCap.headcount || 0;
        var rate = currentCap.rate || 0;
        if (hc === 0 && rate === 0) return; // Skip empty intervals

        // Categorize by PROCESS name, not PP name
        var category = categorizeProcess(procName);
        var displayName = ppName + ':' + procName;

        result[category].totalHc += hc;
        result[category].groups.push({
          name: displayName,
          planned: hc,
          actual: hc,
          rate: rate
        });
      });
    });

    return result;
  }

  /**
   * Categorize by the actual process name within a PP
   * PICK = PICK_AR, PICK_MANUAL
   * WIP = INDUCT, AFE_REBIN, REBIN
   * SCANNED = AFE_PACK, PACK
   */
  function categorizeProcess(procName) {
    var u = (procName || '').toUpperCase();
    if (u.indexOf('PICK') !== -1) return 'pick';
    if (u.indexOf('INDUCT') !== -1 || u === 'AFE_REBIN' || u === 'REBIN') return 'wip';
    if (u.indexOf('PACK') !== -1) return 'scanned';
    return 'wip'; // default
  }

  /**
   * Find the capacity entry whose interval contains the current time
   */
  function findCurrentInterval(caps, now) {
    for (var i = 0; i < caps.length; i++) {
      var interval = caps[i].interval || '';
      var parts = interval.split('/');
      if (parts.length === 2) {
        var start = new Date(parts[0]);
        var end = new Date(parts[1]);
        if (now >= start && now <= end) {
          return caps[i];
        }
      }
    }
    return null;
  }

  /**
   * Extract buffer/backlog data from KPI metrics
   * Uses processPathBufferPerInterval for real max/min buffer ranges
   */
  function extractBufferData(kpi) {
    var result = {
      processPathBacklogs: [],
      totalWip: 0,
      totalMaxBuffer: 0,
      totalMinBuffer: 0,
      totalTarget: 0,
      status: 'STANDARD', // OVER, UNDER, STANDARD
      unitsOver: 0,
      unitsUnder: 0,
      pctOfMax: 0
    };

    if (!kpi || !kpi.flowKpiOutput) return result;

    var flow = kpi.flowKpiOutput;
    var projected = flow.projectedBacklogAndBufferValues || {};

    // Get buffer limits from processPathBufferPerInterval (current interval)
    var bufferIntervals = projected.processPathBufferPerInterval || [];
    var currentBuffer = bufferIntervals.length > 0 ? bufferIntervals[0] : null;

    if (currentBuffer && currentBuffer.bufferValues) {
      currentBuffer.bufferValues.forEach(function(bv) {
        var pp = bv.processPath || '';
        var projectedVal = bv.projected || 0;
        var maxVal = (bv.optimalBufferRange && bv.optimalBufferRange.max) || 0;
        var minVal = (bv.optimalBufferRange && bv.optimalBufferRange.min) || 0;
        var target = bv.target || 0;

        // Skip PPs with no real data (deviation = 2147483647 means no buffer set)
        if (bv.deviation === 2147483647 && maxVal === 0 && minVal === 0) {
          // Still count projected WIP but not buffer limits
          result.totalWip += projectedVal;
          result.processPathBacklogs.push({
            processPath: pp,
            projected: projectedVal,
            max: 0,
            min: 0,
            target: 0,
            status: projectedVal > 0 ? 'NO_BUFFER' : 'INACTIVE'
          });
          return;
        }

        result.totalWip += projectedVal;
        result.totalMaxBuffer += maxVal;
        result.totalMinBuffer += minVal;
        result.totalTarget += target;

        var ppStatus = 'STANDARD';
        if (maxVal > 0 && projectedVal > maxVal) ppStatus = 'OVER';
        else if (minVal > 0 && projectedVal < minVal) ppStatus = 'UNDER';

        result.processPathBacklogs.push({
          processPath: pp,
          projected: projectedVal,
          max: maxVal,
          min: minVal,
          target: target,
          status: ppStatus
        });
      });
    }

    // Calculate overall status
    if (result.totalMaxBuffer > 0 && result.totalWip > result.totalMaxBuffer) {
      result.status = 'OVER';
      result.unitsOver = result.totalWip - result.totalMaxBuffer;
    } else if (result.totalMinBuffer > 0 && result.totalWip < result.totalMinBuffer) {
      result.status = 'UNDER';
      result.unitsUnder = result.totalMinBuffer - result.totalWip;
    }

    result.pctOfMax = result.totalMaxBuffer > 0 ? Math.round((result.totalWip / result.totalMaxBuffer) * 100) : 0;

    return result;
  }

  /**
   * Categorize a process path name (used for buffer data which only has PP names)
   */
  function categorizeProcessPath(name) {
    var u = (name || '').toUpperCase();
    if (u === 'PICK') return 'pick';
    // Everything else is WIP for buffer purposes (buffers are pre-pack)
    return 'wip';
  }

  // ─── Render Grid ───
  function renderGrid() {
    var grid = $id('siteGrid');
    grid.innerHTML = '';
    state.sites.forEach(function(site) {
      var card = document.createElement('div');
      card.className = 'site-card';
      card.id = 'card-' + site;
      grid.appendChild(card);
      renderSiteCard(site);
      attachCardClick(site);
    });
  }

  function renderSiteCard(site) {
    var card = document.getElementById('card-' + site);
    if (!card) return;

    var sd = state.siteData[site];
    if (!sd) {
      card.className = 'site-card';
      card.innerHTML = buildCardLoading(site);
      return;
    }

    if (sd.loading) {
      card.className = 'site-card loading';
      card.innerHTML = buildCardLoading(site);
      return;
    }

    if (sd.error) {
      card.className = 'site-card error';
      card.innerHTML = buildCardError(site, sd.error);
      return;
    }

    var metrics = extractAllMetrics(sd);
    var totalDev = metrics.wip.deviation + metrics.scanned.deviation + metrics.pick.deviation;
    var statusClass = Math.abs(totalDev) > 5 ? 'critical' : Math.abs(totalDev) > 2 ? 'warn' : 'ok';

    card.className = 'site-card';
    card.innerHTML = buildCardContent(site, sd, metrics, statusClass);

    // Draw mini chart
    drawMiniChart(site, sd.history);
  }

  function buildCardLoading(site) {
    return '<div class="site-card-header"><span class="site-card-name">' + site + '</span></div>' +
      '<div class="site-card-body"><div class="loading-state"><div class="spinner"></div>Loading...</div></div>';
  }

  function buildCardError(site, error) {
    return '<div class="site-card-header"><span class="site-card-name">' + site + '</span><span class="site-card-status critical">ERROR</span></div>' +
      '<div class="site-card-body"><div style="color:var(--red);font-size:10px;padding:8px 0;">' + error.substring(0, 80) + '</div></div>';
  }

  function buildCardContent(site, sd, metrics, statusClass) {
    var timeStr = sd.timestamp ? sd.timestamp.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '--';
    var statusLabel = statusClass === 'ok' ? 'ON PLAN' : statusClass === 'warn' ? 'DEVIATION' : 'CRITICAL';

    var html = '<div class="site-card-header">';
    html += '<span class="site-card-name">' + site + '</span>';
    html += '<span class="site-card-time">' + timeStr + '</span>';
    html += '<span class="site-card-status ' + statusClass + '">' + statusLabel + '</span>';
    html += '</div>';
    html += '<div class="site-card-body">';

    // Left column: WIP + Scanned
    html += '<div class="card-col">';
    html += '<div class="card-section-label">WIP BUFFER</div>';
    html += buildWipBufferDisplay(metrics.wip);
    html += '<div class="card-section-label" style="margin-top:6px;">SCANNED</div>';
    html += buildCompactDevRow(metrics.scanned, sd);
    html += '</div>';

    // Vertical divider
    html += '<div class="card-divider"></div>';

    // Right column: Pick + Risk
    html += '<div class="card-col">';
    html += '<div class="card-section-label">PICK FLOORS</div>';
    html += buildPickBarGraph(metrics.pick, sd);
    html += '<div class="card-section-label" style="margin-top:6px;">RISK</div>';
    html += buildRiskDisplay(sd);
    html += '</div>';

    html += '</div>';
    return html;
  }

  /**
   * WIP Buffer display: shows actual vs buffer limits with units over/under and %
   */
  function buildWipBufferDisplay(wipData) {
    var bufferData = wipData.bufferData || {};
    var totalWip = bufferData.totalWip || 0;
    var maxBuffer = bufferData.totalMaxBuffer || 0;
    var minBuffer = bufferData.totalMinBuffer || 0;
    var status = bufferData.status || 'STANDARD';

    if (totalWip === 0 && maxBuffer === 0) {
      return '<div style="font-size:9px;color:var(--text-dim);padding:2px 0;">No buffer data available</div>';
    }

    var pctOfMax = bufferData.pctOfMax || 0;
    var statusColor = status === 'OVER' ? 'red' : status === 'UNDER' ? 'yellow' : 'green';
    var statusText = '';

    if (status === 'OVER') {
      // Percentage over max buffer
      var pctOverMax = maxBuffer > 0 ? Math.round(((totalWip - maxBuffer) / maxBuffer) * 100) : 0;

      // Escalation thresholds based on % over max
      if (pctOverMax >= 20) { statusText = 'PICK THROTTLE (+' + pctOverMax + '%)'; statusColor = 'darkred'; }
      else if (pctOverMax >= 15) { statusText = '+15% CRITICAL (+' + pctOverMax + '%)'; statusColor = 'red'; }
      else if (pctOverMax >= 10) { statusText = '+10% ELEVATED (+' + pctOverMax + '%)'; statusColor = 'orange'; }
      else if (pctOverMax >= 5) { statusText = '+5% WARNING (+' + pctOverMax + '%)'; statusColor = 'yellow'; }
      else { statusText = 'OVER (+' + pctOverMax + '%)'; statusColor = 'lightgreen'; }
    } else if (status === 'UNDER') {
      var pctUnderMin = minBuffer > 0 ? Math.round(((totalWip - minBuffer) / minBuffer) * 100) : 0;
      statusText = 'BELOW (' + pctUnderMin + '%)';
    } else {
      statusText = 'IN STANDARD';
    }

    var html = '<div class="wip-buffer-display">';

    // Status message with percentage
    html += '<div class="wip-status-line">';
    html += '<span class="wip-val">' + totalWip.toLocaleString() + ' units</span>';
    html += '<span class="wip-status-badge ' + statusColor + '">' + statusText + ' (' + pctOfMax + '%)</span>';
    html += '</div>';

    // Min/Max reference
    html += '<div class="wip-buffer-ref">';
    html += '<span>Min: ' + minBuffer.toLocaleString() + '</span>';
    html += '<span>Max: ' + maxBuffer.toLocaleString() + '</span>';
    html += '</div>';

    // Show PPs that are OVER or UNDER
    var ppIssues = (bufferData.processPathBacklogs || []).filter(function(pp) {
      return pp.status === 'OVER' || pp.status === 'UNDER';
    }).slice(0, 4);
    if (ppIssues.length > 0) {
      html += '<div class="wip-pp-list">';
      ppIssues.forEach(function(pp) {
        var ppColor = pp.status === 'OVER' ? 'red' : 'yellow';
        var ppDev = pp.status === 'OVER' ? '+' + (pp.projected - pp.max).toLocaleString() : '-' + (pp.min - pp.projected).toLocaleString();
        html += '<div class="wip-pp-row"><span class="wip-pp-name">' + pp.processPath + '</span>';
        html += '<span class="wip-pp-val ' + ppColor + '">' + pp.projected.toLocaleString() + ' (' + ppDev + ')</span></div>';
      });
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  /**
   * Scanned display: shows MonitorPortal scanned units with escalation levels
   */
  function buildCompactDevRow(data, sd) {
    var rodeo = (sd && sd.rodeoScanned) || null;

    if (rodeo && rodeo.totalScanned > 0) {
      var total = rodeo.totalScanned;

      // Escalation level determination
      var escLevel = '';
      var escColor = '';
      if (total >= 12000) { escLevel = 'CRITICAL — @channel → Pick Throttle'; escColor = '#ff3333'; }
      else if (total >= 10000) { escLevel = 'GM / Central Flow Program Mgr'; escColor = '#ff6699'; }
      else if (total >= 7500) { escLevel = 'Sr Ops (L7) / Central Flow Exec Mgr'; escColor = '#ffff66'; }
      else if (total >= 5000) { escLevel = 'OB Ops (L6) / Ship Dock (L6) / CF Lead'; escColor = '#ffcc44'; }
      else if (total >= 2500) { escLevel = 'Standard Flow POC'; escColor = '#ddaa00'; }

      // Show Rodeo scanned units
      var html = '<div class="scanned-display">';
      html += '<div class="scanned-total">' + total.toLocaleString() + ' units scanned</div>';

      // Escalation badge
      if (escLevel) {
        html += '<div class="esc-badge" style="background:' + escColor + ';color:#000;">' + escLevel + '</div>';
      }

      // Per-PP breakdown if available
      var ppKeys = Object.keys(rodeo.byProcessPath || {});
      if (ppKeys.length > 0) {
        html += '<div class="wip-pp-list">';
        ppKeys.sort(function(a, b) { return (rodeo.byProcessPath[b] || 0) - (rodeo.byProcessPath[a] || 0); });
        ppKeys.slice(0, 5).forEach(function(pp) {
          var count = rodeo.byProcessPath[pp];
          var pct = total > 0 ? Math.round((count / total) * 100) : 0;
          html += '<div class="wip-pp-row"><span class="wip-pp-name">' + pp + '</span>';
          html += '<span class="wip-pp-val">' + count.toLocaleString() + ' (' + pct + '%)</span></div>';
        });
        html += '</div>';
      }
      html += '</div>';
      return html;
    }

    // Fallback: show headcount data if no scanned data
    var dev = data.deviation;
    var devClass = dev > 2 ? 'red' : dev < -2 ? 'yellow' : 'green';
    var devStr = (dev >= 0 ? '+' : '') + dev;
    var pct = data.planned > 0 ? Math.round((dev / data.planned) * 100) : 0;
    var pctStr = (pct >= 0 ? '+' : '') + pct + '%';

    var html = '<div class="compact-dev-row">';
    html += '<span class="cdr-planned">' + data.planned + ' plan</span>';
    html += '<span class="cdr-actual">' + data.actual + ' actual</span>';
    html += '<span class="cdr-dev ' + devClass + '">' + devStr + ' (' + pctStr + ')</span>';
    html += '</div>';
    return html;
  }

  /**
   * Pick bar graph: shows per-floor deviation from MonitorPortal data
  /**
   * Risk display: shows highest risk process paths from CRISP
   */
  function buildRiskDisplay(sd) {
    var crisp = (sd && sd.crispRisk) || null;
    if (!crisp || !crisp.paths || crisp.paths.length === 0) {
      return '<div style="font-size:9px;color:var(--text-dim);">No risk data</div>';
    }

    var html = '<div class="risk-display">';
    crisp.paths.slice(0, 4).forEach(function(p) {
      var riskColor = p.riskPct >= 95 ? 'red' : p.riskPct >= 85 ? 'yellow' : 'green';
      var trbBadge = p.hasTrb ? ' <span class="trb-badge">TRB</span>' : '';
      html += '<div class="risk-row">';
      html += '<span class="risk-pp">' + p.processPath + trbBadge + '</span>';
      html += '<span class="risk-pct ' + riskColor + '">' + p.riskPct.toFixed(1) + '%</span>';
      html += '</div>';
      if (p.cpt) {
        html += '<div class="risk-cpt">' + p.cpt + '</div>';
      }
    });
    html += '</div>';
    return html;
  }

  /**
   * Pick bar graph: shows per-floor deviation from MonitorPortal data
   * Uses CurrentPickerDistribution vs ExpectedStaffing
   */
  function buildPickBarGraph(pickData, sd) {
    var pickDev = (sd && sd.pickDeviation) || null;

    // Use MonitorPortal pick deviation data if available
    if (pickDev && pickDev.floors && pickDev.floors.length > 0) {
      var floors = pickDev.floors;
      var maxVal = 1;
      floors.forEach(function(f) { maxVal = Math.max(maxVal, Math.abs(f.deviation)); });

      var html = '<div class="pick-bars">';
      floors.forEach(function(f) {
        var devClass = f.deviation > 1.5 ? 'red' : f.deviation < -1.5 ? 'yellow' : 'green';
        var devStr = (f.deviation >= 0 ? '+' : '') + f.deviation.toFixed(1);
        var barW = Math.round((Math.abs(f.deviation) / maxVal) * 60);

        html += '<div class="pick-bar-row">';
        html += '<span class="pbr-name">' + f.floor + '</span>';
        html += '<div class="pbr-bars">';
        // Center-aligned deviation bar
        if (f.deviation >= 0) {
          html += '<div class="pbr-dev-bar-pos ' + devClass + '" style="width:' + barW + '%;"></div>';
        } else {
          html += '<div class="pbr-dev-bar-neg ' + devClass + '" style="width:' + barW + '%;"></div>';
        }
        html += '</div>';
        html += '<span class="pbr-dev ' + devClass + '">' + devStr + '</span>';
        html += '</div>';
      });
      html += '</div>';
      return html;
    }

    // Fallback: use FMC process path data
    var groups = pickData.groups;
    if (!groups || groups.length === 0) {
      return '<div class="pick-bars-empty">No pick data</div>';
    }

    var maxPlanned = 1;
    groups.forEach(function(g) { maxPlanned = Math.max(maxPlanned, g.planned, g.actual); });

    var html = '<div class="pick-bars">';
    groups.forEach(function(g) {
      var dev = g.actual - g.planned;
      var devClass = dev > 2 ? 'red' : dev < -2 ? 'yellow' : 'green';
      var plannedW = Math.round((g.planned / maxPlanned) * 100);
      var actualW = Math.round((g.actual / maxPlanned) * 100);
      var devStr = (dev >= 0 ? '+' : '') + dev;
      var shortName = g.name.replace(/PlannedLaborGroupHeadcount\./i, '').replace(/PICK:|KIVA:/gi, '').substring(0, 10);

      html += '<div class="pick-bar-row">';
      html += '<span class="pbr-name">' + shortName + '</span>';
      html += '<div class="pbr-bars">';
      html += '<div class="pbr-planned" style="width:' + plannedW + '%;"></div>';
      html += '<div class="pbr-actual ' + devClass + '" style="width:' + actualW + '%;"></div>';
      html += '</div>';
      html += '<span class="pbr-dev ' + devClass + '">' + devStr + '</span>';
      html += '</div>';
    });
    html += '</div>';
    return html;
  }

  // ─── Mini Chart (Canvas sparkline) ───
  function drawMiniChart(site, history) {
    var canvas = document.getElementById('chart-' + site);
    if (!canvas || history.length < 2) return;

    var ctx = canvas.getContext('2d');
    var rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * 2; // retina
    canvas.height = rect.height * 2;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.scale(2, 2);

    var w = rect.width;
    var h = rect.height;
    var padding = 4;

    // Get deviation values over time
    var wipVals = history.map(function(p) { return p.metrics.wip.deviation; });
    var scanVals = history.map(function(p) { return p.metrics.scanned.deviation; });
    var pickVals = history.map(function(p) { return p.metrics.pick.deviation; });

    var allVals = wipVals.concat(scanVals).concat(pickVals);
    var minVal = Math.min.apply(null, allVals) - 1;
    var maxVal = Math.max.apply(null, allVals) + 1;
    if (maxVal === minVal) { maxVal = minVal + 2; }

    var range = maxVal - minVal;

    function yPos(val) {
      return padding + (h - 2 * padding) * (1 - (val - minVal) / range);
    }

    function xPos(i) {
      return padding + (w - 2 * padding) * (i / (history.length - 1));
    }

    // Draw zero line
    ctx.strokeStyle = 'rgba(110,130,160,0.3)';
    ctx.lineWidth = 0.5;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(padding, yPos(0));
    ctx.lineTo(w - padding, yPos(0));
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw lines
    function drawLine(vals, color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      vals.forEach(function(v, i) {
        var x = xPos(i);
        var y = yPos(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    drawLine(wipVals, '#4e9af5');   // blue = WIP
    drawLine(scanVals, '#34d399');  // green = Scanned
    drawLine(pickVals, '#fbbf24');  // yellow = Pick
  }

  // ─── Top Counters ───
  function updateTopCounters() {
    var active = 0, over = 0, under = 0, standard = 0, onBreak = 0;
    var overSites = [], underSites = [], standardSites = [], breakSites = [];

    state.sites.forEach(function(site) {
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      active++;

      var m = extractAllMetrics(sd);
      var bufStatus = m.wip.bufferData ? m.wip.bufferData.status : 'STANDARD';

      // Check if on break (no planned HC = likely on break)
      if (m.pick.planned === 0 && m.wip.planned === 0) {
        onBreak++;
        breakSites.push(site);
        return;
      }

      if (bufStatus === 'OVER') { over++; overSites.push(site); }
      else if (bufStatus === 'UNDER') { under++; underSites.push(site); }
      else { standard++; standardSites.push(site); }
    });

    $id('cntSites').textContent = state.sites.length;
    $id('cntActive').textContent = active;
    $id('cntStandard').textContent = standard;
    $id('cntOver').textContent = over;
    $id('cntUnder').textContent = under;
    $id('cntBreak').textContent = onBreak;

    // Store for detail expansion
    state.counterDetail = {
      standard: standardSites,
      over: overSites,
      under: underSites,
      onBreak: breakSites
    };
  }

  // Counter click to expand/collapse detail
  document.querySelector('.top-counters').addEventListener('click', function() {
    var details = $id('counterDetails');
    if (details.classList.contains('visible')) {
      details.classList.remove('visible');
      return;
    }

    var cd = state.counterDetail || {};
    var html = '';

    if ((cd.over || []).length > 0) {
      html += '<div class="counter-detail-section"><div class="counter-detail-title">Over Buffer (' + cd.over.length + ')</div>';
      html += '<div class="counter-detail-chips">' + cd.over.map(function(s) { return '<span class="counter-chip red">' + s + '</span>'; }).join('') + '</div></div>';
    }
    if ((cd.under || []).length > 0) {
      html += '<div class="counter-detail-section"><div class="counter-detail-title">Under Buffer (' + cd.under.length + ')</div>';
      html += '<div class="counter-detail-chips">' + cd.under.map(function(s) { return '<span class="counter-chip yellow">' + s + '</span>'; }).join('') + '</div></div>';
    }
    if ((cd.standard || []).length > 0) {
      html += '<div class="counter-detail-section"><div class="counter-detail-title">In Standard (' + cd.standard.length + ')</div>';
      html += '<div class="counter-detail-chips">' + cd.standard.map(function(s) { return '<span class="counter-chip green">' + s + '</span>'; }).join('') + '</div></div>';
    }
    if ((cd.onBreak || []).length > 0) {
      html += '<div class="counter-detail-section"><div class="counter-detail-title">On Break (' + cd.onBreak.length + ')</div>';
      html += '<div class="counter-detail-chips">' + cd.onBreak.map(function(s) { return '<span class="counter-chip dim">' + s + '</span>'; }).join('') + '</div></div>';
    }

    if (!html) html = '<div style="color:var(--text-dim);font-size:11px;">No data yet</div>';
    details.innerHTML = html;
    details.classList.add('visible');
  });

  // Close detail on click outside
  document.addEventListener('click', function(e) {
    var details = $id('counterDetails');
    if (!details.classList.contains('visible')) return;
    if (!e.target.closest('.topbar-center')) {
      details.classList.remove('visible');
    }
  });

  // ─── Theme Picker ───
  var THEMES = [
    { id: 'midnight', name: 'Midnight', colors: ['#0a0e1a','#111827','#4e9af5','#34d399'] },
    { id: 'obsidian', name: 'Obsidian', colors: ['#000000','#0d0d0d','#00d4ff','#00ff88'] },
    { id: 'slate', name: 'Slate', colors: ['#1e2028','#282a33','#6c8cff','#5ce0b8'] },
    { id: 'emerald', name: 'Emerald', colors: ['#0a1410','#0f1f18','#34d399','#4fffb0'] },
    { id: 'crimson', name: 'Crimson', colors: ['#140a0e','#1f0f14','#ff6b8a','#ff4466'] },
    { id: 'amber', name: 'Amber', colors: ['#141008','#1f1a0f','#fbbf24','#ffd700'] },
    { id: 'arctic', name: 'Arctic', colors: ['#f0f4f8','#ffffff','#2563eb','#059669'] },
    { id: 'cloud', name: 'Cloud', colors: ['#f8f9fc','#ffffff','#4299e1','#38a169'] },
    { id: 'daylight', name: 'Daylight', colors: ['#fffdf7','#ffffff','#c05621','#276749'] },
    { id: 'frost', name: 'Frost', colors: ['#f0f7ff','#ffffff','#2b6cb0','#2f855a'] }
  ];

  function openThemeModal() {
    $id('themeModal').style.display = 'flex';
    renderThemeGrid();
  }
  function closeThemeModal() { $id('themeModal').style.display = 'none'; }

  $id('btnTheme').addEventListener('click', openThemeModal);
  $id('themeModalClose').addEventListener('click', closeThemeModal);

  function renderThemeGrid() {
    var current = document.body.getAttribute('data-theme') || 'midnight';
    var grid = $id('themeGrid');
    grid.innerHTML = THEMES.map(function(t) {
      var activeClass = t.id === current ? ' active' : '';
      var preview = t.colors.map(function(c) { return '<span style="background:' + c + '"></span>'; }).join('');
      return '<div class="theme-card' + activeClass + '" data-theme="' + t.id + '">' +
        '<div class="theme-card-preview">' + preview + '</div>' +
        '<div class="theme-card-name">' + t.name + '</div></div>';
    }).join('');

    grid.querySelectorAll('.theme-card').forEach(function(card) {
      card.addEventListener('click', function() {
        var theme = card.getAttribute('data-theme');
        document.body.setAttribute('data-theme', theme);
        localStorage.setItem('sd_theme', theme);
        renderThemeGrid();
        toast('Theme: ' + theme, 'info');
      });
    });
  }

  // Load saved theme
  var savedTheme = localStorage.getItem('sd_theme');
  if (savedTheme) document.body.setAttribute('data-theme', savedTheme);

  // ─── Scale Controls (continuous slider) ───
  var MIN_CARD = 320;
  var MAX_CARD = 800;
  var cardWidth = parseInt(localStorage.getItem('sd_card_width')) || 420;
  cardWidth = Math.max(MIN_CARD, Math.min(MAX_CARD, cardWidth));

  var slider = $id('scaleSlider');
  slider.value = cardWidth;
  applyScale(cardWidth);

  slider.addEventListener('input', function() {
    cardWidth = parseInt(slider.value);
    applyScale(cardWidth);
    localStorage.setItem('sd_card_width', cardWidth);
  });

  $id('btnScaleUp').addEventListener('click', function() {
    cardWidth = Math.min(MAX_CARD, cardWidth + 40);
    slider.value = cardWidth;
    applyScale(cardWidth);
    localStorage.setItem('sd_card_width', cardWidth);
  });

  $id('btnScaleDown').addEventListener('click', function() {
    cardWidth = Math.max(MIN_CARD, cardWidth - 40);
    slider.value = cardWidth;
    applyScale(cardWidth);
    localStorage.setItem('sd_card_width', cardWidth);
  });

  function applyScale(width) {
    document.documentElement.style.setProperty('--card-width', width + 'px');
    // Scale detail panel proportionally
    var detailPct = Math.round(30 + (width - MIN_CARD) / (MAX_CARD - MIN_CARD) * 45); // 30% to 75%
    document.documentElement.style.setProperty('--detail-width', detailPct + '%');
    // Scale chart heights
    var chartH = Math.round(160 + (width - MIN_CARD) / (MAX_CARD - MIN_CARD) * 160); // 160px to 320px
    document.documentElement.style.setProperty('--chart-height', chartH + 'px');
    document.documentElement.style.setProperty('--chart-tall-height', Math.round(chartH * 1.5) + 'px');
  }

  // ─── Region change ───
  $id('cfgRegion').addEventListener('change', function() {
    state.region = $id('cfgRegion').value;
    saveSites();
  });

  // ─── View Toggle (Grid vs Unified) ───
  var currentView = 'grid';
  document.querySelectorAll('.view-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.view-btn').forEach(function(b) { b.classList.remove('active'); });
      btn.classList.add('active');
      currentView = btn.getAttribute('data-view');
      if (currentView === 'grid') {
        $id('siteGrid').style.display = '';
        $id('unifiedView').style.display = 'none';
      } else {
        $id('siteGrid').style.display = 'none';
        $id('unifiedView').style.display = '';
        renderUnifiedView();
      }
    });
  });

  // Unified tab switching
  document.querySelectorAll('.unified-tab').forEach(function(tab) {
    tab.addEventListener('click', function() {
      document.querySelectorAll('.unified-tab').forEach(function(t) { t.classList.remove('active'); });
      tab.classList.add('active');
      renderUnifiedView();
    });
  });

  // Filter changes
  $id('uFilterSort').addEventListener('change', renderUnifiedView);
  $id('uFilterStatus').addEventListener('change', renderUnifiedView);
  $id('uFilterSite').addEventListener('change', renderUnifiedView);

  function updateSiteFilter() {
    var sel = $id('uFilterSite');
    var current = sel.value;
    sel.innerHTML = '<option value="all">All Sites</option>';
    state.sites.forEach(function(s) {
      sel.innerHTML += '<option value="' + s + '">' + s + '</option>';
    });
    sel.value = current || 'all';
  }

  function getFilters() {
    return {
      sort: $id('uFilterSort').value,
      status: $id('uFilterStatus').value,
      site: $id('uFilterSite').value
    };
  }

  function renderUnifiedView() {
    var activeTab = document.querySelector('.unified-tab.active');
    var tab = activeTab ? activeTab.getAttribute('data-utab') : 'wip';
    var container = $id('unifiedContent');
    updateSiteFilter();

    if (tab === 'wip') container.innerHTML = buildUnifiedWip();
    else if (tab === 'scanned') container.innerHTML = buildUnifiedScanned();
    else if (tab === 'pick') container.innerHTML = buildUnifiedPick();
    else if (tab === 'risk') container.innerHTML = buildUnifiedRisk();

    // Render charts after DOM update
    setTimeout(function() { renderUnifiedCharts(tab); }, 50);
  }

  /**
   * Render summary charts at the top of the unified view
   */
  function renderUnifiedCharts(tab) {
    var chartEl = document.getElementById('unifiedSummaryChart');
    if (!chartEl) return;

    if (tab === 'wip') renderUnifiedWipChart(chartEl);
    else if (tab === 'scanned') renderUnifiedScannedChart(chartEl);
    else if (tab === 'pick') renderUnifiedPickChart(chartEl);
    else if (tab === 'risk') renderUnifiedRiskChart(chartEl);
  }

  function renderUnifiedWipChart(container) {
    var canvas = container.querySelector('canvas');
    if (!canvas) return;
    var rows = [];
    state.sites.forEach(function(site) {
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var m = extractAllMetrics(sd);
      var buf = m.wip.bufferData || {};
      if (buf.totalWip > 0) rows.push({ site: site, wip: buf.totalWip, max: buf.totalMaxBuffer, min: buf.totalMinBuffer, status: buf.status });
    });
    rows.sort(function(a, b) { return b.wip - a.wip; });

    var ctx = canvas.getContext('2d');
    var w = container.clientWidth;
    var h = container.clientHeight || 180;
    canvas.width = w * 2; canvas.height = h * 2;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.scale(2, 2);

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#0a0e1a';
    ctx.fillRect(0, 0, w, h);

    if (rows.length === 0) return;

    var pad = { top: 20, right: 12, bottom: 20, left: 50 };
    var barH = Math.min(16, (h - pad.top - pad.bottom) / rows.length - 2);
    var maxVal = 1;
    rows.forEach(function(r) { maxVal = Math.max(maxVal, r.wip, r.max); });

    ctx.fillStyle = '#e1e4ed';
    ctx.font = 'bold 10px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WIP by Site (Total Units)', pad.left, 12);

    rows.forEach(function(r, i) {
      var y = pad.top + i * (barH + 3);
      var barW = ((r.wip / maxVal) * (w - pad.left - pad.right));
      var color = r.status === 'OVER' ? '#f87171' : r.status === 'UNDER' ? '#fbbf24' : '#34d399';

      ctx.fillStyle = '#6b7a99';
      ctx.font = '9px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(r.site, pad.left - 4, y + barH - 3);

      ctx.fillStyle = color;
      ctx.globalAlpha = 0.7;
      ctx.fillRect(pad.left, y, barW, barH - 1);
      ctx.globalAlpha = 1;

      // Max buffer marker
      if (r.max > 0) {
        var maxX = pad.left + (r.max / maxVal) * (w - pad.left - pad.right);
        ctx.strokeStyle = '#4e9af5';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(maxX, y); ctx.lineTo(maxX, y + barH); ctx.stroke();
      }

      ctx.fillStyle = '#e1e4ed';
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(r.wip.toLocaleString(), pad.left + barW + 4, y + barH - 3);
    });
  }

  function renderUnifiedScannedChart(container) {
    var canvas = container.querySelector('canvas');
    if (!canvas) return;
    var rows = [];
    state.sites.forEach(function(site) {
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var scanned = sd.rodeoScanned || {};
      if (scanned.totalScanned > 0) rows.push({ site: site, total: scanned.totalScanned });
    });
    rows.sort(function(a, b) { return b.total - a.total; });

    var ctx = canvas.getContext('2d');
    var w = container.clientWidth;
    var h = container.clientHeight || 180;
    canvas.width = w * 2; canvas.height = h * 2;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.scale(2, 2);

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#0a0e1a';
    ctx.fillRect(0, 0, w, h);

    if (rows.length === 0) return;

    var pad = { top: 20, right: 12, bottom: 20, left: 50 };
    var barH = Math.min(16, (h - pad.top - pad.bottom) / rows.length - 2);
    var maxVal = 1;
    rows.forEach(function(r) { maxVal = Math.max(maxVal, r.total); });

    ctx.fillStyle = '#e1e4ed';
    ctx.font = 'bold 10px -apple-system, sans-serif';
    ctx.fillText('Scanned Units by Site', pad.left, 12);

    // Threshold lines
    [1250, 5000].forEach(function(thresh) {
      if (thresh < maxVal) {
        var tx = pad.left + (thresh / maxVal) * (w - pad.left - pad.right);
        ctx.strokeStyle = thresh === 5000 ? '#f87171' : '#fbbf24';
        ctx.setLineDash([3, 2]);
        ctx.beginPath(); ctx.moveTo(tx, pad.top); ctx.lineTo(tx, pad.top + rows.length * (barH + 3)); ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    rows.forEach(function(r, i) {
      var y = pad.top + i * (barH + 3);
      var barW = (r.total / maxVal) * (w - pad.left - pad.right);
      var color = r.total > 5000 ? '#f87171' : r.total > 2000 ? '#fbbf24' : '#34d399';

      ctx.fillStyle = '#6b7a99';
      ctx.font = '9px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(r.site, pad.left - 4, y + barH - 3);

      ctx.fillStyle = color;
      ctx.globalAlpha = 0.7;
      ctx.fillRect(pad.left, y, barW, barH - 1);
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#e1e4ed';
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(r.total.toLocaleString(), pad.left + barW + 4, y + barH - 3);
    });
  }

  function renderUnifiedPickChart(container) {
    var canvas = container.querySelector('canvas');
    if (!canvas) return;
    var points = [];
    state.sites.forEach(function(site) {
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var pick = sd.pickDeviation || {};
      (pick.floors || []).forEach(function(f) {
        points.push({ site: site, floor: f.floor, dev: f.deviation });
      });
    });

    var ctx = canvas.getContext('2d');
    var w = container.clientWidth;
    var h = container.clientHeight || 180;
    canvas.width = w * 2; canvas.height = h * 2;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.scale(2, 2);

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#0a0e1a';
    ctx.fillRect(0, 0, w, h);

    if (points.length === 0) return;

    var pad = { top: 20, right: 12, bottom: 20, left: 12 };
    var plotW = w - pad.left - pad.right;
    var plotH = h - pad.top - pad.bottom;

    ctx.fillStyle = '#e1e4ed';
    ctx.font = 'bold 10px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('All Floor Deviations (scatter)', pad.left, 12);

    var maxDev = 1;
    points.forEach(function(p) { maxDev = Math.max(maxDev, Math.abs(p.dev)); });
    maxDev = Math.max(maxDev, 2) * 1.2;

    var centerY = pad.top + plotH / 2;

    // Standard zone
    var y15up = centerY - (1.5 / maxDev) * (plotH / 2);
    var y15down = centerY + (1.5 / maxDev) * (plotH / 2);
    ctx.fillStyle = 'rgba(52,211,153,0.08)';
    ctx.fillRect(pad.left, y15up, plotW, y15down - y15up);

    // Zero line
    ctx.strokeStyle = 'rgba(110,130,160,0.4)';
    ctx.beginPath(); ctx.moveTo(pad.left, centerY); ctx.lineTo(w - pad.right, centerY); ctx.stroke();

    // Threshold lines
    ctx.strokeStyle = '#f87171';
    ctx.setLineDash([3, 2]);
    ctx.beginPath(); ctx.moveTo(pad.left, y15up); ctx.lineTo(w - pad.right, y15up); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pad.left, y15down); ctx.lineTo(w - pad.right, y15down); ctx.stroke();
    ctx.setLineDash([]);

    // Plot points
    var COLORS_PICK = ['#4e9af5','#34d399','#f87171','#fbbf24','#a78bfa','#fb923c','#48d1cc','#ff69b4','#00ff88','#cc66ff','#ff4444','#00d4ff'];
    var siteColorMap = {};
    var siteIdx = 0;
    points.forEach(function(p, i) {
      if (!siteColorMap[p.site]) { siteColorMap[p.site] = COLORS_PICK[siteIdx % COLORS_PICK.length]; siteIdx++; }
      var x = pad.left + (i / (points.length - 1 || 1)) * plotW;
      var y = centerY - (p.dev / maxDev) * (plotH / 2);
      ctx.fillStyle = siteColorMap[p.site];
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    });
  }

  function renderUnifiedRiskChart(container) {
    var canvas = container.querySelector('canvas');
    if (!canvas) return;
    var rows = [];
    state.sites.forEach(function(site) {
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var crisp = sd.crispRisk || {};
      var maxPct = 0;
      (crisp.paths || []).forEach(function(p) { maxPct = Math.max(maxPct, p.riskPct); });
      if (maxPct > 0) rows.push({ site: site, pct: maxPct });
    });
    rows.sort(function(a, b) { return b.pct - a.pct; });

    var ctx = canvas.getContext('2d');
    var w = container.clientWidth;
    var h = container.clientHeight || 180;
    canvas.width = w * 2; canvas.height = h * 2;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.scale(2, 2);

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#0a0e1a';
    ctx.fillRect(0, 0, w, h);

    if (rows.length === 0) return;

    var pad = { top: 20, right: 12, bottom: 20, left: 50 };
    var barH = Math.min(16, (h - pad.top - pad.bottom) / rows.length - 2);

    ctx.fillStyle = '#e1e4ed';
    ctx.font = 'bold 10px -apple-system, sans-serif';
    ctx.fillText('Highest Risk % by Site', pad.left, 12);

    // Threshold lines at 85% and 95%
    [85, 95].forEach(function(thresh) {
      var tx = pad.left + (thresh / 100) * (w - pad.left - pad.right);
      ctx.strokeStyle = thresh === 95 ? '#f87171' : '#fbbf24';
      ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(tx, pad.top); ctx.lineTo(tx, pad.top + rows.length * (barH + 3)); ctx.stroke();
      ctx.setLineDash([]);
    });

    rows.forEach(function(r, i) {
      var y = pad.top + i * (barH + 3);
      var barW = (r.pct / 100) * (w - pad.left - pad.right);
      var color = r.pct >= 95 ? '#f87171' : r.pct >= 85 ? '#fbbf24' : '#34d399';

      ctx.fillStyle = '#6b7a99';
      ctx.font = '9px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(r.site, pad.left - 4, y + barH - 3);

      ctx.fillStyle = color;
      ctx.globalAlpha = 0.7;
      ctx.fillRect(pad.left, y, barW, barH - 1);
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#e1e4ed';
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(r.pct.toFixed(1) + '%', pad.left + barW + 4, y + barH - 3);
    });
  }

  function buildUnifiedWip() {
    var filters = getFilters();
    var rows = [];
    state.sites.forEach(function(site) {
      if (filters.site !== 'all' && filters.site !== site) return;
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var m = extractAllMetrics(sd);
      var buf = m.wip.bufferData || {};
      rows.push({
        site: site, totalWip: buf.totalWip || 0, maxBuffer: buf.totalMaxBuffer || 0,
        minBuffer: buf.totalMinBuffer || 0, status: buf.status || 'STANDARD', pct: buf.pctOfMax || 0
      });
    });

    if (filters.status === 'outOfStandard') rows = rows.filter(function(r) { return r.status !== 'STANDARD'; });
    else if (filters.status === 'standard') rows = rows.filter(function(r) { return r.status === 'STANDARD'; });

    if (filters.sort === 'worst') rows.sort(function(a, b) { var o = {OVER:0,UNDER:1,STANDARD:2}; return (o[a.status]||2) - (o[b.status]||2) || b.pct - a.pct; });
    else if (filters.sort === 'best') rows.sort(function(a, b) { var o = {STANDARD:0,UNDER:1,OVER:2}; return (o[a.status]||2) - (o[b.status]||2); });
    else rows.sort(function(a, b) { return a.site.localeCompare(b.site); });

    var maxWip = 1;
    rows.forEach(function(r) { maxWip = Math.max(maxWip, r.totalWip, r.maxBuffer); });

    var html = '<div class="unified-chart-area" id="unifiedSummaryChart"><canvas></canvas></div>';
    html += '<table class="unified-table"><thead><tr>';
    html += '<th>Site</th><th>Status</th><th>Total WIP</th><th style="min-width:160px;">Buffer Position</th><th>Min</th><th>Max</th><th>%</th>';
    html += '</tr></thead><tbody>';
    rows.forEach(function(r) {
      var sc = r.status === 'OVER' ? 'red' : r.status === 'UNDER' ? 'yellow' : 'green';
      var barPct = maxWip > 0 ? Math.round((r.totalWip / maxWip) * 100) : 0;
      var maxLine = maxWip > 0 ? Math.round((r.maxBuffer / maxWip) * 100) : 0;
      var minLine = maxWip > 0 ? Math.round((r.minBuffer / maxWip) * 100) : 0;
      html += '<tr><td class="site-col">' + r.site + '</td>';
      html += '<td class="status-col ' + sc + '">' + r.status + '</td>';
      html += '<td class="val-col">' + r.totalWip.toLocaleString() + '</td>';
      html += '<td class="u-bar-cell"><div class="u-bar-track">';
      html += '<div class="u-bar-fill ' + sc + '" style="width:' + barPct + '%;"></div>';
      if (minLine > 0) html += '<div class="u-bar-threshold" style="left:' + minLine + '%;background:var(--yellow);"></div>';
      if (maxLine > 0) html += '<div class="u-bar-threshold" style="left:' + maxLine + '%;background:var(--accent);"></div>';
      html += '</div></td>';
      html += '<td class="val-col">' + r.minBuffer.toLocaleString() + '</td>';
      html += '<td class="val-col">' + r.maxBuffer.toLocaleString() + '</td>';
      html += '<td class="val-col status-col ' + sc + '">' + r.pct + '%</td></tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function buildUnifiedScanned() {
    var filters = getFilters();
    var rows = [];
    state.sites.forEach(function(site) {
      if (filters.site !== 'all' && filters.site !== site) return;
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var scanned = sd.rodeoScanned || {};
      rows.push({ site: site, total: scanned.totalScanned || 0, byPP: scanned.byProcessPath || {} });
    });

    if (filters.status === 'outOfStandard') rows = rows.filter(function(r) { return r.total > 5000; });
    else if (filters.status === 'standard') rows = rows.filter(function(r) { return r.total <= 5000; });

    if (filters.sort === 'worst') rows.sort(function(a, b) { return b.total - a.total; });
    else if (filters.sort === 'best') rows.sort(function(a, b) { return a.total - b.total; });
    else rows.sort(function(a, b) { return a.site.localeCompare(b.site); });

    var maxTotal = 1;
    rows.forEach(function(r) { maxTotal = Math.max(maxTotal, r.total); });

    var html = '<div class="unified-chart-area" id="unifiedSummaryChart"><canvas></canvas></div>';
    html += '<table class="unified-table"><thead><tr>';
    html += '<th>Site</th><th>Total Scanned</th><th style="min-width:160px;">Volume</th><th>Escalation Level</th><th>Top PP</th><th>Units</th>';
    html += '</tr></thead><tbody>';
    rows.forEach(function(r) {
      var pps = Object.keys(r.byPP).sort(function(a, b) { return (r.byPP[b]||0) - (r.byPP[a]||0); });
      var sc = r.total >= 10000 ? 'red' : r.total >= 5000 ? 'yellow' : r.total >= 2500 ? 'yellow' : 'green';
      var barPct = Math.round((r.total / maxTotal) * 100);

      // Escalation level
      var escText = 'Standard';
      var escClass = 'green';
      if (r.total >= 12000) { escText = '@channel → Throttle'; escClass = 'red'; }
      else if (r.total >= 10000) { escText = 'GM / CF Program Mgr'; escClass = 'red'; }
      else if (r.total >= 7500) { escText = 'Sr Ops L7 / CF Exec'; escClass = 'yellow'; }
      else if (r.total >= 5000) { escText = 'OB Ops L6 / CF Lead'; escClass = 'yellow'; }
      else if (r.total >= 2500) { escText = 'Flow POC'; escClass = 'green'; }

      html += '<tr><td class="site-col">' + r.site + '</td>';
      html += '<td class="val-col status-col ' + sc + '">' + r.total.toLocaleString() + '</td>';
      html += '<td class="u-bar-cell"><div class="u-bar-track"><div class="u-bar-fill ' + sc + '" style="width:' + barPct + '%;"></div>';
      html += '<div class="u-bar-threshold" style="left:' + Math.round(2500/maxTotal*100) + '%;background:#ddaa00;"></div>';
      html += '<div class="u-bar-threshold" style="left:' + Math.round(5000/maxTotal*100) + '%;background:#ffcc44;"></div>';
      html += '<div class="u-bar-threshold" style="left:' + Math.round(10000/maxTotal*100) + '%;background:var(--red);"></div>';
      html += '</div></td>';
      html += '<td class="status-col ' + escClass + '">' + escText + '</td>';
      html += '<td>' + (pps[0] || '-') + '</td><td class="val-col">' + ((r.byPP[pps[0]] || 0).toLocaleString()) + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function buildUnifiedPick() {
    var filters = getFilters();
    var siteRows = [];
    state.sites.forEach(function(site) {
      if (filters.site !== 'all' && filters.site !== site) return;
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var pick = sd.pickDeviation || {};
      var floors = pick.floors || [];
      var maxDev = 0;
      floors.forEach(function(f) { if (Math.abs(f.deviation) > Math.abs(maxDev)) maxDev = f.deviation; });
      siteRows.push({ site: site, planned: pick.plannedHc || 0, detected: pick.detectedHc || 0, floors: floors, maxDev: maxDev });
    });

    if (filters.status === 'outOfStandard') siteRows = siteRows.filter(function(r) { return Math.abs(r.maxDev) > 1.5; });
    else if (filters.status === 'standard') siteRows = siteRows.filter(function(r) { return Math.abs(r.maxDev) <= 1.5; });

    if (filters.sort === 'worst') siteRows.sort(function(a, b) { return Math.abs(b.maxDev) - Math.abs(a.maxDev); });
    else if (filters.sort === 'best') siteRows.sort(function(a, b) { return Math.abs(a.maxDev) - Math.abs(b.maxDev); });
    else siteRows.sort(function(a, b) { return a.site.localeCompare(b.site); });

    var maxAbsDev = 1;
    siteRows.forEach(function(r) { r.floors.forEach(function(f) { maxAbsDev = Math.max(maxAbsDev, Math.abs(f.deviation)); }); });
    var html = '<div class="unified-chart-area" id="unifiedSummaryChart"><canvas></canvas></div>';
    html += '<table class="unified-table"><thead><tr>';
    html += '<th>Site</th><th>Floor</th><th>Actual</th><th>Expected</th><th style="min-width:120px;">Deviation</th><th>Value</th>';
    html += '</tr></thead><tbody>';

    siteRows.forEach(function(r) {
      var floorCount = r.floors.length;
      r.floors.forEach(function(f, fIdx) {
        var sc = Math.abs(f.deviation) > 1.5 ? 'red' : Math.abs(f.deviation) > 0.5 ? 'yellow' : 'green';
        var devStr = (f.deviation >= 0 ? '+' : '') + f.deviation.toFixed(1);
        var barW = Math.round((Math.abs(f.deviation) / maxAbsDev) * 40);
        var barClass = f.deviation >= 0 ? 'pos' : 'neg';

        html += '<tr>';
        // Site name only on first row, with rowspan
        if (fIdx === 0) {
          html += '<td class="site-col" rowspan="' + floorCount + '" style="vertical-align:top;border-right:1px solid var(--border);">';
          html += r.site + '<br><span style="font-size:8px;color:var(--text-dim);font-weight:400;">Plan: ' + r.planned + ' | Det: ' + r.detected + '</span></td>';
        }
        html += '<td>' + f.floor + '</td>';
        html += '<td class="val-col">' + f.current + '</td>';
        html += '<td class="val-col">' + f.expected + '</td>';
        html += '<td><div class="u-dev-bar"><div class="u-dev-track"><div class="u-dev-center"></div>';
        html += '<div class="u-dev-fill ' + barClass + '" style="width:' + barW + '%;"></div></div></div></td>';
        html += '<td class="val-col status-col ' + sc + '">' + devStr + '</td></tr>';
      });

      // Add separator between sites
      if (floorCount > 0) {
        html += '<tr class="site-separator"><td colspan="6"></td></tr>';
      }
    });
    html += '</tbody></table>';
    return html;
  }

  function buildUnifiedRisk() {
    var filters = getFilters();
    var siteGroups = [];
    state.sites.forEach(function(site) {
      if (filters.site !== 'all' && filters.site !== site) return;
      var sd = state.siteData[site];
      if (!sd || sd.loading || sd.error) return;
      var crisp = sd.crispRisk || {};
      var paths = crisp.paths || [];
      if (paths.length === 0) return;

      // Standard FT SLA (minutes) by process path type
      var FT_SLA = { default: 240, AFE: 210, Singles: 180, SmartPac: 180, Mix: 240 };

      var maxPct = 0;
      var slaBreaches = 0;
      paths.forEach(function(p) {
        maxPct = Math.max(maxPct, p.riskPct);
        // Check if CPT is within SLA window
        if (p.cpt) {
          var cptTime = new Date(p.cpt.replace(/\(.*\)/, '').trim());
          if (!isNaN(cptTime.getTime())) {
            var minsUntilCpt = (cptTime.getTime() - Date.now()) / 60000;
            var slaNeeded = FT_SLA.default;
            if (p.processPath.indexOf('AFE') !== -1) slaNeeded = FT_SLA.AFE;
            else if (p.processPath.indexOf('Single') !== -1) slaNeeded = FT_SLA.Singles;
            else if (p.processPath.indexOf('SmartPac') !== -1) slaNeeded = FT_SLA.SmartPac;
            if (minsUntilCpt < slaNeeded && p.riskPct >= 85) slaBreaches++;
          }
        }
      });

      siteGroups.push({ site: site, paths: paths, maxPct: maxPct, slaBreaches: slaBreaches });
    });

    if (filters.status === 'outOfStandard') siteGroups = siteGroups.filter(function(r) { return r.maxPct >= 85; });
    else if (filters.status === 'standard') siteGroups = siteGroups.filter(function(r) { return r.maxPct < 85; });

    if (filters.sort === 'worst') siteGroups.sort(function(a, b) { return b.maxPct - a.maxPct; });
    else if (filters.sort === 'best') siteGroups.sort(function(a, b) { return a.maxPct - b.maxPct; });
    else siteGroups.sort(function(a, b) { return a.site.localeCompare(b.site); });

    var html = '<div class="unified-chart-area" id="unifiedSummaryChart"><canvas></canvas></div>';
    html += '<table class="unified-table"><thead><tr>';
    html += '<th>Site</th><th>Process Path</th><th style="min-width:120px;">Risk Level</th><th>%</th><th>CPT</th><th>SLA Status</th>';
    html += '</tr></thead><tbody>';

    siteGroups.forEach(function(group) {
      var pathCount = group.paths.length;
      group.paths.forEach(function(p, pIdx) {
        var sc = p.riskPct >= 95 ? 'red' : p.riskPct >= 85 ? 'yellow' : 'green';
        var barPct = Math.min(100, Math.round(p.riskPct));

        // SLA check
        var slaStatus = 'OK';
        var slaClass = 'green';
        if (p.cpt) {
          var cptTime = new Date(p.cpt.replace(/\(.*\)/, '').trim());
          if (!isNaN(cptTime.getTime())) {
            var minsLeft = Math.round((cptTime.getTime() - Date.now()) / 60000);
            if (minsLeft < 180 && p.riskPct >= 85) { slaStatus = 'BREACH (' + minsLeft + 'm)'; slaClass = 'red'; }
            else if (minsLeft < 240 && p.riskPct >= 85) { slaStatus = 'AT RISK (' + minsLeft + 'm)'; slaClass = 'yellow'; }
            else { slaStatus = minsLeft + 'm'; }
          }
        }

        html += '<tr>';
        if (pIdx === 0) {
          html += '<td class="site-col" rowspan="' + pathCount + '" style="vertical-align:top;border-right:1px solid var(--border);">';
          html += group.site;
          if (group.slaBreaches > 0) html += '<br><span style="font-size:8px;color:var(--red);">' + group.slaBreaches + ' SLA breach(es)</span>';
          html += '</td>';
        }
        html += '<td>' + p.processPath + (p.hasTrb ? ' <span class="trb-badge">TRB</span>' : '') + '</td>';
        html += '<td class="u-bar-cell"><div class="u-bar-track"><div class="u-bar-fill ' + sc + '" style="width:' + barPct + '%;"></div>';
        html += '<div class="u-bar-threshold" style="left:85%;"></div>';
        html += '<div class="u-bar-threshold" style="left:95%;background:var(--red);"></div>';
        html += '</div></td>';
        html += '<td class="val-col status-col ' + sc + '">' + p.riskPct.toFixed(1) + '%</td>';
        html += '<td style="font-size:10px;">' + (p.cpt || '-') + '</td>';
        html += '<td class="status-col ' + slaClass + '">' + slaStatus + '</td>';
        html += '</tr>';
      });

      // Site separator
      html += '<tr class="site-separator"><td colspan="6"></td></tr>';
    });

    html += '</tbody></table>';
    return html;
  }

  // ─── Detail Panel ───
  var detailSite = null;

  $id('btnCloseDetail').addEventListener('click', closeDetail);

  function openDetail(site) {
    detailSite = site;
    var panel = $id('detailPanel');
    panel.style.display = 'flex';
    $id('detailTitle').textContent = site + ' — Detailed Metrics';

    // Set external links with site
    var linkWip = $id('linkWip');
    var linkPick = $id('linkPick');
    var linkScanned = $id('linkScanned');
    var linkRisk = $id('linkRisk');
    if (linkWip) linkWip.href = 'https://w.amazon.com/bin/view/NACF-Flow-Dash-ARS';
    if (linkPick) linkPick.href = 'https://autoflow-cascade-na.amazon.com/' + site + '/zoneLaborDistribution';
    if (linkScanned) linkScanned.href = 'https://rodeo-iad.amazon.com/' + site + '/ExSD?yAxis=PROCESS_PATH&zAxis=WORK_POOL&shipmentTypes=CUSTOMER_SHIPMENTS&exSDRange.quickRange=DAILY&exSDRange.dailyStart=18%3A30&exSDRange.dailyEnd=06%3A00&giftOption=ALL&fulfillmentServiceClass=ALL&fracs=NON_FRACS&isEulerExSDMiss=ALL&isEulerPromiseMiss=ALL&isEulerUpgraded=ALL&isReactiveTransfer=ALL&_workPool=on&workPool=ReadyToPick&workPool=ReadyToPickHardCapped&workPool=ReadyToPickUnconstrained&workPool=PickingNotYetPicked&workPool=PickingNotYetPickedPrioritized&workPool=PickingNotYetPickedNotPrioritized&workPool=PickingNotYetPickedHardCapped&workPool=CrossdockNotYetPicked&_workPool=on&workPool=PickingPicked&workPool=PickingPickedInProgress&workPool=PickingPickedInTransit&workPool=PickingPickedRouting&workPool=PickingPickedAtDestination&workPool=Inducted&workPool=RebinBuffered&workPool=Sorted&workPool=GiftWrap&workPool=Packing&workPool=Scanned&workPool=ProblemSolving&workPool=ProcessPartial&workPool=Palletized&_workPool=on&_workPool=on&processPath=&minPickPriority=PREMIUM&shipMethod=&shipOption=&sortCode=&fnSku=';
    if (linkRisk) linkRisk.href = 'https://crisp-na.corp.amazon.com/warehouse/live-risk';

    var sd = state.siteData[site];
    if (!sd || sd.error) return;

    renderDetailCharts(site, sd);
    renderDetailRisk(site, sd);
    fetchMonitorData(site);
  }

  function closeDetail() {
    detailSite = null;
    $id('detailPanel').style.display = 'none';
  }

  function renderDetailCharts(site, sd) {
    var metrics = extractAllMetrics(sd);

    // ── WIP Chart: Per-PP projected vs buffer ──
    renderWipDetailChart(site, sd);

    // ── Headcount bar chart ──
    var allGroups = [];
    var m = extractAllMetrics(sd);
    ['wip', 'scanned', 'pick'].forEach(function(cat) {
      (m[cat].groups || []).forEach(function(g) {
        if (g.planned > 0) {
          allGroups.push({ name: g.name, planned: g.planned, actual: g.actual });
        }
      });
    });
    SDCharts.barChart('chartHc', {
      title: site + ' Headcount: Planned vs Actual',
      groups: allGroups.slice(0, 12)
    });

    // ── WIP Deviation Gauge ──
    var wipBuf = metrics.wip.bufferData || {};
    var wipGaugeVal = 0;
    var wipGaugeLabel = 'STANDARD';
    if (wipBuf.status === 'OVER') {
      // Show how far over max (as percentage over)
      var pctOver = wipBuf.totalMaxBuffer > 0 ? Math.round(((wipBuf.totalWip - wipBuf.totalMaxBuffer) / wipBuf.totalMaxBuffer) * 100) : 0;
      wipGaugeVal = Math.min(10, Math.max(1, Math.round(pctOver / 5)));
      wipGaugeLabel = 'OVER (+' + pctOver + '%)';
    } else if (wipBuf.status === 'UNDER') {
      var pctUnder = wipBuf.totalMinBuffer > 0 ? Math.round(((wipBuf.totalWip - wipBuf.totalMinBuffer) / wipBuf.totalMinBuffer) * 100) : 0;
      wipGaugeVal = Math.max(-10, Math.min(-1, Math.round(pctUnder / 5)));
      wipGaugeLabel = 'BELOW (' + pctUnder + '%)';
    }
    SDCharts.gauge('chartGaugeWip', {
      value: wipGaugeVal,
      min: -10,
      max: 10,
      label: wipGaugeLabel
    });

    // ── Pick Deviation Gauge ──
    var pickDev = sd.pickDeviation || {};
    var totalPickDev = 0;
    if (pickDev.floors) {
      pickDev.floors.forEach(function(f) { totalPickDev += Math.abs(f.deviation); });
      totalPickDev = pickDev.floors.length > 0 ? totalPickDev / pickDev.floors.length : 0;
    }
    SDCharts.gauge('chartGaugePick', {
      value: Math.round(totalPickDev * 10) / 10,
      min: 0,
      max: 5,
      label: 'Avg |Dev|: ' + totalPickDev.toFixed(1)
    });

    // ── Pick Floors Deviation Chart ──
    renderPickFloorsChart(site, sd);

    // ── Scanned Chart ──
    renderScannedChart(site, sd);

    // ── Trend chart: fetch pick deviation time series ──
    if (window.StaffBridge.isReady()) {
      window.StaffBridge.call('SD_PICK_TREND', { siteId: site, region: state.region }, 45000)
        .then(function(trendData) {
          renderPickTrendChart(site, trendData);
        }).catch(function() {
          // Fallback: use history data
          renderPickTrendFallback(site, sd);
        });
    }
  }

  /**
   * Render pick deviation trend chart with per-floor lines and red threshold bands
   */
  function renderPickTrendChart(site, trendData) {
    var canvas = document.getElementById('chartTrend');
    if (!canvas) return;
    if (!trendData || !trendData.floors || trendData.floors.length === 0) {
      renderPickTrendFallback(site, null);
      return;
    }

    var ctx = canvas.getContext('2d');
    var parent = canvas.parentElement;
    var w = parent.clientWidth;
    var h = parent.clientHeight || 200;

    canvas.width = w * 2;
    canvas.height = h * 2;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.scale(2, 2);

    var pad = { top: 28, right: 12, bottom: 28, left: 40 };
    var plotW = w - pad.left - pad.right;
    var plotH = h - pad.top - pad.bottom;

    // Background
    ctx.fillStyle = '#0a0e1a';
    ctx.fillRect(0, 0, w, h);

    // Title
    ctx.fillStyle = '#e1e4ed';
    ctx.font = 'bold 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(site + ' Staffing Divergence by Floor (Last 3 Hours)', w / 2, 14);

    // Find data bounds
    var allY = [];
    var allX = [];
    trendData.floors.forEach(function(f) {
      f.points.forEach(function(p) { allY.push(p.y); allX.push(p.x); });
    });
    if (allY.length === 0) return;

    var yMin = Math.min.apply(null, allY);
    var yMax = Math.max.apply(null, allY);
    yMin = Math.min(yMin, -2);
    yMax = Math.max(yMax, 2);
    var yPad = (yMax - yMin) * 0.1;
    yMin -= yPad;
    yMax += yPad;

    var xMin = Math.min.apply(null, allX);
    var xMax = Math.max.apply(null, allX);
    if (xMax === xMin) xMax = xMin + 1;

    function xPos(x) { return pad.left + plotW * ((x - xMin) / (xMax - xMin)); }
    function yPos(y) { return pad.top + plotH * (1 - (y - yMin) / (yMax - yMin)); }

    // Draw GREEN SHADED BAND for "in standard" zone (between -1.5 and +1.5)
    var y15up = yPos(1.5);
    var y15down = yPos(-1.5);
    var yTop = yPos(yMax);
    var yBottom = yPos(yMin);

    // Standard zone (green tint between ±1.5)
    ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
    ctx.fillRect(pad.left, y15up, plotW, y15down - y15up);

    // Grid lines
    ctx.strokeStyle = 'rgba(110,130,160,0.15)';
    ctx.lineWidth = 0.5;
    var ySteps = 6;
    for (var i = 0; i <= ySteps; i++) {
      var yVal = yMin + (yMax - yMin) * (i / ySteps);
      var yy = yPos(yVal);
      ctx.beginPath();
      ctx.moveTo(pad.left, yy);
      ctx.lineTo(w - pad.right, yy);
      ctx.stroke();
      ctx.fillStyle = '#6b7a99';
      ctx.font = '8px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(yVal.toFixed(1), pad.left - 4, yy + 3);
    }

    // Zero line
    ctx.strokeStyle = 'rgba(110,130,160,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, yPos(0));
    ctx.lineTo(w - pad.right, yPos(0));
    ctx.stroke();

    // Threshold lines at ±1.5
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(pad.left, y15up);
    ctx.lineTo(w - pad.right, y15up);
    ctx.moveTo(pad.left, y15down);
    ctx.lineTo(w - pad.right, y15down);
    ctx.stroke();
    ctx.setLineDash([]);

    // Threshold labels
    ctx.fillStyle = '#f87171';
    ctx.font = '8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('Upper Limit (+1.5)', pad.left + 4, y15up - 3);
    ctx.fillText('Lower Limit (-1.5)', pad.left + 4, y15down + 10);

    // Floor colors
    var FLOOR_COLORS = [
      '#4e9af5', '#34d399', '#f87171', '#fbbf24', '#a78bfa',
      '#fb923c', '#48d1cc', '#ff69b4', '#00ff88', '#cc66ff',
      '#ff4444', '#00d4ff', '#ffd700', '#ff8800', '#66ff66'
    ];

    // Draw floor lines
    trendData.floors.forEach(function(floor, fIdx) {
      var color = FLOOR_COLORS[fIdx % FLOOR_COLORS.length];
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      floor.points.forEach(function(p, pIdx) {
        var px = xPos(p.x);
        var py = yPos(p.y);
        if (pIdx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    });

    // X-axis time labels
    ctx.fillStyle = '#6b7a99';
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    var xSteps = Math.min(8, allX.length);
    for (var j = 0; j < xSteps; j++) {
      var xVal = xMin + (xMax - xMin) * (j / (xSteps - 1));
      var d = new Date(xVal);
      var label = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
      ctx.fillText(label, xPos(xVal), h - 6);
    }

    // Legend (bottom area)
    var legendX = pad.left;
    var legendY = h - 16;
    ctx.font = '7px -apple-system, sans-serif';
    trendData.floors.forEach(function(floor, fIdx) {
      var color = FLOOR_COLORS[fIdx % FLOOR_COLORS.length];
      var lx = legendX + fIdx * 50;
      if (lx > w - 60) return; // Don't overflow
      ctx.fillStyle = color;
      ctx.fillRect(lx, legendY - 4, 8, 3);
      ctx.fillStyle = '#6b7a99';
      ctx.fillText(floor.name, lx + 10, legendY);
    });
  }

  /**
   * Fallback trend chart using history data
   */
  function renderPickTrendFallback(site, sd) {
    if (!sd || !sd.history || sd.history.length < 2) return;
    var wipSeries = sd.history.map(function(h) { return { x: h.time.getTime(), y: h.metrics.wip.bufferData ? h.metrics.wip.bufferData.totalWip : 0 }; });
    SDCharts.lineChart('chartTrend', {
      title: site + ' WIP Trend (collecting data...)',
      series: [{ label: 'Total WIP', data: wipSeries, color: '#ff4444', fill: true }],
      thresholds: []
    });
  }

  /**
   * Render Pick Floors deviation chart in detail panel
   */
  function renderPickFloorsChart(site, sd) {
    var canvas = document.getElementById('chartPickFloors');
    if (!canvas) return;

    var pickDev = sd.pickDeviation || {};
    var floors = pickDev.floors || [];
    if (floors.length === 0) return;

    var ctx = canvas.getContext('2d');
    var parent = canvas.parentElement;
    var w = parent.clientWidth;
    var h = parent.clientHeight || 200;

    canvas.width = w * 2;
    canvas.height = h * 2;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.scale(2, 2);

    var pad = { top: 28, right: 60, bottom: 24, left: 70 };
    var plotW = w - pad.left - pad.right;
    var plotH = h - pad.top - pad.bottom;

    // Background
    ctx.fillStyle = '#0a0e1a';
    ctx.fillRect(0, 0, w, h);

    // Title
    ctx.fillStyle = '#e1e4ed';
    ctx.font = 'bold 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(site + ' Pick Floor Deviations (Planned: ' + (pickDev.plannedHc || 0) + ' | Detected: ' + (pickDev.detectedHc || 0) + ')', w / 2, 16);

    var maxDev = 0;
    floors.forEach(function(f) { maxDev = Math.max(maxDev, Math.abs(f.deviation)); });
    if (maxDev < 1.5) maxDev = 3; // Minimum scale to show thresholds
    maxDev = Math.max(maxDev, 2) * 1.2;

    var barH = Math.min(24, (plotH - 10) / floors.length);
    var centerX = pad.left + plotW / 2;

    // Draw zero line
    ctx.strokeStyle = 'rgba(110,130,160,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX, pad.top);
    ctx.lineTo(centerX, pad.top + plotH);
    ctx.stroke();

    // Draw threshold lines at ±1.5
    ctx.strokeStyle = 'rgba(248,113,113,0.4)';
    ctx.setLineDash([4, 3]);
    var thresh15X = (1.5 / maxDev) * (plotW / 2);
    ctx.beginPath();
    ctx.moveTo(centerX + thresh15X, pad.top);
    ctx.lineTo(centerX + thresh15X, pad.top + plotH);
    ctx.moveTo(centerX - thresh15X, pad.top);
    ctx.lineTo(centerX - thresh15X, pad.top + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw bars
    floors.forEach(function(f, idx) {
      var y = pad.top + idx * barH + 2;
      var barWidth = (Math.abs(f.deviation) / maxDev) * (plotW / 2);
      var barColor = Math.abs(f.deviation) > 1.5 ? '#f87171' : '#34d399';

      // Floor label
      ctx.fillStyle = '#6b7a99';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(f.floor, pad.left - 6, y + barH / 2);

      // Bar
      ctx.fillStyle = barColor;
      ctx.globalAlpha = 0.8;
      if (f.deviation >= 0) {
        ctx.fillRect(centerX, y, barWidth, barH - 4);
      } else {
        ctx.fillRect(centerX - barWidth, y, barWidth, barH - 4);
      }
      ctx.globalAlpha = 1;

      // Value label
      ctx.fillStyle = barColor;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = f.deviation >= 0 ? 'left' : 'right';
      var labelX = f.deviation >= 0 ? centerX + barWidth + 4 : centerX - barWidth - 4;
      ctx.fillText((f.deviation >= 0 ? '+' : '') + f.deviation.toFixed(1), labelX, y + barH / 2);

      // Current/Expected
      ctx.fillStyle = '#6b7a99';
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(f.current + ' actual / ' + f.expected + ' expected', pad.left + plotW + 8, y + barH / 2);
    });

    // Legend
    ctx.font = '8px -apple-system, sans-serif';
    ctx.fillStyle = '#6b7a99';
    ctx.textAlign = 'center';
    ctx.fillText('← Under-staffed | Over-staffed →', centerX, h - 6);
    ctx.fillStyle = 'rgba(248,113,113,0.6)';
    ctx.fillText('±1.5 threshold', centerX + thresh15X, pad.top - 4);
  }

  /**
   * Render Scanned (C7) chart in detail panel
   */
  function renderScannedChart(site, sd) {
    var canvas = document.getElementById('chartScanned');
    if (!canvas) return;

    var rodeo = sd.rodeoScanned || {};
    if (!rodeo.totalScanned && (!rodeo.timeSeries || rodeo.timeSeries.length === 0)) return;

    // If we have time series, draw a line chart
    if (rodeo.timeSeries && rodeo.timeSeries.length > 1) {
      SDCharts.lineChart('chartScanned', {
        title: site + ' Scanned (C7) — Total: ' + (rodeo.totalScanned || 0).toLocaleString() + ' units',
        series: [{ label: 'Total Scanned', data: rodeo.timeSeries, color: '#34d399', fill: true }],
        thresholds: [
          { value: 5000, color: 'rgba(248,113,113,0.5)', label: 'Escalation @5000' },
          { value: 1250, color: 'rgba(251,191,36,0.4)', label: 'AFE/Singles Max @1250' }
        ]
      });
    } else {
      // Bar chart of per-PP scanned
      var ppKeys = Object.keys(rodeo.byProcessPath || {}).sort(function(a, b) {
        return (rodeo.byProcessPath[b] || 0) - (rodeo.byProcessPath[a] || 0);
      });
      if (ppKeys.length > 0) {
        var groups = ppKeys.map(function(pp) {
          return { name: pp, planned: 0, actual: rodeo.byProcessPath[pp] };
        });
        SDCharts.barChart('chartScanned', {
          title: site + ' Scanned — Total: ' + (rodeo.totalScanned || 0).toLocaleString(),
          groups: groups.slice(0, 10)
        });
      }
    }
  }

  /**
   * Render WIP detail chart: Line chart showing Total WIP vs Max/Min Buffer and Throttle
   * Red = Total WIP, Blue = Max Buffer, Gray = 20% Throttle, Light Blue = Min Buffer
   */
  function renderWipDetailChart(site, sd) {
    var canvas = document.getElementById('chartWip');
    if (!canvas) return;

    var kpi = sd.kpiMetrics || {};
    var flow = kpi.flowKpiOutput || {};
    var projected = flow.projectedBacklogAndBufferValues || {};
    var bufferIntervals = projected.processPathBufferPerInterval || [];
    var currentBuffer = bufferIntervals.length > 0 ? bufferIntervals[0] : null;

    // Get current totals
    var totalWip = 0, totalMax = 0, totalMin = 0;
    if (currentBuffer && currentBuffer.bufferValues) {
      currentBuffer.bufferValues.forEach(function(bv) {
        totalWip += bv.projected || 0;
        totalMax += (bv.optimalBufferRange && bv.optimalBufferRange.max) || 0;
        totalMin += (bv.optimalBufferRange && bv.optimalBufferRange.min) || 0;
      });
    }
    var throttle = Math.round(totalMax * 1.2); // 20% above max

    // Build time series from history if available
    var wipPoints = [];
    var maxPoints = [];
    var minPoints = [];
    var throttlePoints = [];

    if (sd.history && sd.history.length > 1) {
      sd.history.forEach(function(h) {
        var t = h.time.getTime();
        var buf = h.metrics.wip.bufferData || {};
        wipPoints.push({ x: t, y: buf.totalWip || 0 });
        maxPoints.push({ x: t, y: buf.totalMaxBuffer || 0 });
        minPoints.push({ x: t, y: buf.totalMinBuffer || 0 });
        throttlePoints.push({ x: t, y: Math.round((buf.totalMaxBuffer || 0) * 1.2) });
      });
    } else {
      // Single point - show as current snapshot
      var now = Date.now();
      wipPoints = [{ x: now - 60000, y: totalWip }, { x: now, y: totalWip }];
      maxPoints = [{ x: now - 60000, y: totalMax }, { x: now, y: totalMax }];
      minPoints = [{ x: now - 60000, y: totalMin }, { x: now, y: totalMin }];
      throttlePoints = [{ x: now - 60000, y: throttle }, { x: now, y: throttle }];
    }

    SDCharts.lineChart('chartWip', {
      title: site + ' Total WIP — Current: ' + totalWip.toLocaleString() + ' | Max: ' + totalMax.toLocaleString() + ' | Min: ' + totalMin.toLocaleString(),
      series: [
        { label: 'Total WIP', data: wipPoints, color: '#ff4444', fill: true },
        { label: 'Max Buffer', data: maxPoints, color: '#0044ff' },
        { label: '20% Throttle', data: throttlePoints, color: '#888888' },
        { label: 'Min Buffer', data: minPoints, color: '#48d1cc' }
      ],
      thresholds: []
    });
  }

  function fetchMonitorData(site) {
    if (!window.StaffBridge.isReady()) return;

    // Fetch WIP time-series from MonitorPortal
    window.StaffBridge.call('SD_MONITOR_FETCH', {
      siteId: site,
      metricType: 'wip',
      timeRange: '-PT4H'
    }, 60000).then(function(data) {
      if (!data || !data.timestamps || data.timestamps.length === 0) return;

      // Build series from parsed CSV
      var series = [];
      var ts = data.timestamps;

      Object.keys(data.series).forEach(function(label) {
        var vals = data.series[label];
        var points = [];
        for (var i = 0; i < Math.min(ts.length, vals.length); i++) {
          points.push({ x: ts[i], y: vals[i] });
        }

        var color = '#4e9af5';
        if (label.indexOf('PP') === 0 && label.indexOf('IT') !== -1) color = '#e07911';
        else if (label.indexOf('PPAD') !== -1 || label.indexOf('AD') !== -1) color = '#48d1cc';
        else if (label.indexOf('PP') === 0) color = '#ff4444';

        series.push({ label: label, data: points, color: color, fill: true });
      });

      // Calculate max buffer threshold (approximate: sum of all series * 1.2)
      var maxBufferVals = [];
      if (series.length > 0) {
        for (var t = 0; t < ts.length; t++) {
          var sum = 0;
          series.forEach(function(s) {
            if (s.data[t]) sum += s.data[t].y;
          });
          maxBufferVals.push(sum);
        }
      }
      var avgBuffer = maxBufferVals.length > 0 ? maxBufferVals.reduce(function(a,b){return a+b;},0) / maxBufferVals.length : 0;

      SDCharts.lineChart('chartWip', {
        title: site + ' Total WIP (Last 4 Hours)',
        series: series,
        thresholds: avgBuffer > 0 ? [
          { value: avgBuffer * 1.2, color: 'rgba(248,113,113,0.6)', label: '20% Throttle' },
          { value: avgBuffer * 0.5, color: 'rgba(251,191,36,0.4)', label: 'Min Buffer' }
        ] : []
      });
    }).catch(function(err) {
      console.warn('[SD App] MonitorPortal fetch failed:', err.message);
    });
  }

  /**
   * Render detailed risk table in detail panel
   */
  function renderDetailRisk(site, sd) {
    var container = $id('detailRiskContent');
    if (!container) return;

    var crisp = sd.crispRisk || {};
    var paths = crisp.paths || [];

    if (paths.length === 0) {
      container.innerHTML = '<div style="color:var(--text-dim);font-size:12px;padding:12px;">No risk data available for ' + site + '</div>';
      return;
    }

    var html = '<table class="risk-detail-table">';
    html += '<thead><tr><th>Process Path</th><th>Risk %</th><th>SLA Range</th><th>CPT</th><th>Status</th></tr></thead>';
    html += '<tbody>';

    paths.forEach(function(p) {
      var riskColor = p.riskPct >= 95 ? 'red' : p.riskPct >= 85 ? 'yellow' : 'green';
      var statusText = p.hasTrb ? 'TRB' : (p.riskPct >= 95 ? 'AT RISK' : p.riskPct >= 85 ? 'ELEVATED' : 'OK');
      html += '<tr>';
      html += '<td class="risk-td-pp">' + p.processPath + '</td>';
      html += '<td class="risk-td-pct ' + riskColor + '">' + p.riskPct.toFixed(1) + '%</td>';
      html += '<td class="risk-td-sla">' + (p.slaRange || '-') + '</td>';
      html += '<td class="risk-td-cpt">' + (p.cpt || '-') + '</td>';
      html += '<td class="risk-td-status ' + riskColor + '">' + statusText + '</td>';
      html += '</tr>';
    });

    html += '</tbody></table>';
    container.innerHTML = html;
  }

  // ─── Make site cards clickable ───
  function attachCardClick(site) {
    var card = document.getElementById('card-' + site);
    if (card) {
      card.addEventListener('click', function() { openDetail(site); });
    }
  }

  // ─── Init ───
  loadSites();
  selectedFcs = new Set(state.sites);
  if (state.sites.length > 0) {
    renderGrid();
  }

})();
