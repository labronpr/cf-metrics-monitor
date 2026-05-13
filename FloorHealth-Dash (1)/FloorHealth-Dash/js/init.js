// ═══ FloorHealth: Initialization & Event Bindings ═══
(function(FH) {
  'use strict';
  var state = FH.state, els = FH.els, $id = FH.$id;

  // ─── Main Tab Navigation ───
  function switchTab(tabName) {
    document.querySelectorAll('.main-tab').forEach(function(t) { t.classList.toggle('active', t.getAttribute('data-tab') === tabName); });
    document.querySelectorAll('.tab-page').forEach(function(p) { p.classList.toggle('active', p.id === 'page-' + tabName); });
    // Auto-render wash when switching to it
    if (tabName === 'wash' && state.floors.length > 0) FH.renderWash();
  }
  document.querySelectorAll('.main-tab').forEach(function(tab) {
    tab.addEventListener('click', function() { switchTab(tab.getAttribute('data-tab')); });
  });

  // ─── Dashboard Bindings ───
  els.btnDetect.addEventListener('click', FH.detectFloors);
  els.btnRefreshAll.addEventListener('click', FH.refreshAll);
  els.btnClear.addEventListener('click', FH.clearAll);
  els.cfgSite.addEventListener('keydown', function(e) { if (e.key === 'Enter') FH.detectFloors(); });

  // ─── Periodic Bindings ───
  els.btnGenerate.addEventListener('click', FH.generatePeriodic);
  els.btnClearPeriodic.addEventListener('click', function() {
    state.periodicCache = {};
    state.snapshots = {};
    $id('periodicReport').innerHTML = '<div class="empty-state">Select a period and click <strong>Generate</strong></div>';
    $id('periodicTitle').style.display = 'none';
  });

  // Export button
  $id('btnExport').addEventListener('click', FH.exportSnapshots);

  // Screenshot button
  $id('btnScreenshot').addEventListener('click', function() {
    var target = $id('periodicReport');
    if (!target || !target.innerHTML || target.innerHTML.indexOf('empty-state') !== -1) {
      FH.toast('Generate a report first', 'error');
      return;
    }
    var btn = $id('btnScreenshot');
    btn.disabled = true;
    btn.textContent = '\u23F3 Capturing...';

    // Include the title bar in the screenshot
    var titleEl = $id('periodicTitle');
    var wrapper = document.createElement('div');
    wrapper.style.cssText = 'background:var(--bg);padding:8px;';
    if (titleEl && titleEl.style.display !== 'none') {
      var titleClone = titleEl.cloneNode(true);
      titleClone.style.display = 'block';
      wrapper.appendChild(titleClone);
    }
    var reportClone = target.cloneNode(true);
    wrapper.appendChild(reportClone);
    document.body.appendChild(wrapper);

    html2canvas(wrapper, {
      backgroundColor: '#0f1117',
      scale: 2,
      logging: false
    }).then(function(canvas) {
      document.body.removeChild(wrapper);
      canvas.toBlob(function(blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        var site = FH.state.site || 'report';
        var shift = FH.getActiveShift();
        var date = $id('perDate').value || new Date().toISOString().substring(0, 10);
        a.download = site + '_' + shift + '_periodic_' + date + '.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        FH.toast('Screenshot saved', 'success');
        btn.disabled = false;
        btn.textContent = '\uD83D\uDCF7 Screenshot';
      });
    }).catch(function(err) {
      document.body.removeChild(wrapper);
      FH.toast('Screenshot failed: ' + err.message, 'error');
      btn.disabled = false;
      btn.textContent = '\uD83D\uDCF7 Screenshot';
    });
  });

  // ─── Settings Modal Bindings ───
  $id('btnPeriodicSettings').addEventListener('click', FH.openSettingsModal);
  $id('modalClose').addEventListener('click', FH.closeSettingsModal);
  $id('modalSave').addEventListener('click', FH.saveAllSettings);
  $id('settingsModal').addEventListener('click', function(e) { if (e.target === $id('settingsModal')) FH.closeSettingsModal(); });

  // ─── Shift Dropdown ───
  $id('perShift').addEventListener('change', function() {
    localStorage.setItem('fh_shift', $id('perShift').value);
    state.snapshots = {};
    state.periodicCache = {};
    FH.rebuildPeriodSelector();
    $id('periodicReport').innerHTML = '<div class="empty-state">Switched to ' + FH.getActiveShift() + ' shift. Select a period and click <strong>Generate</strong></div>';
    $id('periodicTitle').style.display = 'none';
  });

  // ─── Persist Site & Timezone & Shift ───
  var savedSite = localStorage.getItem('fh_site');
  if (savedSite) els.cfgSite.value = savedSite;
  els.cfgSite.addEventListener('change', function() { localStorage.setItem('fh_site', els.cfgSite.value.trim().toUpperCase()); });

  var savedTz = localStorage.getItem('fh_timezone');
  if (savedTz) $id('cfgTimezone').value = savedTz;
  $id('cfgTimezone').addEventListener('change', function() { localStorage.setItem('fh_timezone', $id('cfgTimezone').value); });

  var savedShift = localStorage.getItem('fh_shift');
  if (savedShift) $id('perShift').value = savedShift;

  // ─── Init ───
  FH.setDefaultTimes();
  FH.checkBridge();
  state.periodSettings = FH.loadSettings();
  FH.rebuildPeriodSelector();

  // Restore saved floors for the saved site
  var restoreSite = els.cfgSite.value.trim().toUpperCase();
  if (restoreSite) {
    try {
      var savedFloors = localStorage.getItem('fh_floors_' + restoreSite);
      var savedType = localStorage.getItem('fh_floorType_' + restoreSite);
      if (savedFloors) {
        state.site = restoreSite;
        state.floors = JSON.parse(savedFloors);
        state.floorType = savedType || 'toterars';
        // Show banner without full detect
        els.bannerSite.textContent = state.site;
        els.bannerType.textContent = state.floorType;
        els.bannerType.className = 'site-badge ' + state.floorType;
        els.bannerFloors.innerHTML = state.floors.map(function(f) { return '<span class="floor-chip">' + FH.shortZone(f) + '</span>'; }).join('');
        els.bannerStationCount.textContent = state.floors.length + ' floors (saved)';
        els.siteBanner.classList.add('visible');
        els.btnRefreshAll.disabled = false;
        console.log('[FH App] Restored ' + state.floors.length + ' floors for ' + restoreSite);
        if (FH.loadSnapshots) FH.loadSnapshots();
        // Auto-render periodic report from saved snapshots
        if (Object.keys(state.snapshots).length > 0 && FH.renderPeriodicReport) {
          // Set periodicCache to the most recent snapshot so the grid renders
          var lastPeriod = state.currentPeriod;
          if (state.snapshots[lastPeriod]) {
            state.periodicCache = state.snapshots[lastPeriod];
          } else {
            // Use whatever snapshot exists
            var keys = Object.keys(state.snapshots);
            state.periodicCache = state.snapshots[keys[keys.length - 1]];
          }
          var shift = $id('perShift').value;
          $id('perTitleText').textContent = state.site + ' Floor Health Periodic Report ' + shift.charAt(0).toUpperCase() + shift.slice(1) + ' Shift: ' + (state.periodicCache.date || '');
          $id('periodicTitle').style.display = 'block';
          FH.renderPeriodicReport();
        }
      }
    } catch (e) {}
  }

  // Smart date: if current time is before 5am, use yesterday's date (night shift still running)
  var now = new Date();
  var reportDate = new Date(now);
  if (now.getHours() < 5) {
    reportDate.setDate(reportDate.getDate() - 1);
  }
  var dateStr = reportDate.getFullYear() + '-' + String(reportDate.getMonth() + 1).padStart(2, '0') + '-' + String(reportDate.getDate()).padStart(2, '0');
  if (els.perDate) els.perDate.value = dateStr;

  console.log('[FH App] Initialized. Date: ' + dateStr + (now.getHours() < 5 ? ' (prev day - before 5am)' : ''));

})(window.FH);
