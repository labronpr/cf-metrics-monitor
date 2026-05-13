// ═══ FloorHealth: Settings (Days + Nights) ═══
(function(FH) {
  'use strict';
  var state = FH.state, els = FH.els, $id = FH.$id, toast = FH.toast;

  var DEFAULT_SETTINGS = {
    shiftColLabel: 'Shift',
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

  FH.getActiveShift = function() { return $id('perShift').value || 'days'; };
  FH.getShiftSettings = function(sh) { var a = state.periodSettings || DEFAULT_SETTINGS; return a[sh] || a.days || DEFAULT_SETTINGS.days; };
  FH.getActiveShiftSettings = function() { return FH.getShiftSettings(FH.getActiveShift()); };

  FH.loadSettings = function() {
    try {
      var s2 = localStorage.getItem('fh_period_settings_v2');
      if (s2) return JSON.parse(s2);
      var v1 = localStorage.getItem('fh_period_settings');
      if (v1) { var o = JSON.parse(v1); if (o.sos && !o.days) return { days: o, nights: JSON.parse(JSON.stringify(DEFAULT_SETTINGS.nights)) }; if (o.days) return o; }
    } catch (e) {}
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  };

  function persistSettings() { localStorage.setItem('fh_period_settings_v2', JSON.stringify(state.periodSettings)); }

  // ─── Settings Modal ───
  var modalShift = 'days';
  var TI = 'background:var(--bg);border:1px solid var(--border);color:var(--text);padding:4px 6px;border-radius:var(--radius);font-size:12px;width:100px;';

  FH.openSettingsModal = function() {
    $id('settingsModal').style.display = 'flex';
    modalShift = FH.getActiveShift();
    renderTabs(); renderBody();
  };

  FH.closeSettingsModal = function() { $id('settingsModal').style.display = 'none'; };

  function renderTabs() {
    var bar = $id('modalShiftTabs'); bar.innerHTML = '';
    ['days','nights'].forEach(function(s) {
      var b = document.createElement('button');
      b.className = 'tab-btn' + (modalShift === s ? ' active' : '');
      b.textContent = s === 'days' ? '\u2600 Days' : '\uD83C\uDF19 Nights';
      b.addEventListener('click', function() { saveToState(); modalShift = s; renderTabs(); renderBody(); });
      bar.appendChild(b);
    });
  }

  function renderBody() {
    var s = FH.getShiftSettings(modalShift), c = $id('modalBody'), h = '';
    // Shift column label
    h += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">';
    h += '<label style="font-size:11px;font-weight:600;color:var(--text-dim);">SHIFT COLUMN LABEL</label>';
    h += '<input type="text" id="modalShiftLabel" value="' + (state.periodSettings.shiftColLabel || 'Shift') + '" maxlength="10" style="width:80px;background:var(--bg);border:1px solid var(--border);color:var(--text);padding:4px 8px;border-radius:var(--radius);font-size:12px;font-weight:700;">';
    h += '<span style="font-size:10px;color:var(--text-dim);">Used as the full-shift column header for time-based sections</span>';
    h += '</div>';
    h += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">';
    h += sosEosCard('SOS', s.sos, 'sos') + sosEosCard('EOS', s.eos, 'eos');
    h += '</div>';
    h += '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">';
    h += '<span style="font-size:13px;font-weight:700;">Periods (' + (modalShift === 'days' ? 'Days' : 'Nights') + ')</span>';
    h += '<button class="btn btn-sm btn-primary" id="modalAddPeriod">+ Add Period</button></div>';
    h += '<div style="display:grid;grid-template-columns:55px 1fr 1fr 1fr 1fr 28px;gap:6px;padding:0 12px 4px;font-size:10px;font-weight:600;">';
    h += '<span style="color:var(--text-dim)">Name</span><span style="color:var(--accent)">Out Start</span><span style="color:var(--accent)">Out End</span>';
    h += '<span style="color:var(--orange)">In Start</span><span style="color:var(--orange)">In End</span><span></span></div>';
    h += '<div id="modalPeriodRows" style="display:flex;flex-direction:column;gap:6px;">';
    (s.periods || []).forEach(function(p) { h += rowHTML(p); });
    h += '</div>';
    c.innerHTML = h;
    $id('modalAddPeriod').addEventListener('click', function() {
      var ct = $id('modalPeriodRows'), n = ct.querySelectorAll('.mpr').length;
      ct.insertAdjacentHTML('beforeend', rowHTML({ name: 'P' + (n + 1), outStart: '07:30', outEnd: '11:00', inStart: '07:00', inEnd: '10:30' }));
      wireRm();
    });
    wireRm();
  }

  function sosEosCard(label, cfg, pfx) {
    var h = '<div class="card"><div class="card-header" style="padding:8px 12px;font-size:12px;">' + label + '</div>';
    h += '<div class="card-body" style="padding:10px 12px;"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">';
    h += timeCol('OUTBOUND', 'var(--accent)', pfx, 'out', cfg);
    h += timeCol('INBOUND', 'var(--orange)', pfx, 'in', cfg);
    h += '</div></div></div>';
    return h;
  }

  function timeCol(title, color, pfx, dir, cfg) {
    var h = '<div><div style="font-size:10px;font-weight:700;color:' + color + ';margin-bottom:4px;">' + title + '</div>';
    h += '<div style="display:flex;gap:4px;align-items:center;font-size:11px;margin-bottom:3px;">';
    h += '<span style="color:var(--text-dim);font-weight:600;width:32px;">Start</span>';
    h += '<input type="time" class="modal-' + pfx + '-' + dir + 'Start" value="' + cfg[dir + 'Start'] + '" style="' + TI + '"></div>';
    h += '<div style="display:flex;gap:4px;align-items:center;font-size:11px;">';
    h += '<span style="color:var(--text-dim);font-weight:600;width:32px;">End</span>';
    h += '<input type="time" class="modal-' + pfx + '-' + dir + 'End" value="' + cfg[dir + 'End'] + '" style="' + TI + '"></div></div>';
    return h;
  }

  function rowHTML(p) {
    return '<div class="mpr" style="display:grid;grid-template-columns:55px 1fr 1fr 1fr 1fr 28px;gap:6px;align-items:center;padding:6px 12px;background:var(--surface2);border-radius:var(--radius);">' +
      '<input class="mpr-name" type="text" value="' + (p.name || '') + '" maxlength="6" style="width:50px;background:var(--bg);border:1px solid var(--border);color:var(--accent);padding:4px 6px;border-radius:var(--radius);font-size:13px;font-weight:700;text-align:center;">' +
      '<input class="mpr-outStart" type="time" value="' + (p.outStart || '07:30') + '" style="' + TI + '">' +
      '<input class="mpr-outEnd" type="time" value="' + (p.outEnd || '11:00') + '" style="' + TI + '">' +
      '<input class="mpr-inStart" type="time" value="' + (p.inStart || '07:00') + '" style="' + TI + '">' +
      '<input class="mpr-inEnd" type="time" value="' + (p.inEnd || '10:30') + '" style="' + TI + '">' +
      '<button class="mpr-rm" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:15px;padding:0;">&#10005;</button></div>';
  }

  function wireRm() { $id('modalPeriodRows').querySelectorAll('.mpr-rm').forEach(function(b) { b.onclick = function() { b.closest('.mpr').remove(); }; }); }

  function saveToState() {
    var body = $id('modalBody'); if (!body || !body.querySelector) return;
    // Save shift column label
    var labelEl = $id('modalShiftLabel');
    if (labelEl) state.periodSettings.shiftColLabel = labelEl.value.trim() || 'Shift';
    function v(cls) { return (body.querySelector('.' + cls) || {}).value || '07:00'; }
    var cfg = {
      sos: { outStart: v('modal-sos-outStart'), outEnd: v('modal-sos-outEnd'), inStart: v('modal-sos-inStart'), inEnd: v('modal-sos-inEnd') },
      eos: { outStart: v('modal-eos-outStart'), outEnd: v('modal-eos-outEnd'), inStart: v('modal-eos-inStart'), inEnd: v('modal-eos-inEnd') },
      periods: []
    };
    var rows = $id('modalPeriodRows');
    if (rows) rows.querySelectorAll('.mpr').forEach(function(r) {
      var nm = (r.querySelector('.mpr-name') || {}).value || '';
      if (!nm.trim()) return;
      cfg.periods.push({ name: nm.trim(), outStart: (r.querySelector('.mpr-outStart') || {}).value || '07:00', outEnd: (r.querySelector('.mpr-outEnd') || {}).value || '11:00', inStart: (r.querySelector('.mpr-inStart') || {}).value || '07:00', inEnd: (r.querySelector('.mpr-inEnd') || {}).value || '10:30' });
    });
    state.periodSettings[modalShift] = cfg;
  }

  FH.saveAllSettings = function() { saveToState(); persistSettings(); FH.rebuildPeriodSelector(); FH.closeSettingsModal(); toast('Settings saved for Days & Nights', 'success'); };

  FH.rebuildPeriodSelector = function() {
    var s = FH.getActiveShiftSettings(), sel = els.periodSelector; sel.innerHTML = '';
    var all = ['SOS'].concat((s.periods || []).map(function(p) { return p.name; })).concat(['EOS']);
    all.forEach(function(pn) {
      var b = document.createElement('div');
      b.className = 'period-opt' + (state.currentPeriod === pn ? ' active' : '') + (state.snapshots[pn] ? ' saved' : '');
      b.setAttribute('data-period', pn); b.textContent = pn;
      b.addEventListener('click', function() { FH.selectPeriod(pn); });
      sel.appendChild(b);
    });
    FH.PERIOD_COLS.length = 0; all.forEach(function(p) { FH.PERIOD_COLS.push(p); });
  };

  FH.getTimeRangeForPeriod = function(periodName) {
    var s = FH.getActiveShiftSettings(), date = $id('perDate').value;
    if (!date) { var n = new Date(); date = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); }
    var cfg;
    if (periodName === 'SOS') cfg = s.sos;
    else if (periodName === 'EOS') cfg = s.eos;
    else { for (var i = 0; i < (s.periods || []).length; i++) { if (s.periods[i].name === periodName) { cfg = s.periods[i]; break; } } }
    if (!cfg) cfg = { outStart: '07:00', outEnd: '18:00', inStart: '07:00', inEnd: '18:00' };

    var tz = FH.getTimezone();
    // Use the outbound start as reference for rollover detection (night shifts cross midnight)
    var refStart = cfg.outStart;
    return {
      outbound: {
        start: FH.localToUTC(date, cfg.outStart, tz),
        end: FH.localToUTCWithRollover(date, cfg.outEnd, cfg.outStart, tz)
      },
      inbound: {
        start: FH.localToUTC(date, cfg.inStart, tz),
        end: FH.localToUTCWithRollover(date, cfg.inEnd, cfg.inStart, tz)
      },
      start: FH.localToUTC(date, [cfg.outStart, cfg.inStart].sort()[0], tz),
      end: FH.localToUTCWithRollover(date, [cfg.outEnd, cfg.inEnd].sort().pop(), [cfg.outStart, cfg.inStart].sort()[0], tz)
    };
  };

})(window.FH);
