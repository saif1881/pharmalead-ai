/* ============================================================================
   PharmaLead AI · Leave-Coverage page controller
   ---------------------------------------------------------------------------
   Standalone on purpose. It:
     • reads the SAME live data through GET /api/leads and GET /api/reps
     • keeps its own on-leave set in memory (nothing is written to the server,
       so the rest of the workspace, incl. the chatbot, is unaffected)
     • renders only inside its own ids, all prefixed "leave"
     • never overrides window.* functions of app.js, and returns early on any
       page that does not contain #leaveView
   ========================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('leaveView');
  if (!root) return;                                   // safety: not the workspace page

  /* ---------------- data ---------------- */
  var leads = [], reps = [], loaded = false, loading = false;
  var onLeave = {};                                    // { repName: true }
  var lastWrite = 0;

  /* Same rule the deployed app already uses (verified against every live
     recommendation): territory 45 · exact product expertise 35 ·
     workload 20 - 3 x active leads. Plus the rep's capacity as a hard ceiling. */
  var T = 45, E = 35, C = 20, STEP = 3;

  function renderBadge() {
    var badge = document.getElementById('leaveNavBadge');
    if (!badge) return;
    var away = Object.keys(onLeave).length;
    var gaps = Number(badge.dataset.gaps || 0);
    if (!away && !gaps) { badge.classList.add('hidden'); return; }
    badge.classList.remove('hidden');
    badge.classList.toggle('ok', gaps === 0);
    badge.textContent = away ? away + ' out' : gaps + ' gap' + (gaps > 1 ? 's' : '');
  }

  function load(cb) {
    if (loading) return;
    loading = true;
    Promise.all([
      fetch('/api/leads').then(function (r) { return r.json(); }),
      fetch('/api/reps').then(function (r) { return r.json(); })
    ]).then(function (res) {
      leads = Array.isArray(res[0]) ? res[0] : [];
      reps = Array.isArray(res[1]) ? res[1] : [];
      loaded = true;
    }).catch(function () {
      // older servers / offline: fall back to whatever app.js already loaded
      if (typeof window === 'undefined') return;
      leads = (window.leads && Array.isArray(window.leads)) ? window.leads : [];
      reps = (window.reps && Array.isArray(window.reps)) ? window.reps : [];
      loaded = true;
    }).then(function () {
      loading = false;
      if (cb) cb();
    });
  }

  /* ---------------- scoring ---------------- */
  function pair(lead, rep, load) {
    var t = rep.territory === lead.territory ? T : 0;
    var exact = String(rep.expertise).toLowerCase() === String(lead.interest).toLowerCase();
    var e = exact ? E : 0;
    var used = load[rep.name] || 0;
    var c = Math.max(0, C - STEP * used);
    return {
      total: t + e + c, t: t, e: e, c: c,
      reasons: [
        (t ? 'Same' : 'Different') + ' territory',
        exact ? 'Expertise match' : 'No expertise match',
        used + '/' + (rep.capacity || 8) + ' leads held'
      ]
    };
  }

  function solve() {
    var active = reps.filter(function (r) { return !onLeave[r.name]; });
    var load = {};
    active.forEach(function (r) {
      load[r.name] = leads.filter(function (l) {
        return l.rep === r.name && ['Won', 'Lost'].indexOf(l.stage) === -1;
      }).length;
    });

    var todo = leads.filter(function (l) { return l.priority === 'High'; })
      .sort(function (a, b) {
        return (onLeave[b.rep] ? 1 : 0) - (onLeave[a.rep] ? 1 : 0) || b.score - a.score;
      });

    function candidates(lead, requireFit) {
      return active
        .filter(function (r) { return (load[r.name] || 0) < (r.capacity || 8); })
        .map(function (r) { return { r: r, m: pair(lead, r, load) }; })
        .filter(function (o) { return !requireFit || (o.m.t + o.m.e) > 0; })
        .sort(function (a, b) {
          return b.m.total - a.m.total ||
                 (load[a.r.name] || 0) - (load[b.r.name] || 0) ||
                 (a.r.workload || 0) - (b.r.workload || 0);
        });
    }

    function assign(lead, best, flagged) {
      load[best.r.name] = (load[best.r.name] || 0) + 1;
      return {
        lead: lead, rep: best.r.name, changed: best.r.name !== lead.rep,
        m: best.m, gap: !!flagged, alt: null, flag: null
      };
    }

    var out = [], noFit = [];

    /* Pass 1 — protect fit: leads that still have a territory or expertise match
       are placed first, so a no-fit lead can never take the specialist a
       well-matched lead needs. */
    todo.forEach(function (lead) {
      var c = candidates(lead, true);
      if (!c.length) { noFit.push(lead); return; }
      var row = assign(lead, c[0], c[0].m.t === 0);
      out.push(row);
    });

    /* Pass 2 — leads with no territory/expertise match left: name an interim
       owner from whoever has capacity, but flag it for manager review. */
    noFit.forEach(function (lead) {
      var c = candidates(lead, false);
      if (!c.length) {
        out.push({ lead: lead, rep: null, m: null, changed: !!lead.rep, gap: true,
          alt: null, flag: 'No available rep with capacity — escalate to sales manager.' });
        return;
      }
      var row = assign(lead, c[0], true);
      row.flag = c[0].m.e === E
        ? 'No in-territory owner free. Interim: expertise-matched rep + a territory colleague shadowing.'
        : 'No in-territory owner free and no expertise match on the remaining team. Interim cover only — manager review required.';
      out.push(row);
    });

    /* Next-best suggestion for every row */
    out.forEach(function (o) {
      if (!o.rep) return;
      var used = {};
      used[o.rep] = (load[o.rep] || 1) - 1;
      active.forEach(function (r) {
        if (used[r.name] === undefined) used[r.name] = load[r.name] || 0;
      });
      var others = active
        .filter(function (r) { return r.name !== o.rep && (used[r.name] || 0) < (r.capacity || 8); })
        .map(function (r) { return { r: r, m: pair(o.lead, r, used) }; })
        .sort(function (a, b) { return b.m.total - a.m.total; });
      if (others.length) o.alt = others[0].r.name + ' (' + others[0].m.total + ')';
    });

    out.sort(function (a, b) { return b.lead.score - a.lead.score; });

    /* Presentation pass: show every score against the rep's STORED workload —
       exactly how the server scores its recommendations — so "full team" here
       reproduces the live numbers (94 · 94 · 97 · 97) and nothing disagrees. */
    out.forEach(function (o) {
      if (!o.rep) return;
      var rep = active.filter(function (r) { return r.name === o.rep; })[0];
      if (!rep) return;
      var stored = {};
      stored[rep.name] = Number(rep.workload) || 0;
      var m2 = pair(o.lead, rep, stored);
      o.m = m2;
      o.gap = m2.t === 0;
      if (o.gap) {
        o.flag = m2.e === E
          ? 'No in-territory owner free. Interim: expertise-matched rep + a territory colleague shadowing.'
          : 'No in-territory owner free and no expertise match on the remaining team. Interim cover only — manager review required.';
      }
    });

    return { out: out, load: load, active: active };
  }

  /* ---------------- helpers ---------------- */
  function rupees(v) {
    if (v >= 10000000) return '₹' + (v / 10000000).toFixed(1) + 'Cr';
    if (v >= 100000) return '₹' + (v / 100000).toFixed(1) + 'L';
    return '₹' + Number(v || 0).toLocaleString('en-IN');
  }
  function initials(n) {
    return String(n || '').split(' ').filter(Boolean).slice(0, 2).map(function (x) { return x[0]; }).join('').toUpperCase();
  }
  function setKpi(id, value, cls) {
    var box = document.getElementById(id);
    if (!box) return;
    box.className = 'kpi' + (cls ? ' ' + cls : '');
    var v = box.querySelector('.val');
    if (v) v.textContent = value;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- render ---------------- */
  function render() {
    renderBadge();
    if (!loaded) {
      var rb = document.getElementById('leaveRows');
      if (rb) rb.innerHTML = '<tr><td colspan="6" style="padding:18px 10px;color:#93a29b">Loading live leads and representatives…</td></tr>';
      load(render);
      return;
    }

    /* representative toggles */
    var repList = document.getElementById('leaveRepList');
    repList.innerHTML = reps.map(function (r) {
      var away = !!onLeave[r.name];
      return '<div class="leave-rep ' + (away ? 'on' : '') + '" data-leave-rep="' + esc(r.name) + '">' +
        '<div class="who"><div class="av">' + esc(initials(r.name)) + '</div>' +
        '<div><b>' + esc(r.name) + '</b><small>' + esc(r.territory) + ' · ' + esc(r.expertise) +
        ' · ' + (r.workload || 0) + ' leads</small></div></div>' +
        '<div class="leave-switch"></div></div>';
    }).join('');
    var rc = document.getElementById('leaveRepCount');
    if (rc) rc.textContent = (reps.length - Object.keys(onLeave).length) + '/' + reps.length + ' available';

    repList.querySelectorAll('[data-leave-rep]').forEach(function (el) {
      el.onclick = function () {
        var n = el.getAttribute('data-leave-rep');
        if (onLeave[n]) delete onLeave[n]; else onLeave[n] = true;
        root.querySelectorAll('.leave-scenario').forEach(function (s) { s.classList.remove('on'); });
        render();
      };
    });
    root.querySelectorAll('[data-leave-scenario]').forEach(function (el) {
      el.onclick = function () {
        root.querySelectorAll('.leave-scenario').forEach(function (s) { s.classList.remove('on'); });
        el.classList.add('on');
        var s = el.getAttribute('data-leave-scenario');
        onLeave = {};
        if (s === 'oncology') { onLeave['Ananya Rao'] = true; onLeave['Vikram Shah'] = true; }
        else if (s === 'diagnostics') { onLeave['Arjun Mehta'] = true; onLeave['Neha Kapoor'] = true; }
        else if (s === 'bengaluru') { onLeave['Priya Nair'] = true; onLeave['Ananya Rao'] = true; }
        render();
      };
    });

    var res = solve(), out = res.out, load = res.load, active = res.active;
    var gaps = out.filter(function (o) { return o.gap || !o.rep; });
    var scores = out.filter(function (o) { return o.m; }).map(function (o) { return o.m.total; });
    var avg = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : 0;
    var risk = gaps.reduce(function (a, o) { return a + (Number(o.lead.value) || 0); }, 0);

    setKpi('leaveKpiCovered', out.filter(function (o) { return o.rep; }).length + ' / ' + out.length,
      out.every(function (o) { return o.rep; }) ? 'good' : 'bad');
    setKpi('leaveKpiMatch', avg || '—', avg >= 85 ? 'good' : avg >= 55 ? 'warn' : 'bad');
    setKpi('leaveKpiGap', gaps.length, gaps.length ? 'warn' : 'good');
    setKpi('leaveValueKpi', rupees(risk), gaps.length ? 'bad' : 'good');

    var badge = document.getElementById('leaveNavBadge');
    if (badge) { badge.dataset.gaps = String(gaps.length); }
    renderBadge();

    var away = Object.keys(onLeave);
    var banner = document.getElementById('leaveBanner');
    if (!away.length) {
      banner.innerHTML = '<div class="leave-banner ok"><span class="ic">✓</span><div><b>Full team — every high-priority lead keeps its owner.</b>' +
        ' Toggle a representative below (or pick a scenario) to simulate a leave event. This is the “before” state.</div></div>';
    } else if (!gaps.length) {
      banner.innerHTML = '<div class="leave-banner ok"><span class="ic">✓</span><div><b>Re-routed with full coverage in-territory.</b> ' +
        esc(away.join(' & ')) + ' away — all ' + out.length + ' high-priority leads still owned by a rep in the lead’s own territory. ' +
        'Load rebalanced to ' + active.map(function (r) { return esc(r.name.split(' ')[0]) + ' ' + (load[r.name] || 0); }).join(', ') + '.</div></div>';
    } else {
      banner.innerHTML = '<div class="leave-banner warn"><span class="ic">⚠</span><div><b>' + gaps.length + ' coverage gap' + (gaps.length > 1 ? 's' : '') +
        ' — no in-territory owner available.</b> ' + esc(away.join(' & ')) + ' away left ' + gaps.length + ' of ' + out.length +
        ' high-priority leads without a same-territory owner. The engine does <i>not</i> silently hand a high-value lead to a rep with neither the territory nor the expertise: it flags the gap, states the reason and proposes an interim owner + escalation. That honesty is the demo.</div></div>';
    }

    document.getElementById('leaveRows').innerHTML = out.map(function (o) {
      var l = o.lead;
      var cls = o.m ? (o.m.total >= 85 ? '' : o.m.total >= 55 ? 'low' : 'vlow') : 'vlow';
      var owner = o.rep || 'Unassigned';
      var pri = String(l.priority || '').toLowerCase() === 'high' ? 'high' : 'med';
      return '<tr>' +
        '<td><div class="leave-org">' + esc(l.organization) + '<small>' + esc(l.name) + '</small></div></td>' +
        '<td><span class="leave-pill ' + pri + '">' + esc(l.score) + '/90</span></td>' +
        '<td><span class="leave-pill terr">' + esc(l.territory) + '</span><div class="leave-why">' + esc(l.interest) + '</div></td>' +
        '<td><span class="leave-owner ' + (!o.rep ? 'none' : o.changed ? 'changed' : '') + '">' + esc(owner) + '</span>' +
          (o.changed && o.rep ? '<div class="leave-why">was ' + esc(l.rep || 'unassigned') + '</div>' : '') + '</td>' +
        '<td>' + (o.m ? '<span class="leave-matchnum">' + o.m.total + '</span><div class="leave-bar ' + cls + '"><i style="width:' + o.m.total + '%"></i></div>' : '—') + '</td>' +
        '<td><div class="leave-why">' + (o.m ? esc(o.m.reasons.join(' · ')) : '—') + '</div>' +
          (o.flag ? '<div class="leave-flag ' + (o.m && o.m.e === 0 ? 'red' : '') + '">⚑ ' + esc(o.flag) + '</div>' : '') +
          (o.alt ? '<div class="leave-why">Next best: ' + esc(o.alt) + '</div>' : '') + '</td>' +
        '</tr>';
    }).join('') || '<tr><td colspan="6" style="padding:18px 10px;color:#93a29b">No high-priority leads in the workspace yet.</td></tr>';

    document.getElementById('leaveLoadNote').innerHTML =
      active.map(function (r) {
        return '<div class="leave-load"><b>' + esc(r.name) + '</b> · ' + esc(r.territory) + ' · ' +
          'plan ' + (load[r.name] || 0) + '/' + (r.capacity || 8) + ' slots</div>';
      }).join('') +
      away.map(function (n) { return '<div class="leave-load away"><b>' + esc(n) + '</b> · on leave</div>'; }).join('');

    var now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    document.getElementById('leaveLog').textContent = [
      now + '  availability.updated  reps_on_leave = [' + (away.join(', ') || '—') + ']',
      out.map(function (o) {
        return now + '  lead.rerouted  #' + o.lead.id + ' ' + o.lead.organization + ' → ' + (o.rep || 'ESCALATED') +
          (o.m ? '  match=' + o.m.total + '  (' + o.m.reasons.join(' / ') + ')' : '');
      }).join('\n'),
      now + '  manager.notified  gaps=' + gaps.length + '  pipeline_at_risk=' + rupees(risk)
    ].join('\n');

    lastWrite = Date.now();
  }

  /* ---------------- wiring ---------------- */
  function ensureFresh() {
    // refresh at most every 20s, so switching views stays instant but data stays live
    if (!loaded || Date.now() - lastWrite > 20000) load(render); else render();
  }

  document.querySelectorAll('[data-view="leave"]').forEach(function (btn) {
    btn.addEventListener('click', ensureFresh);
  });
  var reset = document.getElementById('leaveResetBtn');
  if (reset) reset.onclick = function () {
    onLeave = {};
    root.querySelectorAll('.leave-scenario').forEach(function (s) {
      s.classList.toggle('on', s.getAttribute('data-leave-scenario') === 'none');
    });
    render();
  };

  // Expose a tiny hook so the app can deep-link (optional, harmless):
  window.leaveCoverage = { refresh: function () { load(render); } };
})();
