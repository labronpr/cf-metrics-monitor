// ═══ FloorHealth: Dashboard Tab ═══
(function(FH) {
  'use strict';
  var state = FH.state, els = FH.els;
  var bridgeCall = FH.bridgeCall, toast = FH.toast, loading = FH.loading, empty = FH.empty;
  var shortZone = FH.shortZone, formatTs = FH.formatTs, num = FH.num;
  var getSite = FH.getSite, getTimeRange = FH.getTimeRange, getZonesComma = FH.getZonesComma;

  // ─── Detect Floors ───
  FH.detectFloors = function() {
    var site = getSite();
    if (!site) { toast('Enter a site code', 'error'); return; }
    if (!state.bridgeReady) { toast('Tampermonkey bridge not detected. Install floorhealth-bridge.user.js and refresh.', 'error'); return; }

    els.btnDetect.disabled = true;
    els.btnDetect.textContent = 'Detecting...';

    var probeZones = [];
    for (var i = 1; i <= 9; i++) { probeZones.push('paKivaA0' + i); probeZones.push('paKivaT0' + i); }

    bridgeCall('FH_STATION_WORK', { warehouse: site, zones: probeZones.join(',') }, 45000).then(function(data) {
      state.stationData = Array.isArray(data) ? data : [];
      state.site = site;
      var floorSet = {};
      state.stationData.forEach(function(row) { if (row.floor) floorSet[row.floor] = true; });
      state.floors = Object.keys(floorSet).sort();
      var hasT = false, hasA = false;
      state.floors.forEach(function(f) { if (/T\d+$/i.test(f)) hasT = true; if (/A\d+$/i.test(f)) hasA = true; });
      if (hasT && hasA) state.floorType = 'mixed';
      else if (hasA) state.floorType = 'fabric';
      else state.floorType = 'toterars';

      updateBanner();
      els.welcomeScreen.style.display = 'none';
      els.dashboard.style.display = 'block';
      renderStationWork(state.stationData);
      toast('Detected ' + state.floors.length + ' floors at ' + site, 'success');
      els.btnRefreshAll.disabled = false;
      els.btnDetect.disabled = false;
      els.btnDetect.textContent = '\u{1F50D} Detect';
      // Save detected floors and auto-load saved snapshots
      localStorage.setItem('fh_floors_' + site, JSON.stringify(state.floors));
      localStorage.setItem('fh_floorType_' + site, state.floorType);
      if (FH.loadSnapshots) FH.loadSnapshots();
    }).catch(function(err) {
      toast('Detection failed: ' + err.message, 'error');
      els.btnDetect.disabled = false;
      els.btnDetect.textContent = '\u{1F50D} Detect';
    });
  };

  function updateBanner() {
    els.bannerSite.textContent = state.site;
    els.bannerType.textContent = state.floorType;
    els.bannerType.className = 'site-badge ' + state.floorType;
    els.bannerFloors.innerHTML = state.floors.map(function(f) { return '<span class="floor-chip">' + shortZone(f) + '</span>'; }).join('');
    els.bannerStationCount.textContent = state.stationData.length + ' stations detected';
    els.siteBanner.classList.add('visible');
  }

  // ─── Station Work ───
  function renderStationWork(data) {
    if (!data || data.length === 0) { empty(els.cardStations); els.stationCount.textContent = '0'; return; }
    els.stationCount.textContent = data.length;
    var byFloor = {};
    data.forEach(function(row) { var f = row.floor || 'Unknown'; if (!byFloor[f]) byFloor[f] = []; byFloor[f].push(row); });
    var floors = Object.keys(byFloor).sort();
    els.stationTabs.innerHTML = '';
    floors.forEach(function(f, idx) {
      var btn = document.createElement('button');
      btn.className = 'tab-btn' + (idx === 0 ? ' active' : '');
      btn.textContent = shortZone(f) + ' (' + byFloor[f].length + ')';
      btn.addEventListener('click', function() {
        els.stationTabs.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        renderStationTable(byFloor[f]);
      });
      els.stationTabs.appendChild(btn);
    });
    if (floors.length > 0) renderStationTable(byFloor[floors[0]]);
  }

  function renderStationTable(rows) {
    rows.sort(function(a, b) { return (a.station_id || 0) - (b.station_id || 0); });
    var html = '<table class="data-table"><thead><tr><th>Station</th><th>Type</th><th>Mode</th><th>Drives</th><th>Alloc</th><th>Assign</th><th>Gap %</th><th>Idle</th><th>Stalled %</th><th>Andons</th></tr></thead><tbody>';
    rows.forEach(function(r) {
      var gc = ''; if (r.gap_percentage_last_hour != null) { var gv = parseFloat(r.gap_percentage_last_hour); if (gv > 10) gc = ' class="bad"'; else if (gv > 5) gc = ' class="warn"'; }
      html += '<tr><td>' + (r.station_id||'-') + '</td><td>' + (r.station_type||'-') + '</td><td>' + (r.operating_mode||'-') + '</td><td>' + (r.assigned_drives||'-') + '</td>';
      html += '<td>' + num(r.allocated_seconds,0) + '</td><td>' + num(r.assigned_seconds,0) + '</td><td' + gc + '>' + num(r.gap_percentage_last_hour,1) + '%</td>';
      html += '<td>' + (r.idle_minutes!=null?r.idle_minutes:'-') + '</td><td>' + num(r.pct_stalled_tasks,1) + '%</td><td>' + (r.blocking_andons||0) + '</td></tr>';
    });
    html += '</tbody></table>';
    els.cardStations.innerHTML = html;
  }

  // ─── Card Renderers ───
  function fetchAndRender(type, params, container, renderFn, cacheKey) {
    loading(container);
    bridgeCall(type, params).then(function(data) { if (cacheKey) state.cache[cacheKey] = data; renderFn(data); }).catch(function(err) { empty(container, 'Error: ' + err.message); });
  }

  FH.fetchAndRenderDrives = function() {
    var tr = getTimeRange();
    fetchAndRender('FH_DISABLED_DRIVES', { warehouse: state.site, zones: getZonesComma(), startTime: tr.startTime, endTime: tr.endTime }, els.cardDrives, function(data) {
      var rows = Array.isArray(data) ? data : []; if (rows.length === 0) { empty(els.cardDrives); return; }
      var h = '<table class="zone-table"><thead><tr><th>Zone</th><th>Events</th><th>&gt;30m %</th><th>Avg Recovery</th></tr></thead><tbody>';
      rows.forEach(function(r) { h += '<tr><td>' + shortZone(r.zone||'') + '</td><td>' + (r.total_distinct_drive_disable_events||0) + '</td><td>' + num(r.percentage_disabled_drive_events_gt_30mins,1) + '%</td><td>' + num(r.average_drive_recovery_mins,1) + '</td></tr>'; });
      h += '</tbody></table>'; els.cardDrives.innerHTML = h;
    }, 'drives');
  };

  FH.fetchAndRenderObstructions = function() {
    var tr = getTimeRange();
    fetchAndRender('FH_OBSTRUCTIONS', { warehouse: state.site, zones: getZonesComma(), startTime: tr.startTime, endTime: tr.endTime }, els.cardObstructions, function(data) {
      var rows = Array.isArray(data) ? data : []; if (rows.length === 0) { empty(els.cardObstructions); return; }
      var h = '<table class="zone-table"><thead><tr><th>Zone</th><th>Total</th><th>&gt;30m %</th><th>Avg Recovery</th></tr></thead><tbody>';
      rows.forEach(function(r) { h += '<tr><td>' + shortZone(r.zone||'') + '</td><td>' + (r.total_obstructions||0) + '</td><td>' + num(r.percentage_obstructions_gt_30_mins,1) + '%</td><td>' + num(r.average_obstruction_recovery_mins,1) + '</td></tr>'; });
      h += '</tbody></table>'; els.cardObstructions.innerHTML = h;
    }, 'obstructions');
  };

  FH.fetchAndRenderPods = function() {
    loading(els.cardPodStatus);
    Promise.all([
      bridgeCall('FH_OOS_PODS', { warehouse: state.site, zoneList: state.floors }).catch(function() { return {}; }),
      bridgeCall('FH_ONLINE_PODS', { warehouse: state.site, zoneList: state.floors }).catch(function() { return {}; })
    ]).then(function(r) {
      var oos = r[0]||{}, online = r[1]||{}; state.cache.pods = { oos: oos, online: online };
      var h = '<table class="zone-table"><thead><tr><th>Zone</th><th>Online</th><th>OOS</th></tr></thead><tbody>';
      state.floors.forEach(function(f) { h += '<tr><td>' + shortZone(f) + '</td><td>' + (online[f]!=null?Math.round(online[f]):'-') + '</td><td>' + (oos[f]!=null?Math.round(oos[f]):'-') + '</td></tr>'; });
      h += '</tbody></table>'; els.cardPodStatus.innerHTML = h;
    }).catch(function(err) { empty(els.cardPodStatus, 'Error: ' + err.message); });
  };

  FH.fetchAndRenderRestrictions = function() {
    loading(els.cardRestrictions);
    Promise.all(state.floors.map(function(zone) {
      return bridgeCall('FH_POD_RESTRICTIONS', { warehouse: state.site, zone: zone }).then(function(d) { return { zone: zone, data: d }; }).catch(function() { return { zone: zone, data: null }; });
    })).then(function(results) {
      state.cache.restrictions = results;
      var allRows = [];
      results.forEach(function(r) {
        if (!r.data) return;
        var details = r.data.zoneRestrictionDetails || (r.data.obj && r.data.obj.zoneRestrictionDetails) || [];
        if (Array.isArray(details)) details.forEach(function(d) { allRows.push({ zone: shortZone(r.zone), podId: d.podId, events: Array.isArray(d.events) ? d.events.join(', ') : (d.events||''), emptyPod: d.emptyPod }); });
      });
      if (allRows.length === 0) { empty(els.cardRestrictions, 'No restrictions'); return; }
      var h = '<table class="data-table"><thead><tr><th>Zone</th><th>Pod ID</th><th>Events</th><th>Empty</th></tr></thead><tbody>';
      allRows.forEach(function(r) { h += '<tr><td>' + r.zone + '</td><td>' + (r.podId||'-') + '</td><td>' + (r.events||'-') + '</td><td>' + (r.emptyPod!=null?r.emptyPod:'-') + '</td></tr>'; });
      h += '</tbody></table>'; els.cardRestrictions.innerHTML = h;
    });
  };

  FH.fetchAndRenderAndons = function() {
    fetchAndRender('FH_ANDONS', { warehouse: state.site, zones: getZonesComma() }, els.cardAndons, function(data) {
      var rows = Array.isArray(data) ? data : []; els.andonCount.textContent = rows.length;
      if (rows.length === 0) { empty(els.cardAndons, 'No active andons'); return; }
      var h = '<table class="data-table"><thead><tr><th>Zone</th><th>Type</th><th>Andon</th><th>Blocking</th><th>Created By</th><th>Time</th></tr></thead><tbody>';
      rows.forEach(function(r) { var bc = r.is_blocking ? ' style="color:var(--red);font-weight:600"' : ''; h += '<tr><td>' + shortZone(r.zone||'') + '</td><td>' + (r.type||'-') + '</td><td>' + (r.andon_type||'-') + '</td><td' + bc + '>' + (r.is_blocking?'YES':'No') + '</td><td>' + (r.created_by_user_id||'-') + '</td><td>' + formatTs(r.time_created) + '</td></tr>'; });
      h += '</tbody></table>'; els.cardAndons.innerHTML = h;
    }, 'andons');
  };

  FH.fetchAndRenderAreas = function() {
    fetchAndRender('FH_USER_AREAS', { warehouse: state.site, zones: getZonesComma() }, els.cardAreas, function(data) {
      var rows = Array.isArray(data) ? data : []; els.areaCount.textContent = rows.length;
      if (rows.length === 0) { empty(els.cardAreas, 'No active user areas'); return; }
      var h = '<table class="data-table"><thead><tr><th>Zone</th><th>Login</th><th>Type</th><th>Longstanding</th><th>Created</th></tr></thead><tbody>';
      rows.forEach(function(r) { var lc = r.is_longstanding ? ' style="color:var(--yellow)"' : ''; h += '<tr><td>' + shortZone(r.floor||'') + '</td><td>' + (r.creator_user_id||'-') + '</td><td>' + (r.user_area_type||'-') + '</td><td' + lc + '>' + (r.is_longstanding?'Yes':'No') + '</td><td>' + formatTs(r.time_opened) + '</td></tr>'; });
      h += '</tbody></table>'; els.cardAreas.innerHTML = h;
    }, 'areas');
  };

  FH.fetchAndRenderBlocked = function() {
    fetchAndRender('FH_BLOCKED_PODS', { warehouse: state.site, zones: getZonesComma() }, els.cardBlocked, function(data) {
      var rows = Array.isArray(data) ? data : []; els.blockedCount.textContent = rows.length;
      if (rows.length === 0) { empty(els.cardBlocked, 'No blocked CPT pods'); return; }
      var h = '<table class="data-table"><thead><tr><th>Zone</th><th>Pod ID</th><th>Process Path</th><th>CPT</th><th>Shipment</th><th>Created</th></tr></thead><tbody>';
      rows.forEach(function(r) { h += '<tr><td>' + shortZone(r.zone||'') + '</td><td>' + (r.pod_id||'-') + '</td><td>' + (r.pick_process_path||'-') + '</td><td>' + formatTs(r.expected_ship_time) + '</td><td>' + (r.shipment_id||'-') + '</td><td>' + (r.created_timestamp||'-') + '</td></tr>'; });
      h += '</tbody></table>'; els.cardBlocked.innerHTML = h;
    }, 'blocked');
  };

  FH.fetchAndRenderGaps = function(workType, container) {
    var tr = getTimeRange();
    fetchAndRender('FH_SESSION_GAPS', { warehouse: state.site, zones: getZonesComma(), startTime: tr.startTime, endTime: tr.endTime, jobFunction: 'COUNT', workType: workType }, container, function(data) {
      var metrics = (data && data.metrics) || (data && data.obj && data.obj.metrics) || (Array.isArray(data) ? data : []);
      state.cache[workType === 'SIMPLE_BIN_COUNT' ? 'sbcGaps' : 'ccGaps'] = metrics;
      if (!metrics.length) { empty(container, 'No gap data'); return; }
      var h = '<table class="zone-table"><thead><tr><th>Zone</th><th>Gap %</th></tr></thead><tbody>';
      metrics.forEach(function(m) { var gc = ''; var gn = parseFloat(m.sessionGapPercentage); if (gn > 10) gc = ' style="color:var(--red)"'; else if (gn > 5) gc = ' style="color:var(--yellow)"'; else gc = ' style="color:var(--green)"'; h += '<tr><td>' + shortZone(m.area||'') + '</td><td' + gc + '>' + num(m.sessionGapPercentage,2) + '%</td></tr>'; });
      h += '</tbody></table>'; container.innerHTML = h;
    });
  };

  // ─── Summary ───
  FH.updateSummary = function() {
    var cards = [];
    cards.push({ value: state.stationData.length, label: 'Active Stations', cls: '' });
    cards.push({ value: state.floors.length, label: 'Floors', cls: '' });
    var ba = 0; if (state.cache.andons) state.cache.andons.forEach(function(a) { if (a.is_blocking) ba++; });
    cards.push({ value: ba, label: 'Blocking Andons', cls: ba > 0 ? 'bad' : 'good' });
    var bc = state.cache.blocked ? state.cache.blocked.length : 0;
    cards.push({ value: bc, label: 'Blocked CPT Pods', cls: bc > 5 ? 'bad' : bc > 0 ? 'warn' : 'good' });
    var rc = 0; if (state.cache.restrictions) state.cache.restrictions.forEach(function(r) { if (r.data) { var d = r.data.zoneRestrictionDetails || (r.data.obj && r.data.obj.zoneRestrictionDetails) || []; if (Array.isArray(d)) rc += d.length; } });
    cards.push({ value: rc, label: 'Pod Restrictions', cls: rc > 20 ? 'bad' : rc > 5 ? 'warn' : 'good' });
    cards.push({ value: state.cache.areas ? state.cache.areas.length : 0, label: 'User Areas', cls: '' });
    els.summaryRow.innerHTML = cards.map(function(c) { return '<div class="summary-card"><div class="value ' + c.cls + '">' + c.value + '</div><div class="label">' + c.label + '</div></div>'; }).join('');
  };

  // ─── Refresh All ───
  FH.refreshAll = function() {
    if (!state.site || state.floors.length === 0) { toast('Detect floors first', 'error'); return; }
    els.btnRefreshAll.disabled = true; els.btnRefreshAll.textContent = 'Loading...';
    bridgeCall('FH_STATION_WORK', { warehouse: state.site, zones: getZonesComma() }).then(function(data) { state.stationData = Array.isArray(data) ? data : []; renderStationWork(state.stationData); }).catch(function() {});
    FH.fetchAndRenderDrives(); FH.fetchAndRenderObstructions(); FH.fetchAndRenderPods(); FH.fetchAndRenderRestrictions();
    FH.fetchAndRenderAndons(); FH.fetchAndRenderAreas(); FH.fetchAndRenderBlocked();
    FH.fetchAndRenderGaps('SIMPLE_BIN_COUNT', els.cardSbcGaps); FH.fetchAndRenderGaps('CYCLE_COUNT', els.cardCcGaps);
    setTimeout(function() { FH.updateSummary(); els.btnRefreshAll.disabled = false; els.btnRefreshAll.textContent = '\u21BB Refresh All'; }, 8000);
  };

  // ─── Clear ───
  FH.clearAll = function() {
    state.stationData = []; state.floors = []; state.cache = {}; state.site = '';
    els.siteBanner.classList.remove('visible'); els.dashboard.style.display = 'none'; els.welcomeScreen.style.display = 'flex'; els.btnRefreshAll.disabled = true;
    ['cardDrives','cardObstructions','cardPodStatus','cardRestrictions','cardStations','cardAndons','cardAreas','cardBlocked','cardSbcGaps','cardCcGaps'].forEach(function(id) { var el = document.getElementById(id); if (el) el.innerHTML = '<div class="empty-state">No data</div>'; });
    els.summaryRow.innerHTML = ''; els.stationTabs.innerHTML = '';
  };

  // ─── Refresh Buttons ───
  var refreshMap = {
    'drives': FH.fetchAndRenderDrives, 'obstructions': FH.fetchAndRenderObstructions,
    'pods': FH.fetchAndRenderPods, 'restrictions': FH.fetchAndRenderRestrictions,
    'andons': FH.fetchAndRenderAndons, 'areas': FH.fetchAndRenderAreas,
    'sbcGaps': function() { FH.fetchAndRenderGaps('SIMPLE_BIN_COUNT', els.cardSbcGaps); },
    'ccGaps': function() { FH.fetchAndRenderGaps('CYCLE_COUNT', els.cardCcGaps); }
  };
  document.addEventListener('click', function(e) { var btn = e.target.closest('.refresh-btn'); if (btn) { var k = btn.getAttribute('data-refresh'); if (refreshMap[k]) refreshMap[k](); } });

})(window.FH);
