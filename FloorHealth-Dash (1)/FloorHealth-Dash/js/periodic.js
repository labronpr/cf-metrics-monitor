// ═══ FloorHealth: Periodic Tab ═══
(function(FH) {
  'use strict';
  var state = FH.state, els = FH.els, $id = FH.$id;
  var bridgeCall = FH.bridgeCall, toast = FH.toast, shortZone = FH.shortZone, num = FH.num;

  FH.PERIOD_COLS = ['SOS', 'P1', 'P2', 'P3', 'EOS'];
  var _generating = false;

  FH.selectPeriod = function(period) {
    if (_generating) { toast('Wait for current generation to finish', 'info'); return; }
    state.currentPeriod = period;
    els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) {
      btn.classList.remove('active');
      if (btn.getAttribute('data-period') === period) btn.classList.add('active');
    });
  };

  FH.generatePeriodic = function() {
    if (_generating) { toast('Already generating, please wait', 'info'); return; }
    if (!state.site || state.floors.length === 0) { toast('Detect floors first from the Dashboard tab', 'error'); return; }
    _generating = true;
    var period = state.currentPeriod;
    var date = $id('perDate').value;
    if (!date) { var now = new Date(); date = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0'); }

    var tr = FH.getTimeRangeForPeriod(period);
    var outStart = tr.outbound.start, outEnd = tr.outbound.end;
    var inStart = tr.inbound.start, inEnd = tr.inbound.end;
    var eosTr = FH.getTimeRangeForPeriod('EOS');
    var wgOutStart = eosTr.outbound.start, wgOutEnd = eosTr.outbound.end;
    var wgInStart = eosTr.inbound.start, wgInEnd = eosTr.inbound.end;
    var zones = FH.getZonesComma();

    var shift = $id('perShift').value;
    $id('perTitleText').textContent = state.site + ' Floor Health Periodic Report ' + shift.charAt(0).toUpperCase() + shift.slice(1) + ' Shift: ' + date;
    $id('periodicTitle').style.display = 'block';

    // Mark this period as loading in the selector
    els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) {
      if (btn.getAttribute('data-period') === period) {
        btn.classList.add('loading');
        btn.setAttribute('data-orig', btn.textContent);
        btn.textContent = period + ' \u23F3';
      }
    });

    // Initialize an empty periodicCache so the report grid renders with existing snapshots
    // The current period column will show "..." until data arrives
    if (!state.periodicCache || state.periodicCache.period !== period) {
      state.periodicCache = { period: period, date: date, timestamp: '', _loading: true };
    }
    state.periodicCache._loading = true;
    state.periodicCache._computed = state.periodicCache._computed || {};
    // Render immediately — shows existing snapshots + loading column
    FH.renderPeriodicReport();

    // Batch 1: Non-gap calls
    var batch1 = Promise.all([
      bridgeCall('FH_DISABLED_DRIVES', { warehouse: state.site, zones: zones, startTime: outStart, endTime: outEnd }).catch(function() { return []; }),
      bridgeCall('FH_OBSTRUCTIONS', { warehouse: state.site, zones: zones, startTime: outStart, endTime: outEnd }).catch(function() { return []; }),
      bridgeCall('FH_BLOCKED_PODS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      bridgeCall('FH_ANDONS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      bridgeCall('FH_USER_AREAS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      bridgeCall('FH_OOS_PODS', { warehouse: state.site, zoneList: state.floors }).catch(function() { return {}; }),
      bridgeCall('FH_ONLINE_PODS', { warehouse: state.site, zoneList: state.floors }).catch(function() { return {}; }),
      bridgeCall('FH_STATION_WORK', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      bridgeCall('FH_LIVE_DISABLED_DRIVES', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      bridgeCall('FH_LIVE_OBSTRUCTIONS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      bridgeCall('FH_STATION_ANDONS', { warehouse: state.site, zones: zones }).catch(function() { return []; }),
      // OEE state for station type identification (sparrow vs pick)
      bridgeCall('FH_OEE_STATE', { warehouse: state.site, zones: zones }).catch(function() { return []; })
    ]);

    // When batch 1 completes, update the report with snapshot data
    batch1.then(function(r1) {
      state.periodicCache = {
        period: period, date: date, timestamp: new Date().toLocaleString(), timeRange: tr, _loading: true,
        drives: Array.isArray(r1[0]) ? r1[0] : [], obstructions: Array.isArray(r1[1]) ? r1[1] : [],
        blockedPods: Array.isArray(r1[2]) ? r1[2] : [], andons: Array.isArray(r1[3]) ? r1[3] : [],
        userAreas: Array.isArray(r1[4]) ? r1[4] : [], oosPods: r1[5]||{}, onlinePods: r1[6]||{},
        stations: Array.isArray(r1[7]) ? r1[7] : [],
        liveDisabledDrives: Array.isArray(r1[8]) ? r1[8] : [],
        liveObstructions: Array.isArray(r1[9]) ? r1[9] : [],
        stationAndons: Array.isArray(r1[10]) ? r1[10] : [],
        oeeState: Array.isArray(r1[11]) ? r1[11] : [],
        sbcGaps: {}, ccGaps: {}, overallPickGaps: null, arsawPickGaps: null,
        pickToRebinGaps: null, universalPickGaps: null, consolidationGaps: null, podRestrictions: []
      };
      FH.renderPeriodicReport();

      // Sub-batch 2a: SBC + CC gaps
      return Promise.all([
        bridgeCall('FH_SESSION_GAPS', { warehouse: state.site, zones: zones, startTime: wgInStart, endTime: wgInEnd, jobFunction: 'COUNT', workType: 'SIMPLE_BIN_COUNT' }).catch(function() { return {}; }),
        bridgeCall('FH_SESSION_GAPS', { warehouse: state.site, zones: zones, startTime: wgInStart, endTime: wgInEnd, jobFunction: 'COUNT', workType: 'CYCLE_COUNT' }).catch(function() { return {}; })
      ]).then(function(r2a) {
        state.periodicCache.sbcGaps = r2a[0];
        state.periodicCache.ccGaps = r2a[1];
        FH.renderPeriodicReport();

        // Sub-batch 2b: Pick gaps
        return Promise.all([
          bridgeCall('FH_WORK_GAPS', { warehouse: state.site, zones: zones, startTime: wgOutStart, endTime: wgOutEnd, jobFunction: 'PICK', resourceFamily: '' }).catch(function() { return null; }),
          bridgeCall('FH_WORK_GAPS', { warehouse: state.site, zones: zones, startTime: wgOutStart, endTime: wgOutEnd, jobFunction: 'PICK', resourceFamily: 'semiautomatedpickstation-arsaw' }).catch(function() { return null; }),
          bridgeCall('FH_WORK_GAPS', { warehouse: state.site, zones: zones, startTime: wgOutStart, endTime: wgOutEnd, jobFunction: 'PICK', resourceFamily: 'semiautomatedpickstation-pick2rebin' }).catch(function() { return null; }),
          bridgeCall('FH_WORK_GAPS', { warehouse: state.site, zones: zones, startTime: wgOutStart, endTime: wgOutEnd, jobFunction: 'PICK', resourceFamily: 'semiautomateduniversalstation-universal' }).catch(function() { return null; })
        ]);
      }).then(function(r2b) {
        state.periodicCache.overallPickGaps = r2b[0];
        state.periodicCache.arsawPickGaps = r2b[1];
        state.periodicCache.pickToRebinGaps = r2b[2];
        state.periodicCache.universalPickGaps = r2b[3];
        FH.renderPeriodicReport();

        // Sub-batch 2c: Consolidation
        return bridgeCall('FH_WORK_GAPS', { warehouse: state.site, zones: zones, startTime: wgInStart, endTime: wgInEnd, jobFunction: 'CONSOLIDATION', resourceFamily: '' }).catch(function() { return null; });
      }).then(function(r2c) {
        state.periodicCache.consolidationGaps = r2c;
        FH.renderPeriodicReport();

        // Sub-batch 2d: Pod restrictions (2 zones at a time)
        var zoneQueue = state.floors.slice();
        return (function fetchNext(results) {
          if (zoneQueue.length === 0) return Promise.resolve(results);
          var batch = zoneQueue.splice(0, 2);
          return Promise.all(batch.map(function(zone) {
            return bridgeCall('FH_POD_RESTRICTIONS', { warehouse: state.site, zone: zone })
              .then(function(d) { return { zone: zone, data: d }; })
              .catch(function() { return { zone: zone, data: null }; });
          })).then(function(r) {
            var updated = results.concat(r);
            state.periodicCache.podRestrictions = updated;
            FH.renderPeriodicReport();
            return fetchNext(updated);
          });
        })([]);
      }).then(function() {
        // All done
        state.periodicCache._loading = false;
        state.periodicCache.timestamp = new Date().toLocaleString();
        FH.renderPeriodicReport();
        FH.saveSnapshot();
        toast(period + ' report complete', 'success');
        _generating = false;
        // Clear loading indicator from period button
        els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) {
          if (btn.getAttribute('data-period') === period) {
            btn.classList.remove('loading');
            btn.textContent = period;
          }
        });
      });
    }).catch(function(err) {
      state.periodicCache._loading = false;
      _generating = false;
      toast('Error generating ' + period + ': ' + err.message, 'error');
      els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) {
        if (btn.getAttribute('data-period') === period) {
          btn.classList.remove('loading');
          btn.textContent = period;
        }
      });
    });
  };

  // ─── Zone data helpers ───
  function zoneVal(arr, zf, vf) { var m = {}; if (!Array.isArray(arr)) return m; arr.forEach(function(r) { var z = shortZone(r[zf]||''); m[z] = (m[z]||0) + (parseFloat(r[vf])||0); }); return m; }
  function zoneCount(arr, zf, fn) { var m = {}; if (!Array.isArray(arr)) return m; arr.forEach(function(r) { if (fn && !fn(r)) return; var z = shortZone(r[zf]||''); m[z] = (m[z]||0) + 1; }); return m; }
  function gapsByZone(gd) { var m = {}, mt = (gd&&gd.metrics)||(gd&&gd.obj&&gd.obj.metrics)||[]; mt.forEach(function(x) { m[shortZone(x.area||'')] = (parseFloat(x.sessionGapPercentage)||0) * 100; }); return m; }

  // Work gaps from tasrs-metrics-prodna-v2 — response is array with area + work_gap_percentage
  function workGapsByZone(gd) {
    var m = {};
    if (!gd) return m;
    var rows = Array.isArray(gd) ? gd : [];
    rows.forEach(function(r) {
      var zone = r.area || r.zone || '';
      var gap = r.work_gap_percentage;
      if (zone && gap !== undefined && gap !== null) {
        m[shortZone(zone)] = parseFloat(gap) || 0;
      }
    });
    return m;
  }

  // ─── Render periodic report grid ───
  FH.renderPeriodicReport = function() {
    var zones = state.floors.map(shortZone);
    var reportEl = $id('periodicReport');
    var data = state.periodicCache;
    if (!data) { reportEl.innerHTML = '<div class="empty-state">No data</div>'; return; }
    var curPeriod = data.period;

    var c = {};
    // Guard all data access — during loading, fields may be undefined
    var drives = data.drives || [];
    var obstructions = data.obstructions || [];
    var blockedPods = data.blockedPods || [];
    var andons = data.andons || [];
    var stationAndons = data.stationAndons || [];
    var userAreas = data.userAreas || [];
    var onlinePods = data.onlinePods || {};
    var oosPods = data.oosPods || {};
    var liveDD = data.liveDisabledDrives || [];
    var liveObs = data.liveObstructions || [];
    var podRestrictions = data.podRestrictions || [];
    var oeeState = data.oeeState || [];

    // Build sparrow station ID set from OEE data
    var sparrowStationIds = {};
    oeeState.forEach(function(s) {
      if (s.resource && s.resource.resourceFamily && s.resource.resourceFamily.toLowerCase().indexOf('sparrow') !== -1) {
        sparrowStationIds[s.resource.resourceDisplayId] = true;
      }
    });

    // Helper: detect if an andon is sparrow (by station ID from OEE, or by andon type string)
    function isSparrowAndon(a) {
      if (sparrowStationIds[String(a.id)]) return true;
      var t = (a.type || '').toLowerCase();
      return t.indexOf('sas workcell') !== -1 || t.indexOf('sparrow') !== -1;
    }

    c.disabledDrives = zoneVal(drives, 'zone', 'total_distinct_drive_disable_events');
    c.liveDisabledDrives = zoneCount(liveDD, 'floor');
    c.obstructions = zoneVal(obstructions, 'zone', 'total_obstructions');
    c.liveObstructions = zoneCount(liveObs, 'floor');
    c.driveResponseTime = zoneVal(drives, 'zone', 'average_drive_recovery_mins');
    c.obstructionResponseTime = zoneVal(obstructions, 'zone', 'average_obstruction_recovery_mins');
    c.cptBlockedPods = zoneCount(blockedPods, 'zone');
    c.blockedAndons = zoneCount(andons, 'zone', function(a) { return a.is_blocking; });
    c.unblockedAndons = zoneCount(andons, 'zone', function(a) { return !a.is_blocking; });
    // Station andons — exclude sparrow
    c.blockedStationAndons = zoneCount(stationAndons, 'floor', function(a) { return (a.is_blocking === 1 || a.is_blocking === true) && !isSparrowAndon(a); });
    c.unblockedStationAndons = zoneCount(stationAndons, 'floor', function(a) { return (a.is_blocking === 0 || a.is_blocking === false) && !isSparrowAndon(a); });
    // Sparrow andons — only sparrow stations (combined blocked + unblocked)
    c.blockedSparrowAndons = zoneCount(stationAndons, 'floor', function(a) { return (a.is_blocking === 1 || a.is_blocking === true) && isSparrowAndon(a); });
    c.unblockedSparrowAndons = zoneCount(stationAndons, 'floor', function(a) { return (a.is_blocking === 0 || a.is_blocking === false) && isSparrowAndon(a); });
    c.sparrowAndons = zoneCount(stationAndons, 'floor', function(a) { return isSparrowAndon(a); });
    c.managedAreas = zoneCount(userAreas, 'floor', function(a) { var t = (a.user_area_type||'').toLowerCase(); return t === 'managedarea' || t === 'managed'; });
    c.prohibitAreas = zoneCount(userAreas, 'floor', function(a) { var t = (a.user_area_type||'').toLowerCase(); return t === 'prohibitedarea' || t === 'prohibitarea' || t === 'prohibit' || t === 'prohibited'; });
    c.podsInService = {}; c.podsOutOfService = {};
    state.floors.forEach(function(f) { var z = shortZone(f); c.podsInService[z] = Math.round(onlinePods[f]||0); c.podsOutOfService[z] = Math.round(oosPods[f]||0); });

    // Pod restriction details — parse per-zone restriction data
    c.faultedPods = {};
    c.podsBlockedInventory = {};
    c.podsOosInventory = {};
    c.lostPodsInventory = {};
    c.totalRestrictedInventory = {};
    c.totalPodsOos = {};

    (podRestrictions).forEach(function(r) {
      if (!r.data) return;
      var z = shortZone(r.zone);
      var details = r.data.zoneRestrictionDetails || [];
      if (!Array.isArray(details)) return;

      var blockedInv = 0, oosInv = 0, lostInv = 0, totalInv = 0, faulted = 0, totalOos = 0;

      details.forEach(function(pod) {
        var empty = (pod.emptyPod === 'Yes' || pod.emptyPod === true);
        var events = Array.isArray(pod.events) ? pod.events : [];
        var evStr = events.join(',').toUpperCase();

        if (!empty) {
          totalInv++;
          if (evStr.indexOf('POD_BLOCKED') !== -1) blockedInv++;
          if (evStr.indexOf('POD_LOST') !== -1) lostInv++;
          if (evStr.indexOf('POD_OFFLINE') !== -1) oosInv++;
        }
        if (evStr.indexOf('QC_FAILED') !== -1 || evStr.indexOf('FAULTED') !== -1) faulted++;
        if (evStr.indexOf('OUT_OF_SERVICE') !== -1) totalOos++;
      });

      c.faultedPods[z] = faulted;
      c.podsBlockedInventory[z] = blockedInv;
      c.podsOosInventory[z] = oosInv;
      c.lostPodsInventory[z] = lostInv;
      c.totalRestrictedInventory[z] = totalInv;
      c.totalPodsOos[z] = totalOos || Math.round(oosPods[r.zone] || 0);
    });

    // Fill in totalPodsOos from iGraph for zones without restriction data
    state.floors.forEach(function(f) {
      var z = shortZone(f);
      if (c.totalPodsOos[z] === undefined) c.totalPodsOos[z] = Math.round(oosPods[f] || 0);
    });

    // Distinct drive events (from drives data)
    c.distinctDriveEvents = zoneVal(data.drives, 'zone', 'total_distinct_drive_disable_events');

    // Placeholder sections
    c._placeholder1 = {}; c._placeholder2 = {}; c._placeholder3 = {}; c._placeholder4 = {};

    // Gaps
    c.sbcGaps = gapsByZone(data.sbcGaps); c.ccGaps = gapsByZone(data.ccGaps);
    c.arsawPickGaps = workGapsByZone(data.arsawPickGaps);
    c.pickToRebinGaps = workGapsByZone(data.pickToRebinGaps);
    c.universalPickGaps = workGapsByZone(data.universalPickGaps);
    c.consolidationGaps = workGapsByZone(data.consolidationGaps);
    c.overallPickGaps = workGapsByZone(data.overallPickGaps);
    c.overallIcqaGaps = {};
    state.floors.forEach(function(f) {
      var z = shortZone(f);
      var sbc = c.sbcGaps[z], cc = c.ccGaps[z];
      var vals = [sbc, cc].filter(function(v) { return v !== undefined && v !== null; });
      if (vals.length > 0) c.overallIcqaGaps[z] = vals.reduce(function(a,b){return a+b;},0) / vals.length;
    });
    state.periodicCache._computed = c;

    // Column sets: time-based sections use periods + "Shift", snapshot sections use SOS + periods + EOS
    var periodOnly = FH.PERIOD_COLS.filter(function(p) { return p !== 'SOS' && p !== 'EOS'; });
    var shiftLabel = FH.state.periodSettings.shiftColLabel || 'Shift';
    var TIME_COLS = periodOnly.concat([shiftLabel]);
    var SNAP_COLS = FH.PERIOD_COLS; // SOS, P1, P2, ..., EOS

    // "Shift" column maps to EOS snapshot data (full shift range)
    var isLoading = !!(state.periodicCache && state.periodicCache._loading);

    function getVal(period, key, zone) {
      var lookupPeriod = (period === shiftLabel) ? 'EOS' : period;

      // Check current periodicCache first (actively generated data)
      if (lookupPeriod === curPeriod && state.periodicCache._computed) {
        var m = state.periodicCache._computed[key];
        if (m !== undefined && m !== null) return m[zone] || 0;
        if (isLoading) return '_loading';
      }

      // Check saved snapshots
      if (state.snapshots[lookupPeriod] && state.snapshots[lookupPeriod]._computed) {
        var m2 = state.snapshots[lookupPeriod]._computed[key];
        if (m2 !== undefined && m2 !== null) return m2[zone] || 0;
      }

      // No data for this period/key
      if (lookupPeriod === curPeriod && isLoading) return '_loading';
      return '';
    }

    function sec(title, color, key, dec, cols, useAvg) {
      if (!cols) cols = SNAP_COLS;
      if (!title) return '<div class="per-section" style="visibility:hidden;"></div>';
      var h = '<div class="per-section"><div class="per-section-header ' + color + '">' + title + '</div>';
      h += '<table class="per-tbl"><thead><tr><th>Floor</th>';
      cols.forEach(function(p) { h += '<th>' + p + '</th>'; });
      h += '</tr></thead><tbody>';
      var totals = {}; var counts = {}; cols.forEach(function(p) { totals[p] = 0; counts[p] = 0; });
      zones.forEach(function(z) {
        h += '<tr><td>' + z + '</td>';
        cols.forEach(function(p) {
          var v = getVal(p, key, z), d = '';
          if (v === '_loading') {
            h += '<td class="loading-cell">\u23F3</td>';
          } else {
            if (v === '' || v === undefined) d = '';
            else if (dec) { d = parseFloat(v).toFixed(2); totals[p] += parseFloat(v)||0; counts[p]++; }
            else { d = Math.round(v); totals[p] += parseFloat(v)||0; counts[p]++; }
            h += '<td' + (d === '' ? '' : (d == 0 ? ' class="zero"' : ' class="has-val"')) + '>' + d + '</td>';
          }
        });
        h += '</tr>';
      });
      h += '<tr class="total-row"><td>' + (useAvg ? 'Avg' : 'Total') + '</td>';
      cols.forEach(function(p) {
        var any = false, anyLoading = false;
        zones.forEach(function(z) { var v = getVal(p,key,z); if (v === '_loading') anyLoading = true; if (v !== '' && v !== '_loading') any = true; });
        if (anyLoading && !any) h += '<td class="loading-cell">\u23F3</td>';
        else {
          var val = (useAvg && counts[p] > 0) ? (totals[p] / counts[p]) : totals[p];
          h += '<td>' + (any ? (dec ? val.toFixed(2) : Math.round(val)) : '') + '</td>';
        }
      });
      h += '</tr></tbody></table></div>';
      return h;
    }

    var T = TIME_COLS; // shorthand for time-based
    var S = SNAP_COLS; // shorthand for snapshot-based

    var html = '<div class="per-report">';
    // Row 1: Disabled Drives uses live count for snapshots
    html += sec('Disabled Drives','gold','liveDisabledDrives',false,S);
    html += sec('Pods in Service','blue','podsInService',false,S);
    html += sec('Drive Response Time (Min)','green','driveResponseTime',true,T,true);
    html += sec('Overall Pick Work Gaps','orange','overallPickGaps',true,T,true);
    // Row 2: Obstructions uses live count for snapshots
    html += sec('Obstructions','gold','liveObstructions',false,S);
    html += sec('Faulted Pods','blue','faultedPods',false,S);
    html += sec('Obstruction Response Time (Min)','green','obstructionResponseTime',true,T,true);
    html += sec('Arsaw Pick Work Gaps','orange','arsawPickGaps',true,T,true);
    // Row 3
    html += sec('CPT Blocked Pods','gold','cptBlockedPods',false,S);
    html += sec('Pods Blocked with Inventory','blue','podsBlockedInventory',false,S);
    html += sec('Distinct Drive Events','green','distinctDriveEvents',false,T);
    html += sec('Pick to Rebin Work Gaps','orange','pickToRebinGaps',true,T,true);
    // Row 4
    html += sec('Blocked Andons','gold','blockedStationAndons',false,S);
    html += sec('Offline Pods with Inventory','blue','podsOosInventory',false,S);
    html += sec('Sparrow Andons','green','sparrowAndons',false,S);
    html += sec('Overall ICQA Work Gaps','orange','overallIcqaGaps',true,T,true);
    // Row 5
    html += sec('Unblocked Andons','gold','unblockedStationAndons',false,S);
    html += sec('Lost Pods with Inventory','blue','lostPodsInventory',false,S);
    html += sec('','green','_placeholder1',true,T);
    html += sec('Simple Bin Count Work Gaps','orange','sbcGaps',true,T,true);
    // Row 6
    html += sec('Managed Areas','gold','managedAreas',false,S);
    html += sec('Total Restricted Pod w/ Inventory','blue','totalRestrictedInventory',false,S);
    html += sec('','green','_placeholder2',true,T);
    html += sec('Cycle Count Work Gaps','orange','ccGaps',true,T,true);
    // Row 7
    html += sec('Prohibit Areas','gold','prohibitAreas',false,S);
    html += sec('Total Pods Out of Service','blue','totalPodsOos',false,S);
    html += sec('','green','_placeholder3',true,T);
    html += sec('Consolidation Work Gaps','orange','consolidationGaps',true,T,true);
    html += '</div>';
    reportEl.innerHTML = html;
  };

  FH.saveSnapshot = function() {
    if (!state.periodicCache || !state.periodicCache.period) { toast('Generate a report first', 'error'); return; }
    var period = state.currentPeriod;
    // Full snapshot for in-memory use and export
    state.snapshots[period] = JSON.parse(JSON.stringify(state.periodicCache));
    toast('Snapshot saved for ' + period, 'success');
    els.periodSelector.querySelectorAll('.period-opt').forEach(function(btn) { if (btn.getAttribute('data-period') === period) btn.classList.add('saved'); });
    FH.renderPeriodicReport();
    // Auto-save stripped version to localStorage
    persistSnapshots();
  };

  // ─── localStorage Persistence (zone-level numbers only, no user details) ───

  function buildStrippedSnapshot(snap) {
    if (!snap || !snap._computed) return null;
    // Only save the computed zone-level values — no raw arrays with user IDs/pod IDs
    return {
      period: snap.period,
      date: snap.date,
      timestamp: snap.timestamp,
      _computed: snap._computed
    };
  }

  function persistSnapshots() {
    var stripped = {};
    Object.keys(state.snapshots).forEach(function(p) {
      stripped[p] = buildStrippedSnapshot(state.snapshots[p]);
    });
    var payload = {
      site: state.site,
      shift: FH.getActiveShift(),
      zones: state.floors,
      savedAt: new Date().toISOString(),
      snapshots: stripped
    };
    try {
      localStorage.setItem('fh_snapshots_' + state.site + '_' + FH.getActiveShift(), JSON.stringify(payload));
    } catch (e) {
      console.warn('[FH] localStorage save failed:', e.message);
    }
  }

  FH.loadSnapshots = function() {
    if (!state.site) return;
    try {
      var key = 'fh_snapshots_' + state.site + '_' + FH.getActiveShift();
      var saved = localStorage.getItem(key);
      if (!saved) return;
      var payload = JSON.parse(saved);
      if (payload.site !== state.site) return;
      // Restore stripped snapshots (computed values only)
      Object.keys(payload.snapshots || {}).forEach(function(p) {
        if (payload.snapshots[p] && !state.snapshots[p]) {
          state.snapshots[p] = payload.snapshots[p];
        }
      });
      // Restore zones if we don't have them yet
      if (payload.zones && payload.zones.length > 0 && state.floors.length === 0) {
        state.floors = payload.zones;
      }
      toast('Loaded saved snapshots for ' + state.site + ' ' + FH.getActiveShift(), 'info');
    } catch (e) {
      console.warn('[FH] localStorage load failed:', e.message);
    }
  };

  // ─── Export (full detail JSON download) ───

  FH.exportSnapshots = function() {
    if (Object.keys(state.snapshots).length === 0) { toast('No snapshots to export', 'error'); return; }
    var payload = {
      site: state.site,
      shift: FH.getActiveShift(),
      timezone: FH.getTimezone(),
      zones: state.floors,
      exportedAt: new Date().toISOString(),
      date: state.periodicCache ? state.periodicCache.date : '',
      snapshots: {}
    };

    // Include full raw data for deep dive
    Object.keys(state.snapshots).forEach(function(p) {
      var snap = state.snapshots[p];
      if (!snap) return;
      payload.snapshots[p] = {
        period: snap.period,
        date: snap.date,
        timestamp: snap.timestamp,
        timeRange: snap.timeRange,
        _computed: snap._computed,
        // Raw detail arrays for deep dive
        drives: snap.drives,
        obstructions: snap.obstructions,
        blockedPods: snap.blockedPods,
        andons: snap.andons,
        stationAndons: snap.stationAndons,
        oeeState: snap.oeeState,
        userAreas: snap.userAreas,
        liveDisabledDrives: snap.liveDisabledDrives,
        liveObstructions: snap.liveObstructions,
        stations: snap.stations
      };
    });

    var json = JSON.stringify(payload, null, 2);
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    var dateStr = payload.date || new Date().toISOString().substring(0, 10);
    a.download = state.site + '_' + FH.getActiveShift() + '_' + dateStr + '_export.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Exported ' + Object.keys(payload.snapshots).length + ' snapshots', 'success');
  };

})(window.FH);
