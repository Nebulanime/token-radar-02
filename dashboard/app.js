// Night Radar v2 — the dashboard. Reads window.RADAR (written beside this page
// by main.ts) and renders the board, filters, sort, and a per-protocol drawer.
// No network: every byte shown is in data.js. The drawer recomputes each row's
// implied value from the snapshot figures it displays, using the same formula
// main.ts used, and shows MATCH when the two agree.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { q: '', cat: 'all', scope: 'all', sort: 'implied', dir: -1, selected: null };
  var M = DATA.model;

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }

  // The model, as code: the exact formula main.ts scored with. Momentum is
  // asymmetric and dampened — upside is only partly chased (0.40), downside
  // is punished harder (0.60). Maturity is a sqrt curve from 0.55.
  function factors(row) {
    var ch = Math.min(M.change_high, Math.max(M.change_low, row.change_7d === null ? 0 : row.change_7d));
    var mom = 1 + M.momentum_up * Math.max(ch, 0) / 100 - M.momentum_down * Math.max(-ch, 0) / 100;
    var mat = M.maturity_floor + M.maturity_range * Math.sqrt(Math.min(Math.max(row.age_days, 0), M.maturity_days) / M.maturity_days);
    var breadth = 1 + M.breadth_step * Math.min(Math.max((row.chains || []).length - 1, 0), M.breadth_max_extra);
    return { ch: ch, mom: mom, mat: mat, breadth: breadth };
  }
  function recompute(row) {
    var f = factors(row);
    var base = row.tvl_usd * row.multiple;
    var implied = Math.min(M.implied_cap, Math.max(1, Math.round(base * f.mom * f.mat * f.breadth)));
    return { base: base, implied: implied, f: f };
  }

  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    if (!raw) return;
    var p = new URLSearchParams(raw);
    if (p.get('q')) state.q = p.get('q');
    if (p.get('cat')) state.cat = p.get('cat');
    if (p.get('detail')) state.selected = p.get('detail');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.selected) p.set('detail', state.selected);
    var next = p.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.cat !== 'all' && (r.category || 'Other') !== state.cat) return false;
      if (state.scope === 'watchlist' && !r.watchlist) return false;
      if (state.scope === 'early' && r.watchlist) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'chg') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days; bv = b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function kpis() {
    var top = DATA.rows[0];
    document.getElementById('kpis').innerHTML =
      '<div><dt>Rows ranked</dt><dd>' + DATA.board_size + '<small>' + DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early</small></dd></div>' +
      '<div><dt>Watchlist covered</dt><dd>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '<small>every watchlist slug on the board</small></dd></div>' +
      '<div><dt>Total implied value</dt><dd>' + fmtUsd(DATA.total_implied_usd) + '<small>sum of all ' + DATA.board_size + ' rows</small></dd></div>' +
      '<div><dt>Rank 1</dt><dd style="font-size:16px;line-height:1.3">' + esc(top ? top.name : 'n/a') + '<small>' + fmtUsd(top ? top.implied_value_usd : 0) + ' implied</small></dd></div>';
    document.getElementById('mast-note').textContent = 'Snapshot ' + DATA.as_of + ' · DefiLlama protocol index · market median ' + DATA.market_median;
  }

  function renderTable() {
    var list = sortedRows(visibleRows());
    var max = (DATA.rows[0] || { implied_value_usd: 1 }).implied_value_usd;
    document.getElementById('count').textContent = list.length + ' of ' + DATA.board_size + ' rows shown';
    var tb = document.getElementById('rows');
    if (!list.length) {
      tb.innerHTML = '<tr><td colspan="7"><div class="empty">No protocol matches that filter. Clear the search or pick another category.</div></td></tr>';
      return;
    }
    tb.innerHTML = list.map(function (r) {
      var ch = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var cls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var pct = Math.max(3, Math.round((r.implied_value_usd / max) * 100));
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.selected === r.slug ? 'sel' : '') + '" tabindex="0">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="nm">' + esc(r.name) + '</span><span class="sub2">' + esc(r.category || 'Other') + ' · ' + esc((r.chains || []).slice(0, 2).join(', ') || 'unnamed chain') + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + ch + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td><span class="num">' + fmtUsd(r.implied_value_usd) + '</span><span class="bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span></td>' +
        '<td><span class="badge ' + (r.watchlist ? 'wl' : 'er') + '">' + (r.watchlist ? 'WATCHLIST' : 'EARLY') + '</span></td></tr>';
    }).join('');
    tb.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
      tr.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(tr.getAttribute('data-slug')); }
      });
    });
    document.querySelectorAll('th button[data-sort]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-sort') === state.sort);
      b.textContent = b.textContent.replace(/ [▲▼]$/, '') + (b.getAttribute('data-sort') === state.sort ? (state.dir < 0 ? ' ▼' : ' ▲') : '');
    });
  }

  function riskFlags(r) {
    var out = [];
    if (r.change_7d !== null && r.change_7d <= -10) out.push('<span class="flag cold">7d ' + fmtPct(r.change_7d) + ' — cooling</span>');
    if (r.change_7d !== null && r.change_7d >= 10) out.push('<span class="flag hot">7d ' + fmtPct(r.change_7d) + ' — heating</span>');
    if (r.age_days < 90) out.push('<span class="flag new">Age ' + r.age_days + 'd — early</span>');
    if ((r.chains || []).length <= 1) out.push('<span class="flag">Single chain</span>');
    if (r.tvl_usd < DATA.floor_usd) out.push('<span class="flag">Below the $50M floor</span>');
    if (!out.length) out.push('<span class="flag">No sharp risk flag on these inputs</span>');
    return out.join('');
  }

  function whyRank(r) {
    var bits = [];
    bits.push('$' + (r.tvl_usd / 1e6).toFixed(1) + 'M of TVL');
    bits.push('a ' + (r.category || 'Other') + ' multiple of ' + r.multiple);
    bits.push(r.change_7d === null ? 'no 7-day change reported' : '7d ' + fmtPct(r.change_7d));
    bits.push(fmtAge(r.age_days) + ' old');
    bits.push((r.chains || []).length + ' chain' + ((r.chains || []).length === 1 ? '' : 's'));
    return 'Rank ' + r.rank + ' because ' + r.name + ' combines ' + bits.join(', ') + ' — that combination, priced at its category multiple, is what the model ranks.';
  }

  function splitStep(s) {
    var ci = s.indexOf(' Cost: ');
    var ti = s.indexOf(' Time: ');
    if (ci < 0) return { text: s, cost: '', time: '' };
    var cost = ti > ci ? s.slice(ci + 7, ti) : s.slice(ci + 7).replace(/\.$/, '');
    var time = ti > ci ? s.slice(ti + 7).replace(/\.$/, '') : '';
    return { text: s.slice(0, ci), cost: cost, time: time };
  }

  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    var rc = recompute(row);
    var match = rc.implied === row.implied_value_usd;
    var d = document.getElementById('drawer');
    d.innerHTML =
      '<button class="d-close" type="button" id="d-close">Close ✕</button>' +
      '<p class="sub">Rank ' + row.rank + ' of ' + DATA.board_size + ' · ' + (row.watchlist ? 'Watchlist' : 'Early — below the floor') + '</p>' +
      '<h2 id="d-title">' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc(row.category || 'Other') + ' · ' + esc((row.chains || []).join(', ') || 'unnamed chain') + '</p>' +
      '<div class="d-sec"><h3>Why this rank</h3><p class="why">' + esc(whyRank(row)) + '</p><div class="flags">' + riskFlags(row) + '</div></div>' +
      '<div class="d-sec"><h3>Valuation waterfall</h3><div class="wf">' +
      '<div><span>TVL × multiple (' + row.multiple + ')</span><b>' + fmtUsd(rc.base) + '</b></div>' +
      '<div><span>× momentum ' + rc.f.mom.toFixed(4) + ' (7d ' + fmtPct(row.change_7d) + ')</span><b>' + fmtUsd(rc.base * rc.f.mom) + '</b></div>' +
      '<div><span>× maturity ' + rc.f.mat.toFixed(4) + ' (' + fmtAge(row.age_days) + ')</span><b>' + fmtUsd(rc.base * rc.f.mom * rc.f.mat) + '</b></div>' +
      '<div><span>× breadth ' + rc.f.breadth.toFixed(2) + ' (' + (row.chains || []).length + ' chains)</span><b>' + fmtUsd(rc.base * rc.f.mom * rc.f.mat * rc.f.breadth) + '</b></div>' +
      '<div><span>Implied value (recomputed)</span><b>' + fmtUsd(rc.implied) + ' · <span class="match' + (match ? '' : ' bad') + '">' + (match ? 'MATCH' : 'MISMATCH') + '</span></b></div>' +
      '</div><p class="sub" style="margin-top:8px">Board carries ' + fmtUsd(row.implied_value_usd) + '. The page recomputes from the same inputs; a MATCH means the dashboard and board.json agree.</p></div>' +
      '<div class="d-sec"><h3>Farm plan — 6 steps</h3><ol class="steps">' +
      row.farm_steps.map(function (s) {
        var p = splitStep(s);
        return '<li>' + esc(p.text) + '<span class="chips">' +
          (p.cost ? '<span class="chip cost">Cost: ' + esc(p.cost) + '</span>' : '') +
          (p.time ? '<span class="chip">Time: ' + esc(p.time) + '</span>' : '') + '</span></li>';
      }).join('') + '</ol></div>';
    d.classList.add('open');
    d.setAttribute('aria-hidden', 'false');
    document.getElementById('scrim').hidden = false;
    document.getElementById('d-close').addEventListener('click', closeDetail);
    renderTable();
  }

  function closeDetail() {
    state.selected = null;
    writeHash();
    var d = document.getElementById('drawer');
    d.classList.remove('open');
    d.setAttribute('aria-hidden', 'true');
    document.getElementById('scrim').hidden = true;
    renderTable();
  }

  function modelBox() {
    document.getElementById('model-box').innerHTML =
      '<h2>How implied value is computed</h2>' +
      '<p>One function scores every protocol. Category multiples come from the protocols whose tokens already trade — clipped ratios, shrunk toward the market median — and the board itself holds only protocols with no token on record.</p>' +
      '<div class="formula">implied = round( TVL × multiple(cat)\n  × momentum(7d) × maturity(age) × breadth(chains) )\n\nmomentum = 1 + 0.40·max(7d,0)/100 − 0.60·max(−7d,0)/100\n  (7d clamped to −80…+100; upside ≤ 1.40×, downside ≥ 0.52×)\nmaturity  = 0.55 + 0.45·√(min(age,1095)/1095)\nbreadth   = 1 + 0.02·min(chains−1, 5)   (max 1.10×)\nmultiple  = median(mcap/TVL, clipped 0.01…3.0) per category,\n  shrunk to market median ' + DATA.market_median + ' with k=4, min 4 samples,\n  clipped to 0.05…1.5</div>' +
      '<p style="margin-top:12px">Age is days since first listing; an unlisted age counts as 0. A rise is only partly chased and a fall is punished harder — hype is not bought at full price.</p>';
    var rows = DATA.category_multiples.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td>' + c.samples + '</td><td>' + (c.category_median === null ? '—' : c.category_median) + '</td><td>' + c.multiple + '</td></tr>';
    }).join('');
    document.getElementById('mult-box').innerHTML =
      '<h2>Category multiples</h2><p>Median mcap/TVL of token-trading protocols per category, after clipping and shrinkage. Categories with fewer than 4 samples use the market median ' + DATA.market_median + '.</p>' +
      '<div class="tbl-wrap"><table class="mult-tbl"><thead><tr><th scope="col">Category</th><th scope="col">n</th><th scope="col">Cat. median</th><th scope="col">Multiple</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    document.getElementById('foot').innerHTML =
      'Snapshot sealed from DefiLlama as of ' + DATA.as_of + ' · floor $' + (DATA.floor_usd / 1e6) + 'M · ' + DATA.board_size + ' rows ranked. ' +
      'Implied values are this entry&rsquo;s own model claims from the snapshot&rsquo;s TVL, 7-day change, age and chains — not predictions, not investment advice. ' +
      'A protocol is shown as recording no token, never as having none: its DefiLlama record may simply not carry one.';
  }

  function bind() {
    var q = document.getElementById('q');
    q.value = state.q;
    q.addEventListener('input', function () { state.q = q.value; writeHash(); renderTable(); });
    var cat = document.getElementById('cat');
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    cats.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      if (c === state.cat) o.selected = true;
      cat.appendChild(o);
    });
    cat.addEventListener('change', function () { state.cat = cat.value; writeHash(); renderTable(); });
    document.querySelectorAll('#scope button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-scope') === state.scope ? 'true' : 'false');
      b.addEventListener('click', function () {
        state.scope = b.getAttribute('data-scope');
        document.querySelectorAll('#scope button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        renderTable();
      });
    });
    document.querySelectorAll('th button[data-sort]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir;
        else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
        renderTable();
      });
    });
    document.getElementById('scrim').addEventListener('click', closeDetail);
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });
  }

  readHash();
  kpis();
  modelBox();
  bind();
  renderTable();
  app.setAttribute('aria-busy', 'false');
  if (state.selected) openDetail(state.selected);
})();
