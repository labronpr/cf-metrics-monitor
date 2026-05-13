// ==UserScript==
// @name         FloorHealth Dashboard - Bridge
// @version      1.0.1
// @updateURL    https://tamarin.aces.amazon.dev/scripts/floorhealth-dash-bridge/install.user.js
// @downloadURL  https://tamarin.aces.amazon.dev/scripts/floorhealth-dash-bridge/install.user.js
// @description  API Bridge for FloorHealth Dashboard - connects to Vantage & internal services
// @author       Kinnie Tools
// @run-at       document-start
// @match        https://drive-render.corp.amazon.com/view/Kinnie%20Tools/FloorHealth-Dash/*
// @match        https://drive-render.corp.amazon.com/folders/Kinnie%20Tools/FloorHealth-Dash/*
// @match        http://localhost/*
// @match        http://localhost:*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        unsafeWindow
// --- Vantage ---
// @connect      vantage.amazon.com
// --- Midway Auth ---
// @connect      midway-auth.amazon.com
// --- MonitorPortal (iGraph for pod metrics) ---
// @connect      monitorportal.amazon.com
// --- RoboScout (drive utilization) ---
// @connect      roboscout.amazon.com
// --- Tamarin (update check) ---
// @connect      tamarin.aces.amazon.dev
// ==/UserScript==

(function () {
  'use strict';

  var BRIDGE_VERSION = (typeof GM_info !== 'undefined' && GM_info.script)
    ? GM_info.script.version
    : '1.0.1';

  var UPDATE_URL = 'https://tamarin.aces.amazon.dev/scripts/floorhealth-dash-bridge/install.user.js';

  // Use unsafeWindow to communicate with the page context directly
  var pageWindow = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;

  function log(msg) {
    console.log('%c[FH Bridge]%c ' + msg, 'color:#4e9af5;font-weight:bold', 'color:inherit');
  }

  // Post message to page using CustomEvent with JSON string to avoid structured clone issues
  function postToPage(data) {
    var jsonStr = JSON.stringify(data);
    var evt = new CustomEvent('FH_BRIDGE_MSG', { detail: jsonStr });
    document.dispatchEvent(evt);
  }

  log('Bridge script loading v' + BRIDGE_VERSION);

  // ─── Storage Keys ───
  var LAST_VANTAGE_AUTH_KEY = 'fh_last_vantage_auth';

  // ─── Auth state ───
  var vantageSessionReady = false;
  var vantageAuthPromise = null;

  // ─── Helpers ───

  function gmFetch(options) {
    return new Promise(function (resolve, reject) {
      var defaults = { timeout: 60000, anonymous: false };
      var finalOptions = Object.assign({}, defaults, options);

      GM_xmlhttpRequest(Object.assign({}, finalOptions, {
        withCredentials: true,
        onload: function (response) {
          var responseText = response.responseText || '';
          resolve({
            ok: response.status >= 200 && response.status < 300,
            status: response.status,
            statusText: response.statusText,
            finalUrl: response.finalUrl || '',
            text: function () { return Promise.resolve(responseText); },
            json: function () {
              try { return Promise.resolve(JSON.parse(responseText)); }
              catch (e) { return Promise.reject(new Error('Invalid JSON: ' + e.message)); }
            },
            headers: response.responseHeaders,
            responseText: responseText
          });
        },
        onerror: function (error) {
          reject(new Error('Network error: ' + (error.statusText || error.status || 'Unknown')));
        },
        ontimeout: function () {
          reject(new Error('Request timeout'));
        }
      }));
    });
  }

  // ─── Midway Auth ───

  function midwayPing() {
    log('Pinging Midway...');
    return gmFetch({ method: 'GET', url: 'https://midway-auth.amazon.com' })
      .then(function (resp) { log('Midway ping: ' + resp.status); return true; })
      .catch(function (e) { log('Midway ping failed: ' + e.message); return false; });
  }

  // ─── Vantage Session Init ───

  function initVantageSession(warehouse, zones) {
    if (vantageAuthPromise) return vantageAuthPromise;

    var appUrl = 'https://vantage.amazon.com/app/fulfillment-dashboards/floor-issue-overview?customer=AMZN&warehouse='
      + encodeURIComponent(warehouse) + '&region=us-east-1&zones=' + encodeURIComponent(zones);

    log('Initializing Vantage session for ' + warehouse);

    vantageAuthPromise = midwayPing().then(function () {
      return gmFetch({ method: 'GET', url: appUrl });
    }).then(function (resp) {
      log('Vantage session init: HTTP ' + resp.status);
      if (resp.ok) {
        vantageSessionReady = true;
        GM_setValue(LAST_VANTAGE_AUTH_KEY, Date.now());
      }
      vantageAuthPromise = null;
      return resp.ok;
    }).catch(function (e) {
      log('Vantage session init failed: ' + e.message);
      vantageAuthPromise = null;
      return false;
    });

    return vantageAuthPromise;
  }

  // ─── Generic Vantage GET ───

  function vantageGet(url, retryCount) {
    if (retryCount === undefined) retryCount = 0;
    log('GET ' + url.substring(0, 120) + '...');

    return gmFetch({ method: 'GET', url: url }).then(function (resp) {
      return resp.text().then(function (text) {
        log('Response: HTTP ' + resp.status + ', length=' + text.length);
        if (!resp.ok) {
          log('Error body: ' + text.substring(0, 500));
          throw new Error('HTTP ' + resp.status + ': ' + text.substring(0, 200));
        }
        if (text.indexOf('<!DOCTYPE') !== -1 || text.indexOf('<html') !== -1) {
          throw new Error('AUTH_REDIRECT (got HTML instead of JSON)');
        }
        try {
          return JSON.parse(text);
        } catch (e) {
          throw new Error('Invalid JSON: ' + text.substring(0, 200));
        }
      });
    }).catch(function (err) {
      log('GET failed (attempt ' + (retryCount + 1) + '): ' + err.message);
      if ((err.message.indexOf('AUTH_REDIRECT') !== -1) && retryCount < 2) {
        vantageSessionReady = false;
        return midwayPing().then(function () {
          return vantageGet(url, retryCount + 1);
        });
      }
      throw err;
    });
  }

  // ─── Generic Vantage POST ───

  function vantagePost(url, payload, retryCount) {
    if (retryCount === undefined) retryCount = 0;
    log('POST ' + url.substring(0, 120) + '...');

    return gmFetch({
      method: 'POST',
      url: url,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.text().then(function (text) {
        log('POST Response: HTTP ' + resp.status + ', length=' + text.length);
        if (!resp.ok) {
          throw new Error('HTTP ' + resp.status + ' from Vantage POST');
        }
        if (text.indexOf('<!DOCTYPE') !== -1) {
          throw new Error('AUTH_REDIRECT (got HTML instead of JSON)');
        }
        try {
          return JSON.parse(text);
        } catch (e) {
          throw new Error('Invalid JSON: ' + text.substring(0, 200));
        }
      });
    }).catch(function (err) {
      log('POST failed (attempt ' + (retryCount + 1) + '): ' + err.message);
      if ((err.message.indexOf('AUTH_REDIRECT') !== -1 || err.message.indexOf('HTTP') === 0) && retryCount < 2) {
        return midwayPing().then(function () {
          return vantagePost(url, payload, retryCount + 1);
        });
      }
      throw err;
    });
  }

  // ─── MonitorPortal GET ───

  function monitorPortalGet(url, retryCount) {
    if (retryCount === undefined) retryCount = 0;

    return gmFetch({ method: 'GET', url: url }).then(function (resp) {
      return resp.text().then(function (text) {
        if (!resp.ok || (text.indexOf('<!DOCTYPE') !== -1 && text.indexOf('summaryData') === -1)) {
          throw new Error('AUTH_REDIRECT');
        }
        return text;
      });
    }).catch(function (err) {
      if (err.message === 'AUTH_REDIRECT' && retryCount < 1) {
        return midwayPing().then(function () {
          return monitorPortalGet(url, retryCount + 1);
        });
      }
      throw err;
    });
  }

  // ─── API Handlers ───

  function handleStationWork(data) {
    var warehouse = data.warehouse;
    var zones = data.zones;
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=station_work%2Fstations_with_station_metrics&warehouse='
      + warehouse + '&zone=' + zones;
    return vantageGet(url);
  }

  function handleBlockedPods(data) {
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=cpt_blocked_pods%2Factively_blocked_pods_with_cpt_shipments&customer=AMZN&warehouse='
      + data.warehouse + '&zone=' + data.zones
      + '&pickProcessPath=%25%25&podId=%25%25';
    return vantageGet(url);
  }

  function handleAndons(data) {
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=andons%2Funresolved_andons&warehouse='
      + data.warehouse + '&zone=' + data.zones
      + '&floorObjectType=%25&floorObjectTypes=&allFloorObjectTypes=true';
    return vantageGet(url);
  }

  function handleUserAreas(data) {
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=user_areas%2Fall_active_user_areas&warehouse='
      + data.warehouse + '&zone=' + data.zones;
    return vantageGet(url);
  }

  // Live snapshots — return current active items (for SOS/EOS columns)
  function handleLiveDisabledDrives(data) {
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=disabled_drives%2Fdisabled_drives&warehouse='
      + data.warehouse + '&zone=' + data.zones;
    return vantageGet(url);
  }

  function handleLiveObstructions(data) {
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=obstruction%2Factive_obstructions&warehouse='
      + data.warehouse + '&zone=' + data.zones;
    return vantageGet(url);
  }

  function handleStationAndons(data) {
    var url = 'https://vantage.amazon.com/api/us-east-1/fulfillment?dataset=andons%2Funresolved_andons_midwest&warehouse='
      + data.warehouse + '&zone=' + data.zones + '&floorObjectTypes=STATION';
    return vantageGet(url);
  }

  // Time-range based (for period columns)
  // Unwrap nested arrays — some endpoints return [[...]] instead of [...]
  function unwrapArray(data) {
    if (Array.isArray(data) && data.length === 1 && Array.isArray(data[0])) return data[0];
    return data;
  }

  function handleDisabledDrives(data) {
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/flashfmt/floor-health-overview-timeframe/disabled-drives?warehouse='
      + data.warehouse + '&zones=' + data.zones
      + '&start_time=' + data.startTime
      + '&end_time=' + data.endTime;
    return vantageGet(url).then(unwrapArray);
  }

  function handleObstructions(data) {
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/flashfmt/floor-health-overview-timeframe/obstructions?warehouse='
      + data.warehouse + '&zones=' + data.zones
      + '&start_time=' + data.startTime
      + '&end_time=' + data.endTime;
    return vantageGet(url).then(unwrapArray);
  }

  // OEE state — returns all stations with their resourceFamily
  function handleOeeState(data) {
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/prodna/cosmos/tasrsv2/webb/state/oee/'
      + data.warehouse + '?isSyntheticTelemetry=false&areas=' + data.zones;
    return vantageGet(url);
  }

  function handlePodRestrictions(data) {
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/arpodportal-getzonerestrictionoverview';
    var payload = {
      kivasystemkey: { customer: 'AMZN', warehouse: data.warehouse, zone: data.zone },
      loadUnrestrictedPods: false,
      queryAllPodsForEmptiness: true
    };
    return vantagePost(url, payload);
  }

  function handleSessionGaps(data) {
    // VBA pattern: jobFunction determines the category, workType is the sub-type
    // COUNT gaps: jobFunction=COUNT, workType=SIMPLE_BIN_COUNT or CYCLE_COUNT
    // PICK gaps: jobFunction=PICK, optionally workType=PICK_TO_TOTE or PICK_TO_REBIN
    // CONSOLIDATION gaps: jobFunction=CONSOLIDATION, no workType
    var jobFunction = data.jobFunction || 'COUNT';
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/prodna/cosmos/tasrsv2/webb/summary/metrics/rate/session_gap/'
      + data.warehouse.toUpperCase()
      + '?isSyntheticTelemetry=false&groupBy=area&areas=' + data.zones
      + '&jobFunction=' + jobFunction
      + '&from=' + data.startTime
      + '&to=' + data.endTime;
    if (data.workType) {
      url += '&workType=' + data.workType;
    }
    log('SESSION_GAPS: ' + data.jobFunction + '/' + (data.workType || ''));
    return vantageGet(url);
  }

  // Work gaps use a different endpoint: tasrs-metrics-prodna-v2
  function handleWorkGaps(data) {
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/tasrs-metrics-prodna-v2/'
      + '?dataset=work_gaps%2Fupdated_work_gaps_by_zone'
      + '&warehouse=' + data.warehouse.toUpperCase()
      + '&zone=' + data.zones
      + '&startDateTime=' + data.startTime
      + '&endDateTime=' + data.endTime
      + '&job_function=' + data.jobFunction;
    if (data.resourceFamily !== undefined) {
      url += '&resource_family=' + (data.resourceFamily || '');
    }
    log('WORK_GAPS: ' + data.jobFunction + (data.resourceFamily ? '/' + data.resourceFamily : ''));
    return vantageGet(url);
  }

  function handleActiveStations(data) {
    var url = 'https://vantage.amazon.com/http-api/us-east-1/9l5tt354p2/fetch-tasrs-metrics?dataset=station_map%2Fassociate_metrics&warehouse='
      + data.warehouse + '&zone=' + data.zones
      + '&startDateTime=' + data.startTime
      + '&endDateTime=' + data.endTime
      + '&vestId=%25&vestName=%25';
    return vantageGet(url);
  }

  function handleOosPods(data) {
    var zones = data.zoneList;
    var site = data.warehouse;

    var params = 'Action=GetGraph&Version=2007-07-07';
    zones.forEach(function (zone, idx) {
      var n = idx + 1;
      params += '&SchemaName' + n + '=Service&DataSet' + n + '=Prod&Marketplace' + n + '=KoalaBackend%3Aprod%3ANAFulfillment';
      params += '&HostGroup' + n + '=ALL&Host' + n + '=ALL&ServiceName' + n + '=KoalaBackend&MethodName' + n + '=ALL&Client' + n + '=ALL';
      params += '&MetricClass' + n + '=FcZone';
      params += '&Instance' + n + '=AMZN%3A' + encodeURIComponent(site) + '%3A' + encodeURIComponent(zone);
      params += '&Metric' + n + '=' + encodeURIComponent(data.metric || 'PodOutOfService');
      params += '&Period' + n + '=OneMinute&Stat' + n + '=avg';
      params += '&Label' + n + '=AMZN%3A' + encodeURIComponent(site) + '%3A' + encodeURIComponent(zone);
    });
    params += '&GraphTitle=Pod%20Metrics&DecoratePoints=true&GraphType=zoomer&TZ=UTC@TZ%3A%20UTC';
    params += '&ShrinkBoundsToGraphDataLeft=true&StartTime1=-PT15M&EndTime1=-PT0H';
    params += '&actionSource=iGraph&WidthInPixels=840&HeightInPixels=196&NoRedirect=1';
    params += '&forceRefresh=' + Date.now();

    var url = 'https://monitorportal.amazon.com/igraph/chart?' + params;

    return monitorPortalGet(url).then(function (text) {
      var results = {};
      var startPos = text.indexOf('summaryData: [');
      if (startPos === -1) return results;
      var chunk = text.substring(startPos);
      var endPos = chunk.indexOf('],');
      if (endPos === -1) return results;
      var summaryStr = chunk.substring(14, endPos);

      zones.forEach(function (zone) {
        var labelSearch = "label: 'AMZN:" + site + ":" + zone + "'";
        var labelPos = summaryStr.indexOf(labelSearch);
        if (labelPos !== -1) {
          var lastSearch = 'last: "';
          var lastPos = summaryStr.indexOf(lastSearch, labelPos);
          if (lastPos !== -1) {
            var valStart = lastPos + lastSearch.length;
            var valEnd = summaryStr.indexOf('"', valStart);
            results[zone] = parseFloat(summaryStr.substring(valStart, valEnd)) || 0;
          }
        }
      });
      return results;
    });
  }

  function handleGenericApi(data) {
    return gmFetch({
      method: data.method || 'GET',
      url: data.url,
      headers: data.headers || {},
      data: data.body || null,
      timeout: data.timeout || 30000
    }).then(function (resp) {
      return resp.text().then(function (text) {
        return { success: resp.ok, status: resp.status, responseText: text };
      });
    });
  }

  // ─── Message Router ───

  var HANDLERS = {
    'FH_BRIDGE_CHECK': null,
    'FH_INIT_SESSION': null,
    'FH_STATION_WORK': handleStationWork,
    'FH_BLOCKED_PODS': handleBlockedPods,
    'FH_ANDONS': handleAndons,
    'FH_USER_AREAS': handleUserAreas,
    'FH_LIVE_DISABLED_DRIVES': handleLiveDisabledDrives,
    'FH_LIVE_OBSTRUCTIONS': handleLiveObstructions,
    'FH_STATION_ANDONS': handleStationAndons,
    'FH_DISABLED_DRIVES': handleDisabledDrives,
    'FH_OBSTRUCTIONS': handleObstructions,
    'FH_OEE_STATE': handleOeeState,
    'FH_POD_RESTRICTIONS': handlePodRestrictions,
    'FH_SESSION_GAPS': handleSessionGaps,
    'FH_WORK_GAPS': handleWorkGaps,
    'FH_ACTIVE_STATIONS': handleActiveStations,
    'FH_OOS_PODS': handleOosPods,
    'FH_ONLINE_PODS': function (data) { data.metric = 'PodInserviceCount'; return handleOosPods(data); },
    'FH_GENERIC_API': handleGenericApi
  };

  function onMessage(event) {
    var data = event.data;
    if (!data || !data.type || typeof data.type !== 'string') return;
    if (data.type.indexOf('FH_') !== 0) return; // Only handle our messages
    if (data.type.indexOf('_RESPONSE') !== -1) return; // Ignore our own responses

    log('Received: ' + data.type + ' (id=' + (data.id || 'none') + ')');

    // Bridge check
    if (data.type === 'FH_BRIDGE_CHECK') {
      postToPage({ type: 'FH_BRIDGE_ACTIVE', version: BRIDGE_VERSION });
      return;
    }

    // Session init
    if (data.type === 'FH_INIT_SESSION') {
      initVantageSession(data.warehouse, data.zones).then(function (ok) {
        postToPage({ type: 'FH_INIT_SESSION_RESPONSE', id: data.id, success: ok });
      });
      return;
    }

    // Route to handler
    var handler = HANDLERS[data.type];
    if (!handler) {
      log('No handler for: ' + data.type);
      return;
    }

    var responseType = data.type + '_RESPONSE';

    // Ensure session is initialized before any API call
    var sessionPromise;
    if (vantageSessionReady) {
      sessionPromise = Promise.resolve(true);
    } else if (data.warehouse) {
      var zones = data.zones || data.zone || '';
      sessionPromise = initVantageSession(data.warehouse, zones);
    } else {
      sessionPromise = Promise.resolve(true);
    }

    sessionPromise.then(function () {
      log('Calling handler for ' + data.type);
      return handler(data);
    }).then(function (result) {
      log('Success: ' + data.type + ' -> ' + (Array.isArray(result) ? result.length + ' items' : 'object'));
      postToPage({
        type: responseType,
        id: data.id,
        success: true,
        data: result
      });
    }).catch(function (error) {
      var errMsg = (error && error.message) ? error.message : String(error);
      log('Error: ' + data.type + ' -> ' + errMsg);
      postToPage({
        type: responseType,
        id: data.id,
        success: false,
        error: errMsg
      });
    });
  }

  // Listen only on window for incoming requests from the page
  // (page sends via window.postMessage, which the userscript can see)
  window.addEventListener('message', onMessage);
  log('Listening for page messages');

  // ─── Update Checker ───
  function checkForUpdates() {
    GM_xmlhttpRequest({
      method: 'GET',
      url: UPDATE_URL,
      onload: function(response) {
        if (response.status !== 200) return;
        var match = response.responseText.match(/@version\s+([0-9.]+)/);
        if (!match || !match[1]) return;
        var latest = match[1];
        if (compareVersions(latest, BRIDGE_VERSION) > 0) {
          log('Update available: v' + BRIDGE_VERSION + ' -> v' + latest);
          postToPage({
            type: 'FH_UPDATE_AVAILABLE',
            currentVersion: BRIDGE_VERSION,
            latestVersion: latest,
            downloadUrl: UPDATE_URL
          });
        } else {
          log('Bridge is up to date (v' + BRIDGE_VERSION + ')');
        }
      },
      onerror: function() {}
    });
  }

  function compareVersions(a, b) {
    var pa = a.split('.').map(Number), pb = b.split('.').map(Number);
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var va = pa[i] || 0, vb = pb[i] || 0;
      if (va > vb) return 1;
      if (va < vb) return -1;
    }
    return 0;
  }

  // Announce bridge on load (post to page context)
  function announce() {
    log('Announcing bridge to page');
    postToPage({ type: 'FH_BRIDGE_ACTIVE', version: BRIDGE_VERSION });
  }

  // Announce immediately and on DOMContentLoaded
  announce();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', announce);
  }
  // Also announce after a short delay in case the page JS loads late
  setTimeout(announce, 1000);
  setTimeout(announce, 3000);
  // Check for updates after page settles
  setTimeout(checkForUpdates, 5000);

})();
