// ═══ FloorHealth: State, DOM refs, Bridge, Helpers ═══
window.FH = window.FH || {};

(function(FH) {
  'use strict';

  // ─── State ───
  FH.state = {
    bridgeReady: false,
    site: '',
    floors: [],
    floorType: '',
    stationData: [],
    currentPeriod: 'P1',
    snapshots: {},
    cache: {},
    periodicCache: {},
    periodSettings: null
  };

  // ─── DOM refs ───
  var $id = document.getElementById.bind(document);
  FH.$id = $id;

  FH.els = {
    bridgeStatus: $id('bridgeStatus'),
    cfgSite: $id('cfgSite'),
    cfgStart: $id('cfgStart'),
    cfgEnd: $id('cfgEnd'),
    btnDetect: $id('btnDetect'),
    btnRefreshAll: $id('btnRefreshAll'),
    btnClear: $id('btnClear'),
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
    perDate: $id('perDate'),
    btnGenerate: $id('btnGenerate'),
    btnClearPeriodic: $id('btnClearPeriodic'),
    periodSelector: $id('periodSelector'),
    periodicReport: $id('periodicReport')
  };

  // ─── Bridge Communication ───
  var pendingRequests = {};
  var requestId = 0;

  FH.bridgeCall = function(type, data, timeout) {
    if (!timeout) timeout = 30000;
    return new Promise(function(resolve, reject) {
      var id = 'req_' + (++requestId);
      console.log('[FH App] Sending: ' + type + ' id=' + id);

      var timer = setTimeout(function() {
        console.warn('[FH App] Timeout: ' + type + ' id=' + id);
        delete pendingRequests[id];
        reject(new Error('Bridge timeout for ' + type + '. Is the Tampermonkey bridge installed and enabled?'));
      }, timeout);

      pendingRequests[id] = { resolve: resolve, reject: reject, timer: timer };
      window.postMessage(Object.assign({}, data || {}, { type: type, id: id }), '*');
    });
  };

  document.addEventListener('FH_BRIDGE_MSG', function(event) {
    var d;
    try { d = JSON.parse(event.detail); } catch (e) { return; }
    if (!d || !d.type) return;

    if (d.type === 'FH_BRIDGE_ACTIVE') {
      FH.state.bridgeReady = true;
      FH.els.bridgeStatus.textContent = 'Bridge: v' + (d.version || '?');
      FH.els.bridgeStatus.className = 'bridge-status connected';
      console.log('[FH App] Bridge detected: v' + (d.version || '?'));
      return;
    }

    if (d.type === 'FH_UPDATE_AVAILABLE') {
      console.log('[FH App] Bridge update available: v' + d.currentVersion + ' -> v' + d.latestVersion);
      FH.els.bridgeStatus.textContent = 'Bridge: v' + d.currentVersion + ' (update!)';
      FH.els.bridgeStatus.style.cursor = 'pointer';
      FH.els.bridgeStatus.title = 'Click to update to v' + d.latestVersion;
      FH.els.bridgeStatus.className = 'bridge-status connected';
      FH.els.bridgeStatus.style.borderColor = 'var(--yellow)';
      FH.els.bridgeStatus.style.color = 'var(--yellow)';
      FH.els.bridgeStatus.onclick = function() { window.open(d.downloadUrl, '_blank'); };
      FH.toast('Bridge update available: v' + d.latestVersion + '. Click the bridge badge to update.', 'info');
      return;
    }

    if (d.id && pendingRequests[d.id]) {
      var req = pendingRequests[d.id];
      clearTimeout(req.timer);
      delete pendingRequests[d.id];
      if (d.success) {
        console.log('[FH App] Response OK: ' + d.type + ' id=' + d.id);
        req.resolve(d.data);
      } else {
        console.error('[FH App] Response ERROR: ' + d.type + ' -> ' + (d.error || 'no error message'));
        req.reject(new Error(d.error || 'Unknown bridge error'));
      }
    }
  });

  // ─── Utility Functions ───
  FH.toast = function(msg, type) {
    if (!type) type = 'info';
    var el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    FH.els.toastContainer.appendChild(el);
    setTimeout(function() { el.remove(); }, 5000);
  };

  FH.loading = function(container) {
    container.innerHTML = '<div class="loading-state"><div class="spinner"></div>Loading...</div>';
  };

  FH.empty = function(container, msg) {
    container.innerHTML = '<div class="empty-state">' + (msg || 'No data') + '</div>';
  };

  FH.shortZone = function(z) {
    var m = z.match(/(T\d+|A\d+)$/i);
    return m ? m[1] : z;
  };

  FH.formatTs = function(epoch) {
    if (!epoch) return '-';
    var d = new Date(epoch * 1000);
    if (isNaN(d.getTime())) d = new Date(epoch);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString();
  };

  FH.num = function(val, decimals) {
    if (val === null || val === undefined) return '-';
    if (decimals === undefined) decimals = 1;
    return parseFloat(val).toFixed(decimals);
  };

  FH.getSite = function() { return FH.els.cfgSite.value.trim().toUpperCase(); };

  FH.getTimeRange = function() {
    var s = FH.els.cfgStart.value;
    var e = FH.els.cfgEnd.value;
    if (!s || !e) {
      var now = new Date();
      var start = new Date(now.getTime() - 4 * 3600000);
      e = now.toISOString();
      s = start.toISOString();
    } else {
      // datetime-local inputs are in local browser time, convert to UTC
      s = new Date(s).toISOString();
      e = new Date(e).toISOString();
    }
    return { startTime: s, endTime: e };
  };

  FH.getZonesComma = function() { return FH.state.floors.join(','); };

  FH.setDefaultTimes = function() {
    var now = new Date();
    var start = new Date(now.getTime() - 4 * 3600000);
    function fmt(d) {
      return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' +
        String(d.getDate()).padStart(2,'0') + 'T' +
        String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
    }
    FH.els.cfgStart.value = fmt(start);
    FH.els.cfgEnd.value = fmt(now);
  };

  FH.checkBridge = function() {
    window.postMessage({ type: 'FH_BRIDGE_CHECK' }, '*');
    setTimeout(function() {
      if (!FH.state.bridgeReady) {
        FH.els.bridgeStatus.textContent = 'Bridge: Not Found';
        FH.els.bridgeStatus.className = 'bridge-status disconnected';
      }
    }, 3000);
  };

  // ─── Timezone Utilities ───

  FH.getTimezone = function() {
    return $id('cfgTimezone').value || 'America/Chicago';
  };

  /**
   * Convert a local date+time string to a UTC ISO string.
   * Uses the browser's Intl API to handle DST automatically.
   * @param {string} dateStr - "YYYY-MM-DD"
   * @param {string} timeStr - "HH:MM"
   * @param {string} tz - IANA timezone (e.g. "America/Chicago")
   * @returns {string} UTC ISO string like "2026-05-04T12:00:00.000Z"
   */
  FH.localToUTC = function(dateStr, timeStr, tz) {
    if (!tz) tz = FH.getTimezone();
    // Build a date string the browser can parse in the target timezone
    // Strategy: create a Date, then use Intl to find the UTC offset for that moment
    var parts = dateStr.split('-');
    var timeParts = (timeStr || '00:00').split(':');
    var year = parseInt(parts[0]);
    var month = parseInt(parts[1]) - 1;
    var day = parseInt(parts[2]);
    var hour = parseInt(timeParts[0]);
    var minute = parseInt(timeParts[1]) || 0;

    // Create a rough UTC date first
    var guess = new Date(Date.UTC(year, month, day, hour, minute, 0, 0));

    // Get the offset for this timezone at this moment
    // Format a date in the target TZ and parse back to find the offset
    var formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false
    });

    // Binary search approach: we know the local time we want, find the UTC equivalent
    // Use formatToParts to get the TZ offset
    var offsetFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'shortOffset'
    });

    var offsetParts = offsetFormatter.formatToParts(guess);
    var tzPart = offsetParts.find(function(p) { return p.type === 'timeZoneName'; });
    var offsetStr = tzPart ? tzPart.value : 'GMT';

    // Parse offset like "GMT-5", "GMT-6", "GMT+0", "GMT-7"
    var offsetMatch = offsetStr.match(/GMT([+-]?)(\d+)?(?::(\d+))?/);
    var offsetMinutes = 0;
    if (offsetMatch) {
      var sign = offsetMatch[1] === '-' ? -1 : 1;
      var hrs = parseInt(offsetMatch[2]) || 0;
      var mins = parseInt(offsetMatch[3]) || 0;
      offsetMinutes = sign * (hrs * 60 + mins);
    }

    // The local time we want is dateStr + timeStr in the target TZ
    // UTC = local - offset
    var localMs = Date.UTC(year, month, day, hour, minute, 0, 0);
    var utcMs = localMs - (offsetMinutes * 60000);

    return new Date(utcMs).toISOString();
  };

  /**
   * Convert a date + time to UTC ISO, handling next-day rollover for night shifts.
   * If endTime < startTime, assumes end is next day.
   * @param {string} dateStr - base date "YYYY-MM-DD"
   * @param {string} timeStr - "HH:MM"
   * @param {string} refStartTime - reference start time "HH:MM" to detect rollover
   * @param {string} tz - IANA timezone
   * @returns {string} UTC ISO string
   */
  FH.localToUTCWithRollover = function(dateStr, timeStr, refStartTime, tz) {
    var endH = parseInt(timeStr.split(':')[0]);
    var startH = parseInt((refStartTime || '00:00').split(':')[0]);
    var useDate = dateStr;

    // If end hour is less than start hour, it's the next day
    if (endH < startH) {
      var d = new Date(dateStr + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + 1);
      useDate = d.toISOString().substring(0, 10);
    }

    return FH.localToUTC(useDate, timeStr, tz);
  };

})(window.FH);
