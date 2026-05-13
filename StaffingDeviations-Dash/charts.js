/**
 * Charts Module - Canvas-based charting for Staffing Deviations Dashboard
 * Renders line charts (with threshold bands), bar charts, and gauge charts.
 * No external dependencies.
 */
(function() {
  'use strict';

  var COLORS = {
    bg: '#0a0e1a',
    grid: 'rgba(110,130,160,0.15)',
    gridText: '#6b7a99',
    pp: '#ff4444',        // PickingPicked (red)
    ppit: '#e07911',      // PickingPickedInTransit (orange)
    ppad: '#48d1cc',      // PickingPickedAtDestination (teal)
    maxBuffer: '#4e9af5', // Max buffer (blue)
    minBuffer: '#2a5a9e', // Min buffer (dark blue)
    throttle: '#888888',  // Throttle criteria (gray)
    planned: '#4e9af5',   // Planned HC (blue)
    actual: '#34d399',    // Actual HC (green)
    threshold: 'rgba(248,113,113,0.2)', // Threshold band
    thresholdLine: 'rgba(248,113,113,0.6)',
    green: '#34d399',
    yellow: '#fbbf24',
    red: '#f87171',
    white: '#e1e4ed'
  };

  window.SDCharts = {

    /**
     * Draw a time-series line chart with optional threshold bands
     * @param {string} canvasId - Canvas element ID
     * @param {object} config - { series: [{label, data:[{x,y}], color}], thresholds: [{value, color, label}], title, yLabel }
     */
    lineChart: function(canvasId, config) {
      var canvas = document.getElementById(canvasId);
      if (!canvas) return;

      var ctx = canvas.getContext('2d');
      var parent = canvas.parentElement;
      var w = parent.clientWidth;
      var h = parent.clientHeight || 200;

      canvas.width = w * 2;
      canvas.height = h * 2;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.scale(2, 2);

      var pad = { top: 24, right: 12, bottom: 28, left: 50 };
      var plotW = w - pad.left - pad.right;
      var plotH = h - pad.top - pad.bottom;

      // Find data bounds
      var allY = [];
      var allX = [];
      (config.series || []).forEach(function(s) {
        (s.data || []).forEach(function(p) {
          allY.push(p.y);
          allX.push(p.x);
        });
      });
      (config.thresholds || []).forEach(function(t) { allY.push(t.value); });

      if (allY.length === 0) { drawEmpty(ctx, w, h, 'No data'); return; }

      var yMin = Math.min.apply(null, allY);
      var yMax = Math.max.apply(null, allY);
      var yPad = (yMax - yMin) * 0.1 || 10;
      yMin = Math.max(0, yMin - yPad);
      yMax = yMax + yPad;

      var xMin = Math.min.apply(null, allX);
      var xMax = Math.max.apply(null, allX);
      if (xMax === xMin) xMax = xMin + 1;

      function xPos(x) { return pad.left + plotW * ((x - xMin) / (xMax - xMin)); }
      function yPos(y) { return pad.top + plotH * (1 - (y - yMin) / (yMax - yMin)); }

      // Background
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, w, h);

      // Title
      if (config.title) {
        ctx.fillStyle = COLORS.white;
        ctx.font = 'bold 10px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(config.title, pad.left, 14);
      }

      // Grid lines
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 0.5;
      var ySteps = 5;
      for (var i = 0; i <= ySteps; i++) {
        var yVal = yMin + (yMax - yMin) * (i / ySteps);
        var yy = yPos(yVal);
        ctx.beginPath();
        ctx.moveTo(pad.left, yy);
        ctx.lineTo(w - pad.right, yy);
        ctx.stroke();
        ctx.fillStyle = COLORS.gridText;
        ctx.font = '9px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(Math.round(yVal).toLocaleString(), pad.left - 4, yy + 3);
      }

      // Threshold bands
      (config.thresholds || []).forEach(function(t) {
        var ty = yPos(t.value);
        ctx.strokeStyle = t.color || COLORS.thresholdLine;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(pad.left, ty);
        ctx.lineTo(w - pad.right, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        // Label
        ctx.fillStyle = t.color || COLORS.thresholdLine;
        ctx.font = '8px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(t.label || '', w - pad.right - 60, ty - 3);
      });

      // Draw series
      (config.series || []).forEach(function(s) {
        if (!s.data || s.data.length < 2) return;
        ctx.strokeStyle = s.color || COLORS.white;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        s.data.forEach(function(p, idx) {
          var px = xPos(p.x);
          var py = yPos(p.y);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        // Area fill (subtle)
        if (s.fill) {
          ctx.globalAlpha = 0.08;
          ctx.fillStyle = s.color;
          ctx.lineTo(xPos(s.data[s.data.length-1].x), yPos(yMin));
          ctx.lineTo(xPos(s.data[0].x), yPos(yMin));
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      });

      // X-axis time labels
      ctx.fillStyle = COLORS.gridText;
      ctx.font = '8px monospace';
      ctx.textAlign = 'center';
      var xSteps = Math.min(6, allX.length);
      for (var j = 0; j < xSteps; j++) {
        var xVal = xMin + (xMax - xMin) * (j / (xSteps - 1));
        var d = new Date(xVal);
        var label = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
        ctx.fillText(label, xPos(xVal), h - 6);
      }

      // Legend
      var legendX = pad.left + 4;
      var legendY = pad.top + 12;
      ctx.font = '8px -apple-system, sans-serif';
      (config.series || []).forEach(function(s, idx) {
        ctx.fillStyle = s.color || COLORS.white;
        ctx.fillRect(legendX, legendY + idx * 12 - 6, 12, 3);
        ctx.fillStyle = COLORS.gridText;
        ctx.textAlign = 'left';
        var lastVal = s.data.length > 0 ? s.data[s.data.length-1].y : 0;
        ctx.fillText(s.label + ': ' + Math.round(lastVal).toLocaleString(), legendX + 16, legendY + idx * 12);
      });
    },

    /**
     * Draw a horizontal bar chart comparing planned vs actual
     * @param {string} canvasId
     * @param {object} config - { groups: [{name, planned, actual}], title }
     */
    barChart: function(canvasId, config) {
      var canvas = document.getElementById(canvasId);
      if (!canvas) return;

      var ctx = canvas.getContext('2d');
      var parent = canvas.parentElement;
      var w = parent.clientWidth;
      var groups = config.groups || [];
      var barH = 18;
      var gap = 4;
      var h = Math.max(120, groups.length * (barH * 2 + gap * 3) + 40);

      canvas.width = w * 2;
      canvas.height = h * 2;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.scale(2, 2);

      var pad = { top: 24, right: 12, bottom: 8, left: 90 };
      var plotW = w - pad.left - pad.right;

      // Background
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, w, h);

      // Title
      if (config.title) {
        ctx.fillStyle = COLORS.white;
        ctx.font = 'bold 10px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(config.title, pad.left, 14);
      }

      if (groups.length === 0) { drawEmpty(ctx, w, h, 'No data'); return; }

      var maxVal = 0;
      groups.forEach(function(g) { maxVal = Math.max(maxVal, g.planned, g.actual); });
      if (maxVal === 0) maxVal = 1;

      groups.forEach(function(g, idx) {
        var baseY = pad.top + idx * (barH * 2 + gap * 3);

        // Label
        ctx.fillStyle = COLORS.gridText;
        ctx.font = '9px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(g.name.substring(0, 12), pad.left - 4, baseY + barH - 2);

        // Planned bar
        var pw = (g.planned / maxVal) * plotW;
        ctx.fillStyle = COLORS.planned;
        ctx.globalAlpha = 0.6;
        ctx.fillRect(pad.left, baseY, pw, barH - 2);
        ctx.globalAlpha = 1;

        // Actual bar
        var aw = (g.actual / maxVal) * plotW;
        var actualColor = g.actual > g.planned * 1.1 ? COLORS.red : g.actual < g.planned * 0.9 ? COLORS.yellow : COLORS.green;
        ctx.fillStyle = actualColor;
        ctx.fillRect(pad.left, baseY + barH, aw, barH - 2);

        // Values
        ctx.fillStyle = COLORS.white;
        ctx.font = '8px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(g.planned + ' plan', pad.left + pw + 4, baseY + barH - 4);
        ctx.fillText(g.actual + ' actual', pad.left + aw + 4, baseY + barH * 2 - 4);
      });

      // Legend
      ctx.font = '8px -apple-system, sans-serif';
      ctx.fillStyle = COLORS.planned;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(w - 120, 6, 10, 6);
      ctx.globalAlpha = 1;
      ctx.fillStyle = COLORS.gridText;
      ctx.textAlign = 'left';
      ctx.fillText('Planned', w - 106, 12);
      ctx.fillStyle = COLORS.green;
      ctx.fillRect(w - 60, 6, 10, 6);
      ctx.fillStyle = COLORS.gridText;
      ctx.fillText('Actual', w - 46, 12);
    },

    /**
     * Draw a deviation gauge (semicircle)
     * @param {string} canvasId
     * @param {object} config - { value, min, max, thresholds: [{value, color}], label }
     */
    gauge: function(canvasId, config) {
      var canvas = document.getElementById(canvasId);
      if (!canvas) return;

      var ctx = canvas.getContext('2d');
      var parent = canvas.parentElement;
      var size = Math.min(parent.clientWidth, parent.clientHeight || 100);
      var w = size;
      var h = size * 0.65;

      canvas.width = w * 2;
      canvas.height = h * 2;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.scale(2, 2);

      var cx = w / 2;
      var cy = h - 10;
      var r = Math.min(cx - 10, cy - 10);
      var startAngle = Math.PI;
      var endAngle = 2 * Math.PI;

      var min = config.min || -10;
      var max = config.max || 10;
      var val = Math.max(min, Math.min(max, config.value || 0));

      // Background arc
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAngle, endAngle);
      ctx.strokeStyle = 'rgba(110,130,160,0.2)';
      ctx.lineWidth = 12;
      ctx.stroke();

      // Colored arc segments - Under(yellow) | Standard(green) | Over(red)
      var segments = [
        { from: min, to: min + (max-min)*0.25, color: COLORS.yellow },
        { from: min + (max-min)*0.25, to: min + (max-min)*0.75, color: COLORS.green },
        { from: min + (max-min)*0.75, to: max, color: COLORS.red }
      ];
      segments.forEach(function(seg) {
        var a1 = startAngle + (endAngle - startAngle) * ((seg.from - min) / (max - min));
        var a2 = startAngle + (endAngle - startAngle) * ((seg.to - min) / (max - min));
        ctx.beginPath();
        ctx.arc(cx, cy, r, a1, a2);
        ctx.strokeStyle = seg.color;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });

      // Needle
      var needleAngle = startAngle + (endAngle - startAngle) * ((val - min) / (max - min));
      var needleColor = val > (min + (max-min)*0.75) ? COLORS.red : val < (min + (max-min)*0.25) ? COLORS.yellow : COLORS.green;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(needleAngle) * (r - 8), cy + Math.sin(needleAngle) * (r - 8));
      ctx.strokeStyle = needleColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Center dot
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.white;
      ctx.fill();

      // Value text
      var valColor = val > (min + (max-min)*0.75) ? COLORS.red : val < (min + (max-min)*0.25) ? COLORS.yellow : COLORS.green;
      ctx.fillStyle = valColor;
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText((val >= 0 ? '+' : '') + val, cx, cy - 16);

      // Label
      if (config.label) {
        ctx.fillStyle = COLORS.gridText;
        ctx.font = '9px -apple-system, sans-serif';
        ctx.fillText(config.label, cx, cy + 2);
      }
    },

    /**
     * Draw a stacked area chart for WIP components
     * @param {string} canvasId
     * @param {object} config - { series, thresholds, title }
     */
    areaChart: function(canvasId, config) {
      // Reuse lineChart with fill enabled
      var filledConfig = Object.assign({}, config);
      filledConfig.series = (config.series || []).map(function(s) {
        return Object.assign({}, s, { fill: true });
      });
      this.lineChart(canvasId, filledConfig);
    }
  };

  function drawEmpty(ctx, w, h, msg) {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = COLORS.gridText;
    ctx.font = '11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(msg, w/2, h/2);
  }

})();
