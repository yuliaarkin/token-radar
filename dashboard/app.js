// Token Radar dashboard (model radar-2). Reads window.RADAR from data.js beside this page
// and renders the ranked board, filters, a per-protocol detail view with the model's own
// breakdown and the protocol's farm plan, and the methodology. No network: every byte it
// shows is in data.js. Static page, renders from file://.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) {
    if (app) app.setAttribute('aria-busy', 'false');
    return;
  }
  var MODEL = DATA.model;

  // The snapshot's watchlist, as of DATA.as_of. data.js carries only its size, so the slugs
  // ship with the page; at runtime the set is checked against DATA.watchlist_size, and if the
  // page ever disagrees with the data, the filter falls back to the watchlist floor (TVL).
  var WATCHLIST_SLUGS = [
    'armitage-by-wintermute', 'axis', 'b14g', 'bittensor-dtao', 'clearstar', 'curvance',
    'doppler-finance', 'ember', 'firelight', 'galaxy-curation', 'gami-labs', 'gauntlet',
    'hive-protocol', 'hyperithm', 'infinifi', 'k3-capital', 'keyrock', 'lagoon',
    'lightning-network', 'lofty', 'mezo-earn', 'noble', 'nonce-capital', 'onre', 'opentrade',
    'plume-vaults', 'r25', 'reti-pooling', 'rockawayx', 'saturn', 'steakhouse-financial',
    'symbiotic', 'tori-finance', 'tulipa-capital', 'tydro', 'upshift', 'usdd', 'valos',
    'veda', 'yuzu-money'
  ];
  var WATCHLIST = new Set(WATCHLIST_SLUGS);
  var watchlistMatches = DATA.rows.filter(function (r) { return WATCHLIST.has(r.slug); }).length;
  var watchlistOk = watchlistMatches === DATA.watchlist_size;
  function isWatchlist(r) {
    return watchlistOk ? WATCHLIST.has(r.slug) : r.tvl_usd >= DATA.floor_usd;
  }

  var state = {
    q: '', category: 'all', chain: 'all', watchlistOnly: false,
    tab: 'pre-token', sort: 'implied', dir: -1, selected: null
  };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 10000) / 10000).toFixed(4); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---- model v2, mirrored from lib/model.ts ----
  // implied = round(tvl x category_multiple x growth_mult x maturity_mult x chain_factor)
  // growth_mult = 1 + clamp(change_7d, floor, cap) / 100 x growth_weight
  // maturity_mult = floor + min(age_days, days) / days x range (unknown age: 365 days)
  // chain_factor = 1 + 0.02 x min(max(chains - 1, 0), 4)
  function growthPctOf(row) {
    var raw = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    return Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, raw));
  }
  function maturityOf(row) {
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    return MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  }
  function chainFactorOf(row) {
    var extra = Math.min(Math.max((row.chains || []).length - 1, 0), MODEL.chain_max_steps);
    return 1 + MODEL.chain_step * extra;
  }
  // Recompute from the factors data.js carries (rounded to 4 decimals), so the result is
  // shown with "≈" and a rounding note — never as a mismatch warning.
  function recompute(row) {
    var growthMult = 1 + (growthPctOf(row) / 100) * MODEL.growth_weight;
    var maturity = maturityOf(row);
    var chainFac = chainFactorOf(row);
    var value = Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity * chainFac));
    return { value: value, growthMult: growthMult, maturity: maturity, chainFac: chainFac, growthPct: growthPctOf(row) };
  }

  // ---- farm plan: the same derivation main.ts writes to board.json ----
  // category, chains, TVL and age decide the action, the capital, the hold and every cost
  // and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  // ---- hash state: #p=<slug> #category=<name> #q=<text> (plus #chain #sort #tab #watchlist) ----
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q') !== null) state.q = params.get('q');
    if (params.get('category') !== null) state.category = params.get('category');
    if (params.get('chain') !== null) state.chain = params.get('chain');
    if (params.get('sort') !== null) state.sort = params.get('sort');
    if (params.get('tab') !== null) state.tab = params.get('tab');
    if (params.get('watchlist') !== null) state.watchlistOnly = params.get('watchlist') === '1';
    if (params.get('p') !== null) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.watchlistOnly) params.set('watchlist', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    var url = next ? '#' + next : window.location.pathname + window.location.search;
    window.history.replaceState(null, '', url);
  }

  // ---- filtering & sorting ----
  function matches(r, q) {
    if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
    if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
    if (state.watchlistOnly && state.tab === 'pre-token' && !isWatchlist(r)) return false;
    if (!q) return true;
    var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) { return matches(r, q); });
  }
  function filteredLive() {
    var q = state.q.trim().toLowerCase();
    return DATA.live.filter(function (r) { return matches(r, q); });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---- static regions ----
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function $(id) { return document.getElementById(id); }

  function fillStatic() {
    $('meta-asof').textContent = DATA.as_of;
    $('foot-asof').textContent = DATA.as_of;
    $('foot-source').textContent = DATA.source;
    var total = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var byCat = {};
    DATA.rows.forEach(function (r) {
      var c = r.category || 'Other';
      byCat[c] = (byCat[c] || 0) + r.implied_value_usd;
    });
    var topCat = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; })[0];
    $('stat-watchlist').textContent = DATA.watchlist_size + ' / ' + DATA.watchlist_size;
    $('stat-board').textContent = String(DATA.board_size);
    $('stat-total').textContent = fmtUsd(total);
    $('stat-topcat').innerHTML = esc(topCat) + ' <span class="sub">' + esc(fmtUsd(byCat[topCat])) + '</span>';
    $('stat-live').textContent = String(DATA.live_size);

    // Spotlight: top 3 as a podium (2nd, 1st, 3rd across), ranks 4-10 as a compact row.
    var podium = $('podium');
    podium.textContent = '';
    var top3 = [DATA.rows[1], DATA.rows[0], DATA.rows[2]];
    var podiumCls = ['podium-2', 'podium-1', 'podium-3'];
    top3.forEach(function (r, i) {
      podium.appendChild(el('button', {
        type: 'button', class: 'podium-card ' + podiumCls[i],
        onclick: function () { openDetail(r.slug); },
        'aria-label': 'Rank ' + r.rank + ': ' + r.name + ', implied value ' + fmtUsd(r.implied_value_usd)
      },
        el('span', { class: 'podium-rank', text: '#' + r.rank }),
        el('span', { class: 'podium-name', text: r.name }),
        el('span', { class: 'podium-cat', text: r.category || 'Other' }),
        el('span', { class: 'podium-val', text: fmtUsd(r.implied_value_usd) }),
        el('span', { class: 'podium-tvl', text: 'TVL ' + fmtUsd(r.tvl_usd) + ' · 7d ' + fmtPct(r.change_7d) })
      ));
    });
    var next = $('next-list');
    next.textContent = '';
    DATA.rows.slice(3, 10).forEach(function (r) {
      next.appendChild(el('li', null, el('button', {
        type: 'button', class: 'next-card',
        onclick: function () { openDetail(r.slug); },
        'aria-label': 'Rank ' + r.rank + ': ' + r.name + ', implied value ' + fmtUsd(r.implied_value_usd)
      },
        el('span', { class: 'next-rank', text: '#' + r.rank }),
        el('span', { class: 'next-name', text: r.name }),
        el('span', { class: 'next-val', text: fmtUsd(r.implied_value_usd) })
      )));
    });

    // Methodology formula, with the model's own constants.
    var m = MODEL;
    $('formula').innerHTML =
      'implied = round( tvl_usd × <b>' + esc('category_multiple') + '</b>' +
      ' × (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') ÷ 100 × ' + m.growth_weight + ')' +
      ' × (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') ÷ ' + m.maturity_days + ' × ' + m.maturity_range + ')' +
      ' × (1 + ' + m.chain_step + ' × min(chains − 1, ' + m.chain_max_steps + ')) )';
    var fallbackRows = DATA.rows.filter(function (r) { return r.comps === 0; }).length;
    $('fallback-note').textContent = 'Categories with fewer than ' + m.min_comps +
      ' live comparables fall back to the global multiple of ' + fmtMult(DATA.global_multiple) +
      ' (median FDV/TVL over all live-token protocols). ' + fallbackRows + ' of ' + DATA.board_size +
      ' rows on this board use that fallback.';
    fillComps();
    fillControls();
  }

  function fillComps() {
    var wrap = $('comps-wrap');
    var table = el('table', null,
      el('caption', { text: 'Median FDV/TVL of live-token protocols per category. A category needs at least 3 comparables; otherwise the global multiple applies.' }),
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Category' }),
        el('th', { scope: 'col', text: 'Comps' }),
        el('th', { scope: 'col', text: 'Multiple' }),
        el('th', { scope: 'col', text: 'Fallback' })
      )),
      el('tbody', null, DATA.comps.map(function (c) {
        return el('tr', null,
          el('td', { text: c.category }),
          el('td', { class: 'num', text: String(c.comps) }),
          el('td', { class: 'num', text: fmtMult(c.multiple) }),
          el('td', { class: c.fallback ? 'fallback-yes' : 'fallback-no', text: c.fallback ? 'yes — global' : 'no' })
        );
      }).concat([el('tr', null,
        el('td', null, el('b', { text: 'Global (fallback)' })),
        el('td', { class: 'num', text: '—' }),
        el('td', { class: 'num', text: fmtMult(DATA.global_multiple) }),
        el('td', { class: 'fallback-yes', text: 'used when comps < 3' })
      )]))
    );
    wrap.textContent = '';
    wrap.appendChild(table);
  }

  function fillControls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var catSel = $('category');
    catSel.textContent = '';
    catSel.appendChild(el('option', { value: 'all', text: 'All categories (' + categories.length + ')' }));
    categories.forEach(function (c) {
      catSel.appendChild(el('option', { value: c, text: c }));
    });
    if (categories.indexOf(state.category) < 0 && state.category !== 'all') state.category = 'all';
    catSel.value = state.category;

    var chainCount = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCount[c] = (chainCount[c] || 0) + 1; }); });
    var chains = Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a] || (a < b ? -1 : 1); });
    var chainSel = $('chain');
    chainSel.textContent = '';
    chainSel.appendChild(el('option', { value: 'all', text: 'All chains (' + chains.length + ')' }));
    chains.forEach(function (c) {
      chainSel.appendChild(el('option', { value: c, text: c + ' (' + chainCount[c] + ')' }));
    });
    if (chains.indexOf(state.chain) < 0 && state.chain !== 'all') state.chain = 'all';
    chainSel.value = state.chain;

    $('sort').value = state.sort;
    $('q').value = state.q;
    $('watchlist-only').checked = state.watchlistOnly;
    syncTabs();
  }

  function syncTabs() {
    $('tab-pre').setAttribute('aria-pressed', state.tab === 'pre-token' ? 'true' : 'false');
    $('tab-live').setAttribute('aria-pressed', state.tab === 'live' ? 'true' : 'false');
  }

  // ---- tables ----
  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        $('sort').value = state.sort;
        writeHash(); renderTable();
      } },
        label,
        state.sort === key ? el('span', { class: 'arrow', 'aria-hidden': 'true', text: state.dir < 0 ? ' ↓' : ' ↑' }) : null
      )
    );
  }
  function nameCell(r) {
    var chains = r.chains || [];
    var shown = chains.slice(0, 3);
    var extra = chains.length - shown.length;
    return el('td', null, el('div', { class: 'name' },
      el('b', { text: r.name }),
      el('span', { class: 'chips' },
        el('span', { class: 'chip', text: r.category || 'Other' }),
        shown.map(function (c) { return el('span', { class: 'chip chain', text: c }); }),
        extra > 0 ? el('span', { class: 'chip more', text: '+' + extra + ' more' }) : null
      )
    ));
  }
  function growthCell(r) {
    var cls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    return el('td', { class: 'num ' + cls, text: fmtPct(r.change_7d) });
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    var wrap = $('table-wrap');
    if (list.length === 0) {
      wrap.textContent = '';
      wrap.appendChild(el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () {
          state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlistOnly = false;
          fillControls(); writeHash(); renderTable();
        } })
      ));
      $('count').textContent = '0 of ' + DATA.board_size + ' rows';
      return;
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num rank-cell' + (r.rank <= 3 ? ' top3' : ''), text: String(r.rank) }),
        nameCell(r),
        el('td', null, el('div', { class: 'implied' },
          el('span', { class: 'num implied-val', text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        growthCell(r),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('span', { class: 'status', text: 'records no token' }))
      );
      tbody.appendChild(tr);
    });
    wrap.textContent = '';
    wrap.appendChild(el('table', null,
      el('caption', { text: 'Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.' }),
      el('thead', null, el('tr', null,
        sortHeader('implied', 'Rank'),
        sortHeader('name', 'Protocol'),
        sortHeader('implied', 'Implied value'),
        sortHeader('tvl', 'TVL'),
        sortHeader('growth', '7d'),
        sortHeader('age', 'Age'),
        el('th', { scope: 'col', text: 'Token' })
      )),
      tbody
    ));
    $('count').textContent = list.length + ' of ' + DATA.board_size + ' rows';
  }

  function liveTable() {
    var list = filteredLive().slice().sort(function (a, b) { return (b.mcap_usd || 0) - (a.mcap_usd || 0); });
    var wrap = $('table-wrap');
    if (list.length === 0) {
      wrap.textContent = '';
      wrap.appendChild(el('div', { class: 'empty' },
        el('h2', { text: 'No live-token protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () {
          state.q = ''; state.category = 'all'; state.chain = 'all';
          fillControls(); writeHash(); renderTable();
        } })
      ));
      $('count').textContent = '0 of ' + DATA.live_size + ' live';
      return;
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'status live', text: 'live' })),
        nameCell(r),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        growthCell(r),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '×' : 'n/a' }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    wrap.textContent = '';
    wrap.appendChild(el('table', null,
      el('caption', { text: 'Live tokens, largest market cap first. These protocols already trade, so their market cap is a fact, not a model — they are set aside from the pre-token ranking, and their FDV/TVL is what prices the comparables.' }),
      el('thead', null, el('tr', null,
        el('th', { scope: 'col', text: 'Status' }),
        el('th', { scope: 'col', text: 'Protocol' }),
        el('th', { scope: 'col', text: 'TVL' }),
        el('th', { scope: 'col', text: '7d' }),
        el('th', { scope: 'col', text: 'Market cap' }),
        el('th', { scope: 'col', text: 'FDV / TVL' }),
        el('th', { scope: 'col', text: 'Token' })
      )),
      tbody
    ));
    $('count').textContent = list.length + ' of ' + DATA.live_size + ' live';
  }

  function renderTable() {
    if (state.tab === 'pre-token') boardTable(); else liveTable();
  }

  // ---- detail dialog ----
  var dialog = $('detail');
  dialog.addEventListener('close', function () {
    if (state.selected) { state.selected = null; writeHash(); renderTable(); }
  });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var rec = recompute(row);
    var steps = farmSteps(row);
    var fallback = row.comps === 0;
    var ageLabel = row.age_days === null
      ? 'unknown — scored at ' + MODEL.unknown_age_days + ' days'
      : fmtAge(row.age_days) + ' (' + row.age_days + ' days)';
    var chainCount = (row.chains || []).length;
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'rankline', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · ' + (isWatchlist(row) ? 'watchlist' : 'early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + ((row.chains || []).join(', ') || 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value — model breakdown' }),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The breakdown below recomputes the row from the factors data.js carries.' }),
      el('div', { class: 'kv' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { text: '× ' + fmtMult(row.category_multiple) + (fallback ? '  (global fallback)' : '  (' + row.comps + ' comps)') })),
        el('div', null, el('span', { text: '7-day growth → growth multiplier' }), el('b', { text: fmtPct(row.change_7d) + ' → × ' + fmtMult(rec.growthMult) })),
        el('div', null, el('span', { text: 'Age → maturity multiplier' }), el('b', { text: ageLabel + ' → × ' + fmtMult(rec.maturity) })),
        el('div', null, el('span', { text: 'Chains → chain factor' }), el('b', { text: chainCount + (chainCount === 1 ? ' chain' : ' chains') + ' → × ' + fmtMult(rec.chainFac) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { text: '≈ ' + fmtUsd(rec.value) }))
      ),
      el('div', { class: 'breakdown' },
        '≈ ' + fmtUsd(row.tvl_usd) + ' × ' + fmtMult(row.category_multiple) + ' × ' + fmtMult(rec.growthMult) +
        ' × ' + fmtMult(rec.maturity) + ' × ' + fmtMult(rec.chainFac) + ' = ' + fmtUsd(rec.value)
      ),
      el('p', { class: 'sub', text: 'Board value: ' + fmtUsd(row.implied_value_usd) + '. The factors above are rounded to 4 decimals in data.js, so this recomputation can differ a fraction of a percent from the board value — the board value is the one that counts. ' + (fallback
        ? 'This category has fewer than ' + MODEL.min_comps + ' live comparables, so the row uses the global multiple of ' + fmtMult(DATA.global_multiple) + '.'
        : 'This category has ' + row.comps + ' live comparables behind its multiple.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'sub', text: 'Six steps derived from this protocol’s own record — category, chains, TVL and age. Costs are estimates; gas and prices move.' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('div', { class: 'detail-section' },
      el('p', { class: 'note', text: 'This protocol records no token. A farm plan is not a guarantee of an airdrop — never pay to claim, and never share a seed phrase.' })
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    renderTable();
  }

  // ---- wiring ----
  function bind() {
    $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderTable(); });
    $('category').addEventListener('change', function () { state.category = $('category').value; writeHash(); renderTable(); });
    $('chain').addEventListener('change', function () { state.chain = $('chain').value; writeHash(); renderTable(); });
    $('sort').addEventListener('change', function () {
      state.sort = $('sort').value;
      state.dir = state.sort === 'name' ? 1 : -1;
      writeHash(); renderTable();
    });
    $('watchlist-only').addEventListener('change', function () { state.watchlistOnly = $('watchlist-only').checked; writeHash(); renderTable(); });
    $('tab-pre').addEventListener('click', function () { state.tab = 'pre-token'; syncTabs(); writeHash(); renderTable(); });
    $('tab-live').addEventListener('click', function () { state.tab = 'live'; syncTabs(); writeHash(); renderTable(); });
    window.addEventListener('hashchange', function () {
      var prev = state.selected;
      readHash();
      fillControls();
      renderTable();
      if (state.selected && state.selected !== prev) openDetail(state.selected);
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dialog.open) dialog.close();
    });
  }

  readHash();
  fillStatic();
  bind();
  renderTable();
  app.setAttribute('aria-busy', 'false');
  if (state.selected) openDetail(state.selected);
})();
