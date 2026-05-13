// ==UserScript==
// @name         Staffing Deviations Dashboard - Bridge
// @version      1.0.0
// @updateURL    https://drive-render.corp.amazon.com/view/labronpr/Staffing%20Deviations/staffing-deviations-bridge.user.js
// @downloadURL  https://drive-render.corp.amazon.com/view/labronpr/Staffing%20Deviations/staffing-deviations-bridge.user.js
// @description  API Bridge for Staffing Deviations Dashboard - connects to FMC and internal services
// @author       Staffing Deviations Dashboard
// @run-at       document-start
// @match        https://drive-render.corp.amazon.com/view/labronpr/Staffing%20Deviations/*
// @match        https://drive-render.corp.amazon.com/view/labronpr/*
// @match        https://drive-render.corp.amazon.com/*
// @match        http://localhost/*
// @match        http://localhost:*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        unsafeWindow
// --- FMC ---
// @connect      outbound-flow-api.na.prod.fmc.aft.amazon.dev
// @connect      na.prod.fmc.aft.amazon.dev
// @connect      outbound-flow-api.eu.prod.fmc.aft.amazon.dev
// @connect      eu.prod.fmc.aft.amazon.dev
// --- Auth ---
// @connect      midway-auth.amazon.com
// @connect      idp.federate.amazon.com
// --- MonitorPortal ---
// @connect      monitorportal.amazon.com
// --- CRISP ---
// @connect      crisp-na.corp.amazon.com
// --- SLA Config ---
// @connect      outbound-fulfillment-config.na.picking.aft.a2z.com
// ==/UserScript==

(function() {
  'use strict';

  var BRIDGE_VERSION = (typeof GM_info !== 'undefined' && GM_info.script)
    ? GM_info.script.version
    : '1.0.0';

  // ─── Logging ───
  function log(msg) {
    console.log('%c[SD Bridge]%c ' + msg, 'color:#4e9af5;font-weight:bold', 'color:inherit');
  }

  // ─── Communication ───
  // Use unsafeWindow to access the page's real window/document context
  var pageWindow = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  var pageDocument = pageWindow.document;

  /**
   * Post message to page using CustomEvent on document.
   * Uses both document contexts for Chrome compatibility.
   */
  function postToPage(data) {
    var jsonStr = JSON.stringify(data);

    // Method 1: dispatch on our document (works in Firefox Tampermonkey)
    try {
      var evt = new CustomEvent('SD_BRIDGE_MSG', { detail: jsonStr });
      document.dispatchEvent(evt);
    } catch(e) {}

    // Method 2: dispatch on page's document via unsafeWindow (needed for Chrome)
    try {
      if (pageDocument && pageDocument !== document) {
        var evt2 = new pageDocument.defaultView.CustomEvent('SD_BRIDGE_MSG', { detail: jsonStr });
        pageDocument.dispatchEvent(evt2);
      }
    } catch(e) {}

    // Method 3: postMessage fallback (works across all browsers)
    try {
      pageWindow.postMessage(data, '*');
    } catch(e) {
      window.postMessage(data, '*');
    }
  }

  log('Bridge script loading v' + BRIDGE_VERSION);

  // ─── Storage Keys ───
  var LAST_FMC_AUTH_KEY = 'sd_last_fmc_auth';
  var FMC_TOKEN_KEY = 'sd_fmc_id_token';
  var FMC_TOKEN_EXPIRY_KEY = 'sd_fmc_token_expiry';

  // ─── Auth State ───
  var fmcSilentAuthInProgress = null;

  // ─── FMC Configuration ───
  var FMC_HEADERS = {
    'accept': 'application/json, text/plain, */*',
    'accept-language': 'en-US,en;q=0.9',
    'cache-control': 'no-cache',
    'content-encoding': 'amz-1.0',
    'content-type': 'application/json',
    'pragma': 'no-cache'
  };

  // ─── Helpers ───

  function generateNonce() {
    var array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function gmFetch(options) {
    return new Promise(function(resolve, reject) {
      var defaults = { timeout: 30000, anonymous: false };
      var finalOptions = Object.assign({}, defaults, options);

      GM_xmlhttpRequest(Object.assign({}, finalOptions, {
        withCredentials: true,
        onload: function(response) {
          var responseText = response.responseText || '';
          resolve({
            ok: response.status >= 200 && response.status < 300,
            status: response.status,
            statusText: response.statusText,
            finalUrl: response.finalUrl || '',
            text: function() { return Promise.resolve(responseText); },
            json: function() {
              try { return Promise.resolve(JSON.parse(responseText)); }
              catch (e) { return Promise.reject(new Error('Invalid JSON: ' + e.message)); }
            },
            headers: response.responseHeaders,
            responseText: responseText
          });
        },
        onerror: function(error) {
          reject(new Error('Network error: ' + (error.statusText || error.status || 'Unknown')));
        },
        ontimeout: function() {
          reject(new Error('Request timeout'));
        }
      }));
    });
  }

  // ─── Midway Auth ───

  function silentMidwayPing() {
    return gmFetch({ method: 'GET', url: 'https://midway-auth.amazon.com' })
      .then(function() { return true; })
      .catch(function() { return false; });
  }

  // ─── Silent FMC Cookie Auth ───

  function silentFmcCookieAuth(region) {
    if (fmcSilentAuthInProgress) return fmcSilentAuthInProgress;

    var regionLower = (region || 'na').toLowerCase();
    var fmcDomain = regionLower + '.prod.fmc.aft.amazon.dev';

    log('Starting silent FMC auth for ' + fmcDomain);

    fmcSilentAuthInProgress = new Promise(function(resolve) {
      var nonce = generateNonce();
      var ssoUrl = 'https://midway-auth.amazon.com/SSO/redirect?' +
        'redirect_uri=' + encodeURIComponent('https://' + fmcDomain) + '&' +
        'client_id=' + encodeURIComponent('https://' + fmcDomain + ':443') + '&' +
        'scope=openid&response_type=id_token&nonce=' + nonce + '&' +
        'response_mode=query&state=eyJwYXRoIjoiLyJ9&' +
        'sentry_handler_version=amzn-mote-interceptor-1.x';

      GM_xmlhttpRequest({
        method: 'GET',
        url: ssoUrl,
        headers: { 'accept': 'text/html,application/xhtml+xml,*/*', 'cache-control': 'no-cache' },
        withCredentials: true,
        onload: function(response) {
          var token = null;
          var finalUrl = response.finalUrl || '';

          // Extract id_token from query string
          var queryMatch = finalUrl.match(/[?&]id_token=([^&\s#]+)/);
          if (queryMatch) token = queryMatch[1];

          // Check fragment
          if (!token) {
            var fragMatch = finalUrl.match(/[#&]id_token=([^&\s]+)/);
            if (fragMatch) token = fragMatch[1];
          }

          // Check Location header
          if (!token && response.responseHeaders) {
            var locMatch = response.responseHeaders.match(/location:[^\n]*[?&#]id_token=([^&\s#\n]+)/i);
            if (locMatch) token = locMatch[1];
          }

          if (!token) {
            log('No token found in SSO response');
            fmcSilentAuthInProgress = null;
            resolve(false);
            return;
          }

          // Step 2: Call FMC with id_token to set cookie
          var fmcAuthUrl = 'https://' + fmcDomain + '/?id_token=' + token + '&state=eyJwYXRoIjoiLyJ9';

          GM_xmlhttpRequest({
            method: 'GET',
            url: fmcAuthUrl,
            headers: { 'accept': 'text/html,*/*', 'cache-control': 'no-cache' },
            withCredentials: true,
            onload: function(fmcResponse) {
              var cookieSet = fmcResponse.responseHeaders &&
                fmcResponse.responseHeaders.match(/set-cookie:[^\n]*amzn_sso_token=/i);

              if (cookieSet || fmcResponse.status === 200 || fmcResponse.status === 307) {
                GM_setValue(LAST_FMC_AUTH_KEY, Date.now());
                GM_setValue(FMC_TOKEN_KEY, token);
                log('FMC auth successful');
                fmcSilentAuthInProgress = null;
                resolve(true);
              } else {
                log('FMC auth failed: HTTP ' + fmcResponse.status);
                fmcSilentAuthInProgress = null;
                resolve(false);
              }
            },
            onerror: function() {
              fmcSilentAuthInProgress = null;
              resolve(false);
            }
          });
        },
        onerror: function() {
          fmcSilentAuthInProgress = null;
          resolve(false);
        }
      });
    });

    return fmcSilentAuthInProgress;
  }

  // ─── FMC API Call ───

  function isAuthError(response, responseText) {
    if (!response.ok) return true;
    if (!responseText) return true;
    if (responseText.includes('<!DOCTYPE') || responseText.includes('<html')) return true;
    return false;
  }

  function fmcApiCall(target, body, retryStage, region) {
    if (retryStage === undefined) retryStage = 0;
    if (!region) region = 'NA';
    var regionLower = region.toLowerCase();
    var fmcApiUrl = 'https://outbound-flow-api.' + regionLower + '.prod.fmc.aft.amazon.dev:80/';

    var headers = Object.assign({}, FMC_HEADERS);
    headers['x-amz-target'] = 'com.amazon.fmhoutboundflowservice.FMHOutboundFlowService.' + target;

    log('FMC call: ' + target + ' (attempt ' + (retryStage + 1) + ')');

    return gmFetch({
      method: 'POST',
      url: fmcApiUrl,
      headers: headers,
      data: JSON.stringify(body)
    }).then(function(response) {
      return response.text().then(function(text) {
        if (isAuthError(response, text)) {
          throw new Error('AUTH_ERROR');
        }
        try {
          return JSON.parse(text);
        } catch (e) {
          throw new Error('Invalid JSON response: ' + text.substring(0, 100));
        }
      });
    }).catch(function(error) {
      if (error.message !== 'AUTH_ERROR') throw error;

      if (retryStage === 0) {
        log('Auth error, attempting silent auth...');
        return silentFmcCookieAuth(region).then(function(success) {
          if (success) {
            return fmcApiCall(target, body, 1, region);
          }
          throw new Error('FMC authentication failed. Please open FMC (' + regionLower + '.prod.fmc.aft.amazon.dev) in a new tab, then refresh.');
        });
      }

      if (retryStage === 1) {
        // Try opening a tab as last resort
        log('Silent auth failed, opening FMC tab...');
        var fmcTab = window.open('https://' + regionLower + '.prod.fmc.aft.amazon.dev/', '_blank');
        if (fmcTab) {
          return new Promise(function(resolve) {
            setTimeout(function() {
              try { fmcTab.close(); } catch(e) {}
              resolve();
            }, 4000);
          }).then(function() {
            return fmcApiCall(target, body, 2, region);
          });
        }
        throw new Error('Authentication failed. Please open FMC manually and refresh.');
      }

      throw new Error('Authentication failed after all retries.');
    });
  }

  // ─── API Handlers ───

  function handleGetActivePlan(data) {
    return fmcApiCall('GetActivePlan', { warehouseId: data.siteId }, 0, data.region);
  }

  function handleGetKpiMetrics(data) {
    return fmcApiCall('GetKpiMetrics', { planType: 'FMH', siteId: data.siteId }, 0, data.region);
  }

  /**
   * Fetch Pick Staffing Deviations
   * Uses:
   *   - PlannedLaborGroupHeadcount.PICK (planned total)
   *   - PlannedSubLaborGroupHeadcount.PICK:PICK_MANUAL (subtract for AR planned)
   *   - CurrentDetectedSubLaborGroupHeadcount.PICK:PICK_AR (actual detected)
   *   - ExpectedStaffing per floor (distribution ratios)
   *   - CurrentPickerDistribution per floor (actual distribution ratios)
   * Deviation per floor = (actualRatio - expectedRatio) × totalDetected
   */
  function handlePickDeviation(data) {
    var site = data.siteId;
    var baseUrl = 'https://monitorportal.amazon.com/mws?Action=GetGraph&Version=2007-07-07';

    // Call 1: Get Planned HC, Planned Manual, and Detected AR HC
    var urlHc = baseUrl +
      '&SchemaName1=Service&DataSet1=Prod&Marketplace1=' + site +
      '&HostGroup1=ALL&Host1=ALL&ServiceName1=FCOutboundModelServiceCreation' +
      '&MethodName1=FCModelWriterTask&Client1=ALL&MetricClass1=NONE&Instance1=NONE' +
      '&Metric1=PlannedLaborGroupHeadcount.PICK&Period1=FiveMinute&Stat1=avg' +
      '&SchemaName2=Service&Metric2=PlannedSubLaborGroupHeadcount.PICK%3APICK_MANUAL' +
      '&SchemaName3=Service&Metric3=CurrentDetectedSubLaborGroupHeadcount.PICK%3APICK_AR' +
      '&StartTime1=-PT15M&EndTime1=-PT0H' +
      '&FunctionExpression1=SUM%28M1%29-M2&FunctionLabel1=PlannedAR' +
      '&FunctionExpression2=M3&FunctionLabel2=DetectedAR' +
      '&OutputFormat=CSV_TRANSPOSE';

    // Call 2: Get ExpectedStaffing per floor (ratios)
    var patternExpected = 'schemaname%3D%24Service%24%20dataset%3D%24prod%24%20marketplace%3D' + site +
      '%20paKiva%20hostgroup%3D%24ALL%24%20host%3D%24ALL%24%20servicename%3D%24FCZoneLaborDistributionService%24' +
      '%20methodname%3D%24StaffingMetricsPublisher%24%20client%3D%24ALL%24%20metricclass%3D%24NONE%24' +
      '%20instance%3D%24NONE%24%20metric%3D%24ExpectedStaffing%24';

    var urlExpected = baseUrl +
      '&SchemaName1=Search&Pattern1=' + patternExpected +
      '&Period1=FiveMinute&Stat1=avg' +
      '&StartTime1=-PT15M&EndTime1=-PT0H' +
      '&FunctionExpression1=S1&FunctionLabel1=%7BmetricLabel%7D' +
      '&OutputFormat=CSV_TRANSPOSE';

    // Call 3: Get CurrentPickerDistribution per floor (actual ratios)
    var patternCurrent = 'schemaname%3D%24Service%24%20dataset%3D%24prod%24%20marketplace%3D' + site +
      '%20paKiva%20hostgroup%3D%24ALL%24%20host%3D%24ALL%24%20servicename%3D%24FCZoneLaborDistributionService%24' +
      '%20methodname%3D%24StaffingMetricsPublisher%24%20client%3D%24ALL%24%20metricclass%3D%24NONE%24' +
      '%20instance%3D%24NONE%24%20metric%3D%24CurrentPickerDistribution%24';

    var urlCurrent = baseUrl +
      '&SchemaName1=Search&Pattern1=' + patternCurrent +
      '&Period1=FiveMinute&Stat1=avg' +
      '&StartTime1=-PT15M&EndTime1=-PT0H' +
      '&FunctionExpression1=S1&FunctionLabel1=%7BmetricLabel%7D' +
      '&OutputFormat=CSV_TRANSPOSE';

    log('Pick deviation fetch for ' + site + ' (3 calls)');

    return Promise.all([
      gmFetch({ method: 'GET', url: urlHc, timeout: 20000 }).then(function(r) { return r.text(); }),
      gmFetch({ method: 'GET', url: urlExpected, timeout: 20000 }).then(function(r) { return r.text(); }),
      gmFetch({ method: 'GET', url: urlCurrent, timeout: 20000 }).then(function(r) { return r.text(); })
    ]).then(function(texts) {
      return computePickDeviation(texts[0], texts[1], texts[2], site);
    }).catch(function(error) {
      log('Pick deviation error: ' + error.message);
      return { site: site, floors: [], totalPickers: 0, plannedHc: 0, detectedHc: 0 };
    });
  }

  function computePickDeviation(hcText, expectedText, currentText, site) {
    var result = { site: site, floors: [], totalPickers: 0, plannedHc: 0, detectedHc: 0 };

    var hcParsed = parseMonitorCsv(hcText);
    var eParsed = parseMonitorCsv(expectedText);
    var cParsed = parseMonitorCsv(currentText);

    // Get HC values (PlannedAR and DetectedAR)
    if (hcParsed && hcParsed.series) {
      var hcTimeKeys = Object.keys(hcParsed.series).filter(function(k) { return k.match(/^\d{4}\/\d{2}\/\d{2}/); });
      if (hcTimeKeys.length > 0) {
        var hcLast = hcParsed.series[hcTimeKeys[hcTimeKeys.length - 1]] || [];
        result.plannedHc = Math.round(hcLast[0] || 0);  // PlannedAR
        result.detectedHc = Math.round(hcLast[1] || 0); // DetectedAR
        result.totalPickers = result.detectedHc;
      }
    }

    // Get expected ratios per floor
    var expectedRatios = [];
    if (eParsed && eParsed.series) {
      var eTimeKeys = Object.keys(eParsed.series).filter(function(k) { return k.match(/^\d{4}\/\d{2}\/\d{2}/); });
      if (eTimeKeys.length > 0) {
        expectedRatios = eParsed.series[eTimeKeys[eTimeKeys.length - 1]] || [];
      }
    }

    // Get current distribution ratios per floor
    var currentRatios = [];
    if (cParsed && cParsed.series) {
      var cTimeKeys = Object.keys(cParsed.series).filter(function(k) { return k.match(/^\d{4}\/\d{2}\/\d{2}/); });
      if (cTimeKeys.length > 0) {
        currentRatios = cParsed.series[cTimeKeys[cTimeKeys.length - 1]] || [];
      }
    }

    var totalDetected = result.detectedHc;
    var numFloors = Math.max(expectedRatios.length, currentRatios.length);

    // Sum all current and expected values to compute ratios
    var sumCurrent = 0;
    var sumExpected = 0;
    for (var j = 0; j < numFloors; j++) {
      sumCurrent += (currentRatios[j] || 0);
      sumExpected += (expectedRatios[j] || 0);
    }

    log('Pick: planned=' + result.plannedHc + ', detected=' + totalDetected + ', floors=' + numFloors + ', sumCurrent=' + Math.round(sumCurrent) + ', sumExpected=' + Math.round(sumExpected));

    for (var i = 0; i < numFloors; i++) {
      var expectedVal = expectedRatios[i] || 0;
      var currentVal = currentRatios[i] || 0;

      if (expectedVal === 0 && currentVal === 0) continue;

      // Convert to ratios
      var actualRatio = sumCurrent > 0 ? currentVal / sumCurrent : 0;
      var expectedRatio = sumExpected > 0 ? expectedVal / sumExpected : 0;

      // Deviation in headcount = (actualRatio - expectedRatio) × totalDetected
      var deviation = (actualRatio - expectedRatio) * totalDetected;

      result.floors.push({
        floor: 'Floor ' + (i + 1),
        current: Math.round(actualRatio * totalDetected),
        expected: Math.round(expectedRatio * totalDetected),
        deviation: Math.round(deviation * 10) / 10
      });
    }

    result.floors.sort(function(a, b) { return Math.abs(b.deviation) - Math.abs(a.deviation); });
    log('Pick deviation: ' + result.floors.length + ' floors, planned=' + result.plannedHc + ', detected=' + totalDetected);
    return result;
  }

  /**
   * Fetch Scanned (C7) metrics from MonitorPortal
   * Uses the summary count endpoint instead of full ItemList (which is too large)
   */
  function handleRodeoScanned(data) {
    var site = data.siteId;
    var timeRange = data.timeRange || '-PT3H';

    // MonitorPortal URL for Scanned (C7) metrics - same as NACF Control Room
    var baseUrl = 'https://monitorportal.amazon.com/mws?Action=GetGraph&Version=2007-07-07';
    var pattern = 'dataset%3D%24Prod%24%20marketplace%3D' + site +
      '%20hostgroup%3D%24ALL%24%20host%3D%24ALL%24%20servicename%3D%24FCOutboundModelServiceCreation%24' +
      '%20client%3D%24ALL%24%20metricclass%3D%24NONE%24%20instance%3D%24NONE%24%20metric%3DScanned%24' +
      '%20NOT%20metric%3D%28%24BufferSize.PPDonate.Scanned%24%20OR%20%24BufferSize.PPMultiSlam.Scanned%24' +
      '%20OR%20%24BufferSize.PPRecycle.Scanned%24%20OR%20%24BufferSize.PPLiquidate.Scanned%24' +
      '%20OR%20%24BufferSize.PPLTL.Scanned%24%20OR%20%24BufferSize.PPRemoveHZMT.Scanned%24' +
      '%20OR%20%24BufferSize.PPDonateHazmat.Scanned%24%20OR%20%24BufferSize.PPMultiSLAM.Scanned%24' +
      '%20OR%20%24BufferSize.PPWoot.Scanned%24%20OR%20%24BufferSize.PPLiquidateDL.Scanned%24' +
      '%20OR%20%24BufferSize.PPDisasterRelief.Scanned%24%29' +
      '%20NOT%20methodname%3D%24RodeoBufferRetrievalTask%24%20schemaname%3DService';

    var url = baseUrl +
      '&SchemaName1=Search&Pattern1=' + pattern +
      '&Period1=FiveMinute&Stat1=avg' +
      '&StartTime1=' + timeRange + '&EndTime1=-PT0H' +
      '&FunctionExpression1=SUM%28S1%29&FunctionLabel1=TotalScanned' +
      '&FunctionExpression2=S1&FunctionLabel2=%7BmetricLabel%7D' +
      '&OutputFormat=CSV_TRANSPOSE';

    log('MonitorPortal Scanned fetch for ' + site);

    return gmFetch({
      method: 'GET',
      url: url,
      timeout: 25000
    }).then(function(response) {
      return response.text().then(function(text) {
        log('Scanned response: HTTP ' + response.status + ', length=' + text.length);
        log('Scanned first 200 chars: ' + text.substring(0, 200));
        // Only treat as auth error if we got a small HTML login page, not large data
        if (!response.ok) {
          throw new Error('AUTH_ERROR');
        }
        if (text.length < 1000 && (text.indexOf('<!DOCTYPE') !== -1 || text.indexOf('<html') !== -1)) {
          throw new Error('AUTH_ERROR');
        }
        return parseScannedCsv(text, site);
      });
    }).catch(function(error) {
      if (error.message === 'AUTH_ERROR') {
        return silentMidwayPing().then(function() {
          return gmFetch({ method: 'GET', url: url, timeout: 25000 });
        }).then(function(response) {
          return response.text().then(function(text) {
            if (!response.ok || (text.length < 1000 && text.indexOf('<!DOCTYPE') !== -1)) {
              throw new Error('MonitorPortal auth failed for Scanned');
            }
            return parseScannedCsv(text, site);
          });
        });
      }
      throw error;
    });
  }

  function parseScannedCsv(text, site) {
    var result = { site: site, totalScanned: 0, byProcessPath: {}, timeSeries: [] };

    var parsed = parseMonitorCsv(text);
    if (!parsed || !parsed.series) return result;

    var series = parsed.series;

    // Filter to only timestamp keys (format: "2026/05/05 23:30 UTC")
    var timeKeys = Object.keys(series).filter(function(k) {
      return k.match(/^\d{4}\/\d{2}\/\d{2}/);
    });

    if (timeKeys.length === 0) return result;

    // Get the last (most recent) timestamp entry
    var lastKey = timeKeys[timeKeys.length - 1];
    var lastValues = series[lastKey] || [];

    // First value = SUM (TotalScanned from FunctionExpression1)
    if (lastValues.length > 0) {
      result.totalScanned = Math.round(lastValues[0]) || 0;
    }

    // Known PP order that MonitorPortal returns for the Scanned search pattern
    // (matches the order metrics are found in FCOutboundModelServiceCreation)
    var KNOWN_PPS = ['PPAFE1','PPAFE2','PPMix','PPMixMedium','PPPickToRebin1',
                     'PPPickToRebin2','PPPickToRebin3','PPPickToRebin4','PPPickToRebin5',
                     'PPSingleCW1000','PPSingleEcoPac','PPSingleSIOC','PPSingleSmall',
                     'PPSingleSmallPoly','PPSmartPac','PPSmartPacPaper','PPSmartPacPoly',
                     'PPUniversalSmartPaper','PPURLSIOC','PPSingleBoxDrop1','PPSingleWrap',
                     'PPBulkKDP'];

    // Remaining values = individual PP scanned metrics
    for (var i = 1; i < lastValues.length; i++) {
      var val = Math.round(lastValues[i]) || 0;
      if (val > 0) {
        var ppName = (i - 1) < KNOWN_PPS.length ? KNOWN_PPS[i - 1] : 'PP_' + i;
        result.byProcessPath[ppName] = val;
      }
    }

    // Build time series (first value at each timestamp = total scanned)
    timeKeys.forEach(function(key) {
      var vals = series[key];
      if (vals && vals.length > 0) {
        var ts = new Date(key.replace(' UTC', ' GMT'));
        if (!isNaN(ts.getTime())) {
          result.timeSeries.push({ x: ts.getTime(), y: Math.round(vals[0]) });
        }
      }
    });

    // If totalScanned is still 0, try summing from Avg
    if (result.totalScanned === 0 && avgValues.length > 0) {
      result.totalScanned = Math.round(avgValues[0]) || 0;
    }

    log('Scanned parsed: total=' + result.totalScanned + ', PPs=' + Object.keys(result.byProcessPath).length + ', points=' + result.timeSeries.length);
    return result;
  }

  /**
   * Fetch time-series metrics from MonitorPortal (CSV_TRANSPOSE format)
   * Builds the URL dynamically based on site and requested metrics.
   * Returns parsed CSV data as { timestamps: [], series: { label: [values] } }
   */
  function handleMonitorFetch(data) {
    var site = data.siteId;
    var metricType = data.metricType || 'wip'; // wip, headcount, throttle
    var timeRange = data.timeRange || '-PT4H';

    var url = buildMonitorUrl(site, metricType, timeRange);
    log('MonitorPortal fetch: ' + metricType + ' for ' + site);

    return gmFetch({
      method: 'GET',
      url: url,
      timeout: 45000
    }).then(function(response) {
      return response.text().then(function(text) {
        if (!response.ok || text.indexOf('<!DOCTYPE') !== -1) {
          // Try midway ping and retry
          throw new Error('AUTH_ERROR');
        }
        return parseMonitorCsv(text);
      });
    }).catch(function(error) {
      if (error.message === 'AUTH_ERROR') {
        return silentMidwayPing().then(function() {
          return gmFetch({ method: 'GET', url: url, timeout: 45000 });
        }).then(function(response) {
          return response.text().then(function(text) {
            if (!response.ok || text.indexOf('<!DOCTYPE') !== -1) {
              throw new Error('MonitorPortal auth failed. Open monitorportal.amazon.com in a new tab.');
            }
            return parseMonitorCsv(text);
          });
        });
      }
      throw error;
    });
  }

  /**
   * Build MonitorPortal URL for a given site and metric type
   */
  function buildMonitorUrl(site, metricType, timeRange) {
    var base = 'https://monitorportal.amazon.com/mws?Action=GetGraph&Version=2007-07-07';
    var params = '';

    if (metricType === 'wip') {
      // WIP: PickingPicked, PickingPickedInTransit, PickingPickedAtDestination per PP
      var pps = ['PPAFE1','PPAFE2','PPMix','PPSingleCW1000','PPSingleEcoPac','PPSingleSIOC',
                 'PPSingleSmallPoly','PPSingleSmall','PPSmartPac','PPSmartPacPaper','PPSmartPacPoly',
                 'PPUniversalSmartPaper','PPURLSIOC'];

      // S1: PickingPicked
      var ppMetrics = pps.map(function(pp) { return '%24BufferSize.' + pp + '.PickingPicked%24'; }).join('%20OR%20');
      params += '&SchemaName1=Search&Pattern1=marketplace%3D' + site + '%20PickingPicked%20methodname%3D%24ALL%24.%20NOT%20dataset%3D%24Prod%3AOnePod%24%20schemaname%3DService%20metric%3D%28' + ppMetrics + '%29';
      params += '&Period1=FiveMinute&Stat1=avg';

      // S2: PickingPickedInTransit
      var ppitMetrics = pps.map(function(pp) { return 'BufferSize.' + pp + '.PickingPickedInTransit'; }).join('%20OR%20');
      params += '&SchemaName2=Search&Pattern2=marketplace%3D' + site + '%20PickingPickedInTransit%20metric%3D%28' + ppitMetrics + '%29%20methodname%3D%24ALL%24%20schemaname%3DService%20NOT%20dataset%3D%24Prod%3AOnePod%24';
      params += '&Period2=FiveMinute&Stat2=avg';

      // S3: PickingPickedAtDestination
      var ppadMetrics = pps.map(function(pp) { return 'BufferSize.' + pp + '.PickingPickedAtDestination'; }).join('%20OR%20');
      params += '&SchemaName3=Search&Pattern3=marketplace%3D' + site + '%20PickingPickedAtDestination%20metric%3D%28' + ppadMetrics + '%29%20methodname%3D%24ALL%24%20schemaname%3DService%20NOT%20dataset%3D%24Prod%3AOnePod%24';
      params += '&Period3=FiveMinute&Stat3=avg';

      params += '&StartTime1=' + timeRange + '&EndTime1=P0D';
      params += '&FunctionExpression1=SUM%28S1%29&FunctionLabel1=PP';
      params += '&FunctionExpression2=SUM%28S2%29&FunctionLabel2=PPIT';
      params += '&FunctionExpression3=SUM%28S3%29&FunctionLabel3=PPAD';
      params += '&GraphTitle=' + site + '%20WIP';

    } else if (metricType === 'headcount') {
      // Planned headcount per labor group
      var laborGroups = ['INDUCT:PPAFE1','INDUCT:PPAFE2','PACK:PPMix','PACK:PPMixMedium',
                         'PACK:PPSmartPac','PACK:PPSmartPacPoly','PACK:PPSmartPacPaper',
                         'PACK:PPSingleSmall','PACK:PPSingleSmallPoly','PACK:PPSingleCW1000',
                         'PACK:PPSingleSIOC','PACK:PPSingleEcoPac','PACK:PPURLSIOC',
                         'PACK:PPUniversalSmartPaper'];

      laborGroups.forEach(function(lg, idx) {
        var n = idx + 1;
        params += '&SchemaName' + n + '=Service&DataSet' + n + '=Prod&Marketplace' + n + '=' + site;
        params += '&HostGroup' + n + '=ALL&Host' + n + '=ALL&ServiceName' + n + '=FCOutboundModelServiceCreation';
        params += '&MethodName' + n + '=ALL&Client' + n + '=ALL&MetricClass' + n + '=NONE&Instance' + n + '=NONE';
        params += '&Metric' + n + '=PlannedLaborGroupHeadcount.' + encodeURIComponent(lg);
        params += '&Period' + n + '=FiveMinute&Stat' + n + '=avg';
        params += '&Label' + n + '=' + encodeURIComponent(lg);
      });

      params += '&StartTime1=' + timeRange + '&EndTime1=P0D';
      params += '&GraphTitle=' + site + '%20Headcount';

    } else if (metricType === 'bufferLimits') {
      // Buffer max/min per PP
      var bufferPPs = ['PPAFE1.INDUCT','PPAFE2.INDUCT','PPMix.PACK','PPMixMedium.PACK',
                       'PPSmartPac.PACK','PPSmartPacPoly.PACK','PPSmartPacPaper.PACK',
                       'PPSingleSmall.PACK','PPSingleSmallPoly.PACK','PPSingleCW1000.PACK',
                       'PPSingleSIOC.PACK','PPSingleEcoPac.PACK','PPURLSIOC.PACK',
                       'PPUniversalSmartPaper.PACK'];

      var n = 1;
      bufferPPs.forEach(function(pp) {
        params += '&SchemaName' + n + '=Service&DataSet' + n + '=Prod&Marketplace' + n + '=' + site;
        params += '&HostGroup' + n + '=ALL&Host' + n + '=ALL&ServiceName' + n + '=FCOutboundModelServiceCreation';
        params += '&MethodName' + n + '=ALL&Client' + n + '=ALL&MetricClass' + n + '=NONE&Instance' + n + '=NONE';
        params += '&Metric' + n + '=BufferLimit.' + pp + '.MaxUnits';
        params += '&Period' + n + '=FiveMinute&Stat' + n + '=avg';
        params += '&Label' + n + '=Max.' + pp;
        n++;
        params += '&SchemaName' + n + '=Service&DataSet' + n + '=Prod&Marketplace' + n + '=' + site;
        params += '&HostGroup' + n + '=ALL&Host' + n + '=ALL&ServiceName' + n + '=FCOutboundModelServiceCreation';
        params += '&MethodName' + n + '=ALL&Client' + n + '=ALL&MetricClass' + n + '=NONE&Instance' + n + '=NONE';
        params += '&Metric' + n + '=BufferLimit.' + pp + '.MinUnits';
        params += '&Period' + n + '=FiveMinute&Stat' + n + '=avg';
        params += '&Label' + n + '=Min.' + pp;
        n++;
      });

      params += '&StartTime1=' + timeRange + '&EndTime1=P0D';
      params += '&GraphTitle=' + site + '%20Buffer%20Limits';
    }

    params += '&OutputFormat=CSV_TRANSPOSE&TZ=UTC';
    return base + params;
  }

  /**
   * Parse MonitorPortal CSV_TRANSPOSE response into structured data
   * Format: First row is timestamps, subsequent rows are metric_label,val1,val2,...
   */
  function parseMonitorCsv(text) {
    var lines = text.trim().split('\n');
    if (lines.length < 2) return { timestamps: [], series: {} };

    var result = { timestamps: [], series: {} };

    // First line: timestamps (comma-separated epoch or ISO)
    var headerParts = lines[0].split(',');
    // Skip first cell (label column)
    for (var i = 1; i < headerParts.length; i++) {
      var ts = headerParts[i].trim();
      var epoch = parseInt(ts);
      if (!isNaN(epoch)) {
        result.timestamps.push(epoch > 1e12 ? epoch : epoch * 1000);
      } else {
        var d = new Date(ts);
        if (!isNaN(d.getTime())) result.timestamps.push(d.getTime());
      }
    }

    // Subsequent lines: label,val1,val2,...
    for (var j = 1; j < lines.length; j++) {
      var parts = lines[j].split(',');
      if (parts.length < 2) continue;
      var label = parts[0].trim().replace(/"/g, '');
      var values = [];
      for (var k = 1; k < parts.length; k++) {
        var v = parseFloat(parts[k]);
        values.push(isNaN(v) ? 0 : v);
      }
      result.series[label] = values;
    }

    return result;
  }

  /**
   * Fetch pick staffing deviation TREND data (3-hour time series)
   * Uses the same deviation formula but over a longer time range
   */
  function handlePickTrend(data) {
    var site = data.siteId;
    var baseUrl = 'https://monitorportal.amazon.com/mws?Action=GetGraph&Version=2007-07-07';

    // CurrentPickerDistribution per floor (3h range)
    var patternCurrent = 'schemaname%3D%24Service%24%20dataset%3D%24prod%24%20marketplace%3D' + site +
      '%20paKiva%20hostgroup%3D%24ALL%24%20host%3D%24ALL%24%20servicename%3D%24FCZoneLaborDistributionService%24' +
      '%20methodname%3D%24StaffingMetricsPublisher%24%20client%3D%24ALL%24%20metricclass%3D%24NONE%24' +
      '%20instance%3D%24NONE%24%20metric%3D%24CurrentPickerDistribution%24';

    // ExpectedStaffing per floor
    var patternExpected = 'schemaname%3D%24Service%24%20dataset%3D%24prod%24%20marketplace%3D' + site +
      '%20paKiva%20hostgroup%3D%24ALL%24%20host%3D%24ALL%24%20servicename%3D%24FCZoneLaborDistributionService%24' +
      '%20methodname%3D%24StaffingMetricsPublisher%24%20client%3D%24ALL%24%20metricclass%3D%24NONE%24' +
      '%20instance%3D%24NONE%24%20metric%3D%24ExpectedStaffing%24';

    var urlCurrent = baseUrl +
      '&SchemaName1=Search&Pattern1=' + patternCurrent +
      '&Period1=FiveMinute&Stat1=avg' +
      '&StartTime1=-PT3H&EndTime1=-PT0H' +
      '&FunctionExpression1=S1&FunctionLabel1=%7BmetricLabel%7D' +
      '&FunctionExpression2=SUM%28S1%29&FunctionLabel2=TotalPickers' +
      '&OutputFormat=CSV_TRANSPOSE';

    var urlExpected = baseUrl +
      '&SchemaName1=Search&Pattern1=' + patternExpected +
      '&Period1=FiveMinute&Stat1=avg' +
      '&StartTime1=-PT3H&EndTime1=-PT0H' +
      '&FunctionExpression1=S1&FunctionLabel1=%7BmetricLabel%7D' +
      '&OutputFormat=CSV_TRANSPOSE';

    log('Pick trend fetch for ' + site);

    return Promise.all([
      gmFetch({ method: 'GET', url: urlCurrent, timeout: 25000 }).then(function(r) { return r.text(); }),
      gmFetch({ method: 'GET', url: urlExpected, timeout: 25000 }).then(function(r) { return r.text(); })
    ]).then(function(texts) {
      return parsePickTrend(texts[0], texts[1], site);
    }).catch(function(error) {
      log('Pick trend error: ' + error.message);
      return { site: site, floors: [] };
    });
  }

  /**
   * Parse pick trend: compute deviation per floor at each timestamp
   */
  function parsePickTrend(currentText, expectedText, site) {
    var result = { site: site, floors: [] };

    var cParsed = parseMonitorCsv(currentText);
    var eParsed = parseMonitorCsv(expectedText);
    if (!cParsed || !cParsed.series) return result;

    var cSeries = cParsed.series;
    var eSeries = (eParsed && eParsed.series) || {};

    // Get all timestamp keys
    var cTimeKeys = Object.keys(cSeries).filter(function(k) { return k.match(/^\d{4}\/\d{2}\/\d{2}/); });
    var eTimeKeys = Object.keys(eSeries).filter(function(k) { return k.match(/^\d{4}\/\d{2}\/\d{2}/); });

    if (cTimeKeys.length === 0) return result;

    // Determine number of floors from first timestamp
    var firstVals = cSeries[cTimeKeys[0]] || [];
    var numFloors = firstVals.length - 1; // last value is TotalPickers

    // For each floor, compute deviation at each timestamp
    for (var i = 0; i < numFloors; i++) {
      var floorPoints = [];

      cTimeKeys.forEach(function(key, tIdx) {
        var cVals = cSeries[key] || [];
        var eVals = (eTimeKeys.length > tIdx ? eSeries[eTimeKeys[tIdx]] : null) || [];

        var currentVal = cVals[i] || 0;
        var totalPickers = cVals[cVals.length - 1] || 0; // Last value = SUM

        // Sum all current and expected to compute ratios
        var sumCurrent = 0;
        var sumExpected = 0;
        for (var j = 0; j < numFloors; j++) {
          sumCurrent += (cVals[j] || 0);
          sumExpected += (eVals[j] || 0);
        }

        var actualRatio = sumCurrent > 0 ? currentVal / sumCurrent : 0;
        var expectedRatio = sumExpected > 0 ? (eVals[i] || 0) / sumExpected : 0;

        // Use totalPickers from the HC data if available, otherwise approximate
        var detectedHc = totalPickers > 0 && totalPickers < 500 ? totalPickers : sumCurrent;
        // If values are in thousands (distribution units), normalize
        if (detectedHc > 500) detectedHc = 150; // approximate typical pick HC

        var deviation = (actualRatio - expectedRatio) * detectedHc;

        var ts = new Date(key.replace(' UTC', ' GMT'));
        if (!isNaN(ts.getTime())) {
          floorPoints.push({ x: ts.getTime(), y: Math.round(deviation * 10) / 10 });
        }
      });

      if (floorPoints.length > 0) {
        result.floors.push({
          name: 'Floor ' + (i + 1),
          points: floorPoints
        });
      }
    }

    log('Pick trend parsed: ' + result.floors.length + ' floors, ' + cTimeKeys.length + ' timestamps');
    return result;
  }

  /**
   * Silent SLA auth via Federate
   */
  function silentSlaAuth() {
    var nonce = generateNonce();
    var ssoUrl = 'https://idp.federate.amazon.com/api/oauth2/v1/authorize?' +
      'redirect_uri=' + encodeURIComponent('https://outbound-fulfillment-config.na.picking.aft.a2z.com') + '&' +
      'client_id=' + encodeURIComponent('https://outbound-fulfillment-config.na.picking.aft.a2z.com:443') + '&' +
      'scope=openid&response_type=id_token&nonce=' + nonce + '&' +
      'response_mode=query&sentry_handler_version=interceptor-core-1.x';
    return gmFetch({ method: 'GET', url: ssoUrl }).then(function() { return true; }).catch(function() { return false; });
  }

  /**
   * Fetch SLA data from outbound-fulfillment-config
   * Returns SLA list with minSuperPremium per site
   */
  function handleFetchSla(data) {
    var slaUrl = 'https://outbound-fulfillment-config.na.picking.aft.a2z.com/api/outboundfulfillmentconfig/slaList';
    var siteFilter = data.siteId || '';
    log('SLA fetch for ' + (siteFilter || 'ALL'));

    // Always try silent auth first, then fetch
    return silentSlaAuth().then(function() {
      return gmFetch({ method: 'GET', url: slaUrl, timeout: 30000 });
    }).then(function(response) {
      return response.text().then(function(text) {
        log('SLA response: HTTP ' + response.status + ', length=' + text.length);
        if (!response.ok || text.indexOf('<!DOCTYPE') !== -1) {
          throw new Error('SLA service returned HTML (auth issue)');
        }
        var jsonData = JSON.parse(text);
        var result = parseSlaData(jsonData, siteFilter);
        log('SLA result size: ' + JSON.stringify(result).length);
        return result;
      });
    });
  }

  /**
   * Parse SLA response - extract relevant site data
   * Response: { pickingSLAList: [{ warehouseId, minSuperPremium, slaEntries: [...] }] }
   */
  function parseSlaData(jsonData, siteFilter) {
    var result = { sites: {} };

    try {
      var slaList = jsonData.pickingSLAList || jsonData.slaList || jsonData || [];
      if (!Array.isArray(slaList)) {
        if (Array.isArray(jsonData)) slaList = jsonData;
        else slaList = [];
      }

      // Log first few warehouse IDs to debug matching
      var sampleIds = slaList.slice(0, 5).map(function(item) { return item ? (item.warehouseId || item.siteId || item.fc || 'no-id') : 'null'; });
      log('SLA sample IDs: ' + sampleIds.join(', ') + ' (total: ' + slaList.length + ')');

      slaList.forEach(function(item) {
        if (!item) return;
        var wh = item.warehouseId || '';
        if (siteFilter && wh !== siteFilter) return;

        result.sites[wh] = {
          warehouseId: wh,
          minSuperPremium: item.minSuperPremium || 0,
          slaEntries: (item.slaEntries || item.entries || []).map(function(e) {
            return {
              processPath: e.processPath || e.pp || '',
              slaMinutes: e.slaMinutes || e.sla || 0,
              cptOffset: e.cptOffset || 0,
              shipMethod: e.shipMethod || '',
              priority: e.priority || e.pickPriority || ''
            };
          })
        };
      });
    } catch(e) {
      log('SLA parse error: ' + e.message);
    }

    log('SLA parsed: ' + Object.keys(result.sites).length + ' sites');
    return result;
  }

  /**
   * Fetch live risk data from CRISP
   * Parses the HTML table to extract risk percentages and CPTs per process path
   */
  function handleCrispRisk(data) {
    var url = 'https://crisp-na.corp.amazon.com/warehouse/live-risk';
    log('CRISP risk fetch');

    return gmFetch({
      method: 'GET',
      url: url,
      timeout: 25000
    }).then(function(response) {
      return response.text().then(function(text) {
        log('CRISP response: HTTP ' + response.status + ', length=' + text.length);
        if (!response.ok || (text.length < 500 && text.indexOf('<!DOCTYPE') !== -1)) {
          throw new Error('AUTH_ERROR');
        }
        return parseCrispHtml(text, data.siteId);
      });
    }).catch(function(error) {
      if (error.message === 'AUTH_ERROR') {
        return silentMidwayPing().then(function() {
          return gmFetch({ method: 'GET', url: url, timeout: 25000 });
        }).then(function(response) {
          return response.text().then(function(text) {
            if (!response.ok) throw new Error('CRISP auth failed');
            return parseCrispHtml(text, data.siteId);
          });
        });
      }
      throw error;
    });
  }

  /**
   * Parse CRISP HTML to extract risk data for a specific site
   */
  function parseCrispHtml(html, siteFilter) {
    var result = { paths: [], site: siteFilter || 'ALL' };

    // Find all table rows with data-warehouse attribute
    var rowRegex = /<tr[^>]*data-warehouse="([^"]*)"[^>]*>([\s\S]*?)<\/tr>/gi;
    var currentSite = '';
    var match;

    while ((match = rowRegex.exec(html)) !== null) {
      var warehouse = match[1];
      var rowContent = match[2];

      // If this row has a warehouse, update current site
      if (warehouse) currentSite = warehouse;

      // Filter to requested site (or all if no filter)
      if (siteFilter && currentSite !== siteFilter) continue;

      // Extract cells
      var cells = [];
      var cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
      var cellMatch;
      while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
        // Strip HTML tags to get text content
        var cellText = cellMatch[1].replace(/<[^>]*>/g, '').trim();
        cells.push(cellText);
      }

      if (cells.length < 4) continue;

      // Extract risk percentage from the row
      var riskMatch = rowContent.match(/([\d.]+)%/);
      var riskPct = riskMatch ? parseFloat(riskMatch[1]) : 0;

      // Extract process path - look for PC_ or PP patterns
      var processPath = '';
      var cptTime = '';
      var slaRange = '';
      var hasTrb = rowContent.indexOf('trb') !== -1 || rowContent.indexOf('TRB') !== -1;

      cells.forEach(function(cell) {
        if (cell.match(/^(PC_|PP|Singles|AFE|Mix|SmartPac)/i)) processPath = cell;
        if (cell.match(/\d{4}-\d{2}-\d{2}/)) cptTime = cell;
        if (cell.match(/\d+\.\d+%-\d+\.\d+%/)) slaRange = cell;
      });

      if (riskPct > 0 && processPath) {
        result.paths.push({
          site: currentSite,
          processPath: processPath,
          riskPct: riskPct,
          cpt: cptTime,
          slaRange: slaRange,
          hasTrb: hasTrb
        });
      }
    }

    // Sort by risk percentage (highest first)
    result.paths.sort(function(a, b) { return b.riskPct - a.riskPct; });

    log('CRISP parsed: ' + result.paths.length + ' risk paths for ' + (siteFilter || 'ALL'));
    return result;
  }

  // ─── Message Router ───

  var HANDLERS = {
    'SD_BRIDGE_CHECK': null,
    'SD_GET_ACTIVE_PLAN': handleGetActivePlan,
    'SD_GET_KPI_METRICS': handleGetKpiMetrics,
    'SD_PICK_DEVIATION': handlePickDeviation,
    'SD_PICK_TREND': handlePickTrend,
    'SD_RODEO_SCANNED': handleRodeoScanned,
    'SD_FETCH_SLA': handleFetchSla,
    'SD_CRISP_RISK': handleCrispRisk,
    'SD_MONITOR_FETCH': handleMonitorFetch
  };

  function onMessage(event) {
    var data = event.data;
    if (!data || !data.type || typeof data.type !== 'string') return;
    if (data.type.indexOf('SD_') !== 0) return;
    if (data.type.indexOf('_RESPONSE') !== -1) return;

    log('Received: ' + data.type + ' (id=' + (data.id || 'none') + ')');

    // Bridge check
    if (data.type === 'SD_BRIDGE_CHECK') {
      postToPage({ type: 'SD_BRIDGE_ACTIVE', version: BRIDGE_VERSION });
      return;
    }

    // Route to handler
    var handler = HANDLERS[data.type];
    if (!handler) {
      log('No handler for: ' + data.type);
      return;
    }

    var responseType = data.type + '_RESPONSE';

    handler(data).then(function(result) {
      log('Success: ' + data.type);
      postToPage({ type: responseType, id: data.id, success: true, data: result });
    }).catch(function(error) {
      var errMsg = (error && error.message) ? error.message : String(error);
      log('Error: ' + data.type + ' -> ' + errMsg);
      postToPage({ type: responseType, id: data.id, success: false, error: errMsg });
    });
  }

  // Listen for messages from the page via window.postMessage
  // (page sends via window.postMessage, which the userscript can see)
  window.addEventListener('message', onMessage);

  log('Listening for page messages');

  // ─── Announce Bridge ───
  function announce() {
    log('Announcing bridge to page');
    postToPage({ type: 'SD_BRIDGE_ACTIVE', version: BRIDGE_VERSION });
  }

  announce();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', announce);
  }
  setTimeout(announce, 1000);
  setTimeout(announce, 3000);

})();
