/**
 * Bridge communication layer
 * Matches the exact FloorHealth pattern that works on drive-render:
 * - Page -> Bridge: window.postMessage
 * - Bridge -> Page: document CustomEvent ('SD_BRIDGE_MSG')
 */
(function() {
  'use strict';

  var pendingRequests = {};
  var requestId = 0;

  window.StaffBridge = {
    ready: false,
    version: null,

    call: function(type, data, timeout) {
      if (!timeout) timeout = 30000;
      return new Promise(function(resolve, reject) {
        var id = 'req_' + (++requestId);

        var timer = setTimeout(function() {
          console.warn('[SD App] Timeout: ' + type + ' id=' + id);
          delete pendingRequests[id];
          reject(new Error('Bridge timeout for ' + type));
        }, timeout);

        pendingRequests[id] = { resolve: resolve, reject: reject, timer: timer };

        // Send to bridge via postMessage (bridge listens on window message event)
        window.postMessage(Object.assign({}, data || {}, { type: type, id: id }), '*');
      });
    },

    isReady: function() {
      return window.StaffBridge.ready;
    }
  };

  // Listen for bridge responses via CustomEvent on document
  // (bridge sends via document.dispatchEvent(new CustomEvent('SD_BRIDGE_MSG', ...)))
  document.addEventListener('SD_BRIDGE_MSG', function(event) {
    var d;
    try {
      d = JSON.parse(event.detail);
    } catch (e) {
      return;
    }
    if (!d || !d.type) return;
    handleMessage(d);
  });

  // Also listen on window.postMessage (Chrome fallback - Tampermonkey sandbox)
  window.addEventListener('message', function(event) {
    var d = event.data;
    if (!d || !d.type || typeof d.type !== 'string') return;
    if (d.type.indexOf('SD_') !== 0) return;
    // Avoid processing our own outgoing messages (they don't have 'success' or 'version')
    if (d.type === 'SD_BRIDGE_CHECK') return;
    if (d.type === 'SD_GET_ACTIVE_PLAN' || d.type === 'SD_GET_KPI_METRICS' ||
        d.type === 'SD_RODEO_SCANNED' || d.type === 'SD_PICK_DEVIATION' ||
        d.type === 'SD_PICK_TREND' || d.type === 'SD_CRISP_RISK' ||
        d.type === 'SD_MONITOR_FETCH') return; // These are outgoing, not responses
    handleMessage(d);
  });

  function handleMessage(d) {
    // Bridge active announcement
    if (d.type === 'SD_BRIDGE_ACTIVE') {
      window.StaffBridge.ready = true;
      window.StaffBridge.version = d.version || '?';
      var statusEl = document.getElementById('bridgeStatus');
      if (statusEl) {
        statusEl.textContent = 'Bridge: v' + (d.version || '?');
        statusEl.className = 'bridge-status connected';
      }
      console.log('[SD App] Bridge detected: v' + (d.version || '?'));
      return;
    }

    // Match responses to pending requests
    if (d.id && pendingRequests[d.id]) {
      var req = pendingRequests[d.id];
      clearTimeout(req.timer);
      delete pendingRequests[d.id];
      if (d.success) {
        req.resolve(d.data);
      } else {
        req.reject(new Error(d.error || 'Unknown bridge error'));
      }
    }
  }

  // Probe for bridge
  function checkBridge() {
    window.postMessage({ type: 'SD_BRIDGE_CHECK' }, '*');
    setTimeout(function() {
      if (!window.StaffBridge.ready) {
        var statusEl = document.getElementById('bridgeStatus');
        if (statusEl) {
          statusEl.textContent = 'Bridge: Not Found';
          statusEl.className = 'bridge-status disconnected';
        }
      }
    }, 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkBridge);
  } else {
    checkBridge();
  }
  setTimeout(checkBridge, 1500);
  setTimeout(checkBridge, 4000);
})();
