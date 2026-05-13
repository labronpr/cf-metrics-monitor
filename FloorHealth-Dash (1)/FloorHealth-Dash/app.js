(function() {
  'use strict';

  // ─── State ───
  var state = {
    bridgeReady: false,
    site: '',
    floors: [],
    floorType: '',
    stationData: [],
    currentPeriod: 'P1',
    snapshots: {},
    cache: {},
    periodicCache: {}
  };

  // ─── DOM refs ───
  var $id = document.getElementById.bind(document);
  var els = {
    bridgeStatus: $id('bridgeStatus'),
    cfgSite: $id('cfgSite'),
    cfgStart: $id('cfgStart'),
    cfgEnd: $id('cfgEnd'),
    btnDetect: $id('btnDetect'),
    btnRefreshAll: $id('btnRefreshAll'),
    btnClear: $id('btnClear'),
    btnSaveSnapshot: $id('btnSaveSnapshot'),
    siteBanner: $id('siteBanner'),
    bannerSite: $id('bannerSite'),
    bannerType: $id('bannerType'),
    bannerFloors: $id('bannerFloors'),
    bannerStationCount: $id('bannerStationCount'),
    welcomeScreen: $id('welcomeScreen'),
    dashboard: $id('dashboard'),
    summaryRow: $id('summaryRow'),
    cardDrives: $id('cardDrives'),
    cardObstructions: $id('cardObstructions'),
    cardPodStatus: $id('cardPodStatus'),
    cardRestrictions: $id('cardRestrictions'),
    stationTabs: $id('stationTabs'),
    cardStations: $id('cardStations'),
    stationCount: $id('stationCount'),
    cardAndons: $id('cardAndons'),
    andonCount: $id('andonCount'),
    cardAreas: $id('cardAreas'),
    areaCount: $id('areaCount'),
    cardBlocked: $id('cardBlocked'),
    blockedCount: $id('blockedCount'),
    cardSbcGaps: $id('cardSbcGaps'),
    cardCcGaps: $id('cardCcGaps'),
    toastContainer: $id('toastContainer'),
    // Periodic tab
    perDate: $id('perDate'),
    btnGenerate: $id('btnGenerate'),
    btnClearPeriodic: $id('btnClearPeriodic'),
    periodSelector: $id('periodSelector'),
    periodicReport: $id('periodicReport'),
    // Wash tab
    washSummary: $id('washSummary'),
    washComparison: $id('washComparison'),
    washDetails: $id('washDetails')
  };

  // ─── Helpers ───

  var pendingRequests = {};
  var requestId = 0;

  function bridgeCall(type, data, timeout) {
    if (!timeout) timeout = 30000;
    return new Promise(function(resolve, reject) {
      var id = 'req_' + (++requestId);
      var responseType = type + '_RESPONSE';
      console.log('[FH App] Sending: ' + type + ' id=' + id);

      var timer = setTimeout(function() {
        console.warn('[FH App] Timeout: ' + type + ' id=' + id);
        delete pendingRequests[id];
        reject(new Error('Bridge timeout for ' + type + '. Is the Tampermonkey bridge installed and enabled?'));
      }, timeout);

      pendingRequests[id] = { resolve: resolve, reject: reject, timer: timer, responseType: responseType };

      // Send request via postMessage (bridge listens on window message event)
      var msg = Object.assign({}, data || {}, { type: type, id: id });
      window.postMessage(msg, '*');
    });
  }

  // Listen for bridge responses via CustomEvent (avoids structured clone issues across sandbox)
  document.addEventListener('FH_BRIDGE_MSG', function(event) {
    var d;
    try {
      d = JSON.parse(event.detail);
    } catch (e) {
      return;
    }
    if (!d || !d.type) return;
    handleBridgeMessage(d);
  });

  function handleBridgeMessage(d) {
    // Bridge active announcement
    if (d.type === 'FH_BRIDGE_ACTIVE') {
      state.bridgeReady = true;
      els.bridgeStatus.textContent = 'Bridge: v' + (d.version || '?');
      els.bridgeStatus.className = 'bridge-status connected';
      console.log('[FH App] Bridge detected: v' + (d.version || '?'));
      return;
    }

    // Match responses to pending requests
    if (d.id && pendingRequests[d.id]) {
      var req = pendingRequests[d.id];
      clearTimeout(req.timer);
      delete pendingRequests[d.id];
      if (d.success) {
        console.log('[FH App] Response OK: ' + d.type + ' id=' + d.id);
        req.resolve(d.data);
      } else {
        console.error('[FH App] Response ERROR: ' + d.type + ' id=' + d.id + ' -> ' + (d.error || 'no error message'));
        req.reject(new Error(d.error || 'Unknown bridge error'));
      }
    }
  }

  function toast(msg, type) {
    if (!type) type = 'info';
    var el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    els.toastContainer.appendChild(el);
    setTimeout(function() { el.remove(); }, 5000);
  }

  function loading(container) {
    container.innerHTML = '<div class="loading-state"><div class="spinner"></div>Loading...</div>';
  }

  function empty(container, msg) {
    container.innerHTML = '<div class="empty-state">' + (msg || 'No data') + '</div>';
  }

  function shortZone(z) {
    // "paKivaT02" -> "T02", "paKivaA01" -> "A01"
    var m = z.match(/(T\d+|A\d+)$/i);
    return m ? m[1] : z;
  }

  function formatTs(epoch) {
    if (!epoch) return '-';
    var d = new Date(epoch * 1000);
    if (isNaN(d.getTime())) {
      d = new Date(epoch);
    }
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString();
  }

  function pct(val) {
    if (val === null || val === undefined) return '-';
    return (parseFloat(val) * 100).toFixed(1) + '%';
  }

  function num(val, decimals) {
    if (val === null || val === undefined) return '-';
    if (decimals === undefined) decimals = 1;
    return parseFloat(val).toFixed(decimals);
  }

  function colorClass(val, goodBelow, warnBelow) {
    var n = parseFloat(val);
    if (isNaN(n)) return '';
    if (n < goodBelow) return 'good';
    if (n < warnBelow) return 'warn';
    return 'bad';
  }

  // ─── Config Helpers ───

  function getSite() { return els.cfgSite.value.trim().toUpperCase(); }

  function getTimeRange() {
    var s = els.cfgStart.value;
    var e = els.cfgEnd.value;
    if (!s || !e) {
      // Default: last 4 hours to now
      var now = new Date();
      var start = new Date(now.getTime() - 4 * 3600000);
      e = now.toISOString();
      s = start.toISOString();
    } else {
      s = new Date(s).toISOString();
      e = new Date(e).toISOString();
    }
    return { startTime: s, endTime: e };
  }

  function getZonesComma() { return state.floors.join(','); }

  // ─── Default time range ───
  function setDefaultTimes() {
    var now = new Date();
    var start = new Date(now.getTime() - 4 * 3600000);
    // Format for datetime-local input
    function fmt(d) {
      return d.getFullYear() + '-' +
        String(d.getMonth()+1).padStart(2,'0') + '-' +
        String(d.getDate()).padStart(2,'0') + 'T' +
        String(d.getHours()).padStart(2,'0') + ':' +
        String(d.getMinutes()).padStart(2,'0');
    }
    els.cfgStart.value = fmt(start);
    els.cfgEnd.value = fmt(now);
  }

  // ─── Bridge Check ───
  function checkBridge() {
    window.postMessage({ type: 'FH_BRIDGE_CHECK' }, '*');
    setTimeout(function() {
      if (!state.bridgeReady) {
        els.bridgeStatus.textContent = 'Bridge: Not Found';
        els.bridgeStatus.className = 'bridge-status disconnected';
      }
    }, 3000);
  }

  // ─── Detect Floors ───
  function detectFloors() {
    var site = getSite();
    if (!site) { toast('Enter a site code', 'error'); return; }
    if (!state.bridgeReady) {
      toast('Tampermonkey bridge not detected. Install floorhealth-bridge.user.js and refresh.', 'error');
      return;
    }

    els.btnDetect.disabled = true;
    els.btnDetect.textContent = 'Detecting...';

    // Build a broad zone list to probe
    var probeZones = [];
    for (var i = 1; i <= 9; i++) {
      probeZones.push('paKivaA0' + i);
      probeZones.push('paKivaT0' + i);
    }

    bridgeCall('FH_STATION_WORK', {
      warehouse: site,
      zones: probeZones.join(',')
    }, 45000).then(function(data) {
      state.stationData = Array.isArray(data) ? data : [];
      state.site = site;

      // Extract unique floors from response
      var floorSet = {};
      state.stationData.forEach(function(row) {
        if (row.floor) floorSet[row.floor] = true;
      });
      state.floors = Object.keys(floorSet).sort();

      // Determine site type
      var hasT = false, hasA = false;
      state.floors.forEach(function(f) {
        if (/T\d+$/i.test(f)) hasT = true;
        if (/A\d+$/i.test(f)) hasA = true;
      });
      if (hasT && hasA) state.floorType = 'mixed';
      else if (hasA) state.floorType = 'fabric';
      else state.floorType = 'toterars';

      updateBanner();
      showDashboard();
      renderStationWork(state.stationData);
      toast('Detected ' + state.floors.length + ' floors at ' + site, 'success');

      els.btnRefreshAll.disabled = false;
      els.btnDetect.disabled = false;
      els.btnDetect.textContent = '\u{1F50D} Detect Floors';
    }).catch(function(err) {
      toast('Detection failed: ' + err.message, 'error');
      els.btnDetect.disabled = false;
      els.btnDetect.textContent = '\u{1F50D} Detect Floors';
    });
  }

  function updateBanner() {
    els.bannerSite.textContent = state.site;
    els.bannerType.textContent = state.floorType;
    els.bannerType.className = 'site-badge ' + state.floorType;
    els.bannerFloors.innerHTML = state.floors.map(function(f) {
      return '<span class="floor-chip">' + shortZone(f) + '</span>';
    }).join('');
    els.bannerStationCount.textContent = state.stationData.length + ' stations detected';
    els.siteBanner.classList.add('visible');
  }

  function showDashboard() {
    els.welcomeScreen.style.display = 'none';
    els.dashboard.style.display = 'block';
  }

  // ─── Render: Station Work ───
  function renderStationWork(data) {
    if (!data || data.length === 0) {
      empty(els.cardStations);
      els.stationCount.textContent = '0';
      return;
    }

    els.stationCount.textContent = data.length;

    // Group by floor for tabs
    var byFloor = {};
    data.forEach(function(row) {
      var f = row.floor || 'Unknown';
      if (!byFloor[f]) byFloor[f] = [];
      byFloor[f].push(row);
    });

    var floors = Object.keys(byFloor).sort();

    // Build tabs
    els.stationTabs.innerHTML = '';
    floors.forEach(function(f, idx) {
      var btn = document.createElement('button');
      btn.className = 'tab-btn' + (idx === 0 ? ' active' : '');
      btn.textContent = shortZone(f) + ' (' + byFloor[f].length + ')';
      btn.setAttribute('data-floor', f);
      btn.addEventListener('click', function() {
        els.stationTabs.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        renderStationTable(byFloor[f]);
      });
      els.stationTabs.appendChild(btn);
    });

    // Show first floor
    if (floors.length > 0) renderStationTable(byFloor[floors[0]]);
  }

  function renderStationTable(rows) {
    var html = '<table class="data-table"><thead><tr>';
    html += '<th>Station</th><th>Type</th><th>Mode</th><th>Drives</th>';
    html += '<th>Alloc Sec</th><th>Assign Sec</th><th>Gap %</th><th>Idle Min</th>';
    html += '<th>Stalled %</th><th>Andons</th>';
    html += '</tr></thead><tbody>';

    rows.sort(function(a, b) { return (a.station_id || 0) - (b.station_id || 0); });

    rows.forEach(function(r) {
      var gapClass = '';
      if (r.gap_percentage_last_hour !== null && r.gap_percentage_last_hour !== undefined) {
        var gv = parseFloat(r.gap_percentage_last_hour);
        if (gv > 10) gapClass = ' class="bad"';
        else if (gv > 5) gapClass = ' class="warn"';
      }
      html += '<tr>';
      html += '<td>' + (r.station_id || '-') + '</td>';
      html += '<td>' + (r.station_type || '-') + '</td>';
      html += '<td>' + (r.operating_mode || '-') + '</td>';
      html += '<td>' + (r.assigned_drives || '-') + '</td>';
      html += '<td>' + num(r.allocated_seconds, 0) + '</td>';
      html += '<td>' + num(r.assigned_seconds, 0) + '</td>';
      html += '<td' + gapClass + '>' + num(r.gap_percentage_last_hour, 1) + '%</td>';
      html += '<td>' + (r.idle_minutes !== null ? r.idle_minutes : '-') + '</td>';
      html += '<td>' + num(r.pct_stalled_tasks, 1) + '%</td>';
      html += '<td>' + (r.blocking_andons || 0) + '</td>';
      html += '</tr>';
    });

    html += '</tbody></table>';
    els.cardStations.innerHTML = html;
  }

  // ─── Render: Disabled Drives ───
  function fetchAndRenderDrives() {
    var tr = getTimeRange();
    loading(els.cardDrives);
    bridgeCall('FH_DISABLED_DRIVES', {
      warehouse: state.site,
      zones: getZonesComma(),
      startTime: tr.startTime,
      endTime: tr.endTime
    }).then(function(data) {
      state.cache.drives = data;
      renderDrives(data);
    }).catch(function(err) {
      empty(els.cardDrives, 'Error: ' + err.message);
    });
  }

  function renderDrives(data) {
    if (!data || (Array.isArray(data) && data.length === 0)) {
      empty(els.cardDrives);
      return;
    }
    var rows = Array.isArray(data) ? data : (data.obj ? [data] : []);
    if (rows.length === 0) { empty(els.cardDrives); return; }

    var html = '<table class="zone-table"><thead><tr>';
    html += '<th>Zone</th><th>Distinct Events</th><th>&gt;30 Min %</th><th>Avg Recovery (min)</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(r) {
      html += '<tr>';
      html += '<td>' + shortZone(r.zone || '') + '</td>';
      html += '<td>' + (r.total_distinct_drive_disable_events || 0) + '</td>';
      html += '<td>' + num(r.percentage_disabled_drive_events_gt_30mins, 1) + '%</td>';
      html += '<td>' + num(r.average_drive_recovery_mins, 1) + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardDrives.innerHTML = html;
  }

  // ─── Render: Obstructions ───
  function fetchAndRenderObstructions() {
    var tr = getTimeRange();
    loading(els.cardObstructions);
    bridgeCall('FH_OBSTRUCTIONS', {
      warehouse: state.site,
      zones: getZonesComma(),
      startTime: tr.startTime,
      endTime: tr.endTime
    }).then(function(data) {
      state.cache.obstructions = data;
      renderObstructions(data);
    }).catch(function(err) {
      empty(els.cardObstructions, 'Error: ' + err.message);
    });
  }

  function renderObstructions(data) {
    if (!data || (Array.isArray(data) && data.length === 0)) {
      empty(els.cardObstructions);
      return;
    }
    var rows = Array.isArray(data) ? data : [];
    if (rows.length === 0) { empty(els.cardObstructions); return; }

    var html = '<table class="zone-table"><thead><tr>';
    html += '<th>Zone</th><th>Total</th><th>&gt;30 Min %</th><th>Avg Recovery (min)</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(r) {
      html += '<tr>';
      html += '<td>' + shortZone(r.zone || '') + '</td>';
      html += '<td>' + (r.total_obstructions || 0) + '</td>';
      html += '<td>' + num(r.percentage_obstructions_gt_30_mins, 1) + '%</td>';
      html += '<td>' + num(r.average_obstruction_recovery_mins, 1) + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardObstructions.innerHTML = html;
  }

  // ─── Render: Pod Status (OOS + Online) ───
  function fetchAndRenderPods() {
    loading(els.cardPodStatus);
    var zoneList = state.floors;

    Promise.all([
      bridgeCall('FH_OOS_PODS', { warehouse: state.site, zoneList: zoneList }).catch(function() { return {}; }),
      bridgeCall('FH_ONLINE_PODS', { warehouse: state.site, zoneList: zoneList }).catch(function() { return {}; })
    ]).then(function(results) {
      var oos = results[0] || {};
      var online = results[1] || {};
      state.cache.pods = { oos: oos, online: online };
      renderPods(oos, online);
    }).catch(function(err) {
      empty(els.cardPodStatus, 'Error: ' + err.message);
    });
  }

  function renderPods(oos, online) {
    var html = '<table class="zone-table"><thead><tr>';
    html += '<th>Zone</th><th>Online Pods</th><th>Out of Service</th>';
    html += '</tr></thead><tbody>';

    state.floors.forEach(function(f) {
      var onVal = online[f] !== undefined ? Math.round(online[f]) : '-';
      var oosVal = oos[f] !== undefined ? Math.round(oos[f]) : '-';
      html += '<tr>';
      html += '<td>' + shortZone(f) + '</td>';
      html += '<td>' + onVal + '</td>';
      html += '<td>' + oosVal + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardPodStatus.innerHTML = html;
  }

  // ─── Render: Pod Restrictions ───
  function fetchAndRenderRestrictions() {
    loading(els.cardRestrictions);

    var promises = state.floors.map(function(zone) {
      return bridgeCall('FH_POD_RESTRICTIONS', {
        warehouse: state.site,
        zone: zone
      }).then(function(data) {
        return { zone: zone, data: data };
      }).catch(function() {
        return { zone: zone, data: null };
      });
    });

    Promise.all(promises).then(function(results) {
      state.cache.restrictions = results;
      renderRestrictions(results);
    });
  }

  function renderRestrictions(results) {
    var allRows = [];
    results.forEach(function(r) {
      if (!r.data) return;
      var details = r.data.zoneRestrictionDetails || r.data.obj && r.data.obj.zoneRestrictionDetails || [];
      // Handle flat dict format from ParseJson-style response
      if (!Array.isArray(details) && r.data) {
        // Try to extract from the raw object
        var keys = Object.keys(r.data);
        keys.forEach(function(k) {
          if (k.indexOf('zoneRestrictionDetails') !== -1 && k.indexOf('podId') !== -1) {
            // Flatten
          }
        });
        // If data has obj.zoneRestrictionDetails as array
        if (r.data.obj && Array.isArray(r.data.obj.zoneRestrictionDetails)) {
          details = r.data.obj.zoneRestrictionDetails;
        }
      }
      if (Array.isArray(details)) {
        details.forEach(function(d) {
          allRows.push({
            zone: shortZone(r.zone),
            podId: d.podId,
            events: Array.isArray(d.events) ? d.events.join(', ') : (d.events || ''),
            emptyPod: d.emptyPod
          });
        });
      }
    });

    if (allRows.length === 0) {
      empty(els.cardRestrictions, 'No restrictions found');
      return;
    }

    var html = '<table class="data-table"><thead><tr>';
    html += '<th>Zone</th><th>Pod ID</th><th>Events</th><th>Empty</th>';
    html += '</tr></thead><tbody>';

    allRows.forEach(function(r) {
      html += '<tr>';
      html += '<td>' + r.zone + '</td>';
      html += '<td>' + (r.podId || '-') + '</td>';
      html += '<td>' + (r.events || '-') + '</td>';
      html += '<td>' + (r.emptyPod !== undefined ? r.emptyPod : '-') + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardRestrictions.innerHTML = html;
  }

  // ─── Render: Andons ───
  function fetchAndRenderAndons() {
    loading(els.cardAndons);
    bridgeCall('FH_ANDONS', {
      warehouse: state.site,
      zones: getZonesComma()
    }).then(function(data) {
      var rows = Array.isArray(data) ? data : [];
      state.cache.andons = rows;
      els.andonCount.textContent = rows.length;
      renderAndons(rows);
    }).catch(function(err) {
      empty(els.cardAndons, 'Error: ' + err.message);
    });
  }

  function renderAndons(rows) {
    if (rows.length === 0) { empty(els.cardAndons, 'No active andons'); return; }

    var html = '<table class="data-table"><thead><tr>';
    html += '<th>Zone</th><th>Type</th><th>Andon</th><th>Blocking</th><th>Created By</th><th>Time</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(r) {
      var blockClass = r.is_blocking ? ' style="color:var(--red);font-weight:600"' : '';
      html += '<tr>';
      html += '<td>' + shortZone(r.zone || '') + '</td>';
      html += '<td>' + (r.type || '-') + '</td>';
      html += '<td>' + (r.andon_type || '-') + '</td>';
      html += '<td' + blockClass + '>' + (r.is_blocking ? 'YES' : 'No') + '</td>';
      html += '<td>' + (r.created_by_user_id || '-') + '</td>';
      html += '<td>' + formatTs(r.time_created) + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardAndons.innerHTML = html;
  }

  // ─── Render: User Areas ───
  function fetchAndRenderAreas() {
    loading(els.cardAreas);
    bridgeCall('FH_USER_AREAS', {
      warehouse: state.site,
      zones: getZonesComma()
    }).then(function(data) {
      var rows = Array.isArray(data) ? data : [];
      state.cache.areas = rows;
      els.areaCount.textContent = rows.length;
      renderAreas(rows);
    }).catch(function(err) {
      empty(els.cardAreas, 'Error: ' + err.message);
    });
  }

  function renderAreas(rows) {
    if (rows.length === 0) { empty(els.cardAreas, 'No active user areas'); return; }

    var html = '<table class="data-table"><thead><tr>';
    html += '<th>Zone</th><th>Login</th><th>Area Type</th><th>Longstanding</th><th>Created</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(r) {
      var lsClass = r.is_longstanding ? ' style="color:var(--yellow)"' : '';
      html += '<tr>';
      html += '<td>' + shortZone(r.floor || '') + '</td>';
      html += '<td>' + (r.creator_user_id || '-') + '</td>';
      html += '<td>' + (r.user_area_type || '-') + '</td>';
      html += '<td' + lsClass + '>' + (r.is_longstanding ? 'Yes' : 'No') + '</td>';
      html += '<td>' + formatTs(r.time_opened) + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardAreas.innerHTML = html;
  }

  // ─── Render: Blocked CPT Pods ───
  function fetchAndRenderBlocked() {
    loading(els.cardBlocked);
    bridgeCall('FH_BLOCKED_PODS', {
      warehouse: state.site,
      zones: getZonesComma()
    }).then(function(data) {
      var rows = Array.isArray(data) ? data : [];
      state.cache.blocked = rows;
      els.blockedCount.textContent = rows.length;
      renderBlocked(rows);
    }).catch(function(err) {
      empty(els.cardBlocked, 'Error: ' + err.message);
    });
  }

  function renderBlocked(rows) {
    if (rows.length === 0) { empty(els.cardBlocked, 'No blocked CPT pods'); return; }

    var html = '<table class="data-table"><thead><tr>';
    html += '<th>Zone</th><th>Pod ID</th><th>Process Path</th><th>CPT</th><th>Shipment</th><th>Created</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(r) {
      var cptDisplay = '-';
      if (r.expected_ship_time) {
        cptDisplay = formatTs(r.expected_ship_time);
      }
      html += '<tr>';
      html += '<td>' + shortZone(r.zone || '') + '</td>';
      html += '<td>' + (r.pod_id || '-') + '</td>';
      html += '<td>' + (r.pick_process_path || '-') + '</td>';
      html += '<td>' + cptDisplay + '</td>';
      html += '<td>' + (r.shipment_id || '-') + '</td>';
      html += '<td>' + (r.created_timestamp || '-') + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    els.cardBlocked.innerHTML = html;
  }

  // ─── Render: Session Gaps ───
  function fetchAndRenderGaps(workType, container) {
    var tr = getTimeRange();
    loading(container);
    bridgeCall('FH_SESSION_GAPS', {
      warehouse: state.site,
      zones: getZonesComma(),
      startTime: tr.startTime,
      endTime: tr.endTime,
      workType: workType
    }).then(function(data) {
      var metrics = [];
      if (data && data.metrics) metrics = data.metrics;
      else if (data && data.obj && data.obj.metrics) metrics = data.obj.metrics;
      else if (Array.isArray(data)) metrics = data;

      state.cache[workType === 'SIMPLE_BIN_COUNT' ? 'sbcGaps' : 'ccGaps'] = metrics;
      renderGaps(metrics, container);
    }).catch(function(err) {
      empty(container, 'Error: ' + err.message);
    });
  }

  function renderGaps(metrics, container) {
    if (!metrics || metrics.length === 0) { empty(container, 'No gap data'); return; }

    var html = '<table class="zone-table"><thead><tr>';
    html += '<th>Zone</th><th>Session Gap %</th>';
    html += '</tr></thead><tbody>';

    metrics.forEach(function(m) {
      var gapVal = m.sessionGapPercentage;
      var gapClass = '';
      if (gapVal !== null && gapVal !== undefined) {
        var gn = parseFloat(gapVal);
        if (gn > 10) gapClass = ' style="color:var(--red)"';
        else if (gn > 5) gapClass = ' style="color:var(--yellow)"';
        else gapClass = ' style="color:var(--green)"';
      }
      html += '<tr>';
      html += '<td>' + shortZone(m.area || '') + '</td>';
      html += '<td' + gapClass + '>' + num(gapVal, 2) + '%</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    container.innerHTML = html;
  }

  // ─── Summary Row ───
  function updateSummary() {
    var cards = [];

    // Total stations
    cards.push({
      value: state.stationData.length,
      label: 'Active Stations',
      cls: ''
    });

    // Total floors
    cards.push({
      value: state.floors.length,
      label: 'Floors',
      cls: ''
    });

    // Blocking andons
    var blockingAndons = 0;
    if (state.cache.andons) {
      state.cache.andons.forEach(function(a) {
        if (a.is_blocking) blockingAndons++;
      });
    }
    cards.push({
      value: blockingAndons,
      label: 'Blocking Andons',
      cls: blockingAndons > 0 ? 'bad' : 'good'
    });

    // Blocked pods
    var blockedCount = state.cache.blocked ? state.cache.blocked.length : 0;
    cards.push({
      value: blockedCount,
      label: 'Blocked CPT Pods',
      cls: blockedCount > 5 ? 'bad' : blockedCount > 0 ? 'warn' : 'good'
    });

    // Restrictions total
    var restrictionCount = 0;
    if (state.cache.restrictions) {
      state.cache.restrictions.forEach(function(r) {
        if (r.data) {
          var details = r.data.zoneRestrictionDetails || (r.data.obj && r.data.obj.zoneRestrictionDetails) || [];
          if (Array.isArray(details)) restrictionCount += details.length;
        }
      });
    }
    cards.push({
      value: restrictionCount,
      label: 'Pod Restrictions',
      cls: restrictionCount > 20 ? 'bad' : restrictionCount > 5 ? 'warn' : 'good'
    });

    // User areas
    var areaCount = state.cache.areas ? state.cache.areas.length : 0;
    cards.push({
      value: areaCount,
      label: 'User Areas',
      cls: ''
    });

    els.summaryRow.innerHTML = cards.map(function(c) {
      return '<div class="summary-card"><div class="value ' + c.cls + '">' + c.value + '</div><div class="label">' + c.label + '</div></div>';
    }).join('');
  }

  // ─── Refresh All ───
  function refreshAll() {
    if (!state.site || state.floors.length === 0) {
      toast('Detect floors first', 'error');
      return;
    }

    els.btnRefreshAll.disabled = true;
    els.btnRefreshAll.textContent = 'Loading...';

    // Re-fetch station work
    bridgeCall('FH_STATION_WORK', {
      warehouse: state.site,
      zones: getZonesComma()
    }).then(function(data) {
      state.stationData = Array.isArray(data) ? data : [];
      renderStationWork(state.stationData);
    }).catch(function() {});

    // Fetch all sections in parallel
    fetchAndRenderDrives();
    fetchAndRenderObstructions();
    fetchAndRenderPods();
    fetchAndRenderRestrictions();
    fetchAndRenderAndons();
    fetchAndRenderAreas();
    fetchAndRenderBlocked();
    fetchAndRenderGaps('SIMPLE_BIN_COUNT', els.cardSbcGaps);
    fetchAndRenderGaps('CYCLE_COUNT', els.cardCcGaps);

    // Update summary after a delay to let data come in
    setTimeout(function() {
      updateSummary();
      els.btnRefreshAll.disabled = false;
      els.btnRefreshAll.textContent = '\u21BB Refresh All';
    }, 8000);
  }

  // ─── Period Selection (Periodic Tab) ───
  function selectPeriod(period) {
    state.currentPeriod = period;
    els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) {
      btn.classList.remove('active');
      if (btn.getAttribute('data-period') === period) btn.classList.add('active');
    });
  }

  // Period columns: SOS, P1, P2, P3, EOS
  var PERIOD_COLS = ['SOS', 'P1', 'P2', 'P3', 'EOS'];

  function generatePeriodic() {
    if (!state.site || state.floors.length === 0) {
      toast('Detect floors first from the Dashboard tab', 'error');
      return;
    }

    var period = state.currentPeriod;
    var date = $id('perDate').value;
    if (!date) {
      var now = new Date();
      date = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0');
    }

    // Get outbound and inbound time ranges
    var tr = getTimeRangeForPeriod(period);
    var outStart = tr.outbound.start;
    var outEnd = tr.outbound.end;
    var inStart = tr.inbound.start;
    var inEnd = tr.inbound.end;
    var wideStart = tr.start; // widest window
    var wideEnd = tr.end;
    var zones = getZonesComma();

    var reportEl = $id('periodicReport');
    reportEl.innerHTML = '<div class="loading-state"><div class="spinner"></div>Generating ' + period + ' report...</div>';

    // Show title
    var titleEl = $id('periodicTitle');
    var shift = $id('perShift').value;
    $id('perTitleText').textContent = state.site + ' Floor Health Periodic Report ' + shift.charAt(0).toUpperCase() + shift.slice(1) + ' Shift: ' + date;
    titleEl.style.display = 'block';

    // Fetch all data in parallel — outbound-timed and inbound-timed separately
    Promise.all([
      // 0: Disabled drives (outbound window)
      bridgeCall('FH_DISABLED_DRIVES', { warehouse: state.site, zones: zones, startTime: outStart, endTime: outEnd }).catch(function() { return []; }),
      // 1: Obstructions (outbound window)
      bridgeCall('FH_OBSTRUCTIONS', { warehouse: state.site, zones: zones, startTime: outStart, endTime: outEnd }).catch(function() { return []; }),
      // 2: Blocked pods (live)
      bridgeCall('FH_BLOCKED_PODS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      // 3: Andons (live)
      bridgeCall('FH_ANDONS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      // 4: User areas (live)
      bridgeCall('FH_USER_AREAS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      // 5: OOS pods (live)
      bridgeCall('FH_OOS_PODS', { warehouse: state.site, zoneList: state.floors }).catch(function() { return {}; }),
      // 6: Online pods (live)
      bridgeCall('FH_ONLINE_PODS', { warehouse: state.site, zoneList: state.floors }).catch(function() { return {}; }),
      // 7: SBC gaps (inbound window)
      bridgeCall('FH_SESSION_GAPS', { warehouse: state.site, zones: zones, startTime: inStart, endTime: inEnd, workType: 'SIMPLE_BIN_COUNT' }).catch(function() { return {}; }),
      // 8: Cycle count gaps (inbound window)
      bridgeCall('FH_SESSION_GAPS', { warehouse: state.site, zones: zones, startTime: inStart, endTime: inEnd, workType: 'CYCLE_COUNT' }).catch(function() { return {}; }),
      // 9: Station work (live)
      bridgeCall('FH_STATION_WORK', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      // 10: Outbound pick gaps (outbound window)
      bridgeCall('FH_SESSION_GAPS', { warehouse: state.site, zones: zones, startTime: outStart, endTime: outEnd, workType: 'PICK' }).catch(function() { return {}; }),
      // 11: Consolidation gaps (inbound window)
      bridgeCall('FH_SESSION_GAPS', { warehouse: state.site, zones: zones, startTime: inStart, endTime: inEnd, workType: 'CONSOLIDATION' }).catch(function() { return {}; })
    ]).then(function(results) {
      var periodData = {
        period: period,
        date: date,
        timestamp: new Date().toLocaleString(),
        timeRange: tr,
        drives: Array.isArray(results[0]) ? results[0] : [],
        obstructions: Array.isArray(results[1]) ? results[1] : [],
        blockedPods: Array.isArray(results[2]) ? results[2] : [],
        andons: Array.isArray(results[3]) ? results[3] : [],
        userAreas: Array.isArray(results[4]) ? results[4] : [],
        oosPods: results[5] || {},
        onlinePods: results[6] || {},
        sbcGaps: results[7],
        ccGaps: results[8],
        stations: Array.isArray(results[9]) ? results[9] : [],
        pickGaps: results[10],
        consolidationGaps: results[11]
      };

      state.periodicCache = periodData;
      renderPeriodicReport();
      toast(period + ' report generated (' + periodData.stations.length + ' stations)', 'success');
    }).catch(function(err) {
      reportEl.innerHTML = '<div class="empty-state">Error: ' + err.message + '</div>';
    });
  }

  // ─── Build zone-keyed data for the report ───
  function zoneVal(dataArr, zoneField, valField) {
    var map = {};
    if (!Array.isArray(dataArr)) return map;
    dataArr.forEach(function(r) {
      var z = shortZone(r[zoneField] || '');
      map[z] = (map[z] || 0) + (parseFloat(r[valField]) || 0);
    });
    return map;
  }

  function zoneCount(dataArr, zoneField, filterFn) {
    var map = {};
    if (!Array.isArray(dataArr)) return map;
    dataArr.forEach(function(r) {
      if (filterFn && !filterFn(r)) return;
      var z = shortZone(r[zoneField] || '');
      map[z] = (map[z] || 0) + 1;
    });
    return map;
  }

  function gapsByZone(gapData) {
    var map = {};
    var metrics = [];
    if (gapData && gapData.metrics) metrics = gapData.metrics;
    else if (gapData && gapData.obj && gapData.obj.metrics) metrics = gapData.obj.metrics;
    metrics.forEach(function(m) {
      map[shortZone(m.area || '')] = parseFloat(m.sessionGapPercentage) || 0;
    });
    return map;
  }

  // ─── Render the full periodic report grid ───
  function renderPeriodicReport() {
    var zones = state.floors.map(shortZone);
    var reportEl = $id('periodicReport');

    // Build current period data maps
    var data = state.periodicCache;
    if (!data) { reportEl.innerHTML = '<div class="empty-state">No data</div>'; return; }

    var curPeriod = data.period;

    // Helper: get value for a zone from a snapshot or current data
    function getVal(period, sectionKey, zone) {
      if (period === curPeriod && state.periodicCache._computed) {
        var m = state.periodicCache._computed[sectionKey];
        return m ? (m[zone] || 0) : 0;
      }
      if (state.snapshots[period] && state.snapshots[period]._computed) {
        var m2 = state.snapshots[period]._computed[sectionKey];
        return m2 ? (m2[zone] || 0) : 0;
      }
      return '';
    }

    // Compute zone maps for current period
    var computed = {};
    computed.disabledDrives = zoneVal(data.drives, 'zone', 'total_distinct_drive_disable_events');
    computed.obstructions = zoneVal(data.obstructions, 'zone', 'total_obstructions');
    computed.driveResponseTime = zoneVal(data.drives, 'zone', 'average_drive_recovery_mins');
    computed.obstructionResponseTime = zoneVal(data.obstructions, 'zone', 'average_obstruction_recovery_mins');
    computed.cptBlockedPods = zoneCount(data.blockedPods, 'zone');
    computed.blockedAndons = zoneCount(data.andons, 'zone', function(a) { return a.is_blocking; });
    computed.unblockedAndons = zoneCount(data.andons, 'zone', function(a) { return !a.is_blocking; });
    computed.managedAreas = zoneCount(data.userAreas, 'floor', function(a) { return a.user_area_type === 'MANAGED'; });
    computed.prohibitAreas = zoneCount(data.userAreas, 'floor', function(a) { return a.user_area_type === 'PROHIBIT' || a.user_area_type === 'PROHIBITED'; });

    // Pod metrics from iGraph (already zone-keyed)
    computed.podsInService = {};
    computed.podsOutOfService = {};
    state.floors.forEach(function(f) {
      var z = shortZone(f);
      computed.podsInService[z] = Math.round(data.onlinePods[f] || 0);
      computed.podsOutOfService[z] = Math.round(data.oosPods[f] || 0);
    });

    // Gaps
    computed.sbcGaps = gapsByZone(data.sbcGaps);
    computed.ccGaps = gapsByZone(data.ccGaps);
    computed.overallPickGaps = gapsByZone(data.pickGaps);
    computed.pickToToteGaps = {}; // needs specific workType from Vantage
    computed.pickToRebinGaps = {}; // needs specific workType from Vantage
    computed.overallIcqaGaps = {};
    computed.consolidationGaps = gapsByZone(data.consolidationGaps);

    state.periodicCache._computed = computed;

    // ─── Build HTML ───
    function sectionHTML(title, colorClass, sectionKey, isDecimal) {
      var h = '<div class="per-section">';
      h += '<div class="per-section-header ' + colorClass + '">' + title + '</div>';
      h += '<table class="per-tbl"><thead><tr><th>Floor</th>';
      PERIOD_COLS.forEach(function(p) { h += '<th>' + p + '</th>'; });
      h += '</tr></thead><tbody>';

      var totals = {};
      PERIOD_COLS.forEach(function(p) { totals[p] = 0; });

      zones.forEach(function(z) {
        h += '<tr>';
        h += '<td>' + z + '</td>';
        PERIOD_COLS.forEach(function(p) {
          var v = getVal(p, sectionKey, z);
          var display = '';
          if (v === '' || v === undefined) { display = ''; }
          else if (isDecimal) { display = parseFloat(v).toFixed(1); totals[p] += parseFloat(v) || 0; }
          else { display = Math.round(v); totals[p] += parseFloat(v) || 0; }
          var cls = (display === '' ? '' : (display == 0 ? ' class="zero"' : ' class="has-val"'));
          h += '<td' + cls + '>' + display + '</td>';
        });
        h += '</tr>';
      });

      // Total row
      h += '<tr class="total-row"><td>Total</td>';
      PERIOD_COLS.forEach(function(p) {
        var tv = isDecimal ? totals[p].toFixed(1) : Math.round(totals[p]);
        var hasAny = false;
        zones.forEach(function(z) { if (getVal(p, sectionKey, z) !== '') hasAny = true; });
        h += '<td>' + (hasAny ? tv : '') + '</td>';
      });
      h += '</tr></tbody></table></div>';
      return h;
    }

    var html = '<div class="per-report">';

    // Column 1: Floor health counts
    html += sectionHTML('Disabled Drives', 'gold', 'disabledDrives');
    html += sectionHTML('Obstructions', 'gold', 'obstructions');
    html += sectionHTML('CPT Blocked Pods', 'gold', 'cptBlockedPods');
    html += sectionHTML('Blocked Andons', 'gold', 'blockedAndons');
    html += sectionHTML('Unblocked Andons', 'gold', 'unblockedAndons');
    html += sectionHTML('Managed Areas', 'gold', 'managedAreas');
    html += sectionHTML('Prohibit Areas', 'gold', 'prohibitAreas');

    // Column 2: Pod metrics
    html += sectionHTML('Pods in Service', 'blue', 'podsInService');
    html += sectionHTML('Pods Out of Service', 'blue', 'podsOutOfService');

    // Column 3: Response times
    html += sectionHTML('Drive Response Time (Min)', 'green', 'driveResponseTime', true);
    html += sectionHTML('Obstruction Response Time (Min)', 'green', 'obstructionResponseTime', true);

    // Column 4: Work gaps
    html += sectionHTML('Overall Pick Work Gaps', 'orange', 'overallPickGaps', true);
    html += sectionHTML('Pick to Tote/Arsaw Gaps', 'orange', 'pickToToteGaps', true);
    html += sectionHTML('Pick to Rebin Gaps', 'orange', 'pickToRebinGaps', true);
    html += sectionHTML('Overall ICQA Gaps', 'orange', 'overallIcqaGaps', true);
    html += sectionHTML('SBC Work Gaps', 'orange', 'sbcGaps', true);
    html += sectionHTML('Cycle Count Gaps', 'orange', 'ccGaps', true);
    html += sectionHTML('Consolidation Gaps', 'orange', 'consolidationGaps', true);

    html += '</div>';
    reportEl.innerHTML = html;
  }

  function saveSnapshot() {
    if (!state.periodicCache || !state.periodicCache.period) {
      toast('Generate a report first', 'error');
      return;
    }
    var period = state.currentPeriod;
    state.snapshots[period] = JSON.parse(JSON.stringify(state.periodicCache));
    toast('Snapshot saved for ' + period, 'success');

    els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) {
      if (btn.getAttribute('data-period') === period) btn.classList.add('saved');
    });

    // Re-render to show data in all period columns
    renderPeriodicReport();
  }

  // ─── Wash Tab ───
  function renderWash() {
    var sos = state.snapshots['SOS'];
    var eos = state.snapshots['EOS'];

    if (!sos || !eos) {
      els.washSummary.innerHTML = '<div class="empty-state">Save both SOS and EOS snapshots to generate wash report</div>';
      return;
    }

    // Compare key metrics
    var html = '<table class="zone-table"><thead><tr><th>Metric</th><th>SOS</th><th>EOS</th><th>Delta</th></tr></thead><tbody>';

    var sosAndons = sos.andons.length;
    var eosAndons = eos.andons.length;
    html += '<tr><td>Active Andons</td><td>' + sosAndons + '</td><td>' + eosAndons + '</td><td>' + (eosAndons - sosAndons) + '</td></tr>';

    var sosBlocking = 0, eosBlocking = 0;
    sos.andons.forEach(function(a) { if (a.is_blocking) sosBlocking++; });
    eos.andons.forEach(function(a) { if (a.is_blocking) eosBlocking++; });
    html += '<tr><td>Blocking Andons</td><td>' + sosBlocking + '</td><td>' + eosBlocking + '</td><td>' + (eosBlocking - sosBlocking) + '</td></tr>';

    html += '<tr><td>Stations</td><td>' + sos.stations.length + '</td><td>' + eos.stations.length + '</td><td>' + (eos.stations.length - sos.stations.length) + '</td></tr>';

    html += '</tbody></table>';
    els.washSummary.innerHTML = html;

    // Period comparison across all saved snapshots
    var periods = ['SOS', 'P1', 'P2', 'P3', 'EOS'];
    var compHtml = '<table class="zone-table"><thead><tr><th>Period</th><th>Stations</th><th>Andons</th><th>Blocking</th></tr></thead><tbody>';
    periods.forEach(function(p) {
      var snap = state.snapshots[p];
      if (!snap) return;
      var ba = 0;
      snap.andons.forEach(function(a) { if (a.is_blocking) ba++; });
      compHtml += '<tr><td>' + p + '</td><td>' + snap.stations.length + '</td><td>' + snap.andons.length + '</td><td>' + ba + '</td></tr>';
    });
    compHtml += '</tbody></table>';
    els.washComparison.innerHTML = compHtml;
  }

  // ─── Main Tab Navigation ───
  function switchTab(tabName) {
    document.querySelectorAll('.main-tab').forEach(function(t) {
      t.classList.toggle('active', t.getAttribute('data-tab') === tabName);
    });
    document.querySelectorAll('.tab-page').forEach(function(p) {
      p.classList.toggle('active', p.id === 'page-' + tabName);
    });
  }

  document.querySelectorAll('.main-tab').forEach(function(tab) {
    tab.addEventListener('click', function() {
      switchTab(tab.getAttribute('data-tab'));
    });
  });

  // ─── Clear ───
  function clearAll() {
    state.stationData = [];
    state.floors = [];
    state.cache = {};
    state.site = '';

    els.siteBanner.classList.remove('visible');
    els.dashboard.style.display = 'none';
    els.welcomeScreen.style.display = 'flex';
    els.btnRefreshAll.disabled = true;

    // Clear all card contents
    ['cardDrives','cardObstructions','cardPodStatus','cardRestrictions',
     'cardStations','cardAndons','cardAreas','cardBlocked','cardSbcGaps','cardCcGaps'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.innerHTML = '<div class="empty-state">No data</div>';
    });
    els.summaryRow.innerHTML = '';
    els.stationTabs.innerHTML = '';
  }

  // ─── Refresh Buttons (individual cards) ───
  var refreshMap = {
    'drives': fetchAndRenderDrives,
    'obstructions': fetchAndRenderObstructions,
    'pods': fetchAndRenderPods,
    'restrictions': fetchAndRenderRestrictions,
    'andons': fetchAndRenderAndons,
    'areas': fetchAndRenderAreas,
    'sbcGaps': function() { fetchAndRenderGaps('SIMPLE_BIN_COUNT', els.cardSbcGaps); },
    'ccGaps': function() { fetchAndRenderGaps('CYCLE_COUNT', els.cardCcGaps); }
  };

  document.addEventListener('click', function(e) {
    var btn = e.target.closest('.refresh-btn');
    if (btn) {
      var key = btn.getAttribute('data-refresh');
      if (refreshMap[key]) refreshMap[key]();
    }
  });

  // â”€â”€â”€ Period Settings (Days + Nights) â”€â”€â”€
  var DEFAULT_SETTINGS = {
    days: {
      sos: { outStart:'07:30',outEnd:'07:30',inStart:'07:00',inEnd:'07:00' },
      eos: { outStart:'07:30',outEnd:'18:00',inStart:'07:00',inEnd:'18:00' },
      periods: [
        { name:'P1',outStart:'07:30',outEnd:'11:00',inStart:'07:00',inEnd:'10:30' },
        { name:'P2',outStart:'12:30',outEnd:'16:00',inStart:'12:00',inEnd:'15:30' },
        { name:'P3',outStart:'16:00',outEnd:'18:00',inStart:'15:30',inEnd:'18:00' }
      ]
    },
    nights: {
      sos: { outStart:'18:30',outEnd:'18:30',inStart:'18:00',inEnd:'18:00' },
      eos: { outStart:'18:30',outEnd:'06:00',inStart:'18:00',inEnd:'06:00' },
      periods: [
        { name:'P1',outStart:'18:30',outEnd:'22:00',inStart:'18:00',inEnd:'21:30' },
        { name:'P2',outStart:'23:00',outEnd:'03:00',inStart:'22:30',inEnd:'02:30' },
        { name:'P3',outStart:'03:00',outEnd:'06:00',inStart:'02:30',inEnd:'06:00' }
      ]
    }
  };

  function getActiveShift() { return $id('perShift').value || 'days'; }
  function getShiftSettings(sh) { var a=state.periodSettings||DEFAULT_SETTINGS; return a[sh]||a.days||DEFAULT_SETTINGS.days; }
  function getActiveShiftSettings() { return getShiftSettings(getActiveShift()); }

  function loadSettings() {
    try {
      var s2=localStorage.getItem('fh_period_settings_v2');
      if(s2) return JSON.parse(s2);
      var v1=localStorage.getItem('fh_period_settings');
      if(v1){ var o=JSON.parse(v1); if(o.sos&&!o.days) return {days:o,nights:JSON.parse(JSON.stringify(DEFAULT_SETTINGS.nights))}; if(o.days) return o; }
    } catch(e){}
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }

  function persistSettings() { localStorage.setItem('fh_period_settings_v2',JSON.stringify(state.periodSettings)); }

  // â”€â”€â”€ Settings Modal â”€â”€â”€
  var settingsModalShift = 'days';
  var TI='background:var(--bg);border:1px solid var(--border);color:var(--text);padding:4px 6px;border-radius:var(--radius);font-size:12px;width:100px;';

  function openSettingsModal() {
    $id('settingsModal').style.display='flex';
    settingsModalShift=getActiveShift();
    renderModalTabs(); renderModalContent();
  }
  function closeSettingsModal() { $id('settingsModal').style.display='none'; }

  function renderModalTabs() {
    var bar=$id('modalShiftTabs'); bar.innerHTML='';
    ['days','nights'].forEach(function(s){
      var b=document.createElement('button');
      b.className='tab-btn'+(settingsModalShift===s?' active':'');
      b.textContent=s==='days'?'\u2600 Days':'\uD83C\uDF19 Nights';
      b.addEventListener('click',function(){ saveModalToState(); settingsModalShift=s; renderModalTabs(); renderModalContent(); });
      bar.appendChild(b);
    });
  }

  function renderModalContent() {
    var s=getShiftSettings(settingsModalShift), c=$id('modalBody'), h='';
    h+='<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">';
    h+=sosEosCard('SOS',s.sos,'sos'); h+=sosEosCard('EOS',s.eos,'eos');
    h+='</div>';
    h+='<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">';
    h+='<span style="font-size:13px;font-weight:700;">Periods ('+(settingsModalShift==='days'?'Days':'Nights')+')</span>';
    h+='<button class="btn btn-sm btn-primary" id="modalAddPeriod">+ Add Period</button></div>';
    h+='<div style="display:grid;grid-template-columns:55px 1fr 1fr 1fr 1fr 28px;gap:6px;padding:0 12px 4px;font-size:10px;font-weight:600;">';
    h+='<span style="color:var(--text-dim)">Name</span><span style="color:var(--accent)">Out Start</span><span style="color:var(--accent)">Out End</span>';
    h+='<span style="color:var(--orange)">In Start</span><span style="color:var(--orange)">In End</span><span></span></div>';
    h+='<div id="modalPeriodRows" style="display:flex;flex-direction:column;gap:6px;">';
    (s.periods||[]).forEach(function(p){ h+=periodRowHTML(p); });
    h+='</div>';
    c.innerHTML=h;
    $id('modalAddPeriod').addEventListener('click',function(){
      var ct=$id('modalPeriodRows'), n=ct.querySelectorAll('.mpr').length;
      ct.insertAdjacentHTML('beforeend',periodRowHTML({name:'P'+(n+1),outStart:'07:30',outEnd:'11:00',inStart:'07:00',inEnd:'10:30'}));
      wireRm();
    });
    wireRm();
  }

  function sosEosCard(label,cfg,pfx) {
    var h='<div class="card"><div class="card-header" style="padding:8px 12px;font-size:12px;">'+label+'</div>';
    h+='<div class="card-body" style="padding:10px 12px;"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">';
    h+=timeCol('OUTBOUND','var(--accent)',pfx,'out',cfg);
    h+=timeCol('INBOUND','var(--orange)',pfx,'in',cfg);
    h+='</div></div></div>';
    return h;
  }

  function timeCol(title,color,pfx,dir,cfg) {
    var h='<div><div style="font-size:10px;font-weight:700;color:'+color+';margin-bottom:4px;">'+title+'</div>';
    h+='<div style="display:flex;gap:4px;align-items:center;font-size:11px;margin-bottom:3px;">';
    h+='<span style="color:var(--text-dim);font-weight:600;width:32px;">Start</span>';
    h+='<input type="time" class="modal-'+pfx+'-'+dir+'Start" value="'+cfg[dir+'Start']+'" style="'+TI+'"></div>';
    h+='<div style="display:flex;gap:4px;align-items:center;font-size:11px;">';
    h+='<span style="color:var(--text-dim);font-weight:600;width:32px;">End</span>';
    h+='<input type="time" class="modal-'+pfx+'-'+dir+'End" value="'+cfg[dir+'End']+'" style="'+TI+'"></div></div>';
    return h;
  }

  function periodRowHTML(p) {
    return '<div class="mpr" style="display:grid;grid-template-columns:55px 1fr 1fr 1fr 1fr 28px;gap:6px;align-items:center;padding:6px 12px;background:var(--surface2);border-radius:var(--radius);">'+
      '<input class="mpr-name" type="text" value="'+(p.name||'')+'" maxlength="6" style="width:50px;background:var(--bg);border:1px solid var(--border);color:var(--accent);padding:4px 6px;border-radius:var(--radius);font-size:13px;font-weight:700;text-align:center;">'+
      '<input class="mpr-outStart" type="time" value="'+(p.outStart||'07:30')+'" style="'+TI+'">'+
      '<input class="mpr-outEnd" type="time" value="'+(p.outEnd||'11:00')+'" style="'+TI+'">'+
      '<input class="mpr-inStart" type="time" value="'+(p.inStart||'07:00')+'" style="'+TI+'">'+
      '<input class="mpr-inEnd" type="time" value="'+(p.inEnd||'10:30')+'" style="'+TI+'">'+
      '<button class="mpr-rm" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:15px;padding:0;">&#10005;</button></div>';
  }

  function wireRm() { $id('modalPeriodRows').querySelectorAll('.mpr-rm').forEach(function(b){ b.onclick=function(){ b.closest('.mpr').remove(); }; }); }

  function saveModalToState() {
    var body=$id('modalBody'); if(!body||!body.querySelector) return;
    function v(cls){ return (body.querySelector('.'+cls)||{}).value||'07:00'; }
    var cfg={
      sos:{outStart:v('modal-sos-outStart'),outEnd:v('modal-sos-outEnd'),inStart:v('modal-sos-inStart'),inEnd:v('modal-sos-inEnd')},
      eos:{outStart:v('modal-eos-outStart'),outEnd:v('modal-eos-outEnd'),inStart:v('modal-eos-inStart'),inEnd:v('modal-eos-inEnd')},
      periods:[]
    };
    var rows=$id('modalPeriodRows');
    if(rows) rows.querySelectorAll('.mpr').forEach(function(r){
      var nm=(r.querySelector('.mpr-name')||{}).value||'';
      if(!nm.trim()) return;
      cfg.periods.push({name:nm.trim(),outStart:(r.querySelector('.mpr-outStart')||{}).value||'07:00',outEnd:(r.querySelector('.mpr-outEnd')||{}).value||'11:00',inStart:(r.querySelector('.mpr-inStart')||{}).value||'07:00',inEnd:(r.querySelector('.mpr-inEnd')||{}).value||'10:30'});
    });
    state.periodSettings[settingsModalShift]=cfg;
  }

  function saveAllSettings() { saveModalToState(); persistSettings(); rebuildPeriodSelector(); closeSettingsModal(); toast('Settings saved for Days & Nights','success'); }

  function rebuildPeriodSelector() {
    var s=getActiveShiftSettings(), sel=els.periodSelector; sel.innerHTML='';
    var all=['SOS'].concat((s.periods||[]).map(function(p){return p.name;})).concat(['EOS']);
    all.forEach(function(pn){
      var b=document.createElement('div');
      b.className='period-opt'+(state.currentPeriod===pn?' active':'')+(state.snapshots[pn]?' saved':'');
      b.setAttribute('data-period',pn); b.textContent=pn;
      b.addEventListener('click',function(){ selectPeriod(pn); });
      sel.appendChild(b);
    });
    PERIOD_COLS.length=0; all.forEach(function(p){ PERIOD_COLS.push(p); });
  }

  function getTimeRangeForPeriod(periodName) {
    var s=getActiveShiftSettings(), date=$id('perDate').value;
    if(!date){ var n=new Date(); date=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0'); }
    var cfg;
    if(periodName==='SOS') cfg=s.sos;
    else if(periodName==='EOS') cfg=s.eos;
    else { for(var i=0;i<(s.periods||[]).length;i++){ if(s.periods[i].name===periodName){cfg=s.periods[i];break;} } }
    if(!cfg) cfg={outStart:'07:00',outEnd:'18:00',inStart:'07:00',inEnd:'18:00'};
    return {
      outbound:{start:date+'T'+cfg.outStart+':00.000Z',end:date+'T'+cfg.outEnd+':00.000Z'},
      inbound:{start:date+'T'+cfg.inStart+':00.000Z',end:date+'T'+cfg.inEnd+':00.000Z'},
      start:date+'T'+[cfg.outStart,cfg.inStart].sort()[0]+':00.000Z',
      end:date+'T'+[cfg.outEnd,cfg.inEnd].sort().pop()+':00.000Z'
    };
  }

  // Rebuild when shift changes
  $id('perShift').addEventListener('change',function(){
    state.snapshots={}; state.periodicCache={};
    rebuildPeriodSelector();
    $id('periodicReport').innerHTML='<div class="empty-state">Switched to '+getActiveShift()+' shift. Select a period and click <strong>Generate</strong></div>';
    $id('periodicTitle').style.display='none';
  });

  // Modal handlers
  $id('btnPeriodicSettings').addEventListener('click',openSettingsModal);
  $id('modalClose').addEventListener('click',closeSettingsModal);
  $id('modalSave').addEventListener('click',saveAllSettings);
  $id('settingsModal').addEventListener('click',function(e){ if(e.target===$id('settingsModal')) closeSettingsModal(); });

  // â”€â”€â”€ Event Bindings â”€â”€â”€
  els.btnDetect.addEventListener('click', detectFloors);
  els.btnRefreshAll.addEventListener('click', refreshAll);
  els.btnClear.addEventListener('click', clearAll);
  els.btnSaveSnapshot.addEventListener('click', saveSnapshot);
  els.btnGenerate.addEventListener('click', generatePeriodic);
  els.btnClearPeriodic.addEventListener('click', function() {
    state.periodicCache = {};
    $id('periodicReport').innerHTML = '<div class="empty-state">Select a period and click <strong>Generate</strong></div>';
    $id('periodicTitle').style.display = 'none';
  });
  els.cfgSite.addEventListener('keydown', function(e) { if (e.key === 'Enter') detectFloors(); });
  var savedSite = localStorage.getItem('fh_site');
  if (savedSite) els.cfgSite.value = savedSite;
  els.cfgSite.addEventListener('change', function() { localStorage.setItem('fh_site', els.cfgSite.value.trim().toUpperCase()); });

  // â”€â”€â”€ Init â”€â”€â”€
  setDefaultTimes();
  checkBridge();
  state.periodSettings = loadSettings();
  rebuildPeriodSelector();
  var today = new Date();
  var todayStr = today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
  if (els.perDate) els.perDate.value = todayStr;

})();
