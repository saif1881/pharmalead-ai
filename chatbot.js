/* PharmaLead AI — Assistant chatbot (additive; does not modify the original app).
   Data-aware, rule-based assistant: reads the same /api/leads and /api/reps the app uses.
   No external services, no network calls beyond this origin — matching the demo's synthetic, human-in-control ethos. */
(function () {
  'use strict';

  /* ---------- element factory ---------- */
  var root = document.createElement('div');
  root.innerHTML =
    '<button class="pl-chat-fab" id="plChatFab" aria-label="Open PharmaLead assistant" aria-expanded="false" aria-controls="plChatPanel">' +
      '<span class="pl-fab-glyph">✳</span><span class="pl-fab-dot" aria-hidden="true"></span>' +
    '</button>' +
    '<div class="pl-chat-tooltip" id="plChatTooltip" role="status">Need a hand with the pipeline? <b>Ask me ↗</b></div>' +
    '<section class="pl-chat-panel" id="plChatPanel" role="dialog" aria-label="PharmaLead assistant" aria-hidden="true">' +
      '<div class="pl-chat-header">' +
        '<div class="pl-chat-avatar" aria-hidden="true">✳</div>' +
        '<div class="pl-chat-heading"><strong>PharmaLead Assistant</strong><small><i></i>Online · demo intelligence</small></div>' +
        '<button class="pl-chat-close" id="plChatClose" aria-label="Close assistant">×</button>' +
      '</div>' +
      '<div class="pl-chat-body" id="plChatBody" aria-live="polite"></div>' +
      '<div class="pl-chat-chips" id="plChatChips"></div>' +
      '<form class="pl-chat-inputbar" id="plChatForm" autocomplete="off">' +
        '<input id="plChatInput" type="text" placeholder="Ask about leads, pipeline, scoring…" aria-label="Ask the assistant" maxlength="280">' +
        '<button type="submit" class="pl-chat-send" aria-label="Send message">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 18L18 6M18 6H9M18 6v9" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '</button>' +
      '</form>' +
    '</section>';
  document.body.appendChild(root);

  var fab = document.getElementById('plChatFab');
  var panel = document.getElementById('plChatPanel');
  var tooltip = document.getElementById('plChatTooltip');
  var body = document.getElementById('plChatBody');
  var chipsWrap = document.getElementById('plChatChips');
  var form = document.getElementById('plChatForm');
  var input = document.getElementById('plChatInput');
  var closeBtn = document.getElementById('plChatClose');

  /* ---------- utilities ---------- */
  var ampMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  var escHtml = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ampMap[c]; }); };
  var fmt = function (s) { return escHtml(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'); };
  var fmtINR = function (n) {
    n = Number(n) || 0;
    if (n >= 1e7) return '₹' + (n / 1e7).toFixed(1) + 'Cr';
    if (n >= 1e5) return '₹' + (n / 1e5).toFixed(1) + 'L';
    return '₹' + n.toLocaleString('en-IN');
  };
  var STAGES = ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'];
  var ACTIVE = ['New', 'Contacted', 'Qualified', 'Proposal'];

  function addMessage(role, html) {
    var el = document.createElement('div');
    el.className = 'pl-msg pl-msg-' + role;
    el.innerHTML = role === 'bot'
      ? '<div class="pl-msg-dot" aria-hidden="true">✳</div><div class="pl-bubble">' + html + '</div>'
      : '<div class="pl-bubble">' + html + '</div><div class="pl-msg-dot" aria-hidden="true">PM</div>';
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
    return el;
  }

  function fetchData() {
    return Promise.all([fetch('/api/leads'), fetch('/api/reps')]).then(function (res) {
      if (!res[0].ok || !res[1].ok) throw new Error('api');
      return Promise.all([res[0].json(), res[1].json()]);
    }).then(function (d) { return { leads: d[0], reps: d[1] }; })
      .catch(function () { return null; });
  }

  var attentionReason = function (l) {
    if (!l.consent) return 'Consent needed';
    if (l.stalled) return 'Follow-up overdue';
    if (!l.rep) return 'Assignment needed';
    return 'High-priority opportunity';
  };
  var attentionScore = function (l) {
    return (!l.consent ? 100 : 0) + (l.stalled ? 50 : 0) + (!l.rep ? 30 : 0) + (l.priority === 'High' ? 10 : 0) + (l.score || 0) / 100;
  };

  /* ---------- navigation helpers ---------- */
  function goView(view) {
    var workspace = document.getElementById('workspaceApp');
    var inWorkspace = workspace && !workspace.classList.contains('hidden');
    if (inWorkspace && typeof window.go === 'function') window.go(view);
    else if (typeof window.launchWorkspace === 'function') window.launchWorkspace(view);
    else if (workspace) {
      var landing = document.getElementById('landing');
      if (landing) landing.classList.add('hidden');
      workspace.classList.remove('hidden');
    }
  }
  function openAddLead() {
    goView('dashboard');
    window.setTimeout(function () {
      var btn = document.getElementById('newLeadBtn');
      if (btn) btn.click();
    }, 450);
  }
  var VIEW_ALIASES = [
    { test: /\b(overview|dashboard|home|command center)\b/, view: 'dashboard', label: 'Overview' },
    { test: /\bleads?\b/, view: 'leads', label: 'Leads' },
    { test: /\b(opportunit(y|ies)|pipeline|board|deals?)\b/, view: 'pipeline', label: 'Opportunities' },
    { test: /\b(rep(resentative)?s?|team|sales team)\b/, view: 'team', label: 'Representatives' },
    { test: /\bcopilot\b/, view: 'copilot', label: 'Copilot' },
    { test: /\b(insights?|analytics|metrics)\b/, view: 'insights', label: 'Insights' },
    { test: /\b(privacy|compliance|gdpr|consent policy)\b/, view: 'compliance', label: 'Privacy & compliance' }
  ];

  /* ---------- answer builders (live data) ---------- */
  function pipelineSnapshot(d) {
    var active = d.leads.filter(function (l) { return ACTIVE.indexOf(l.stage) !== -1; });
    var high = d.leads.filter(function (l) { return l.priority === 'High'; });
    var unassigned = active.filter(function (l) { return !l.rep; });
    var value = active.reduce(function (sum, l) { return sum + (Number(l.value) || 0); }, 0);
    var stageCounts = STAGES.map(function (s) { return s + ' ' + d.leads.filter(function (l) { return l.stage === s; }).length; }).join(' · ');
    return '**Pipeline snapshot**\n' +
      '• **' + d.leads.length + '** total leads · **' + high.length + '** high priority\n' +
      '• **' + unassigned.length + '** pending assignment\n' +
      '• Active pipeline: **' + fmtINR(value) + '**\n' +
      '• Stages — ' + stageCounts;
  }

  function highPriority(d) {
    var list = d.leads.filter(function (l) { return l.priority === 'High'; })
      .sort(function (a, b) { return b.score - a.score; });
    if (!list.length) return 'No high-priority leads right now. Adding or re-scoring a lead may change that.';
    return '**High-priority leads (' + list.length + ')**\n' + list.map(function (l) {
      return '• **' + (l.name) + '** — ' + (l.organization) + ' · ' + l.score + '/90 · ' + (l.stage) + ' · ' + (l.rep || 'Unassigned');
    }).join('\n');
  }

  function needsAttention(d) {
    var list = d.leads.filter(function (l) { return ACTIVE.indexOf(l.stage) !== -1 && (!l.consent || l.stalled || !l.rep || l.priority === 'High'); })
      .sort(function (a, b) { return attentionScore(b) - attentionScore(a); }).slice(0, 5);
    if (!list.length) return 'You’re all caught up — nothing needs attention right now. ✳';
    return '**Needs attention**\n' + list.map(function (l) {
      return '• **' + attentionReason(l) + '** · ' + (l.organization) + ' — ' + (l.next_action || 'Review this opportunity.');
    }).join('\n') + '\nTip: open **Overview** to review these one by one.';
  }

  function consentGaps(d) {
    var missing = d.leads.filter(function (l) { return !l.consent; });
    if (!missing.length) return 'All leads have **consent recorded** for promotional contact. ✳';
    return '**Consent not recorded (' + missing.length + ')**\n' + missing.map(function (l) {
      return '• **' + (l.name) + '** — ' + (l.organization) + ' (' + (l.territory) + '). Confirm consent before any promotional outreach; the copilot holds the email draft until then.';
    }).join('\n');
  }

  function assignments(d) {
    var unassigned = d.leads.filter(function (l) { return !l.rep && ACTIVE.indexOf(l.stage) !== -1; });
    var out = '**Representatives**\n' + d.reps.map(function (r) {
      var wl = d.leads.filter(function (l) { return l.rep === r.name && ACTIVE.indexOf(l.stage) !== -1; }).length;
      return '• **' + (r.name) + '** — ' + (r.territory) + ' · ' + (r.expertise) + ' · ' + wl + ' active lead' + (wl === 1 ? '' : 's');
    }).join('\n');
    if (unassigned.length) {
      out += '\n\n**Unassigned (' + unassigned.length + '):** ' + unassigned.map(function (l) { return (l.organization); }).join(', ') + '. Open a lead and choose **Assign recommended representative** — routing weighs territory (45), expertise (35) and workload (up to 20).';
    }
    return out;
  }

  function insightsSummary(d) {
    var total = d.leads.length;
    var qualified = d.leads.filter(function (l) { return ['Qualified', 'Proposal', 'Won'].indexOf(l.stage) !== -1; }).length;
    var won = d.leads.filter(function (l) { return l.stage === 'Won'; }).length;
    var sources = {};
    d.leads.forEach(function (l) { sources[l.source || 'Unknown'] = (sources[l.source || 'Unknown'] || 0) + 1; });
    var sourceLine = Object.keys(sources).sort(function (a, b) { return sources[b] - sources[a]; })
      .map(function (k) { return (k) + ' ' + sources[k]; }).join(' · ');
    return '**Insights**\n' +
      '• Qualified or further: **' + (total ? Math.round(qualified / total * 100) + '%' : '—') + '** (' + qualified + ' of ' + total + ')\n' +
      '• Overall win rate: **' + (total ? Math.round(won / total * 100) + '%' : '—') + '** (' + won + ' won ÷ ' + total + ' total)\n' +
      '• Leads by source — ' + sourceLine + '\n' +
      'These are rule-based, user-entered estimates — not validated probabilities.';
  }

  function pipelineValue(d) {
    var active = d.leads.filter(function (l) { return ACTIVE.indexOf(l.stage) !== -1; });
    var value = active.reduce(function (s, l) { return s + (Number(l.value) || 0); }, 0);
    var top = active.slice().sort(function (a, b) { return b.value - a.value; }).slice(0, 3);
    return '**Active pipeline value: ' + fmtINR(value) + '** across ' + active.length + ' open opportunities.\n' +
      'Largest deals:\n' + top.map(function (l) { return '• **' + (l.organization) + '** — ' + fmtINR(l.value) + ' (' + (l.stage) + ')'; }).join('\n');
  }

  function territoryBreakdown(d, match) {
    if (match) {
      var t = match.toLowerCase();
      var hits = d.leads.filter(function (l) { return String(l.territory || '').toLowerCase().indexOf(t) !== -1; });
      if (hits.length) {
        var value = hits.reduce(function (s, l) { return s + (Number(l.value) || 0); }, 0);
        return '**' + (match) + ' — ' + hits.length + ' lead' + (hits.length > 1 ? 's' : '') + '**\n' +
          hits.map(function (l) { return '• **' + (l.name) + '** — ' + (l.organization) + ' · ' + (l.interest) + ' · ' + l.score + '/90 · ' + (l.stage); }).join('\n') +
          '\nCombined value: **' + fmtINR(value) + '**';
      }
    }
    var counts = {};
    d.leads.forEach(function (l) { counts[l.territory || 'Unknown'] = (counts[l.territory || 'Unknown'] || 0) + 1; });
    return '**Leads by territory**\n' + Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })
      .map(function (k) { return '• ' + (k) + ' — ' + counts[k]; }).join('\n');
  }

  function leadDossier(d, query) {
    var q = query.toLowerCase();
    var best = null, bestHits = 0;
    d.leads.forEach(function (l) {
      var tokens = String(l.name + ' ' + l.organization).toLowerCase().split(/[^a-z0-9]+/).filter(function (t) { return t.length > 2; });
      var hits = tokens.filter(function (t) { return q.indexOf(t) !== -1; }).length;
      if (hits > bestHits) { bestHits = hits; best = l; }
    });
    if (!best || bestHits === 0) return null;
    var l = best;
    return '**' + (l.name) + '** — ' + (l.organization) + '\n' +
      '• Interest: ' + (l.interest) + ' · Source: ' + (l.source) + ' · Intent: ' + (l.intent) + '\n' +
      '• Score: **' + l.score + '/90 (' + (l.priority) + ')** · Stage: ' + (l.stage) + '\n' +
      '• Assigned: ' + (l.rep || 'Unassigned') + ' · Consent: ' + (l.consent ? 'recorded' : '**not recorded**') + '\n' +
      '• Estimated value: ' + fmtINR(l.value) + '\n' +
      '• **Next best action:** ' + (l.next_action || 'Review this opportunity.');
  }

  /* ---------- static knowledge (the demo's own transparent rules) ---------- */
  var FAQ = {
    scoring: '**How scoring works**\nLeads are scored out of **90** with transparent, rule-based factors:\n• Organization fit — up to 20\n• Purchase intent — up to 25\n• Engagement — up to 20\n• Opportunity value — up to 15\n• Territory coverage — up to 10\nPriority bands: **70+ High**, **45–69 Medium**, **below 45 Low**. Every score ships with its factor breakdown — open a lead to see “Why this score?”',
    matching: '**How assignment matching works**\nRule-based routing: **territory 45 pts**, **product expertise 35 pts**, **current workload up to 20 pts** (lighter load scores higher). Availability, capacity and prior relationships are not verified in this demo.',
    copilot: '**The GenAI Copilot (template-based demo)**\nPick a lead in the **Copilot** view and it drafts a **next best action** and an **editable follow-up email** from that lead’s context. Drafts are never sent — you review, edit and copy them yourself. With consent missing, the promotional draft is held on purpose.',
    csv: '**CSV import / export**\nIn **Leads**, use **Export CSV** to download, or **Import CSV** to upload. Columns: **name, organization, type, territory, interest, source, intent, engagement, value, consent, notes**. Duplicates are skipped and imported leads are scored automatically.',
    privacy: '**Responsible by design**\nThis is a **prototype with synthetic data only** — no real patient or customer data. Consent indicators are visible everywhere; scores and actions are transparent rules; activity is logged locally (a limited demo log, not a compliance audit trail). Auth, RBAC, encryption and retention controls are **not** implemented, so it is not production-ready.',
    about: '**PharmaLead AI** is a hackathon demo of a connected workspace for life-sciences lead intelligence: capture leads from any channel, qualify them with explainable rules, match them to the right representative, and act with a template-based copilot — humans always stay in control.',
    share: '**Sharing this demo**\nUse the **Share** button in the top bar — on a published address it copies or shares the link (localhost can’t be shared). Anyone with the link can view and change the synthetic data, so keep it fictional.',
    data: '**Is this real data?**\nNo — everything here is **synthetic demo data** (leads, scores, reps). It resets when the server restarts. Don’t enter real patient or customer information.'
  };

  function menu() {
    return '**Here’s what I can help with**\n' +
      '• Pipeline snapshot, high-priority leads, needs attention\n' +
      '• Consent gaps, assignments & rep workload\n' +
      '• Ask about a lead by name, e.g. “tell me about Aditi Sharma”\n' +
      '• Win rate, lead sources, pipeline value, territories\n' +
      '• How scoring / matching / the copilot work\n' +
      '• Navigate: “open Insights”, “go to Leads”, “add a new lead”\n' +
      '• Privacy, CSV import/export, sharing\n' +
      'Everything runs locally on this demo’s synthetic data — no external AI services involved.';
  }

  /* ---------- intent engine ---------- */
  function answer(rawQuery) {
    var q = rawQuery.toLowerCase().trim();

    var dataIntent = /(pipeline|snapshot|overview|summary|how many|total leads|stats|lead count)|(high.?priority)|(attention|overdue|stalled|follow.?up)|(consent)|(unassigned|assign|representatives|reps?\b|workload|who.?s free|capacity)|(win rate|insight|conversion|source)|(value|worth|revenue|₹|inr|crore|deal)|(territory|territories)|(scor|priority band|points)|(match|routing)|(tell me about|who is|score of|about the lead)/;
    var needsData = dataIntent.test(q);

    return fetchData().then(function (d) {
      /* lead lookup gets first claim — it disambiguates scoring/value questions about a specific person */
      if (d) {
        var dossier = leadDossier(d, q);
        if (dossier && /(tell me about|who is|score of|about|dossier|details?|lead\b)/.test(q)) return dossier;
      }

      /* navigation & actions */
      if (/(add|create|new)\s+(a\s+)?(new\s+)?lead/.test(q)) { openAddLead(); return 'Opening the **Add a new lead** form ✳ Fill in the essentials — I’ll handle the scoring.'; }
      if (/\b(go to|open|show|take me to|navigate to|launch)\b/.test(q)) {
        for (var i = 0; i < VIEW_ALIASES.length; i++) {
          if (VIEW_ALIASES[i].test.test(q)) {
            goView(VIEW_ALIASES[i].view);
            return 'Opening **' + VIEW_ALIASES[i].label + '** ✳';
          }
        }
      }

      if (/^(hi|hello|hey|yo|good (morning|afternoon|evening))\b/.test(q)) return 'Hey ✳ Ask me for a **pipeline snapshot**, who **needs attention**, or try **“tell me about Aditi Sharma”**.';
      if (/(help|what can you do|menu|commands|how do you work|your features)/.test(q)) return menu();
      if (/(thank|thanks|thx)\b/.test(q)) return 'Anytime ✳ I’m here whenever the pipeline needs a second pair of eyes.';

      /* live-data intents */
      if (d) {
        var dossierHit = leadDossier(d, q); // fall back to dossier for bare name mentions
        if (/(high.?priority)/.test(q)) return highPriority(d);
        if (/(attention|overdue|stalled|follow.?up|urgent|needs? a(ction| owner))/.test(q)) return needsAttention(d);
        if (/consent/.test(q)) return consentGaps(d);
        if (/(unassigned|no owner|pending assignment)/.test(q)) {
          var list = d.leads.filter(function (l) { return !l.rep && ACTIVE.indexOf(l.stage) !== -1; });
          return list.length
            ? '**Unassigned leads (' + list.length + ')**\n' + list.map(function (l) { return '• **' + (l.name) + '** — ' + (l.organization) + ' · ' + (l.territory) + ' · ' + (l.interest); }).join('\n') + '\nOpen a lead and assign the recommended representative.'
            : 'Every active lead has an owner. ✳';
        }
        if (/(rep(resentative)?s?|workload|who.?s free|capacity|team|matching|routing|assign(ment)? logic|how.*match)/.test(q)) return /(match|routing|assign(ment)? logic)/.test(q) ? FAQ.matching : assignments(d);
        if (/(pipeline|snapshot|overview|how many|total leads|stats|summary|dashboard)/.test(q)) return pipelineSnapshot(d);
        if (/(win rate|insight|conversion|lead source|sources|qualified or further)/.test(q)) return insightsSummary(d);
        if (/(value|worth|revenue|₹|inr|crore|deal size)/.test(q)) return pipelineValue(d);
        if (/(bengaluru|mysuru|mangaluru|shivamogga|territory|territories)/.test(q)) {
          var m = q.match(/bengaluru|mysuru|mangaluru|shivamogga/);
          return territoryBreakdown(d, m ? m[0].replace(/^./, function (c) { return c.toUpperCase(); }) : null);
        }
        if (/(scor|points|priority band|how.*qualified)/.test(q)) return dossierHit || FAQ.scoring;
        if (dossierHit) return dossierHit;
      } else if (needsData) {
        /* API unreachable — FAQ knowledge still works */
      }

      /* static knowledge */
      if (/(scor|points|priority band)/.test(q)) return FAQ.scoring;
      if (/(copilot|email draft|draft|next best action|genai)/.test(q)) return FAQ.copilot;
      if (/(csv|import|export)/.test(q)) return FAQ.csv;
      if (/(privacy|gdpr|hipaa|compliance|patient|real data|synthetic|production|responsible)/.test(q)) return FAQ.privacy;
      if (/(share|link)/.test(q)) return FAQ.share;
      if (/(is this real|fake data|demo data|sample data)/.test(q)) return FAQ.data;
      if (/(what is pharmalead|about|who built|purpose|how does it work|this (website|app|demo))/.test(q)) return FAQ.about;

      return 'I’m not sure I follow that yet. ' + menu();
    });
  }

  /* ---------- chat plumbing ---------- */
  var CHIPS = ['Pipeline snapshot', 'Needs attention', 'High-priority leads', 'Representatives', 'Help'];
  CHIPS.forEach(function (label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pl-chip';
    b.textContent = label;
    b.addEventListener('click', function () { submit(label); });
    chipsWrap.appendChild(b);
  });

  var greeted = false;
  function setOpen(open) {
    panel.classList.toggle('open', open);
    fab.setAttribute('aria-expanded', String(open));
    panel.setAttribute('aria-hidden', String(!open));
    tooltip.classList.remove('show');
    if (open) {
      if (!greeted) {
        greeted = true;
        addMessage('bot', fmt('✳ Hi, I’m the **PharmaLead assistant**. I read this workspace live — ask me for a **pipeline snapshot**, who **needs attention**, or **“tell me about Aditi Sharma”**.'));
      }
      window.setTimeout(function () { input.focus(); }, 120);
    }
  }

  function submit(text) {
    var q = String(text || '').trim();
    if (!q) return;
    addMessage('user', (q));
    input.value = '';
    var typing = addMessage('bot', '<span class="pl-typing"><i></i><i></i><i></i></span>');
    body.scrollTop = body.scrollHeight;
    answer(q).then(function (reply) {
      typing.remove();
      addMessage('bot', fmt(reply));
    }).catch(function () {
      typing.remove();
      addMessage('bot', fmt('Something went sideways — but the demo is still worth a look around. Try the **Pipeline snapshot** or ask for **help**.'));
    });
  }

  fab.addEventListener('click', function () { setOpen(!panel.classList.contains('open')); });
  closeBtn.addEventListener('click', function () { setOpen(false); fab.focus(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); submit(input.value); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('open')) { e.stopImmediatePropagation(); setOpen(false); fab.focus(); }
  }, true);

  /* friendly one-time nudge */
  window.setTimeout(function () { if (!panel.classList.contains('open')) tooltip.classList.add('show'); }, 2600);
  window.setTimeout(function () { tooltip.classList.remove('show'); }, 9000);

  /* quality-of-life seed so the preview shows an inviting chat */
  body.scrollTop = body.scrollHeight;
})();
