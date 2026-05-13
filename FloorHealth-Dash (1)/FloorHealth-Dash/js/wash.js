// ═══ FloorHealth: Wash Tab ═══
(function(FH) {
  'use strict';
  var state = FH.state, $id = FH.$id, shortZone = FH.shortZone;

  var inputStyle = 'width:42px;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:1px 3px;border-radius:3px;font-size:10px;text-align:center;';

  // Get value from a snapshot's _computed for a given key and zone
  function snapVal(period, key, zone) {
    var snap = state.snapshots[period];
    if (!snap || !snap._computed) return null;
    var m = snap._computed[key];
    if (!m || Object.keys(m).length === 0) return null;
    return m[zone] || 0;
  }

  // Get the shift (EOS) value — average for avg metrics, sum for counts
  function shiftVal(key, zones, isAvg) {
    var snap = state.snapshots['EOS'];
    if (!snap || !snap._computed) snap = getLatestSnap();
    if (!snap || !snap._computed) return 0;
    var m = snap._computed[key];
    if (!m) return 0;
    var total = 0, count = 0;
    zones.forEach(function(z) { var v = m[z]; if (v !== undefined) { total += v; count++; } });
    return isAvg && count > 0 ? total / count : total;
  }

  function getLatestSnap() {
    var keys = Object.keys(state.snapshots);
    return keys.length > 0 ? state.snapshots[keys[keys.length - 1]] : null;
  }

  function getPeriodCols() {
    // Get period names excluding SOS and EOS
    return FH.PERIOD_COLS.filter(function(p) { return p !== 'SOS' && p !== 'EOS'; });
  }

  FH.renderWash = function() {
    var zones = state.floors.map(shortZone);
    if (zones.length === 0) return;

    var shiftLabel = (state.periodSettings && state.periodSettings.shiftColLabel) || 'Shift';
    var shift = FH.getActiveShift();
    var snap = state.snapshots['EOS'] || getLatestSnap();
    var date = (snap && snap.date) || '';

    // Title
    $id('washTitle').textContent = state.site + ' Floor Health EOS Wash ' +
      shift.charAt(0).toUpperCase() + shift.slice(1) + ' Shift: ' + date;
    $id('washDate').textContent = date || '-';
    $id('washShift').textContent = shift.charAt(0).toUpperCase() + shift.slice(1);

    // ─── Floor Health Metrics (all editable) ───
    var metrics = [
      { label: 'Blocking Andons', key: 'blockedStationAndons' },
      { label: 'Non-blocking Andons', key: 'unblockedStationAndons' },
      { label: 'Disabled Drives', key: 'liveDisabledDrives' },
      { label: 'Drive RT', key: 'driveResponseTime', dec: true, avg: true },
      { label: 'Prohibited Areas', key: 'prohibitAreas' },
      { label: 'Managed Areas', key: 'managedAreas' },
      { label: 'Offline Pods w/Inv', key: 'podsOosInventory' },
      { label: 'Blocked CPTs', key: 'cptBlockedPods' },
      { label: 'Disabled Events', key: 'distinctDriveEvents' },
      { label: 'Sparrow Andons', key: 'sparrowAndons' },
      { label: 'OOS Stations', key: '_oosStations', custom: true }
    ];

    var h = '<table class="per-tbl"><thead><tr><th></th>';
    zones.forEach(function(z) { h += '<th>' + z + '</th>'; });
    h += '<th>' + shiftLabel + '</th></tr></thead><tbody>';

    metrics.forEach(function(m) {
      h += '<tr><td style="font-weight:600;color:var(--text);font-size:10px;">' + m.label + '</td>';
      var total = 0, count = 0;
      zones.forEach(function(z) {
        var v = m.custom ? '' : snapVal('EOS', m.key, z);
        if (v === null) {
          // Try latest snapshot
          var ls = getLatestSnap();
          v = (ls && ls._computed && ls._computed[m.key]) ? (ls._computed[m.key][z] || 0) : '';
        }
        var displayVal = (v === '' || v === null) ? '' : (m.dec ? parseFloat(v).toFixed(2) : Math.round(v));
        if (displayVal !== '' && !m.custom) { total += parseFloat(v) || 0; count++; }
        h += '<td><input type="text" class="wash-edit" data-key="' + m.key + '" data-zone="' + z + '" value="' + displayVal + '" placeholder="' + (m.custom ? '?' : '0') + '" style="' + inputStyle + '"></td>';
      });
      // Shift total/avg
      var sv = (m.avg && count > 0) ? (total / count) : total;
      var shiftDisplay = (count > 0 || m.custom) ? (m.dec ? sv.toFixed(2) : Math.round(sv)) : '';
      h += '<td><input type="text" class="wash-edit wash-shift-total" data-key="' + m.key + '" data-zone="_shift" value="' + shiftDisplay + '" placeholder="0" style="' + inputStyle + 'font-weight:700;"></td>';
      h += '</tr>';
    });

    h += '</tbody></table>';
    $id('washMetrics').innerHTML = h;

    // Auto-recalculate shift totals when zone values change
    $id('washMetrics').querySelectorAll('.wash-edit').forEach(function(inp) {
      inp.addEventListener('input', recalcShiftTotals);
    });

    // ─── Work Gaps (with period columns) ───
    var periodCols = getPeriodCols();
    var gapRows = [
      { label: 'Pick', key: 'overallPickGaps' },
      { label: 'Count', key: 'overallIcqaGaps' },
      { label: 'Consolidation', key: 'consolidationGaps' }
    ];

    var gh = '<table class="per-tbl"><thead><tr><th></th>';
    periodCols.forEach(function(p) { gh += '<th>' + p + '</th>'; });
    gh += '<th>' + shiftLabel + '</th></tr></thead><tbody>';

    var totalByCol = {};
    periodCols.concat([shiftLabel]).forEach(function(p) { totalByCol[p] = { sum: 0, count: 0 }; });

    gapRows.forEach(function(g) {
      gh += '<tr><td style="font-weight:600;color:var(--text);font-size:10px;">' + g.label + '</td>';

      periodCols.forEach(function(p) {
        // Average across zones for this period
        var pSnap = state.snapshots[p];
        var sum = 0, cnt = 0;
        if (pSnap && pSnap._computed && pSnap._computed[g.key]) {
          zones.forEach(function(z) {
            var v = pSnap._computed[g.key][z];
            if (v !== undefined && v > 0) { sum += v; cnt++; }
          });
        }
        var avg = cnt > 0 ? (sum / cnt) : '';
        var display = avg !== '' ? avg.toFixed(2) : '';
        if (display !== '') { totalByCol[p].sum += avg; totalByCol[p].count++; }
        gh += '<td><input type="text" class="wash-gap-edit" data-key="' + g.key + '" data-period="' + p + '" value="' + display + '" placeholder="" style="' + inputStyle + '"></td>';
      });

      // Shift column (EOS or latest)
      var sv = shiftVal(g.key, zones, true);
      var shiftDisplay = sv > 0 ? sv.toFixed(2) : '';
      if (shiftDisplay !== '') { totalByCol[shiftLabel].sum += sv; totalByCol[shiftLabel].count++; }
      gh += '<td><input type="text" class="wash-gap-edit" data-key="' + g.key + '" data-period="' + shiftLabel + '" value="' + shiftDisplay + '" placeholder="" style="' + inputStyle + 'font-weight:700;"></td>';
      gh += '</tr>';
    });

    // Total row
    gh += '<tr class="total-row"><td>Total</td>';
    periodCols.concat([shiftLabel]).forEach(function(p) {
      var t = totalByCol[p];
      var avg = t.count > 0 ? (t.sum / t.count) : '';
      gh += '<td>' + (avg !== '' ? avg.toFixed(2) : '') + '</td>';
    });
    gh += '</tr>';

    gh += '</tbody></table>';
    $id('washGaps').innerHTML = gh;
  };

  function recalcShiftTotals() {
    // Group inputs by key, recalculate shift total
    var byKey = {};
    $id('washMetrics').querySelectorAll('.wash-edit:not(.wash-shift-total)').forEach(function(inp) {
      var key = inp.getAttribute('data-key');
      if (!byKey[key]) byKey[key] = [];
      byKey[key].push(parseFloat(inp.value) || 0);
    });
    $id('washMetrics').querySelectorAll('.wash-shift-total').forEach(function(inp) {
      var key = inp.getAttribute('data-key');
      var vals = byKey[key] || [];
      // Check if this is an avg metric
      var isAvg = (key === 'driveResponseTime');
      var total = vals.reduce(function(a, b) { return a + b; }, 0);
      var result = isAvg && vals.length > 0 ? (total / vals.length) : total;
      inp.value = key === 'driveResponseTime' ? result.toFixed(2) : Math.round(result);
    });
  }

})(window.FH);
