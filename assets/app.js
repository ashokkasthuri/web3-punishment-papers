/* Web3 Punishment Survey: explorer
   Vanilla JS, no build step. Data comes from data/papers.js (window.SURVEY_DATA). */
(function () {
  'use strict';

  var DATA = window.SURVEY_DATA;
  var META = DATA.meta;
  var ALL = DATA.papers;

  /* ------------------------------------------------------------------ constants */
  var TYPES = ['Social', 'Monetary', 'Hybrid', 'Legal / other', 'Background'];
  var TYPE_VAR = { 'Social': '--c-social', 'Monetary': '--c-monetary', 'Hybrid': '--c-hybrid', 'Legal / other': '--c-legal', 'Background': '--c-background' };
  var SCENARIOS = ['Consensus', 'DAO governance', 'Marketplace', 'Legal & theory', 'General / other'];
  var MECHS = ['Slashing', 'Financial penalty', 'Forfeiture', 'Freeze', 'Reputation loss', 'Warning', 'Ban / removal', 'Blacklist', 'Legal action'];
  var LENSES = [
    { k: 'TF', name: 'Technical Feasibility', q: 'Can violations be detected and sanctions executed on-chain?' },
    { k: 'TS', name: 'Theoretical Soundness', q: 'Does the penalty still deter once offenders respond strategically?' },
    { k: 'EV', name: 'Economic Viability', q: 'Can honest participants bear its cost without leaving?' },
    { k: 'EmpV', name: 'Empirical Validation', q: 'Does it work in deployment?' }
  ];
  var LENS_NAME = {}; LENSES.forEach(function (l) { LENS_NAME[l.k] = l.name; });
  var EVID = [
    { id: 'depth', name: 'In-depth analysis' },
    { id: 'recent', name: 'Enforceability study' },
    { id: 'pdf', name: 'PDF available' }
  ];
  var EVID_NAME = {}; EVID.forEach(function (e) { EVID_NAME[e.id] = e.name; });

  /* ------------------------------------------------------------------ helpers */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function lensOf(p) { var a = p.analysis || p.enforceability; return a ? a.lens : null; }
  function lensList(p) { var l = lensOf(p); return l ? LENSES.filter(function (x) { return l[x.k]; }).map(function (x) { return x.k; }) : []; }
  function evidList(p) { var o = []; if (p.depth) o.push('depth'); if (p.recent) o.push('recent'); if (p.pdf) o.push('pdf'); return o; }
  function lastName(a) { var t = (a || '').trim().split(/\s+/); return t[t.length - 1] || ''; }
  function shortAuthors(p, n) {
    n = n || 4;
    var a = p.authors || [];
    if (!a.length) return '';
    return a.length <= n ? a.join(', ') : a.slice(0, n).join(', ') + ' +' + (a.length - n) + ' more';
  }
  function citeShort(p) {
    var a = p.authors || [];
    var base = !a.length ? 'Unknown' : a.length === 1 ? lastName(a[0]) : a.length === 2 ? lastName(a[0]) + ' & ' + lastName(a[1]) : lastName(a[0]) + ' et al.';
    return base + (p.year ? ' (' + p.year + ')' : '');
  }
  function ptype(p) { return ((p.analysis && p.analysis.penalty_type) || '').split(/[,\/]/)[0].trim(); }
  function pct(a, b) { return b ? Math.round((100 * a) / b) : 0; }
  function sum(arr) { return arr.reduce(function (a, b) { return a + b; }, 0); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }
  function copy(text, msg) {
    var done = function () { toast(msg || 'Copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fallback); } else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed'); }
      ta.remove();
    }
  }
  function highlight(raw, terms) {
    var s = esc(raw);
    if (!terms.length) return s;
    var re = new RegExp('(' + terms.map(function (t) { return esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'ig');
    return s.replace(re, '<mark>$1</mark>');
  }

  /* ------------------------------------------------------------------ derive fields */
  ALL.forEach(function (p) {
    p._hay = [p.title, (p.authors || []).join(' '), p.venue, p.abstract, (p.tags || []).join(' '), p.mechanisms.join(' '), p.type, p.domains.join(' '), p.year, p.key].join(' \n ').toLowerCase();
    p._title = (p.title || '').toLowerCase();
    p._auth = (p.authors || []).join(' ').toLowerCase();
    p._tags = (p.tags || []).join(' ').toLowerCase();
  });
  var BY_KEY = {}; ALL.forEach(function (p) { BY_KEY[p.key] = p; });
  var YEARS = ALL.map(function (p) { return p.year; }).filter(Boolean);
  var Y_MIN = Math.min.apply(null, YEARS), Y_MAX = Math.max.apply(null, YEARS);
  var DEEP = ALL.filter(function (p) { return p.depth; });
  var RECENT = ALL.filter(function (p) { return p.recent; });

  /* ------------------------------------------------------------------ state */
  var FACETS = [
    { id: 'type', label: 'Punishment type', get: function (p) { return [p.type]; }, options: TYPES, dot: true },
    { id: 'scen', label: 'Scenario', get: function (p) { return p.domains; }, options: SCENARIOS },
    { id: 'mech', label: 'Mechanism', get: function (p) { return p.mechanisms; }, options: MECHS },
    { id: 'lens', label: 'Lens addressed', get: lensList, options: LENSES.map(function (l) { return l.k; }), nameOf: function (k) { return LENS_NAME[k]; }, note: 'Only the ' + DEEP.length + ' in-depth and ' + RECENT.length + ' enforceability studies are scored.' },
    { id: 'evid', label: 'Evidence', get: evidList, options: EVID.map(function (e) { return e.id; }), nameOf: function (k) { return EVID_NAME[k]; } }
  ];
  var COLS = [
    { id: 'n', label: '#', on: true, sort: 'n' },
    { id: 'title', label: 'Paper', on: true, always: true, sort: 'title' },
    { id: 'year', label: 'Year', on: true, sort: 'year-desc' },
    { id: 'venue', label: 'Venue', on: false },
    { id: 'type', label: 'Type', on: true, sort: 'type' },
    { id: 'scen', label: 'Scenario', on: true },
    { id: 'mech', label: 'Mechanisms', on: true },
    { id: 'lens', label: 'Lenses', on: true },
    { id: 'links', label: 'Links', on: true, always: true }
  ];
  var S = { q: '', yMin: null, yMax: null, sort: 'relevance', view: 'table', dash: true, open: null };
  FACETS.forEach(function (f) { S[f.id] = new Set(); });
  var VISIBLE = []; // current filtered and sorted list

  function matches(p, exclude) {
    if (S.q) {
      var terms = S.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < terms.length; i++) if (p._hay.indexOf(terms[i]) < 0) return false;
    }
    if (S.yMin != null && (!p.year || p.year < S.yMin)) return false;
    if (S.yMax != null && (!p.year || p.year > S.yMax)) return false;
    for (var j = 0; j < FACETS.length; j++) {
      var f = FACETS[j];
      if (f.id === exclude || !S[f.id].size) continue;
      var vals = f.get(p), ok = false;
      for (var k = 0; k < vals.length; k++) if (S[f.id].has(vals[k])) { ok = true; break; }
      if (!ok) return false;
    }
    return true;
  }

  function score(p, terms) {
    var s = 0;
    terms.forEach(function (t) {
      if (p._title.indexOf(t) >= 0) s += 5;
      if (p._auth.indexOf(t) >= 0) s += 3;
      if (p._tags.indexOf(t) >= 0) s += 2;
      if (p.venue && p.venue.toLowerCase().indexOf(t) >= 0) s += 1;
      if ((p.abstract || '').toLowerCase().indexOf(t) >= 0) s += 1;
    });
    return s;
  }

  function sortList(list) {
    var terms = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    var key = S.sort;
    if (key === 'relevance' && !terms.length) key = 'year-desc';
    var cmp = {
      'relevance': function (a, b) { return score(b, terms) - score(a, terms) || (b.year || 0) - (a.year || 0); },
      'year-desc': function (a, b) { return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title); },
      'year-asc': function (a, b) { return (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title); },
      'title': function (a, b) { return a.title.localeCompare(b.title); },
      'author': function (a, b) { return lastName((a.authors || [''])[0]).localeCompare(lastName((b.authors || [''])[0])); },
      'type': function (a, b) { return TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || (b.year || 0) - (a.year || 0); },
      'n': function (a, b) { return a.n - b.n; }
    }[key] || function () { return 0; };
    return list.slice().sort(cmp);
  }

  /* ------------------------------------------------------------------ hash <-> state */
  function currentRoute() {
    var h = location.hash.replace(/^#\/?/, '');
    var r = h.split('?')[0];
    return ['papers', 'insights', 'about'].indexOf(r) >= 0 ? r : 'papers';
  }
  function parseParams() {
    var h = location.hash.replace(/^#\/?/, '');
    var qs = h.indexOf('?') >= 0 ? h.slice(h.indexOf('?') + 1) : '';
    return new URLSearchParams(qs);
  }
  function loadFromHash() {
    var u = parseParams();
    S.q = u.get('q') || '';
    FACETS.forEach(function (f) { S[f.id] = new Set((u.get(f.id) || '').split('|').filter(Boolean)); });
    S.yMin = u.get('y0') ? parseInt(u.get('y0'), 10) : null;
    S.yMax = u.get('y1') ? parseInt(u.get('y1'), 10) : null;
    S.sort = u.get('sort') || S.sort;
    S.view = u.get('view') || S.view;
    S.open = u.get('p') || null;
  }
  function writeHash() {
    var u = new URLSearchParams();
    if (S.q) u.set('q', S.q);
    FACETS.forEach(function (f) { if (S[f.id].size) u.set(f.id, Array.from(S[f.id]).join('|')); });
    if (S.yMin != null) u.set('y0', S.yMin);
    if (S.yMax != null) u.set('y1', S.yMax);
    if (S.sort !== 'relevance') u.set('sort', S.sort);
    if (S.view !== 'table') u.set('view', S.view);
    if (S.open) u.set('p', S.open);
    var qs = u.toString();
    var next = '#/papers' + (qs ? '?' + qs : '');
    if (location.hash !== next) history.replaceState(null, '', next);
  }

  /* ------------------------------------------------------------------ facets UI */
  function renderFacets() {
    var host = $('#facets'); var html = '';
    FACETS.forEach(function (f) {
      var pool = ALL.filter(function (p) { return matches(p, f.id); });
      var counts = {}; f.options.forEach(function (o) { counts[o] = 0; });
      pool.forEach(function (p) { new Set(f.get(p)).forEach(function (v) { if (v in counts) counts[v]++; }); });
      html += '<div class="facet" data-facet="' + f.id + '"><div class="facet-head"><h3>' + esc(f.label) + '</h3>' +
        '<button class="linkbtn" data-clear="' + f.id + '" type="button"' + (S[f.id].size ? '' : ' disabled') + '>Clear</button></div>';
      f.options.forEach(function (o) {
        var checked = S[f.id].has(o);
        var name = f.nameOf ? f.nameOf(o) : o;
        var dot = f.dot ? '<span class="dot" style="background:var(' + TYPE_VAR[o] + ')"></span>' : '';
        html += '<label class="opt' + (counts[o] === 0 && !checked ? ' zero' : '') + '"><input type="checkbox" data-facet="' + f.id + '" value="' + esc(o) + '"' + (checked ? ' checked' : '') + '>' +
          dot + '<span class="name">' + esc(name) + '</span><span class="count">' + counts[o] + '</span></label>';
      });
      if (f.note) html += '<div class="hint">' + esc(f.note) + '</div>';
      html += '</div>';
    });
    host.innerHTML = html;
  }

  function renderYearQuick() {
    var spans = [['2024 to 2026', 2024, Y_MAX], ['2021 to 2023', 2021, 2023], ['Up to 2020', Y_MIN, 2020]];
    $('#yearQuick').innerHTML = spans.map(function (s) {
      return '<button class="chip" type="button" data-y0="' + s[1] + '" data-y1="' + s[2] + '" style="cursor:pointer">' + s[0] + '</button>';
    }).join('');
  }

  /* ------------------------------------------------------------------ results */
  function typeBadge(p) { return '<span class="badge" data-type="' + esc(p.type) + '">' + esc(p.type) + '</span>'; }
  function lensDots(p) {
    var l = lensOf(p);
    if (!l) return '<span style="color:var(--faint)">&ndash;</span>';
    return '<span class="lenses" title="Lenses addressed (TF, TS, EV, EmpV)">' + LENSES.map(function (x) {
      return '<span class="lens' + (l[x.k] ? ' on' : '') + '">' + x.k.replace('Emp', 'Em') + '</span>';
    }).join('') + '</span>';
  }
  function linkPills(p) {
    var h = '';
    if (p.pdf) h += '<a class="pill pdf" href="' + esc(p.pdf) + '" target="_blank" rel="noopener" data-stop>PDF</a>';
    if (p.url) h += '<a class="pill" href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer" data-stop>' + linkLabel(p) + '</a>';
    h += '<button class="pill" type="button" data-bibkey="' + esc(p.key) + '" data-stop>BibTeX</button>';
    return '<div class="links">' + h + '</div>';
  }
  function linkLabel(p) { var u = p.url || ''; return /doi\.org/i.test(u) ? 'DOI' : /arxiv\.org/i.test(u) ? 'arXiv' : 'Link'; }
  function tagList(arr) { return arr.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join(''); }

  function renderResults() {
    var terms = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    var host = $('#results');
    if (!VISIBLE.length) {
      host.innerHTML = '<div class="empty"><b>No papers match these filters</b>Try removing a filter or searching with fewer words.<div style="margin-top:12px"><button class="btn" data-action="reset" type="button">Reset all filters</button></div></div>';
      return;
    }
    if (S.view === 'cards') {
      host.innerHTML = '<div class="cards">' + VISIBLE.map(function (p) {
        return '<article class="pcard" tabindex="0" data-open="' + esc(p.key) + '">' +
          '<div class="top">' + typeBadge(p) + '<span class="pvenue">' + esc(p.year || 'n.d.') + '</span></div>' +
          '<div class="ptitle">' + highlight(p.title, terms) + '</div>' +
          '<div class="pauthors">' + highlight(shortAuthors(p, 3), terms) + '</div>' +
          (p.abstract ? '<div class="abs">' + esc(p.abstract) + '</div>' : '') +
          '<div>' + tagList(p.mechanisms.slice(0, 4)) + '</div>' +
          '<div class="foot">' + lensDots(p) + linkPills(p) + '</div></article>';
      }).join('') + '</div>';
      return;
    }
    var cols = COLS.filter(function (c) { return c.on; });
    var head = '<tr>' + cols.map(function (c) {
      var arrow = c.sort && (S.sort === c.sort || (c.id === 'year' && (S.sort === 'year-desc' || S.sort === 'year-asc'))) ? (S.sort === 'year-asc' ? ' ▲' : ' ▼') : '';
      if (c.id === 'n' && S.sort === 'n') arrow = ' ▲';
      return '<th' + (c.sort ? ' class="sortable" data-sort="' + c.sort + '"' : '') + '>' + esc(c.label) + arrow + '</th>';
    }).join('') + '</tr>';
    var body = VISIBLE.map(function (p) {
      return '<tr data-open="' + esc(p.key) + '" tabindex="0">' + cols.map(function (c) {
        switch (c.id) {
          case 'n': return '<td class="num">' + p.n + '</td>';
          case 'title': return '<td class="titlecell"><div class="ptitle">' + highlight(p.title, terms) + '</div><div class="pauthors">' + highlight(shortAuthors(p, 4), terms) + '</div>' + (COLS[3].on ? '' : '<div class="pvenue">' + esc(p.venue) + '</div>') + '</td>';
          case 'year': return '<td>' + esc(p.year || 'n.d.') + '</td>';
          case 'venue': return '<td class="pvenue">' + esc(p.venue) + '</td>';
          case 'type': return '<td>' + typeBadge(p) + '</td>';
          case 'scen': return '<td>' + tagList(p.domains) + '</td>';
          case 'mech': return '<td>' + (p.mechanisms.length ? tagList(p.mechanisms) : '<span style="color:var(--faint)">&ndash;</span>') + '</td>';
          case 'lens': return '<td>' + lensDots(p) + '</td>';
          case 'links': return '<td>' + linkPills(p) + '</td>';
        }
        return '<td></td>';
      }).join('') + '</tr>';
    }).join('');
    host.innerHTML = '<div class="tablewrap"><table><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  function renderChips() {
    var chips = [];
    if (S.q) chips.push({ label: '“' + S.q + '”', kind: 'q' });
    FACETS.forEach(function (f) { S[f.id].forEach(function (v) { chips.push({ label: f.nameOf ? f.nameOf(v) : v, kind: f.id, val: v }); }); });
    if (S.yMin != null || S.yMax != null) chips.push({ label: (S.yMin != null ? S.yMin : Y_MIN) + ' to ' + (S.yMax != null ? S.yMax : Y_MAX), kind: 'year' });
    $('#activeChips').innerHTML = chips.map(function (c) {
      return '<button class="chip" type="button" data-chip="' + esc(c.kind) + '" data-val="' + esc(c.val || '') + '" title="Remove filter">' + esc(c.label) + '</button>';
    }).join('');
  }

  /* ------------------------------------------------------------------ charts */
  var charts = {};
  function chartDefaults() {
    Chart.defaults.color = cssVar('--muted');
    Chart.defaults.borderColor = cssVar('--line');
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.font.size = 11.5;
  }
  function typeColors() { return TYPES.map(function (t) { return cssVar(TYPE_VAR[t]); }); }
  function yearBuckets() {
    var b = ['Before 2018']; for (var y = 2018; y <= Y_MAX; y++) b.push(String(y)); return b;
  }
  function yearIdx(y) { return y < 2018 ? 0 : y - 2017; }

  function buildCharts() {
    if (typeof Chart === 'undefined') { $('#dash').hidden = true; return; }
    Object.keys(charts).forEach(function (k) { charts[k].destroy(); }); charts = {};
    chartDefaults();
    var colors = typeColors();
    var common = { responsive: true, maintainAspectRatio: false, animation: { duration: 250 } };

    charts.type = new Chart($('#chType'), {
      type: 'doughnut',
      data: { labels: TYPES, datasets: [{ data: TYPES.map(function () { return 0; }), backgroundColor: colors, borderColor: cssVar('--panel'), borderWidth: 2 }] },
      options: Object.assign({}, common, {
        cutout: '62%',
        plugins: { legend: { position: 'right', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } } },
        onClick: function (e, els) { if (els.length) toggleFacet('type', TYPES[els[0].index]); }
      })
    });
    var buckets = yearBuckets();
    charts.year = new Chart($('#chYear'), {
      type: 'bar',
      data: { labels: buckets, datasets: TYPES.map(function (t, i) { return { label: t, data: buckets.map(function () { return 0; }), backgroundColor: colors[i], borderRadius: 2 }; }) },
      options: Object.assign({}, common, {
        scales: { x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } },
        plugins: { legend: { display: false } }
      })
    });
    charts.scen = new Chart($('#chScenario'), {
      type: 'bar',
      data: { labels: SCENARIOS, datasets: TYPES.map(function (t, i) { return { label: t, data: SCENARIOS.map(function () { return 0; }), backgroundColor: colors[i] }; }) },
      options: Object.assign({}, common, {
        indexAxis: 'y',
        scales: { x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }, y: { stacked: true, grid: { display: false } } },
        plugins: { legend: { display: false } },
        onClick: function (e, els) { if (els.length) toggleFacet('scen', SCENARIOS[els[0].index]); }
      })
    });
    charts.mech = new Chart($('#chMech'), {
      type: 'bar',
      data: { labels: MECHS, datasets: [{ label: 'Papers', data: MECHS.map(function () { return 0; }), backgroundColor: cssVar('--accent'), borderRadius: 4 }] },
      options: Object.assign({}, common, {
        indexAxis: 'y',
        scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false } } },
        plugins: { legend: { display: false } },
        onClick: function (e, els) { if (els.length) toggleFacet('mech', MECHS[els[0].index]); }
      })
    });
  }

  function updateCharts() {
    if (!charts.type) return;
    var L = VISIBLE;
    charts.type.data.datasets[0].data = TYPES.map(function (t) { return L.filter(function (p) { return p.type === t; }).length; });
    var buckets = yearBuckets();
    charts.year.data.datasets.forEach(function (ds, i) {
      var arr = buckets.map(function () { return 0; });
      L.forEach(function (p) { if (p.type === TYPES[i] && p.year) arr[yearIdx(p.year)]++; });
      ds.data = arr;
    });
    charts.scen.data.datasets.forEach(function (ds, i) {
      ds.data = SCENARIOS.map(function (s) { return L.filter(function (p) { return p.type === TYPES[i] && p.domains.indexOf(s) >= 0; }).length; });
    });
    charts.mech.data.datasets[0].data = MECHS.map(function (m) { return L.filter(function (p) { return p.mechanisms.indexOf(m) >= 0; }).length; });
    Object.keys(charts).forEach(function (k) { charts[k].update('none'); });
  }

  /* ------------------------------------------------------------------ main refresh */
  function refresh() {
    VISIBLE = sortList(ALL.filter(function (p) { return matches(p); }));
    $('#resultCount').innerHTML = '<b>' + VISIBLE.length + '</b> of ' + ALL.length + ' papers';
    $('#sortSel').value = S.sort;
    renderFacets();
    renderChips();
    renderResults();
    updateCharts();
    $('#viewTable').setAttribute('aria-pressed', S.view === 'table');
    $('#viewCards').setAttribute('aria-pressed', S.view === 'cards');
    $('#colBtn').hidden = S.view === 'cards';
    $('#yearMin').value = S.yMin != null ? S.yMin : '';
    $('#yearMax').value = S.yMax != null ? S.yMax : '';
    writeHash();
  }

  function toggleFacet(id, val) {
    if (S[id].has(val)) S[id].delete(val); else S[id].add(val);
    refresh();
  }
  function resetAll() {
    S.q = ''; S.yMin = null; S.yMax = null; S.sort = 'relevance';
    FACETS.forEach(function (f) { S[f.id].clear(); });
    $('#searchBox').value = '';
    refresh();
  }
  function goPapers(opts) {
    resetAllSilent();
    Object.keys(opts).forEach(function (k) { opts[k].forEach(function (v) { S[k].add(v); }); });
    setRoute('papers');
    refresh();
    var el = $('#papers-list'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function resetAllSilent() {
    S.q = ''; S.yMin = null; S.yMax = null; FACETS.forEach(function (f) { S[f.id].clear(); });
    $('#searchBox').value = '';
  }

  /* ------------------------------------------------------------------ drawer */
  var lastFocus = null;
  function openPaper(key, silent) {
    var p = BY_KEY[key]; if (!p) return;
    S.open = key;
    var idx = VISIBLE.indexOf(p);
    var a = p.analysis, r = p.enforceability, l = lensOf(p);
    var html = '<div>' + typeBadge(p) + ' ' + p.domains.map(function (d) { return '<span class="tag" style="margin-left:4px">' + esc(d) + '</span>'; }).join('') + '</div>' +
      '<h2 id="drawerTitle">' + esc(p.title) + '</h2>' +
      '<div class="meta-line">' + esc((p.authors || []).join(', ')) + '</div>' +
      '<div class="meta-line" style="margin-top:2px">' + esc([p.venue, p.year].filter(Boolean).join(' · ')) + '</div>';
    if (p.abstract) html += '<div class="section"><h4>Abstract</h4><div class="abstract">' + esc(p.abstract) + '</div></div>';
    else html += '<div class="section"><h4>Abstract</h4><div class="meta-line">No abstract is stored for this item. Open the PDF or the publisher page.</div></div>';
    html += '<div class="section"><h4>Classification</h4><dl class="kv">' +
      '<dt>Punishment type</dt><dd>' + esc(p.type) + '</dd>' +
      '<dt>Scenario</dt><dd>' + esc(p.domains.join(', ')) + '</dd>' +
      '<dt>Mechanisms</dt><dd>' + (p.mechanisms.length ? esc(p.mechanisms.join(', ')) : 'Not specified') + '</dd>' +
      (p.tags.length ? '<dt>Keywords</dt><dd>' + tagList(p.tags) + '</dd>' : '') +
      '<dt>Cite key</dt><dd><code>' + esc(p.key) + '</code></dd></dl></div>';
    if (l) {
      html += '<div class="section"><h4>' + (a ? 'In-depth analysis' : 'Enforceability study') + ' &middot; four lenses</h4><div class="lensgrid">' +
        LENSES.map(function (x) { return '<div class="lensbox' + (l[x.k] ? ' on' : '') + '"><b>' + esc(x.name) + '</b><span>' + (l[x.k] ? 'Addressed' : 'Not addressed') + '</span></div>'; }).join('') + '</div>' +
        '<div class="hint">A tick means the paper provides explicit evidence on that lens. It shows where a study places its attention, not how well the mechanism performs.</div></div>';
    }
    if (a) {
      html += '<div class="section"><h4>What the review records</h4>' +
        (a.contribution ? '<div class="callout"><small>Key contribution</small>' + esc(a.contribution) + '</div>' : '') +
        (a.limitation ? '<div class="callout"><small>Identified limitation</small>' + esc(a.limitation) + '</div>' : '') +
        '<dl class="kv" style="margin-top:10px"><dt>Penalty type</dt><dd>' + esc(a.penalty_type) + '</dd><dt>Enforced penalty</dt><dd>' + esc(a.enforced) + '</dd><dt>Scenario</dt><dd>' + esc(a.scenario) + '</dd></dl></div>';
    }
    if (r) {
      html += '<div class="section"><h4>Enforceability finding</h4><div class="callout"><small>Stage: ' + r.stage.map(function (s) { return { D: 'Detection', E: 'Execution', V: 'Evasion' }[s] || s; }).join(', ') + '</small>' + esc(r.finding) + '</div></div>';
    }
    html += '<div class="section"><h4>BibTeX</h4><pre class="bib">' + esc(p.bibtex) + '</pre></div>';
    $('#drawerBody').innerHTML = html;
    $('#drawerBody').scrollTop = 0;
    $('#drawerFoot').innerHTML =
      (p.pdf ? '<a class="btn primary" href="' + esc(p.pdf) + '" target="_blank" rel="noopener">Open PDF</a>' : '<button class="btn" disabled>PDF not available</button>') +
      (p.url ? '<a class="btn" href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">' + ('Open ' + (linkLabel(p) === 'Link' ? 'link' : linkLabel(p))) + '</a>' : '') +
      '<button class="btn" id="copyBib" type="button">Copy BibTeX</button>' +
      '<button class="btn ghost" id="copyLink" type="button">Copy link</button>';
    $('#drawerPos').textContent = idx >= 0 ? (idx + 1) + ' of ' + VISIBLE.length : 'Paper ' + p.n;
    $('#prevBtn').disabled = idx <= 0; $('#nextBtn').disabled = idx < 0 || idx >= VISIBLE.length - 1;
    $('#copyBib').onclick = function () { copy(p.bibtex, 'BibTeX copied'); };
    $('#copyLink').onclick = function () { copy(location.origin === 'null' || location.protocol === 'file:' ? location.href : location.origin + location.pathname + '#/papers?p=' + encodeURIComponent(p.key), 'Link copied'); };
    var dr = $('#drawer'); dr.classList.add('open'); dr.setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('open');
    if (!silent) { lastFocus = document.activeElement; $('#closeBtn').focus(); }
    writeHash();
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('open');
    S.open = null; writeHash();
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }
  function stepPaper(d) {
    var p = BY_KEY[S.open]; if (!p) return;
    var i = VISIBLE.indexOf(p) + d;
    if (i >= 0 && i < VISIBLE.length) openPaper(VISIBLE[i].key, true);
  }

  /* ------------------------------------------------------------------ insights */
  function renderInsights() {
    var nDeep = DEEP.length, nRecent = RECENT.length;
    var cnt = function (k) { return DEEP.filter(function (p) { return p.analysis.lens[k]; }).length; };
    var realData = RECENT.filter(function (p) { return p.enforceability.lens.EmpV; }).length;
    var mon = ALL.filter(function (p) { return p.type === 'Monetary'; });
    var monCons = mon.filter(function (p) { return p.domains.indexOf('Consensus') >= 0; }).length;
    var soc = ALL.filter(function (p) { return p.type === 'Social'; });
    var socDao = soc.filter(function (p) { return p.domains.indexOf('DAO governance') >= 0; }).length;

    var maxV = 1; var cells = {};
    ['Social', 'Monetary', 'Hybrid', 'Legal / other'].forEach(function (t) {
      SCENARIOS.forEach(function (s) {
        var n = ALL.filter(function (p) { return p.type === t && p.domains.indexOf(s) >= 0; }).length;
        cells[t + '|' + s] = n; if (n > maxV) maxV = n;
      });
    });
    var matrix = '<div class="matrix"><div class="mrow"><div></div>' + SCENARIOS.map(function (s) { return '<div class="mhead">' + esc(s) + '</div>'; }).join('') + '</div>' +
      ['Social', 'Monetary', 'Hybrid', 'Legal / other'].map(function (t) {
        return '<div class="mrow"><div class="mlabel"><span class="dot" style="width:9px;height:9px;border-radius:50%;background:var(' + TYPE_VAR[t] + ');margin-right:8px"></span>' + esc(t) + '</div>' +
          SCENARIOS.map(function (s) {
            var n = cells[t + '|' + s];
            return '<button class="mcell" type="button" data-go-type="' + esc(t) + '" data-go-scen="' + esc(s) + '" style="--v:' + (n / maxV).toFixed(2) + ';--mc:var(' + TYPE_VAR[t] + ')" aria-label="' + n + ' ' + esc(t) + ' papers in ' + esc(s) + '">' + n + '</button>';
          }).join('') + '</div>';
      }).join('') + '</div>';

    // lens coverage by penalty type, from the case tables
    var ptypes = ['Social', 'Monetary', 'Hybrid'];
    var cover = '<table><thead><tr><th>Lens</th>' + ptypes.map(function (t) {
      var n = DEEP.filter(function (p) { return ptype(p) === t; }).length;
      return '<th>' + t + ' (n=' + n + ')</th>';
    }).join('') + '</tr></thead><tbody>' + LENSES.map(function (x) {
      return '<tr style="cursor:default"><td><b>' + esc(x.name) + '</b></td>' + ptypes.map(function (t) {
        var set = DEEP.filter(function (p) { return ptype(p) === t; });
        var k = set.filter(function (p) { return p.analysis.lens[x.k]; }).length;
        var w = pct(k, set.length);
        return '<td style="min-width:150px"><div style="display:flex;align-items:center;gap:8px"><div style="flex:1;height:8px;border-radius:5px;background:var(--panel-2);overflow:hidden"><div style="width:' + w + '%;height:100%;background:var(' + TYPE_VAR[t] + ')"></div></div><span style="font-variant-numeric:tabular-nums;white-space:nowrap">' + k + ' of ' + set.length + '</span></div></td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table>';

    var enf = '<div class="tablewrap" style="max-height:none"><table><thead><tr><th>Study</th><th>Sanction and main finding</th><th>Stage</th><th>Lenses</th></tr></thead><tbody>' +
      RECENT.slice().sort(function (a, b) { return (b.year || 0) - (a.year || 0); }).map(function (p) {
        return '<tr data-open="' + esc(p.key) + '"><td style="white-space:nowrap"><b>' + esc(citeShort(p)) + '</b></td><td>' + esc(p.enforceability.finding) + '</td><td>' +
          p.enforceability.stage.map(function (s) { return '<span class="stage" title="' + ({ D: 'Detection', E: 'Execution', V: 'Evasion' }[s] || s) + '">' + esc(s) + '</span>'; }).join('') + '</td><td>' + lensDots(p) + '</td></tr>';
      }).join('') + '</tbody></table></div>';

    $('#insights').innerHTML =
      '<h2>Insights from the review</h2>' +
      '<p class="lede">A punishment deters only if the violation is detected, the sanction is executed, and evading it stays costly. These views summarise where the 145 studies sit against that idea. Counts show where studies place their attention, not how well a mechanism performs.</p>' +
      '<div class="facts">' +
        '<div class="fact"><b>' + monCons + ' of ' + mon.length + '</b><span>monetary-penalty papers address consensus, where slashing is the dominant sanction</span></div>' +
        '<div class="fact"><b>' + socDao + ' of ' + soc.length + '</b><span>social-sanction papers address DAO governance, where reputation carries weight</span></div>' +
        '<div class="fact"><b>' + cnt('EV') + ' of ' + nDeep + '</b><span>in-depth studies address Economic Viability, the least covered lens</span></div>' +
        '<div class="fact"><b>' + realData + ' of ' + nRecent + '</b><span>recent enforceability studies use real-world data</span></div>' +
      '</div>' +
      '<div class="block"><h3>From search to analysis</h3><div class="funnel">' +
        funnelRow('Collected', META.counts.collected, META.counts.collected) +
        funnelRow('Selected for review', META.counts.selected, META.counts.collected) +
        funnelRow('Analysed in depth', nDeep, META.counts.collected) +
        funnelRow('Enforceability studies', nRecent, META.counts.collected) +
      '</div><div class="note">Selection kept papers scoring at least 0.7 on a 0 to 1 relevance score. The in-depth set proposes or analyses a mechanism with enough technical or theoretical detail to score on the four lenses. Enforceability studies are 2024 to 2026 work examined against detection, execution and evasion.</div></div>' +
      '<div class="grid2 block">' +
        '<div><h3>Punishment type by scenario</h3><div class="card">' + matrix + '<div class="note">Click a cell to open those papers. A paper can cover more than one scenario, so rows can sum to more than the type total.</div></div></div>' +
        '<div><h3>Lens coverage by penalty type</h3><div class="card" style="padding:6px 6px 10px"><div class="tablewrap" style="border:0;max-height:none;background:transparent">' + cover + '</div></div><div class="note">Share of the ' + nDeep + ' in-depth studies that give explicit evidence on each lens.</div></div>' +
      '</div>' +
      '<div class="block"><h3>Can sanctions be enforced? ' + nRecent + ' recent studies</h3>' + enf +
      '<div class="note">Stage: D detection, E execution, V evasion. Click a row for the paper.</div></div>';
  }
  function funnelRow(label, n, max) {
    return '<div class="frow"><label>' + esc(label) + '</label><div class="bar" style="width:' + Math.max(8, (100 * n) / max).toFixed(1) + '%">' + n + '</div></div>';
  }

  /* ------------------------------------------------------------------ about */
  function renderAbout() {
    var types = META.types || {};
    $('#about').innerHTML =
      '<h2>About this survey</h2>' +
      '<p class="lede">' + esc(META.title) + ': ' + esc(META.subtitle) + '. This page is the reading companion to the paper. Every study we reviewed is listed with its classification, abstract, PDF and BibTeX.</p>' +
      '<div class="block"><h3>The idea in one paragraph</h3><div class="prose"><p>Web3 removes the central authority that normally punishes misconduct. Systems therefore build penalties into protocols, communities and markets. A penalty only deters when three things hold: the violation is detected, the sanction is executed, and evading it stays costly. We map the literature along three punishment types, three application scenarios and four evaluation lenses, and use them to ask which designs hold up.</p></div></div>' +
      '<div class="block"><h3>Punishment types</h3><div class="defs">' +
        def('Social', 'Non-monetary sanctions that affect standing or the ability to participate: warnings, reputation loss, bans and removal, blacklists. ' + (types.Social || '') + ' papers.') +
        def('Monetary', 'Sanctions with a direct financial cost: fines, slashing, forfeited deposits and frozen assets. ' + (types.Monetary || '') + ' papers.') +
        def('Hybrid', 'Mechanisms where both a social and a monetary penalty are integral, for example reputation loss plus a fine. ' + (types.Hybrid || '') + ' papers.') +
        def('Legal / other and Background', 'Legal and regulatory measures, criminology and theory papers that frame the field. ' + ((types['Legal / other'] || 0) + (types.Background || 0)) + ' papers.') +
      '</div></div>' +
      '<div class="block"><h3>Scenarios and enforcement</h3><div class="defs">' +
        def('Consensus', 'Validation, block production and network security (proof of work, proof of stake, restaking).') +
        def('DAO governance', 'Voting, proposals, reputation and community management.') +
        def('Marketplace', 'Digital asset exchanges, NFT platforms, DeFi protocols and other trading environments.') +
        def('Enforcement', 'Rule-based smart contracts execute penalties automatically. Community voting lets members judge cases that code cannot detect.') +
      '</div></div>' +
      '<div class="block"><h3>The four lenses</h3><div class="defs">' +
        LENSES.map(function (l) { return def(l.name + ' (' + l.k + ')', l.q); }).join('') +
      '</div></div>' +
      '<div class="block"><h3>Method</h3><div class="prose"><ul>' +
        '<li>Search string over Google Scholar, OpenAlex and arXiv, 2018 to 2026: <code>("blockchain" OR "web3" OR "decentralized") AND ("punishment" OR "penalty" OR "slashing" OR "deterrence" OR "sanction")</code>.</li>' +
        '<li>' + META.counts.collected + ' papers collected and ' + META.counts.selected + ' manually selected. Each received a relevance score from 0 to 1 and papers below 0.7 were dropped.</li>' +
        '<li>Papers were tagged in Zotero by punishment type, scenario and mechanism, following a codebook with decision rules for ambiguous cases.</li>' +
        '<li>' + META.counts.analysed + ' studies with enough technical or theoretical detail were analysed in depth against the four lenses.</li>' +
      '</ul></div></div>' +
      '<div class="block"><h3>Download the data</h3><div class="hero-cta">' +
        '<a class="btn" href="data/papers.bib" download>All BibTeX</a>' +
        '<button class="btn" type="button" data-dl="csv">All papers as CSV</button>' +
        '<button class="btn" type="button" data-dl="json">All papers as JSON</button>' +
        '<a class="btn" href="' + esc(META.repo) + '" target="_blank" rel="noopener noreferrer">Survey repository</a>' +
      '</div></div>' +
      '<div class="block"><h3>How to cite</h3><pre class="bib">@misc{web3_punishment_survey,\n  title        = {' + esc(META.title) + ': ' + esc(META.subtitle) + '},\n  howpublished = {\\url{' + esc(META.repo) + '}},\n  year         = {2026},\n  note         = {Companion website and dataset}\n}</pre><div class="note">Replace this entry with the final publication details once the paper appears.</div></div>' +
      '<div class="block"><h3>Notes on the data</h3><div class="prose"><ul>' +
        '<li>Punishment types follow the survey repository index. Table counts in the paper may differ where the authors re-labelled a study during analysis.</li>' +
        '<li>Lens ticks come from the paper\'s case-level tables. They record whether a study gives explicit evidence on a lens.</li>' +
        '<li>PDFs are copies kept for research use. Copyright remains with the publishers and authors.</li>' +
      '</ul></div></div>';
  }
  function def(name, text) { return '<div class="def"><b>' + esc(name) + '</b><span>' + esc(text) + '</span></div>'; }

  /* ------------------------------------------------------------------ exports */
  function csvEscape(v) { var s = String(v == null ? '' : v).replace(/\r?\n/g, ' '); return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCsv(list) {
    var head = ['n', 'key', 'title', 'authors', 'year', 'venue', 'type', 'scenarios', 'mechanisms', 'TF', 'TS', 'EV', 'EmpV', 'in_depth', 'enforceability', 'doi', 'url', 'pdf'];
    var rows = list.map(function (p) {
      var l = lensOf(p) || {};
      return [p.n, p.key, p.title, (p.authors || []).join('; '), p.year, p.venue, p.type, p.domains.join('; '), p.mechanisms.join('; '),
        l.TF ? 'yes' : '', l.TS ? 'yes' : '', l.EV ? 'yes' : '', l.EmpV ? 'yes' : '', p.depth ? 'yes' : '', p.recent ? 'yes' : '', p.doi, p.url, p.pdf].map(csvEscape).join(',');
    });
    return '﻿' + [head.join(',')].concat(rows).join('\n');
  }
  function stamp() { return new Date().toISOString().slice(0, 10); }

  /* ------------------------------------------------------------------ routing */
  function setRoute(r) {
    $$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + r; });
    $$('.tab').forEach(function (t) { t.setAttribute('aria-selected', t.dataset.route === r); });
    if (r === 'papers') writeHash(); else if (location.hash !== '#/' + r) history.replaceState(null, '', '#/' + r);
    if (r === 'insights' && !$('#insights').firstChild) renderInsights();
    if (r === 'about' && !$('#about').firstChild) renderAbout();
    if (r !== 'papers') window.scrollTo({ top: 0 });
    closeFilters();
  }
  function onHash() {
    var r = currentRoute();
    if (r === 'papers') {
      loadFromHash();
      $('#searchBox').value = S.q;
      setRoute('papers');
      refresh();
      if (S.open && BY_KEY[S.open]) openPaper(S.open, true); else if (!S.open && $('#drawer').classList.contains('open')) closeDrawerQuiet();
    } else setRoute(r);
  }
  function closeDrawerQuiet() { $('#drawer').classList.remove('open'); $('#scrim').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); }
  function closeFilters() { $('#sidebar').classList.remove('open'); }

  /* ------------------------------------------------------------------ hero stats */
  function renderStats() {
    var withPdf = ALL.filter(function (p) { return p.pdf; }).length;
    var items = [[ALL.length, 'studies reviewed'], [3, 'punishment types'], [3, 'application scenarios'], [4, 'evaluation lenses'], [DEEP.length, 'analysed in depth'], [withPdf, 'PDFs to read']];
    $('#stats').innerHTML = items.map(function (i) { return '<div class="stat"><b>' + i[0] + '</b><span>' + i[1] + '</span></div>'; }).join('');
  }

  /* ------------------------------------------------------------------ events */
  function bind() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      var stop = t.closest('[data-stop]');
      var bib = t.closest('[data-bibkey]');
      if (bib) { e.stopPropagation(); copy(BY_KEY[bib.dataset.bibkey].bibtex, 'BibTeX copied'); return; }
      if (stop) { e.stopPropagation(); return; }
      var tab = t.closest('.tab'); if (tab) { location.hash = '#/' + tab.dataset.route; return; }
      var op = t.closest('[data-open]'); if (op) { openPaper(op.dataset.open); return; }
      var cl = t.closest('[data-clear]'); if (cl) { S[cl.dataset.clear].clear(); refresh(); return; }
      var chip = t.closest('[data-chip]');
      if (chip) {
        var k = chip.dataset.chip;
        if (k === 'q') { S.q = ''; $('#searchBox').value = ''; } else if (k === 'year') { S.yMin = null; S.yMax = null; } else S[k].delete(chip.dataset.val);
        refresh(); return;
      }
      var yq = t.closest('[data-y0]'); if (yq) { S.yMin = parseInt(yq.dataset.y0, 10); S.yMax = parseInt(yq.dataset.y1, 10); refresh(); return; }
      var th = t.closest('th[data-sort]');
      if (th) { var s = th.dataset.sort; S.sort = (s === 'year-desc' && S.sort === 'year-desc') ? 'year-asc' : s; refresh(); return; }
      var cell = t.closest('[data-go-type]'); if (cell) { goPapers({ type: [cell.dataset.goType], scen: [cell.dataset.goScen] }); return; }
      var dl = t.closest('[data-dl]');
      if (dl) { if (dl.dataset.dl === 'csv') download('web3-punishment-papers.csv', toCsv(ALL), 'text/csv;charset=utf-8'); else download('web3-punishment-papers.json', JSON.stringify(DATA, null, 1), 'application/json'); return; }
      if (t.closest('[data-action="reset"]')) { resetAll(); return; }
      if (!t.closest('.menu')) $('#colMenu').hidden = true;
    });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === '/' && !typing) { e.preventDefault(); if (currentRoute() !== 'papers') location.hash = '#/papers'; $('#searchBox').focus(); return; }
      if (e.key === 'Escape') {
        if ($('#drawer').classList.contains('open')) closeDrawer();
        else if (document.activeElement === $('#searchBox') && S.q) { S.q = ''; $('#searchBox').value = ''; refresh(); }
        closeFilters(); $('#colMenu').hidden = true; return;
      }
      if ($('#drawer').classList.contains('open') && !typing) {
        if (e.key === 'ArrowRight') stepPaper(1);
        if (e.key === 'ArrowLeft') stepPaper(-1);
      }
      if ((e.key === 'Enter' || e.key === ' ') && (e.target.matches('tr[data-open], .pcard[data-open]'))) { e.preventDefault(); openPaper(e.target.dataset.open); }
    });
    document.addEventListener('change', function (e) {
      var cb = e.target.closest('input[type=checkbox][data-facet]');
      if (cb) { toggleFacet(cb.dataset.facet, cb.value); }
    });

    var sb = $('#searchBox'), tmr;
    sb.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { S.q = sb.value.trim(); refresh(); }, 120); });
    $('#sortSel').addEventListener('change', function (e) { S.sort = e.target.value; refresh(); });
    $('#viewTable').addEventListener('click', function () { S.view = 'table'; refresh(); });
    $('#viewCards').addEventListener('click', function () { S.view = 'cards'; refresh(); });
    $('#resetBtn').addEventListener('click', resetAll);
    ['yearMin', 'yearMax'].forEach(function (id) {
      $('#' + id).addEventListener('change', function () {
        var a = parseInt($('#yearMin').value, 10), b = parseInt($('#yearMax').value, 10);
        S.yMin = isNaN(a) ? null : a; S.yMax = isNaN(b) ? null : b; refresh();
      });
    });
    $('#closeBtn').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', function () { closeDrawer(); closeFilters(); });
    $('#prevBtn').addEventListener('click', function () { stepPaper(-1); });
    $('#nextBtn').addEventListener('click', function () { stepPaper(1); });
    $('#filterToggle').addEventListener('click', function () { $('#sidebar').classList.toggle('open'); });
    $('#dlCsv').addEventListener('click', function () { download('web3-punishment-papers-' + stamp() + '.csv', toCsv(VISIBLE), 'text/csv;charset=utf-8'); toast(VISIBLE.length + ' papers exported'); });
    $('#dlBib').addEventListener('click', function () { download('web3-punishment-papers-' + stamp() + '.bib', VISIBLE.map(function (p) { return p.bibtex; }).join('\n\n')); toast(VISIBLE.length + ' entries exported'); });
    $('#dlJson').addEventListener('click', function () { download('web3-punishment-papers-' + stamp() + '.json', JSON.stringify(VISIBLE, null, 1), 'application/json'); toast(VISIBLE.length + ' papers exported'); });
    $('#ctaBib').addEventListener('click', function () { download('web3-punishment-all.bib', ALL.map(function (p) { return p.bibtex; }).join('\n\n')); toast('All ' + ALL.length + ' BibTeX entries'); });
    $('#ctaBrowse').addEventListener('click', function (e) { e.preventDefault(); $('#papers-list').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('#dashToggle').addEventListener('click', function () {
      S.dash = !S.dash; $('#dash').hidden = !S.dash;
      this.textContent = S.dash ? 'Hide charts' : 'Show charts'; this.setAttribute('aria-expanded', S.dash);
    });
    $('#colBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var m = $('#colMenu'); m.hidden = !m.hidden; this.setAttribute('aria-expanded', !m.hidden);
    });
    $('#colMenu').innerHTML = COLS.filter(function (c) { return !c.always; }).map(function (c) {
      return '<label class="opt"><input type="checkbox" data-col="' + c.id + '"' + (c.on ? ' checked' : '') + '><span class="name">' + esc(c.label) + '</span></label>';
    }).join('');
    $('#colMenu').addEventListener('change', function (e) {
      var c = COLS.filter(function (x) { return x.id === e.target.dataset.col; })[0]; if (c) { c.on = e.target.checked; renderResults(); }
    });
    $('#themeBtn').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pp-theme', next); } catch (e) {}
      setThemeIcon(); buildCharts(); updateCharts();
      if (!$('#insights').hidden) renderInsights();
    });
    window.addEventListener('hashchange', onHash);
  }
  function setThemeIcon() {
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    $('#themeIcon').innerHTML = light
      ? '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'
      : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  }

  /* ------------------------------------------------------------------ init */
  function init() {
    $('#repoLink').href = META.repo;
    $('#footer').innerHTML = 'Companion site for <b>' + esc(META.title) + '</b>. Data built ' + esc(META.generated || '') + ' from the survey repository, Zotero library and paper tables. PDFs remain the property of their publishers.';
    renderStats(); renderYearQuick(); bind(); buildCharts(); setThemeIcon();
    onHash();
  }
  init();
})();
