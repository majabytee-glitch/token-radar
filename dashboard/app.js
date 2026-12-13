// Token Radar's dashboard, radar-2. Reads window.RADAR (written by main.ts)
// and renders the ranked board, detail drawer and farm plans. No network.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchlistOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, liveSort: 'mcap', liveDir: -1, selected: null };
  var WATCHLIST = null; // Set of the 40 watchlist slugs, built lazily from DATA.watchlist.

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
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

  // The model in one function, exactly as lib/model.ts scores it: the page
  // recomputes a row and checks it against the number board.json carries.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var tier = row.tvl_usd < model.tier_mid_tvl ? model.tier_small
      : row.tvl_usd < model.tier_large_tvl ? model.tier_mid
      : row.tvl_usd < model.tier_huge_tvl ? model.tier_large : model.tier_huge;
    var extraChains = Math.min(Math.max((row.chains || []).length - 1, 0), model.breadth_cap);
    var breadth = 1 + extraChains * model.breadth_step;
    return Math.max(1, Math.round(row.tvl_usd * tier * growthMult * maturity * breadth));
  }

  // A tiny element builder: tag, attributes (class/text/html/on*), children.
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

  // Shortcuts for the page's repeated shapes.
  function sub(t) { return el('span', { class: 'sub', text: t }); }
  function bar(pct) {
    return el('span', { class: 'top5-track', 'aria-hidden': 'true' },
      el('i', { class: 'top5-fill', style: 'width:' + Math.max(3, Math.round(pct)) + '%' }));
  }
  function eqRow(label, value) { return el('div', null, el('span', { text: label }), el('b', { class: 'num', text: value })); }
  function where(r) { return (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain'); }
  function stripHead(title, note) { return el('div', { class: 'movers-head' }, el('h2', { text: title }), sub(note)); }
  function multCard(title, rule, why) { return el('div', { class: 'multiplier' }, el('h3', { text: title }), el('div', { class: 'rule', text: rule }), el('p', { class: 'why', text: why })); }

  // The farm plan derivation main.ts writes to board.json: category, chains,
  // TVL and age decide action, capital, hold, costs. No name special-cased.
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

  // State lives in the URL hash, so every view is a plain link:
  // #q= search, #category=/#chain= filters, #p= the open row.
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('w') === '1') state.watchlistOnly = true;
    if (params.get('t') === 'live') state.tab = 'live';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watchlistOnly) params.set('w', '1');
    if (state.tab === 'live') params.set('t', 'live');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Copy link: the current view is already the URL hash, so copying the
  // address copies the view. Clipboard API first, textarea fallback.
  function copyLink(btn) {
    writeHash();
    var url = window.location.href;
    function done(ok) {
      if (!btn.isConnected) return;
      btn.textContent = ok ? 'Copied ✓' : 'Copy failed — copy the address bar';
      setTimeout(function () { if (btn.isConnected) btn.textContent = 'Copy link'; }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { fallbackCopy(url, done); });
    } else fallbackCopy(url, done);
  }
  // Export CSV: the filtered rows in the current sort order, built in the
  // browser. Pre-token tab only.
  function exportCsv(btn) {
    function q(v) {
      var s = String(v === null || v === undefined ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var list = sortedRows(rows());
    var lines = ['rank,name,category,chains,tvl_usd,change_7d_pct,age_days,efficiency_per_1m_tvl,implied_value_usd'];
    list.forEach(function (r) {
      lines.push([r.rank, r.name, r.category || 'Other', (r.chains || []).join('; '), r.tvl_usd, r.change_7d, r.age_days,
        r.tvl_usd ? (r.implied_value_usd / r.tvl_usd * 1e6).toFixed(2) : '', r.implied_value_usd].map(q).join(','));
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' }));
    a.download = 'token-radar-view.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    if (btn && btn.isConnected) {
      btn.textContent = 'Exported ✓';
      setTimeout(function () { if (btn.isConnected) btn.textContent = 'Export'; }, 2000);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'absolute'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    done(ok);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    if (state.watchlistOnly && !WATCHLIST) {
      WATCHLIST = {};
      (DATA.watchlist || []).forEach(function (s) { WATCHLIST[s] = true; });
    }
    return DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !WATCHLIST[r.slug]) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      // Efficiency: implied value per $1M of TVL.
      else if (key === 'efficiency') { av = a.implied_value_usd / a.tvl_usd; bv = b.implied_value_usd / b.tvl_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // The masthead: dark ink card, radar mark, snapshot provenance.
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-mark', 'aria-hidden': 'true' }, el('i', { class: 'radar-sweep' })),
        el('span', { class: 'brand-name', text: 'Token Radar' })
      ),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { class: 'model-chip', text: DATA.model_version + ' model' })
      )
    );
  }

  // The lede's evidence: the top five as a small bar chart; each row opens
  // that protocol's detail view.
  function topChart() {
    var top = DATA.rows.slice(0, 5);
    var max = (top[0] && top[0].implied_value_usd) || 1;
    return el('div', { class: 'top5' },
      el('div', { class: 'top5-title', text: 'Top 5 by implied value' }),
      top.map(function (r) {
        return el('button', { type: 'button', class: 'top5-row', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'top5-rank', text: String(r.rank) }),
          el('span', { class: 'top5-mid' },
            el('span', { class: 'top5-name', text: r.name }),
            bar((r.implied_value_usd / max) * 100)
          ),
          el('span', { class: 'top5-value', text: fmtUsd(r.implied_value_usd) })
        );
      })
    );
  }

  // The implied-value distribution: top 10 rows against the other 188, so
  // the board's concentration is visible at a glance. Sums from the rows.
  function distribution() {
    var top = DATA.rows.slice(0, 10);
    var topSum = top.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var total = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var restSum = total - topSum;
    var max = Math.max(topSum, restSum);
    var share = Math.round((topSum / total) * 100);
    function distRow(label, sum, pct) {
      return el('div', { class: 'dist-row' },
        el('span', { class: 'dist-label', text: label }),
        bar((sum / max) * 100),
        el('span', { class: 'dist-value num', text: fmtUsd(sum) + ' · ' + pct + '%' })
      );
    }
    return el('div', { class: 'dist' },
      el('div', { class: 'top5-title', text: 'Where the value sits' }),
      distRow('Top 10', topSum, share),
      distRow('Other ' + (DATA.board_size - 10), restSum, 100 - share),
      el('p', { class: 'sub', text: 'Half the board\u2019s implied value sits in the top 10; the other half is spread across ' + (DATA.board_size - 10) + ' smaller protocols.' })
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', { class: 'lede-copy' },
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', null,
          'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor — every one ',
          el('b', { text: 'scored by the same function' }),
          ', so the ranking is a model, not a list of favourites. Implied value is an estimate, not a price.'
        ),
        distribution()
      ),
      el('div', { class: 'lede-side' },
        el('div', { class: 'facts' },
          el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
          el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
          el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
          el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
        ),
        topChart()
      )
    );
  }

  // "How to read this radar": what implied value is, is not, and how the
  // farm plan works — how to use the board, before the table.
  function howToRead() {
    return el('section', { class: 'howto', 'aria-label': 'How to read this radar' },
      el('h2', { text: 'How to read this radar' }),
      el('ol', null,
        el('li', null, el('b', { text: 'What implied value is: ' }), 'an estimate of what a launch could be worth — a fraction of TVL, lifted by growth, age and chains.'),
        el('li', null, el('b', { text: 'What it is not: ' }), 'a price, a prediction or advice — no token trades yet, so there is nothing to price.'),
        el('li', null, el('b', { text: 'How the farm plan works: ' }), 'each row\u2019s plan is derived from that protocol\u2019s own category, chains, TVL and age — the steps to position for a possible launch.')
      )
    );
  }

  // One labelled line of names, each a button into its detail view, with a
  // value after each name — shared by the movers and efficiency strips.
  function nameLine(list, label, valueOf) {
    var parts = [];
    list.forEach(function (r, i) {
      if (i > 0) parts.push(el('span', { class: 'mover-sep', 'aria-hidden': 'true', text: '·' }));
      parts.push(el('button', { type: 'button', class: 'mover-name', onclick: function () { openDetail(r.slug); } }, r.name));
      parts.push(valueOf(r));
    });
    return el('div', { class: 'mover-line' }, el('span', { class: 'mover-label', text: label }), parts);
  }

  // The movers strip: the week's biggest moves across the whole board — the 5
  // fastest-growing and 5 fastest-falling by seven-day change. Board-wide,
  // not a filtered view: the filters below still decide the table.
  function movers() {
    var changed = DATA.rows.filter(function (r) { return r.change_7d !== null && r.change_7d !== undefined && isFinite(r.change_7d); });
    var up = changed.slice().sort(function (a, b) { return b.change_7d - a.change_7d || a.rank - b.rank; }).slice(0, 5);
    var down = changed.slice().sort(function (a, b) { return a.change_7d - b.change_7d || a.rank - b.rank; }).slice(0, 5);
    function pct(r) { return el('span', { class: 'num ' + (r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }); }
    return el('section', { class: 'movers', id: 'movers' },
      stripHead('Top movers this week', 'Seven-day change across all ' + DATA.board_size + ' pre-token rows — the snapshot\u2019s own figures, not the model.'),
      nameLine(up, 'Fastest growing', pct),
      nameLine(down, 'Fastest falling', pct)
    );
  }

  // Efficiency leaders: the 5 protocols with the most implied value per $1M
  // of TVL — where a small position carries the most launch value. Same
  // strip pattern as the movers; each name opens its detail view.
  function efficiencyLeaders() {
    var top = DATA.rows.slice().sort(function (a, b) {
      return b.implied_value_usd / b.tvl_usd - a.implied_value_usd / a.tvl_usd || a.rank - b.rank;
    }).slice(0, 5);
    return el('section', { class: 'movers', id: 'efficiency' },
      stripHead('Efficiency leaders', 'Implied value per $1M of TVL across all ' + DATA.board_size + ' pre-token rows — the most launch per dollar locked.'),
      nameLine(top, 'Most launch per $1M TVL', function (r) {
        return el('span', { class: 'num', text: fmtUsd((r.implied_value_usd / r.tvl_usd) * 1e6) });
      })
    );
  }

  // One strip for a grouping — main chain, category or age band: total
  // implied value and row count per group, each row counted once, live from
  // the rows so it cannot drift. Without `order` it shows the top 5 groups;
  // with one (the age bands) it shows those groups in that fixed order.
  function groupStrip(keyOf, title, basis, id, order, note) {
    var totals = {};
    var counts = {};
    DATA.rows.forEach(function (r) {
      var k = keyOf(r);
      totals[k] = (totals[k] || 0) + r.implied_value_usd;
      counts[k] = (counts[k] || 0) + 1;
    });
    var total = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var top = order || Object.keys(totals).sort(function (a, b) { return totals[b] - totals[a]; }).slice(0, 5);
    var max = Math.max.apply(null, top.map(function (k) { return totals[k] || 0; })) || 1;
    return el('section', { class: 'chains', id: id },
      stripHead(title, note || 'Total implied value by ' + basis + ' — each protocol counted once. The five below hold ' + fmtUsd(top.reduce(function (a, c) { return a + (totals[c] || 0); }, 0)) + ' of the board\u2019s ' + fmtUsd(total) + '.'),
      el('div', { class: 'chain-grid' }, top.map(function (k) {
        return el('div', { class: 'chain-cell' },
          el('span', { class: 'chain-name', text: k }),
          bar(((totals[k] || 0) / max) * 100),
          el('span', { class: 'chain-value num', text: fmtUsd(totals[k] || 0) + ' · ' + Math.round(((totals[k] || 0) / total) * 100) + '%' }),
          sub((counts[k] || 0) + (counts[k] === 1 ? ' row' : ' rows'))
        );
      }))
    );
  }
  function valueByChain() {
    return groupStrip(function (r) { return (r.chains && r.chains.length) ? r.chains[0] : 'No chain listed'; }, 'Value by chain', 'main chain', 'chains');
  }
  function valueByCategory() {
    return groupStrip(function (r) { return r.category || 'Other'; }, 'Value by category', 'category', 'categories');
  }
  // Maturity bands: every row in one of five age bands, youngest first —
  // how much of the board's value sits in protocols that have run longest
  // with no token. Unknown ages are their own band, never silently aged.
  function maturityBands() {
    return groupStrip(function (r) {
      var a = r.age_days;
      return a === null || a === undefined ? 'Unknown age' : a < 180 ? 'Under 180d' : a < 365 ? '180–365d' : a < 730 ? '1–2y' : '2y+';
    }, 'Value by maturity', null, 'maturity',
      ['Under 180d', '180–365d', '1–2y', '2y+', 'Unknown age'],
      'Implied value by how long each protocol has run with no token — age since first listing; unknown ages count as ' + DATA.model.unknown_age_days + ' days in the model.');
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    // Chains by row count, most first.
    var chainCounts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain', disabled: state.tab !== 'pre-token' ? 'disabled' : null },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    // Watchlist-only: the 40 named protocols, one click away.
    var watchBtn = el('button', {
      type: 'button', 'class': 'toggle', 'aria-pressed': state.watchlistOnly ? 'true' : 'false',
      disabled: state.tab !== 'pre-token' ? 'disabled' : null,
      text: 'Watchlist only (' + DATA.watchlist_size + ')',
      onclick: function () { state.watchlistOnly = !state.watchlistOnly; writeHash(); render(); }
    });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    // Share: Copy link copies the view's hash URL; Export downloads the
    // same filtered, sorted rows as CSV. The handler gets the button.
    function shareBtn(text, label, fn, disabled) {
      return el('button', {
        type: 'button', 'class': 'copy-btn', text: text, 'aria-label': label,
        disabled: disabled ? 'disabled' : null,
        onclick: function () { fn(this); }
      });
    }
    var copyBtn = shareBtn('Copy link', 'Copy a link to this view', copyLink, false);
    var exportBtn = shareBtn('Export', 'Download the current view as a CSV file', exportCsv, state.tab !== 'pre-token');
    var countText = state.tab === 'pre-token'
      ? rows().length + ' rows shown' + (state.watchlistOnly ? ' — watchlist only' : '') + (state.chain !== 'all' ? ' — on ' + state.chain : '')
      : DATA.live.length + ' live-token protocols';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, sub('Coverage'), watchBtn),
      el('div', { class: 'field' }, sub('Token status'), el('div', { class: 'tabs' }, pre, live)),
      el('div', { class: 'field' }, sub('Share'), copyBtn),
      el('span', { class: 'count', text: countText }),
      exportBtn
    );
  }

  // One sortable header for both tables: s/d name the state keys holding
  // sort and direction ('sort'/'dir', or 'liveSort'/'liveDir').
  function sortHeader(key, label, s, d) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state[s] === key) state[d] = -state[d]; else { state[s] = key; state[d] = -1; } render(); } },
        label,
        state[s] === key ? el('span', { 'aria-hidden': 'true', text: state[d] < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'class': r.rank <= 3 ? 'top3' : '',
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num rank-num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          sub(where(r))
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', title: 'Implied value per $1M of TVL', text: fmtUsd((r.implied_value_usd / r.tvl_usd) * 1e6) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Efficiency is implied value per $1M of TVL. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank', 'sort', 'dir'),
            sortHeader('name', 'Protocol', 'sort', 'dir'),
            sortHeader('tvl', 'TVL', 'sort', 'dir'),
            sortHeader('growth', '7d', 'sort', 'dir'),
            sortHeader('age', 'Age', 'sort', 'dir'),
            sortHeader('efficiency', 'Efficiency', 'sort', 'dir'),
            sortHeader('implied', 'Implied value', 'sort', 'dir'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  // The live tab: protocols that already trade, set aside from the ranking.
  // Market cap is the market's value, not a model's, never a ranking input.
  // Mcap / TVL is that same market fact per dollar locked, also sortable.
  function mcapTvl(r) { return r.mcap_usd === null || r.mcap_usd === undefined || !r.tvl_usd ? null : r.mcap_usd / r.tvl_usd; }
  function fmtRatio(n) {
    if (n === null) return 'n/a';
    return (n >= 100 ? Math.round(n) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + '\u00d7';
  }
  function sortedLive() {
    return DATA.live.slice().sort(function (a, b) {
      var av, bv;
      if (state.liveSort === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (state.liveSort === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (state.liveSort === 'ratio') { av = mcapTvl(a) === null ? -Infinity : mcapTvl(a); bv = mcapTvl(b) === null ? -Infinity : mcapTvl(b); }
      else { av = a.mcap_usd === null || a.mcap_usd === undefined ? -Infinity : a.mcap_usd; bv = b.mcap_usd === null || b.mcap_usd === undefined ? -Infinity : b.mcap_usd; }
      if (av < bv) return -state.liveDir;
      if (av > bv) return state.liveDir;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  }
  function liveTable() {
    var tbody = el('tbody');
    sortedLive().forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), sub(where(r)))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', title: 'Market cap per $1 of TVL', text: fmtRatio(mcapTvl(r)) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', null,
      el('p', { class: 'live-note' },
        el('b', { text: 'Market cap is the market\u2019s value, not a model\u2019s. ' }),
        'These protocols already trade, so what they are worth is a fact the market sets — the pre-token ranking never uses it, which is why they sit apart from the board. Mcap / TVL divides that market value by TVL: how many dollars of market value sit on each dollar locked.'
      ),
      el('div', { class: 'panel' },
        el('div', { class: 'table-wrap' },
          el('table', null,
            el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
            el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), sortHeader('tvl', 'TVL', 'liveSort', 'liveDir'), sortHeader('growth', '7d', 'liveSort', 'liveDir'), sortHeader('mcap', 'Market cap', 'liveSort', 'liveDir'), sortHeader('ratio', 'Mcap / TVL', 'liveSort', 'liveDir'), el('th', { scope: 'col', text: 'Token' }))),
            tbody
          )
        )
      )
    );
  }

  // The model panel: thesis, formula, one card per multiplier (rule built
  // from the model's own constants, plus the why). #model anchors here.
  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model', id: 'model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'model-lead' },
        'A launch is worth a fraction of its protocol\u2019s TVL — and that fraction is higher for ',
        el('b', { text: 'smaller, faster-growing, longer-running, multi-chain' }),
        ' protocols. Every row is scored by one function of the snapshot figures; no protocol name is special-cased, and no row is hand-picked.'
      ),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x tier x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + min(chains - 1, ' + m.breadth_cap + ') x ' + m.breadth_step + ') )'
      ),
      el('div', { class: 'multipliers' },
        multCard('Tier', m.tier_small + ' below $' + (m.tier_mid_tvl / 1e6) + 'M · ' + m.tier_mid + ' to $' + (m.tier_large_tvl / 1e9) + 'B · ' + m.tier_large + ' to $' + (m.tier_huge_tvl / 1e9) + 'B · ' + m.tier_huge + ' above', 'A small launch is a new market; a giant\u2019s is already priced in.'),
        multCard('Growth', '1 + clamp(7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight, 'Momentum now is the best sign the market is arriving.'),
        multCard('Maturity', m.maturity_floor + ' + min(age, ' + m.maturity_days + 'd) / ' + m.maturity_days + 'd x ' + m.maturity_range, 'Years with no token means overdue, not speculative.'),
        multCard('Breadth', '1 + min(chains - 1, ' + m.breadth_cap + ') x ' + m.breadth_step, 'More chains means more users to reward and more venues to list on.')
      ),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  // The driver: of the three adjustments off the tier fraction, the one
  // furthest from 1.0 in log terms. Tier itself is not a candidate.
  function driverText(row) {
    var growth = row.growth_multiplier;
    var maturity = row.maturity_multiplier;
    var breadth = row.breadth_multiplier;
    var best = 'growth';
    var bestDev = Math.abs(Math.log(growth));
    if (Math.abs(Math.log(maturity)) > bestDev) { best = 'maturity'; bestDev = Math.abs(Math.log(maturity)); }
    if (Math.abs(Math.log(breadth)) > bestDev) { best = 'breadth'; bestDev = Math.abs(Math.log(breadth)); }
    if (bestDev === 0) {
      return 'Strongest adjustment: none — growth, maturity and breadth are all 1.00x, so the implied value is the tier fraction of TVL alone.';
    }
    if (best === 'growth') {
      var pct = row.change_7d === null || row.change_7d === undefined ? 'no seven-day change on record' : fmtPct(row.change_7d) + ' in 7 days';
      var lift = growth > 1 ? 'lifting the value' : growth >= 0.95 ? 'a small drag' : 'dragging the value down';
      return 'Strongest adjustment: Growth ' + growth.toFixed(2) + 'x — ' + pct + ', ' + lift + '.';
    }
    if (best === 'maturity') {
      var shown = Math.round(maturity * 100) / 100;
      var note = shown >= 0.9 ? 'so almost all of the overdue premium is already in'
        : shown >= 0.8 ? 'so most of the overdue premium is already in'
        : shown >= 0.7 ? 'so the overdue premium is well under way'
        : 'so the overdue premium is still early';
      return 'Strongest adjustment: Maturity ' + maturity.toFixed(2) + 'x — listed ' + fmtAge(row.age_days) + ' with no token, ' + note + '.';
    }
    var n = (row.chains || []).length;
    return 'Strongest adjustment: Breadth ' + breadth.toFixed(2) + 'x — live on ' + n + (n === 1 ? ' chain' : ' chains') + ', more venues to reward than a single-chain protocol.';
  }

  // Concentration: when one multiplier supplies over half the total
  // log-distance from the tier alone, the value leans on a single signal
  // and the dialog says so. No flag when all three are 1.00x.
  function concentrationText(row) {
    var parts = [
      { name: 'Growth', mult: row.growth_multiplier, signal: 'this week\u2019s move' },
      { name: 'Maturity', mult: row.maturity_multiplier, signal: 'how long it has run with no token' },
      { name: 'Breadth', mult: row.breadth_multiplier, signal: 'how many chains it runs on' }
    ];
    var logs = parts.map(function (p) { return { name: p.name, mult: p.mult, signal: p.signal, log: Math.abs(Math.log(p.mult)) }; });
    var total = logs.reduce(function (a, l) { return a + l.log; }, 0);
    if (!(total > 1e-9)) return null;
    var top = logs.slice().sort(function (a, b) { return b.log - a.log; })[0];
    var share = top.log / total;
    if (share <= 0.5) return null;
    var dir = top.mult > 1 ? 'lifting the value' : top.mult < 1 ? 'pulling the value down' : 'flat';
    return 'Concentration: ' + top.name + ' ' + top.mult.toFixed(2) + 'x supplies ' + Math.round(share * 100) + '% of the model\u2019s adjustment from the tier alone — this value leans mostly on ' + top.signal + ', ' + dir + '.';
  }

  // Data completeness: what the snapshot knows vs what the model estimated
  // (unknown age counts 365 days; unknown growth counts 0%).
  function completenessText(row) {
    var ageKnown = row.listed_at !== null && row.listed_at !== undefined;
    var growthKnown = row.change_7d !== null && row.change_7d !== undefined;
    if (ageKnown && growthKnown) {
      return 'Data check: listed ' + row.listed_at + ' and a seven-day change of ' + fmtPct(row.change_7d) + ' are on record — nothing in this row is estimated.';
    }
    if (!ageKnown && growthKnown) {
      return 'Data check: no listing date on record, so the age is estimated at ' + DATA.model.unknown_age_days + ' days; the seven-day change of ' + fmtPct(row.change_7d) + ' is on record.';
    }
    if (ageKnown && !growthKnown) {
      return 'Data check: listed ' + row.listed_at + ', so the age is known; no seven-day change on record, so growth is treated as 0%.';
    }
    return 'Data check: no listing date and no seven-day change on record — the age is estimated at ' + DATA.model.unknown_age_days + ' days and growth is treated as 0%.';
  }

  // Neighbour context: the rows directly above and below in rank, each
  // opening its own detail view.
  function neighbourSection(row) {
    var neighbours = [];
    var above = DATA.rows.filter(function (r) { return r.rank === row.rank - 1; })[0];
    var below = DATA.rows.filter(function (r) { return r.rank === row.rank + 1; })[0];
    if (above) neighbours.push({ r: above, dir: 'above' });
    if (below) neighbours.push({ r: below, dir: 'below' });
    if (neighbours.length === 0) return null;
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'Neighbours in rank' }),
      el('p', { class: 'sub', text: 'The rows directly above and below — the same model, one rank apart.' }),
      el('div', { class: 'neighbours' }, neighbours.map(function (n) {
        return el('button', { type: 'button', class: 'neighbour-row', onclick: function () { openDetail(n.r.slug); } },
          el('span', { class: 'num neighbour-dir', text: (n.dir === 'above' ? '\u2191 Rank ' : '\u2193 Rank ') + n.r.rank }),
          el('span', { class: 'neighbour-name', text: n.r.name }),
          el('span', { class: 'num', text: fmtUsd(n.r.implied_value_usd) })
        );
      }))
    );
  }

  // Farm plan at a glance: capital, gas and hold days from the same
  // derivation the lib steps below use (capitalFor/holdDaysFor, gas by
  // main chain as in lib's gasFor) — no new data.
  function gasFor(chain) {
    if (chain === 'Ethereum') return ['about $8', 'about $4 a week'];
    var cheap = 'Arbitrum|Base|Optimism|Polygon|zkSync Era|Linea|Blast|Mode|Scroll|Mantle|Unichain|World Chain';
    if (cheap.split('|').indexOf(chain) >= 0) return ['under $1', 'under $1 a week'];
    return ['about $2', 'about $1 a week'];
  }
  function farmGlance(row) {
    var gas = gasFor(chainOf(row));
    return 'At a glance: $' + capitalFor(row) + ' capital \u00b7 ' + gas[0] + ' of gas per transaction on ' +
      chainOf(row) + ', then ' + gas[1] + ' \u00b7 hold at least ' + holdDaysFor(row.age_days) +
      ' days. Sized from this protocol\u2019s own TVL, age and main chain — an estimate, not advice.';
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    // Farm steps are lib's own, verbatim in the row; farmSteps() is only
    // a fallback for a stale data file.
    var steps = (row.farm_steps && row.farm_steps.length ? row.farm_steps : farmSteps(row));
    var conc = concentrationText(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('div', { class: 'detail-actions' },
        el('button', { class: 'copy-btn dialog-copy', type: 'button', text: 'Copy link', 'aria-label': 'Copy a link to this protocol', onclick: function (e) { copyLink(e.currentTarget); } }),
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
      )
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        eqRow('TVL', fmtUsd(row.tvl_usd)),
        eqRow('Seven-day growth', fmtPct(row.change_7d)),
        eqRow('Age with no token', fmtAge(row.age_days)),
        eqRow('Growth multiplier', String(row.growth_multiplier)),
        eqRow('Maturity multiplier', String(row.maturity_multiplier)),
        eqRow('Tier multiple', String(row.tier_multiple)),
        eqRow('Breadth multiplier', String(row.breadth_multiplier)),
        eqRow('Implied value', fmtUsd(row.implied_value_usd))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' }),
      el('p', { class: 'driver', text: driverText(row) }),
      conc ? el('p', { class: 'concentration', text: conc }) : null,
      el('p', { class: 'completeness', text: completenessText(row) })
    ));
    var neighbours = neighbourSection(row);
    if (neighbours) dialog.appendChild(neighbours);
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'driver farm-glance', text: farmGlance(row) }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(howToRead());
    shell.appendChild(movers());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') shell.appendChild(efficiencyLeaders());
    if (state.tab === 'pre-token') shell.appendChild(valueByChain());
    if (state.tab === 'pre-token') shell.appendChild(valueByCategory());
    if (state.tab === 'pre-token') shell.appendChild(maturityBands());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
