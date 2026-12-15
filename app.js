(function () {
  'use strict';

  // カテゴリの線アイコン（Lucide。icons/ の SVG）。データの絵文字は使わない
  var CAT_IC = {
    'ごはん': 'utensils', '小籠包': 'utensils', 'タピオカ・ドリンク': 'cup-soda', '観光': 'landmark',
    'カフェ': 'coffee', '夜市': 'moon-star', 'その他': 'map-pin',
    'スイーツ': 'cake-slice', 'ドリンク': 'cup-soda', 'お土産・買い物': 'shopping-bag', 'デート': 'heart'
  };
  var FEAT_IC = { maokong: 'cable-car' };
  var FEAT_ZH = { maokong: '貓空', jiufen: '九份', shifen: '十分', nightmarket: '夜市', chinese: '旅遊中文' };
  var CAT_ORDER = ['ごはん', 'スイーツ', 'ドリンク', 'カフェ', '観光', 'お土産・買い物', '夜市', 'デート', 'その他'];
  var GROUP_ORDER = ['台北のエリア', '台北近郊', '夜市', '地方'];
  var DEV = /[?&]dev=1/.test(location.search);
  var BASE = DEV ? '_dev/' : 'data/';
  var AREAS = {
    '台北': { c: [25.04, 121.54], z: 12 },
    '九份': { c: [25.1095, 121.845], z: 15 }
  };
  var TAIWAN = { c: [23.7, 121.0], z: 7 };

  var $ = function (id) { return document.getElementById(id); };
  var state = { all: [], cat: 'すべて', kind: 'すべて', seen: 'all', q: '', area: 'すべて', min: 0, view: 'list', metro: true,
    showAll: false, mapIds: null, mapLabel: '', sq: '', moods: [], dish: null };
  var PAGE = 30, listLimit = PAGE, listKey = '', curItems = [];
  var dishes = [];
  var dict = { groups: [], moods: [], quick: [] };
  var THIN_Z = 13, thinOn = null, baseKind = '';
  var STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
  var BASE_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
    '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> ' +
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  var map = null, layer = null, markers = {};
  var metroRenderer = null, metroData = null, spots = [], metroGroup = null, metroLayers = [];
  var spotStories = {}, guideData = null;
  var wideMq = window.matchMedia ? window.matchMedia('(min-width:900px)') : { matches: false };
  function isWide() { return !!wideMq.matches; }
  var METRO_MINZ = 11;

  function ic(name, cls) { return el('i', 'ic ic-' + name + (cls ? ' ' + cls : '')); }
  function icHtml(name) { return '<i class="ic ic-' + name + '"></i>'; }
  function catIc(cat) { return CAT_IC[cat] || 'map-pin'; }
  function kata(s) { return s.replace(/[\u3041-\u3096]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); }); }
  // 全角半角・大文字小文字・ひらがな/カタカナの違いを無視して比べる
  function norm(t) { return kata(String(t == null ? '' : t).normalize('NFKC').toLowerCase()); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function starStr(n) {
    n = Math.max(0, Math.min(5, Math.round(+n || 0)));
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  }
  // ★は意図して付けた店だけ（stars が null の店は★を出さない）
  function hasStar(p) { return p.stars != null && (+p.stars || 0) > 0; }
  function grp(p) {
    var s = hasStar(p) ? Math.round(+p.stars) : 0;
    if (s >= 5) return 0;
    if (s === 4) return 1;
    if (s >= 2) return 2;
    if (!s) return p.visited ? 3 : 4;
    return 5;
  }
  function starCls(n) { return 's' + Math.max(0, Math.min(5, Math.round(+n || 0))); }
  function safeUrl(p) {
    if (p.gmaps_url && /^https?:\/\//i.test(p.gmaps_url)) return p.gmaps_url;
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.lat + ',' + p.lng);
  }

  // ---------- データ読み込み ----------
  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }
  function load() {
    return fetchJson(BASE + 'places.json').catch(function () {
      return DEV ? fetchJson('data/places.json') : Promise.reject();
    }).catch(function () {
      return fetchJson('data/places.sample.json').then(function (d) { d._sample = true; return d; });
    });
  }
  function loadExtra() {
    var a = fetchJson(BASE + 'metro.geojson').then(function (d) {
      if (d && Array.isArray(d.features)) metroData = d;
    }).catch(function () {});
    var b = fetchJson(BASE + 'spots.json').then(function (d) {
      if (Array.isArray(d)) spots = d.filter(function (x) {
        return x && x.name && typeof x.lat === 'number' && typeof x.lng === 'number';
      });
    }).catch(function () {});
    var c = fetchJson(BASE + 'spot_stories.json').then(function (d) {
      if (d && typeof d === 'object' && !Array.isArray(d)) spotStories = d;
    }).catch(function () {});
    var dd = fetchJson('data/search_dict.json').then(prepDict).catch(function () {});
    var ds = fetchJson(BASE + 'dishes.json').then(function (d) {
      if (Array.isArray(d)) dishes = d.filter(function (x) { return x && x.id && x.name; })
        .sort(function (a, b) { return (+a.order || 0) - (+b.order || 0); });
    }).catch(function () {});
    var g = fetchJson(BASE + 'guide.json').then(function (d) {
      if (d && Array.isArray(d.sections) && d.sections.length) guideData = d;
    }).catch(function () {});
    return Promise.all([a, b, c, g, dd, ds]).then(mergeDishDict);
  }
  function normalize(arr) {
    if (!Array.isArray(arr)) throw new Error('not array');
    return arr.filter(function (p) {
      return p && typeof p.lat === 'number' && typeof p.lng === 'number' && p.name;
    });
  }

  // ---------- 検索（辞書で言い換えを展開） ----------
  function prepDict(d) {
    if (!d || !Array.isArray(d.groups)) return;
    d.groups.forEach(function (g) {
      g._w = (g.words || []).map(norm);
      g._t = (g.text || []).map(norm);
    });
    (d.moods || []).forEach(function (m) { m._t = (m.text || []).map(norm); });
    dict = { groups: d.groups, moods: d.moods || [], quick: d.quick || [] };
    buildSearchUI();
  }
  // dishes.json の名前・言い換えを辞書に取り込む（料理名で引けるように）
  function mergeDishDict() {
    if (!dishes.length) return;
    dishes.forEach(function (d) {
      var words = [d.name, d.name_zh].concat(d.aliases || []).filter(Boolean);
      var txt = [d.name, d.name_zh].filter(function (x) { return x && String(x).length >= 2; });
      dict.groups.push({ id: 'dish-' + d.id, label: d.name, words: words, dish: [d.id],
        _w: words.map(norm), _t: txt.map(norm) });
    });
    dict._ph = null;
    buildSearchUI();
  }
  function hayOf(p) {
    if (!p._h) p._h = norm([p.name, p.name_zh, p.category, p.kind, p.area, p.district, p.comment, p.memo, p.story].join('\n'));
    return p._h;
  }
  function flagOn(p, f) {
    if (f === 'fav') return !!p.fav;
    if (f === 'classic') return !!p.classic;
    if (f === 'visited') return !!p.visited;
    if (f === 'star5') return (+p.stars || 0) >= 5;
    return false;
  }
  function ruleMatch(p, r, h) {
    if (r.min_stars && (+p.stars || 0) < r.min_stars) return false;
    if (r.category && r.category.indexOf(p.category) >= 0) return true;
    if (r.kind && r.kind.indexOf(p.kind) >= 0) return true;
    var i;
    if (r.dish && p.dishes) for (i = 0; i < r.dish.length; i++) if (p.dishes.indexOf(r.dish[i]) >= 0) return true;
    if (r.flags) for (i = 0; i < r.flags.length; i++) if (flagOn(p, r.flags[i])) return true;
    if (r._t) for (i = 0; i < r._t.length; i++) if (r._t[i] && h.indexOf(r._t[i]) >= 0) return true;
    return false;
  }
  function groupsOf(tok) {
    return dict.groups.filter(function (g) {
      return g._w.some(function (w) { return w === tok || (tok.length >= 3 && w.indexOf(tok) === 0); });
    });
  }
  // 「night market」「hot pot」のような辞書の中の複数語は、空白で割らず1語として扱う
  function phrases() {
    if (!dict._ph) {
      var ph = [];
      dict.groups.forEach(function (g) { g._w.forEach(function (w) { if (/\s/.test(w) && ph.indexOf(w) < 0) ph.push(w); }); });
      dict._ph = ph.sort(function (x, y) { return y.length - x.length; });
    }
    return dict._ph;
  }
  function tokensOf(q) {
    var t = ' ' + norm(q).trim().replace(/\s+/g, ' ') + ' ', out = [];
    phrases().forEach(function (ph) {
      var i = t.indexOf(' ' + ph + ' ');
      if (i >= 0) { out.push(ph); t = t.slice(0, i) + ' ' + t.slice(i + ph.length + 2); }
    });
    return out.concat(t.trim().split(' ').filter(Boolean));
  }
  function tokenMatch(p, tok) {
    var h = hayOf(p);
    if (h.indexOf(tok) >= 0) return true;
    return groupsOf(tok).some(function (g) { return ruleMatch(p, g, h); });
  }
  function moodById(id) { return dict.moods.filter(function (m) { return m.id === id; })[0]; }
  function searchMatch(p, q, moodIds) {
    var toks = tokensOf(q);
    for (var i = 0; i < toks.length; i++) if (!tokenMatch(p, toks[i])) return false;
    var h = hayOf(p);
    for (var j = 0; j < (moodIds || []).length; j++) {
      var m = moodById(moodIds[j]);
      if (m && !ruleMatch(p, m, h)) return false;
    }
    return true;
  }
  // ★5 → ★4 → ★の無い行った店 → ★の無い気になる店 → ★1。中の順は sort_hint（画面には出さない）
  function byStars(a, b) {
    return grp(a) - grp(b) || (+b.sort_hint || 0) - (+a.sort_hint || 0) ||
      (a.stars_provisional ? 1 : 0) - (b.stars_provisional ? 1 : 0);
  }
  // 例: 「sweets」→ 「スイーツ・かき氷・豆花…も含めて探しています」
  function explain(q) {
    var out = [];
    tokensOf(q).forEach(function (t) {
      var names = [];
      groupsOf(t).forEach(function (g) {
        (g.category || []).concat(g.kind || []).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
        if (g.dish && g.label && names.indexOf(g.label) < 0) names.push(g.label);
      });
      if (names.length) out.push('「' + t + '」→ ' + names.join('・'));
    });
    return out.join(' ／ ');
  }

  // ---------- フィルタ ----------
  function matchQ(p) {
    if (!state.q.trim()) return true;
    return searchMatch(p, state.q, []);
  }
  function filtered() {
    if (state.mapIds) {
      return state.all.filter(function (p) { return state.mapIds[p.id]; }).sort(byStars);
    }
    return state.all.filter(function (p) {
      return (state.cat === 'すべて' || p.category === state.cat) &&
        (state.kind === 'すべて' || p.kind === state.kind) &&
        matchQ(p) &&
        (state.area === 'すべて' || p.area === state.area) &&
        (state.seen === 'all' || (state.seen === 'pick' ? !!p.line_pick : state.seen === 'visited' ? !!p.visited : !p.visited)) &&
        (!state.min || (hasStar(p) && (+p.stars || 0) >= state.min));
    }).sort(byStars);
  }

  function uniq(key) {
    var s = [];
    state.all.forEach(function (p) { if (p[key] && s.indexOf(p[key]) < 0) s.push(p[key]); });
    return s;
  }

  function syncSeg() {
    [].forEach.call($('seg').querySelectorAll('button'), function (b) {
      var on = b.dataset.seen === state.seen;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  // 題字: ホーム（一覧の先頭。絞り込み・検索・開いているシートを解除）
  function goHome() {
    state.mapIds = null; state.cat = 'すべて'; state.kind = 'すべて'; state.seen = 'all';
    state.q = ''; state.area = 'すべて'; state.min = 0; state.showAll = false;
    $('q').value = ''; $('sel-stars').value = '0';
    document.body.classList.remove('fopen');
    $('btn-fopen').setAttribute('aria-expanded', 'false');
    closeNear(); closeSheet(); closeWarp(); closeSpotStory();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    buildFilters();
    showList();
    $('list').scrollTop = 0;
    if (map && isWide()) map.setView(AREAS['台北'].c, AREAS['台北'].z);
    setChromeH();
  }

  function buildFilters() {
    var chips = $('chips-cat');
    chips.textContent = '';
    var cats = uniq('category');
    cats.sort(function (a, b) {
      var i = CAT_ORDER.indexOf(a), j = CAT_ORDER.indexOf(b);
      return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
    });
    ['すべて'].concat(cats).forEach(function (c) {
      var b = el('button', 'chip' + (c === state.cat ? ' on' : ''), c);
      b.onclick = function () { state.mapIds = null; state.cat = c; state.kind = 'すべて'; buildFilters(); render(); };
      chips.appendChild(b);
    });
    var kc = $('chips-kind');
    kc.textContent = '';
    var kinds = [];
    if (state.cat !== 'すべて') {
      state.all.forEach(function (p) {
        if (p.category === state.cat && p.kind && kinds.indexOf(p.kind) < 0) kinds.push(p.kind);
      });
    }
    kc.hidden = kinds.length < 1;
    if (kinds.length) {
      ['すべて'].concat(kinds).forEach(function (k) {
        var b = el('button', 'chip sub' + (k === state.kind ? ' on' : ''), k);
        b.onclick = function () { state.mapIds = null; state.kind = k; buildFilters(); render(); };
        kc.appendChild(b);
      });
    }
    var sel = $('sel-area');
    sel.textContent = '';
    ['すべて'].concat(uniq('area')).forEach(function (a) {
      var o = el('option', null, a === 'すべて' ? 'すべてのエリア' : a);
      o.value = a;
      if (a === state.area) o.selected = true;
      sel.appendChild(o);
    });
  }

  // ---------- カード ----------
  // 一言と思い出が同じ趣旨なら、思い出は出さない（文字の2文字組の重なりで判定。データは変えない）
  function bigrams(t) { var o = {}, n = 0; for (var i = 0; i < t.length - 1; i++) { var k = t.substr(i, 2); if (!o[k]) { o[k] = 1; n++; } } return { o: o, n: n }; }
  function plain(t) { return norm(t).replace(/[\s、。,.!！?？・「」『』（）()\-~〜…]/g, ''); }
  function storyDup(p) {
    var c = plain(p.comment || p.memo), t = plain(p.story);
    if (!c || !t) return false;
    var a = bigrams(c), b = bigrams(t), m = 0;
    if (!a.n || !b.n) return false;
    for (var k in a.o) if (b.o[k]) m++;
    return 2 * m / (a.n + b.n) >= 0.4;
  }
  function seal(cls, icon, text) {
    var e = el('span', 'seal' + (cls ? ' ' + cls : ''));
    if (icon) e.appendChild(ic(icon));
    e.appendChild(document.createTextNode(text));
    return e;
  }
  // ---------- 写真（data の photos。サムネイルは src の .jpg → -s.jpg、無ければ src） ----------
  function photosOf(o) {
    return Array.isArray(o && o.photos) ? o.photos.filter(function (x) { return x && typeof x.src === 'string' && x.src; }) : [];
  }
  function thumbUrl(x) { return /\.jpe?g$/i.test(x.src) ? x.src.replace(/\.jpe?g$/i, '-s.jpg') : x.src; }
  function httpUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u); }
  // thumb=true: 320px 版（4:3 の 320×240）／ false: 800px 版（800×600）。サムネが無ければ src に戻す
  function photoImg(x, thumb, alt) {
    var im = el('img');
    im.width = thumb ? 320 : 800; im.height = thumb ? 240 : 600;
    im.loading = 'lazy'; im.decoding = 'async';
    im.alt = alt || '';
    if (thumb) im.onerror = function () { im.onerror = null; im.src = x.src; };
    im.src = thumb ? thumbUrl(x) : x.src;
    return im;
  }
  // 店の写真 → 無ければ主な料理 dishes[0] の写真（dish: true）
  function placePhoto(p) {
    var a = photosOf(p)[0];
    if (a) return { ph: a, dish: false };
    var d = Array.isArray(p.dishes) && p.dishes.length ? dishById(p.dishes[0]) : null;
    var b = photosOf(d)[0];
    return b ? { ph: b, dish: true } : null;
  }
  // 横にスワイプする写真の帯。各写真の下に 作者・ライセンス・元ページ
  function photoStrip(list, label) {
    var wrap = el('div', 'ph-wrap');
    var strip = el('div', 'ph-strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', label || '写真');
    strip.tabIndex = 0;
    list.forEach(function (x) {
      var fig = el('figure', 'ph-fig');
      fig.appendChild(photoImg(x, false, x.caption || ''));
      var fc = el('figcaption', 'ph-cap');
      if (x.caption) fc.appendChild(el('span', 'ph-c', x.caption));
      var cr = el('span', 'ph-m');
      cr.appendChild(document.createTextNode(x.credit || ''));
      fc.appendChild(cr);
      var links = el('span', 'ph-l');
      if (x.license) {
        var la = el(httpUrl(x.license_url) ? 'a' : 'span', 'ph-a', x.license);
        if (httpUrl(x.license_url)) { la.href = x.license_url; la.target = '_blank'; la.rel = 'noopener'; }
        links.appendChild(la);
      }
      if (httpUrl(x.source_url)) {
        var sa = el('a', 'ph-a', '元ページ');
        sa.href = x.source_url; sa.target = '_blank'; sa.rel = 'noopener';
        links.appendChild(sa);
      }
      if (links.childNodes.length) fc.appendChild(links);
      fig.appendChild(fc);
      strip.appendChild(fig);
    });
    wrap.appendChild(strip);
    if (list.length > 1) {
      var cnt = el('span', 'ph-n', '1 / ' + list.length);
      cnt.setAttribute('aria-hidden', 'true');
      wrap.appendChild(cnt);
      strip.addEventListener('scroll', function () {
        var i = Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth));
        cnt.textContent = (Math.min(list.length - 1, Math.max(0, i)) + 1) + ' / ' + list.length;
      }, { passive: true });
    }
    return wrap;
  }

  // detail=false: 一覧用（短く。押すとシート）／ detail=true: シート用（全部）
  function cardBody(p, withMapBtn, rank, detail) {
    var body = el('div', 'body');
    var nm = el('p', 'name');
    var nb = el('button', 'name-btn');
    if (rank) nb.appendChild(el('span', 'rank', rank + '位'));
    nb.appendChild(document.createTextNode(p.name));
    nm.appendChild(nb);
    nb.onclick = function (e) { e.stopPropagation(); if (!detail) openSheet(p, true); };
    if (detail) { nb.disabled = true; nb.style.cursor = 'default'; }
    body.appendChild(nm);
    if (p.name_zh && plain(p.name_zh) !== plain(p.name)) { var z = el('div', 'zh', p.name_zh); z.lang = 'zh-Hant'; body.appendChild(z); }
    var meta = el('div', 'meta');
    if (p.category) meta.appendChild(ic(catIc(p.category)));
    var parts = [p.category, p.kind, p.area ? p.area + (p.district ? '・' + p.district : '') : '', p.classic ? '定番' : ''].filter(Boolean);
    meta.appendChild(document.createTextNode(parts.join(' · ')));
    if (p.season === 'summer') {
      meta.appendChild(document.createTextNode(' · '));
      meta.appendChild(ic('sun'));
      meta.appendChild(document.createTextNode('4〜10月の店'));
    }
    body.appendChild(meta);
    var marks = el('div', 'marks');
    if (p.line_pick) marks.appendChild(seal('pick', 'flame', 'イチオシ'));
    if (p.visited) marks.appendChild(seal('ok', 'check', '行った'));
    else marks.appendChild(seal('dim', 'bookmark', '気になる'));
    if ((+p.stars || 0) >= 5 || p.fav) marks.appendChild(seal('', 'stamp', 'お墨付き'));
    if (marks.childNodes.length) body.appendChild(marks);
    var note = p.comment || p.memo;
    if (note) {
      var q = el('blockquote', 'voice' + (detail ? '' : ' clamp'));
      q.style.marginLeft = '0'; q.style.marginRight = '0';
      q.appendChild(document.createTextNode(note));
      body.appendChild(q);
    }
    if (detail && p.story && !storyDup(p)) {
      var sb = el('aside', 'story');
      sb.appendChild(el('h4', null, '思い出'));
      sb.appendChild(el('p', null, String(p.story)));
      body.appendChild(sb);
    }
    var act = el('div', 'actions' + (detail ? '' : ' lite'));
    if (detail) {
      var ph = el('a', 'btn photo main');
      ph.href = safeUrl(p); ph.target = '_blank'; ph.rel = 'noopener noreferrer';
      ph.appendChild(ic('image'));
      ph.appendChild(el('span', null, 'Google マップで写真を見る'));
      act.appendChild(ph);
      var a = el('a', 'btn', 'Google マップで開く');
      a.href = safeUrl(p);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(ic('external-link'));
      act.appendChild(a);
    }
    if (withMapBtn) {
      var b = el('button', detail ? 'btn' : 'link');
      b.appendChild(ic('map')); b.appendChild(document.createTextNode('地図で見る'));
      b.onclick = function (e) { e.stopPropagation(); closeSheet(); showMap(); focusPlace(p); };
      act.appendChild(b);
    }
    if (act.childNodes.length) body.appendChild(act);
    return body;
  }
  // ★は左の数字で見せる（誌面の評点）
  function rateEl(p) {
    if (!hasStar(p)) {
      var q = el('div', 'rate none ' + (p.visited ? 'v' : 'w'));
      q.setAttribute('role', 'img');
      q.setAttribute('aria-label', p.visited ? '行った' : '気になる');
      q.appendChild(ic(p.visited ? 'check' : 'bookmark'));
      return q;
    }
    var n = Math.max(0, Math.min(5, Math.round(+p.stars || 0)));
    var r = el('div', 'rate ' + starCls(p.stars));
    r.setAttribute('role', 'img');
    r.setAttribute('aria-label', 'おすすめ度 5 のうち ' + n);
    r.appendChild(el('span', 'rn', String(n)));
    r.appendChild(ic('star-fill'));
    return r;
  }
  function cardEl(p, withMapBtn, rank, tag, detail) {
    var li = el(tag || 'li', 'card ' + (hasStar(p) ? starCls(p.stars) : 's0'));
    li.appendChild(rateEl(p));
    li.appendChild(cardBody(p, withMapBtn, rank, detail));
    var pp = detail ? null : placePhoto(p);
    if (pp) {
      li.classList.add('has-ph');
      var th = el('div', 'thumb');
      th.appendChild(photoImg(pp.ph, true, ''));
      if (pp.dish) th.appendChild(el('span', 'thumb-tag', '料理の写真'));
      li.appendChild(th);
    }
    if (!detail) li.onclick = function () { openSheet(p, true); };
    return li;
  }

  // 30件ずつ
  function moreBtn(onclick, left) {
    var li = el('li', 'more-li');
    var b = el('button', 'btn', 'もっと見る（残り ' + left + ' 件）');
    b.onclick = onclick;
    li.appendChild(b);
    return li;
  }
  function renderList(items, append) {
    var ul = $('list');
    var from = 0;
    if (!append) {
      ul.textContent = '';
      var il = el('li', 'intro-li');
      il.appendChild(el('p', 'intro', '台北に住んでいた時に、自分で行った店と回り方をまとめた地図'));
      ul.appendChild(il);
    } else {
      var old = ul.querySelector('.more-li');
      if (old) old.remove();
      from = ul.querySelectorAll('.card').length;
    }
    items.slice(from, listLimit).forEach(function (p) { ul.appendChild(cardEl(p, true)); });
    if (items.length > listLimit) {
      ul.appendChild(moreBtn(function () { listLimit += PAGE; renderList(curItems, true); }, items.length - listLimit));
    }
  }

  // ---------- 地図 ----------
  function esc(t) { return String(t == null ? '' : t).replace(/[<>&"]/g, ''); }
  function pinIcon(p) {
    var st = hasStar(p) ? Math.max(1, Math.min(5, Math.round(+p.stars))) : 0;
    var s = st || 2;
    var cls = st ? 's' + st + (p.stars_provisional ? ' prov' : '') : (p.visited ? 'sv' : 'sw');
    var size = st ? { 5: 40, 4: 34, 3: 28, 2: 24, 1: 24 }[st] : (p.visited ? 28 : 26);
    return L.divIcon({
      className: '',
      html: '<div class="pin-w"><div class="pin ' + cls +
        '">' + icHtml(catIc(p.category)) + '</div>' +
        (p.fav ? '<span class="pin-heart">' + icHtml('heart') + '</span>' : '') +
        (p.line_pick ? '<span class="pin-pick">' + icHtml('flame') + '</span>' : '') +
        (p.visited ? '<span class="pin-ok">' + icHtml('check') + '</span>' : '') +
        '<span class="pin-lb l' + s + '">' + esc(p.name) + '</span></div>',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });
  }
  function clusterIcon(c) {
    var n = c.getChildCount();
    var size = n < 10 ? 30 : n < 50 ? 36 : 42;
    return L.divIcon({ className: '', html: '<div class="cl">' + n + '</div>', iconSize: [size, size] });
  }
  function webglOk() {
    try {
      var c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }
  // OpenFreeMap の淡い地図。色だけ少し整える（道路・建物は薄く、水は淡い青）
  function tweakStyle(st) {
    var tf = ['coalesce', ['get', 'name:ja'], ['get', 'name:zh'], ['get', 'name']];
    st.layers.forEach(function (l) {
      var pt = l.paint = l.paint || {};
      if (l.type === 'symbol') {
        l.layout = l.layout || {};
        if (l.layout['text-field'] && l.id.indexOf('shield') < 0) l.layout['text-field'] = tf;
        if (l.id.indexOf('highway-name') === 0 || l.id.indexOf('waterway') === 0) pt['text-color'] = '#8a8a8a';
        if (l.id.indexOf('water_name') === 0) pt['text-color'] = '#6f93b3';
        pt['text-halo-color'] = '#ffffff'; pt['text-halo-width'] = 1.5;
        return;
      }
      if (l.id === 'background') pt['background-color'] = '#f6f6f3';
      else if (l.id === 'water') pt['fill-color'] = '#cfe3f3';
      else if (l.id === 'waterway') pt['line-color'] = '#cfe3f3';
      else if (l.id === 'park') pt['fill-color'] = '#e2eedb';
      else if (l.id === 'landcover_wood') pt['fill-color'] = '#e6efe0';
      else if (l.id === 'building') { pt['fill-color'] = '#efeeea'; pt['fill-outline-color'] = '#e9e8e4'; }
      else if (l.id === 'highway_minor') pt['line-color'] = '#ffffff';
      else if (l.id === 'highway_path') pt['line-color'] = '#ececea';
      else if (l.id === 'highway_major_casing') pt['line-color'] = '#dcdcd8';
      else if (l.id === 'highway_major_inner') pt['line-color'] = '#ffffff';
    });
    return st;
  }
  function addOsmBase(mp) {
    mp = mp || map;
    if (mp === map) baseKind = 'osm';
    mp.getContainer().classList.add('osm');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(mp);
  }
  function addBase(mp) {
    mp = mp || map;
    if (!(window.maplibregl && L.maplibreGL && webglOk())) { console.warn('[basemap] gl unavailable', !!window.maplibregl, !!L.maplibreGL, webglOk()); addOsmBase(mp); return; }
    if (mp === map) baseKind = 'gl';
    fetchJson(STYLE_URL).then(function (st) {
      var gl = L.maplibreGL({ style: tweakStyle(st), attribution: BASE_ATTR });
      gl.addTo(mp);
      var ok = false, failed = false;
      function fallback() {
        if (failed || ok) return;
        failed = true; console.warn('[basemap] fallback');
        try { mp.removeLayer(gl); } catch (e) {}
        addOsmBase(mp);
      }
      try {
        var mm = gl.getMaplibreMap();
        mm.once('load', function () { ok = true; });
        mm.on('error', function (e) { console.warn('[basemap] err', e && e.error && e.error.message); if (!ok && e && e.error && /style|Failed|fetch/i.test(String(e.error.message || ''))) fallback(); });
      } catch (e) {}
      // 描画が始まらない時だけ旧地図へ（回線が遅いスマホで早まって切り替えないよう30秒待つ。?gl=1 で無効＝確認用）
      if (!/[?&]gl=1/.test(location.search)) setTimeout(function () { if (!ok && !(mm && mm.loaded && mm.areTilesLoaded && mm.getStyle && mm.getStyle())) fallback(); }, 30000);
    }).catch(function (e) { console.warn('[basemap] style', e); addOsmBase(mp); });
  }
  function zoomClass() {
    var c = map.getContainer(), z = map.getZoom();
    c.classList.toggle('zl', z >= 16);
    c.classList.toggle('zl2', z >= 17);
  }
  function thinNow() { return !!map && !state.mapIds && !state.showAll && state.seen === 'all' && map.getZoom() < THIN_Z; }
  function updatePill() {
    var pill = $('map-pill');
    pill.hidden = !map || !mapShown();
    if (pill.hidden) return;
    $('pill-all').classList.toggle('on', state.showAll);
    $('pill-all').hidden = !!state.mapIds;
    $('pill-hint').hidden = !thinNow();
    var r = $('pill-res');
    r.hidden = !state.mapIds;
    if (state.mapIds) $('pill-res-t').textContent = (state.mapLabel || 'さがす結果') + ' ' + Object.keys(state.mapIds).length + '件';
  }
  function initMap() {
    if (map || typeof L === 'undefined') return;
    map = L.map('map', { zoomControl: true, minZoom: 5, maxZoom: 19 }).setView(TAIWAN.c, TAIWAN.z);
    addBase();
    map.createPane('metro').style.zIndex = 450; // 店のピン(600)より下
    metroRenderer = L.svg({ pane: 'metro' });
    // ピンが重なる所はまとめる（markercluster が読めなければ普通のレイヤー）
    layer = (L.markerClusterGroup ? L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 32, disableClusteringAtZoom: 16, spiderfyOnMaxZoom: true, iconCreateFunction: clusterIcon }) : L.layerGroup()).addTo(map);
    zoomClass();
    // 寄れるボタン
    var ctl = L.control({ position: 'topright' });
    ctl.onAdd = function () {
      var d = L.DomUtil.create('div', 'leaflet-bar');
      var mt = L.DomUtil.create('a', 'metro-toggle' + (state.metro ? ' on' : ''), d);
      mt.className += ' mc'; mt.href = '#'; mt.appendChild(ic('train-front')); mt.appendChild(document.createTextNode('メトロ'));
            L.DomEvent.on(mt, 'click', function (e) {
        L.DomEvent.preventDefault(e);
        state.metro = !state.metro;
        mt.classList.toggle('on', state.metro);
        applyMetro();
      });
      [['台湾', TAIWAN], ['台北', AREAS['台北']], ['九份', AREAS['九份']]].forEach(function (x) {
        var a = L.DomUtil.create('a', '', d);
        a.className = 'mc'; a.href = '#'; a.textContent = x[0];
        L.DomEvent.on(a, 'click', function (e) {
          L.DomEvent.preventDefault(e);
          map.setView(x[1].c, x[1].z);
        });
      });
      var wp = L.DomUtil.create('a', 'mc', d);
      wp.href = '#'; wp.appendChild(ic('signpost')); wp.appendChild(document.createTextNode('ワープ'));
      L.DomEvent.on(wp, 'click', function (e) { L.DomEvent.preventDefault(e); if (spots.length) openWarp(); });
      L.DomEvent.disableClickPropagation(d);
      return d;
    };
    ctl.addTo(map);
    var lc = L.control({ position: 'topright' });
    lc.onAdd = function () {
      var d = L.DomUtil.create('div', 'leaflet-bar loc-bar');
      var a = L.DomUtil.create('a', 'loc-btn', d);
      a.href = '#'; a.setAttribute('role', 'button'); a.title = '現在地'; a.setAttribute('aria-label', '現在地と近くのおすすめ');
      a.appendChild(ic('navigation'));
      L.DomEvent.on(a, 'click', function (e) { L.DomEvent.preventDefault(e); locateMe(); });
      L.DomEvent.disableClickPropagation(d);
      return d;
    };
    lc.addTo(map);
    map.on('click', closeSheet);
    map.on('zoomend', function () {
      applyMetro(); zoomClass();
      if (thinNow() !== thinOn) renderMarkers(filtered());
      updatePill();
    });
    $('pill-all').onclick = function () { state.showAll = !state.showAll; renderMarkers(filtered()); updatePill(); };
    $('pill-res-x').onclick = function () { state.mapIds = null; render(true); };
    buildMetro();
  }

  // ---------- 台北メトロ ----------
  function lineNames(codes) {
    var names = [];
    ((metroData && metroData.features) || []).forEach(function (f) {
      var pr = f.properties || {};
      if (pr.type === 'line' && !pr.branch && codes.indexOf(pr.code) >= 0 && names.indexOf(pr.line) < 0) names.push(pr.line);
    });
    return names;
  }
  function buildMetro() {
    if (!map || !metroData || metroGroup) return;
    var feats = metroData.features.filter(function (f) { return f && f.geometry && f.properties; });
    var lines = feats.filter(function (f) { return f.properties.type === 'line'; });
    var sts = feats.filter(function (f) { return f.properties.type === 'station' && f.geometry.type === 'Point'; });
    metroGroup = L.layerGroup();
    L.geoJSON(lines, { pane: 'metro', renderer: metroRenderer, interactive: false,
      style: function () { return { color: '#fff', weight: 7, opacity: .9, lineCap: 'round', lineJoin: 'round' }; } }).addTo(metroGroup);
    L.geoJSON(lines, { pane: 'metro', renderer: metroRenderer, interactive: false,
      style: function (f) { return { color: f.properties.color || '#888', weight: 4, opacity: .95, lineCap: 'round', lineJoin: 'round' }; } }).addTo(metroGroup);
    metroLayers = [];
    sts.forEach(function (f) {
      var pr = f.properties, c = f.geometry.coordinates;
      var lc = lineColor(pr.lines && pr.lines[0]);
      var big = !!pr.transfer;
      var m = L.circleMarker([c[1], c[0]], { pane: 'metro', renderer: metroRenderer,
        radius: big ? 7 : 4, weight: big ? 3 : 2.5, color: lc, fillColor: '#fff', fillOpacity: 1 });
      var box = el('div', 'st-pop');
      box.appendChild(el('b', null, pr.name_ja || pr.name_zh || ''));
      var ln = lineNames(pr.lines || []);
      if (ln.length) box.appendChild(el('div', 'st-lines', ln.join('・')));
      m.bindPopup(box, { closeButton: false, offset: [0, -4], className: 'st-popup' });
      if (pr.name_ja) m.bindTooltip(pr.name_ja, { permanent: true, direction: 'right', offset: [big ? 7 : 4, 0], className: 'st-label', interactive: false });
      metroLayers.push(m);
      m.addTo(metroGroup);
    });
    applyMetro();
  }
  function lineColor(code) {
    var col = '#888';
    ((metroData && metroData.features) || []).forEach(function (f) {
      var pr = f.properties || {};
      if (pr.type === 'line' && pr.code === code && pr.color && !pr.branch) col = pr.color;
    });
    return col;
  }
  function applyMetro() {
    if (!map || !metroGroup) return;
    var on = state.metro && map.getZoom() >= METRO_MINZ;
    if (on) { if (!map.hasLayer(metroGroup)) metroGroup.addTo(map); updateLabels(); }
    else if (map.hasLayer(metroGroup)) map.removeLayer(metroGroup);
  }
  function updateLabels() {
    if (!map || !state.metro || map.getZoom() < METRO_MINZ) return;
    var show = map.getZoom() >= 13;
    metroLayers.forEach(function (m) {
      if (show) m.openTooltip(); else m.closeTooltip();
    });
  }

  // ---------- ワープ ----------
  function openWarp() {
    var b = $('warp-body');
    b.textContent = '';
    var groups = {};
    spots.forEach(function (s) { (groups[s.group || 'その他'] = groups[s.group || 'その他'] || []).push(s); });
    var keys = GROUP_ORDER.filter(function (g) { return groups[g]; });
    Object.keys(groups).forEach(function (g) { if (keys.indexOf(g) < 0) keys.push(g); });
    keys.forEach(function (g) {
      b.appendChild(el('div', 'warp-g', g));
      var row = el('div', 'warp-row');
      groups[g].forEach(function (s) {
        var btn = el('button', 'chip warp-chip', s.name);
        if (s.name_zh && s.name_zh !== s.name) btn.title = s.name_zh;
        btn.onclick = function () { warpTo(s); };
        row.appendChild(btn);
      });
      b.appendChild(row);
    });
    if (!keys.length) b.appendChild(el('div', 'zh', 'ワープ先がまだありません。'));
    $('warp').hidden = false; $('warp-back').hidden = false;
  }
  function closeWarp() { $('warp').hidden = true; $('warp-back').hidden = true; }
  function warpTo(s) {
    closeWarp(); closeNear();
    if (state.view !== 'map') showMap(true);
    if (!map) return;
    closeSheet();
    map.stop();
    map.flyTo([s.lat, s.lng], +s.zoom || 15, { duration: 1.2 });
    showSpotStory(s);
  }
  // ---------- 土地の思い出 ----------
  function showSpotStory(s) {
    var arr = s && spotStories[s.name];
    if (!Array.isArray(arr) || !arr.length) { closeSpotStory(); return; }
    var b = $('spot-story-body');
    b.textContent = '';
    b.appendChild(el('h3', null, '思い出 — ' + s.name));
    arr.forEach(function (t) { b.appendChild(el('p', null, String(t))); });
    $('spot-story').hidden = false;
  }
  function closeSpotStory() { $('spot-story').hidden = true; }
  function renderMarkers(items) {
    if (!map) return;
    layer.clearLayers();
    markers = {};
    thinOn = thinNow();
    if (thinOn) items = items.filter(function (p) { return hasStar(p) && (+p.stars || 0) >= 4; });
    items.forEach(function (p) {
      var m = L.marker([p.lat, p.lng], { icon: pinIcon(p), title: p.name, zIndexOffset: hasStar(p) ? (+p.stars === 1 ? 50 : (+p.stars || 0) * 100) : (p.visited ? 200 : 100) });
      m.on('click', function () { openSheet(p); });
      m.addTo(layer);
      markers[p.id] = m;
    });
  }
  function fitItems(items) {
    if (!map || !items.length) return;
    if (items.length === 1) { map.setView([items[0].lat, items[0].lng], 15); return; }
    map.fitBounds(L.latLngBounds(items.map(function (p) { return [p.lat, p.lng]; })), { padding: [40, 40], maxZoom: 15 });
  }
  function focusPlace(p) {
    if (!map) return;
    map.setView([p.lat, p.lng], 16);
    openSheet(p);
  }

  // ---------- 現在地と近くのおすすめ（位置は端末の中だけで使う。送らない・保存しない） ----------
  var NEAR_MAX = 20, NEAR_WALK = 2000, NEAR_RANGE = 50000, WALK_SPEED = 80;
  var userPos = null, userDot = null, userCircle = null, locBusy = false, fromNear = false;
  function distM(a, b) {
    var R = 6371000, r = Math.PI / 180;
    var dl = (b[0] - a[0]) * r, dg = (b[1] - a[1]) * r;
    var x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dg / 2) * Math.sin(dg / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  function fmtDist(d) { return d < 1000 ? Math.round(d) + 'm' : (d / 1000).toFixed(1) + 'km'; }
  function fmtWalk(d) { return d > NEAR_WALK ? fmtDist(d) : fmtDist(d) + '・徒歩約' + Math.max(1, Math.round(d / WALK_SPEED)) + '分'; }
  // 2km 以内は イチオシ・★5 を先に、同じ組の中は距離順。2km より先は距離順
  function nearList(pos) {
    return state.all.map(function (p) { return { p: p, d: distM(pos, [p.lat, p.lng]) }; })
      .filter(function (x) { return x.d <= NEAR_RANGE; })
      .map(function (x) { x.g = x.d <= NEAR_WALK ? ((x.p.line_pick || (+x.p.stars || 0) >= 5) ? 0 : 1) : 2; return x; })
      .sort(function (a, b) { return a.g - b.g || a.d - b.d; })
      .slice(0, NEAR_MAX);
  }
  function nearBody() { return $('near-body'); }
  function nearMsg(text, cls) {
    var b = nearBody();
    b.textContent = '';
    b.appendChild(el('p', 'near-msg' + (cls ? ' ' + cls : ''), text));
  }
  function showNear() { $('near').hidden = false; $('near').scrollTop = 0; closeSheet(true); }
  function closeNear() { $('near').hidden = true; fromNear = false; }
  function renderNear(items) {
    var b = nearBody();
    b.textContent = '';
    if (!items.length) { b.appendChild(el('p', 'near-msg', '近くに登録した場所がありません')); return; }
    var ul = el('ul', 'near-list');
    items.forEach(function (x) {
      var li = cardEl(x.p, false);
      var dist = el('div', 'dist');
      dist.appendChild(ic('navigation'));
      dist.appendChild(document.createTextNode(fmtWalk(x.d)));
      var body = li.querySelector('.body'), meta = li.querySelector('.meta');
      if (body && meta) body.insertBefore(dist, meta.nextSibling);
      li.onclick = function () { openSheet(x.p, false, true); };
      var nb = li.querySelector('.name-btn');
      if (nb) nb.onclick = function (e) { e.stopPropagation(); openSheet(x.p, false, true); };
      ul.appendChild(li);
    });
    b.appendChild(ul);
  }
  function showUser(pos, acc) {
    if (!map) return;
    var ll = [pos[0], pos[1]];
    if (userCircle) { userCircle.setLatLng(ll).setRadius(acc); } else {
      userCircle = L.circle(ll, { radius: acc, color: '#1a73e8', weight: 1, opacity: .5, fillColor: '#1a73e8', fillOpacity: .12, interactive: false }).addTo(map);
    }
    if (userDot) { userDot.setLatLng(ll); } else {
      userDot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1, interactive: false }).addTo(map);
    }
  }
  function locateMe() {
    if (locBusy) return;
    $('near-title').textContent = '近くのおすすめ';
    showNear();
    var geo = navigator.geolocation;
    if (!geo) { nearMsg('位置情報が使えませんでした。設定で位置情報を許可すると、近くのおすすめが出ます', 'err'); return; }
    locBusy = true;
    nearMsg('現在地を調べています…');
    // 押した操作の中で呼ぶ（iOS の Safari はこの形でないと許可を求められない）
    geo.getCurrentPosition(function (r) {
      locBusy = false;
      var pos = [r.coords.latitude, r.coords.longitude], acc = Math.max(5, +r.coords.accuracy || 50);
      userPos = pos;
      showUser(pos, acc);
      var items = nearList(pos);
      // 台湾の外など、近くに何も無い時は地図を動かさない
      // どこにいても（台湾の外でも）現在地へ寄せて、歩いて周りが見える縮尺まで拡大する
      if (state.view !== 'map') showMap(true);
      map.once('moveend', function () { map.panBy(isWide() ? [-170, 0] : [0, 130], { animate: true }); });
      map.flyTo(pos, 16, { duration: 0.8 });
      renderNear(items);
    }, function (e) {
      locBusy = false;
      nearMsg(e && e.code === 3 ? '位置を取れませんでした。少し待ってもう一度押してください' : '位置情報が使えませんでした。設定で位置情報を許可すると、近くのおすすめが出ます', 'err');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  // ---------- 下から出るカード ----------
  function openSheet(p, withMap, viaNear) {
    if (viaNear) { fromNear = true; $('near').hidden = true; } else if (!$('near').hidden) { fromNear = true; $('near').hidden = true; }
    var b = $('sheet-body');
    b.textContent = '';
    var sp = photosOf(p);
    $('sheet').classList.toggle('has-ph', sp.length > 0);
    if (sp.length) b.appendChild(photoStrip(sp, p.name + 'の写真'));
    var cd = cardEl(p, !!withMap && !mapShown(), 0, 'div', true);
    var acts = cd.querySelector('.actions');
    if (userPos && acts) {
      var nv = el('a', 'btn', 'Google マップで道案内');
      nv.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.lat + ',' + p.lng) + '&travelmode=walking';
      nv.target = '_blank'; nv.rel = 'noopener noreferrer';
      nv.insertBefore(ic('navigation'), nv.firstChild);
      acts.insertBefore(nv, acts.children[1] || null);
    }
    if (fromNear) {
      var back = el('button', 'link near-back');
      back.appendChild(ic('arrow-left')); back.appendChild(document.createTextNode('近くの一覧に戻る'));
      back.onclick = function () { closeSheet(); };
      b.appendChild(back);
    }
    b.appendChild(cd);
    $('sheet').hidden = false;
    $('sheet').scrollTop = 0;
  }
  function closeSheet(keep) {
    $('sheet').hidden = true;
    if (keep === true) return;
    if (fromNear) { fromNear = false; $('near').hidden = false; }
  }

  // ---------- 表示切替 ----------
  // 幅900px以上: 左に一覧・右に地図（地図は特集以外いつも見える）。狭い時は今まで通り1画面ずつ
  function mapShown() { return !$('map').hidden; }
  function setTab(v) {
    state.view = v;
    var wide = isWide();
    ['list', 'map', 'search', 'eat', 'guide', 'feature'].forEach(function (k) {
      var on = k === v;
      var cur = on || (wide && k === 'list' && v === 'map');
      $(k).hidden = !(on || (wide && k === 'list' && v === 'map'));
      if (!$('btn-' + k)) return;
      if (cur) $('btn-' + k).setAttribute('aria-current', 'page'); else $('btn-' + k).removeAttribute('aria-current');
    });
    if (wide && v !== 'feature') {
      $('map').hidden = false;
      if (typeof L !== 'undefined') { initMap(); if (map) map.invalidateSize(); }
    }
    document.body.dataset.view = v;
    document.body.classList.remove('scrolled');
    $('filters').hidden = v === 'guide' || v === 'search' || v === 'eat' || v === 'feature';
    updatePill();
    if (map && mapShown()) setTimeout(function () { map.invalidateSize(); }, 0);
    if (v === 'guide') hideState();
    if (v !== 'map') closeSpotStory();
  }
  function showList() {
    state.mapIds = null;
    setTab('list');
    closeSheet();
    render();
  }
  function showSearch() {
    setTab('search');
    closeSheet();
    renderSearch();
  }
  function showEat(id) {
    if (!dishes.length) return;
    state.dish = id && dishById(id) ? id : null;
    setTab('eat');
    closeSheet();
    renderEat();
    var e = $('eat');
    if (e) e.scrollTop = 0;
  }
  function showMap(noFit) {
    setTab('map');
    if (typeof L === 'undefined') {
      showState('map', '地図ライブラリを読み込めませんでした。ネット接続を確認してください。', '一覧に戻る', showList);
      return;
    }
    initMap();
    map.invalidateSize();
    render(noFit === true ? false : true);
  }
  function showGuide() {
    if (!guideData && !featIndex.length) return;
    setTab('guide');
    closeSheet();
    renderGuide();
  }

  // ---------- 食べたい画面 ----------
  var EAT_GROUPS = ['ごはん・麺', '点心・粉もの', '屋台・夜市', '朝ごはん', 'スイーツ', 'ドリンク', 'その他'];
  function dishById(id) { return dishes.filter(function (d) { return d.id === id; })[0]; }
  // 『おすすめ順』（top の順）→ 残りは★順
  function dishPlaces(d) {
    var mine = state.all.filter(function (p) { return Array.isArray(p.dishes) && p.dishes.indexOf(d.id) >= 0; });
    var top = [];
    (d.top || []).forEach(function (id) {
      var p = mine.filter(function (x) { return x.id === id; })[0];
      if (p && top.indexOf(p) < 0) top.push(p);
    });
    var rest = mine.filter(function (p) { return top.indexOf(p) < 0; }).sort(byStars);
    return { top: top, all: top.concat(rest) };
  }
  function renderEat() {
    var box = $('eat');
    box.textContent = '';
    var d = state.dish ? dishById(state.dish) : null;
    if (!d) {
      box.appendChild(el('p', 'e-lead', '食べたいものをタップ。おすすめ順で店が出ます。'));
      var groups = {};
      // 店が1件も無い料理のタイルは出さない
      var used = {};
      state.all.forEach(function (p) { (p.dishes || []).forEach(function (id) { used[id] = 1; }); });
      dishes.forEach(function (x) { if (!used[x.id] && !(x.top && x.top.length)) return; var g = x.group || 'その他'; (groups[g] = groups[g] || []).push(x); });
      var keys = EAT_GROUPS.filter(function (g) { return groups[g]; });
      Object.keys(groups).forEach(function (g) { if (keys.indexOf(g) < 0) keys.push(g); });
      keys.forEach(function (g) {
        box.appendChild(el('div', 'e-group', g));
        var grid = el('div', 'e-grid');
        groups[g].forEach(function (x) {
          var b = el('button', 'e-tile');
          var xp = photosOf(x)[0];
          if (xp) {
            b.classList.add('has-ph');
            var tf = el('span', 'e-ph');
            tf.appendChild(photoImg(xp, true, ''));
            b.appendChild(tf);
          }
          b.appendChild(el('span', 'e-nm', x.name));
          if (x.name_zh && x.name_zh !== x.name) { var xz = el('span', 'e-zh', x.name_zh); xz.lang = 'zh-Hant'; b.appendChild(xz); }
          b.onclick = function () { location.hash = '#eat=' + encodeURIComponent(x.id); };
          grid.appendChild(b);
        });
        box.appendChild(grid);
      });
      return;
    }
    var back = el('button', 'e-back'); back.appendChild(ic('arrow-left')); back.appendChild(document.createTextNode('食べたいもの一覧'));
    back.onclick = function () { location.hash = '#eat'; };
    box.appendChild(back);
    var dp = photosOf(d);
    if (dp.length) box.appendChild(photoStrip(dp, d.name + 'の写真'));
    var h = el('div', 'e-head');
    var ht = el('div');
    ht.appendChild(el('div', 'e-title', d.name));
    if (d.name_zh) { var dz = el('div', 'zh', d.name_zh); dz.lang = 'zh-Hant'; ht.appendChild(dz); }
    h.appendChild(ht);
    box.appendChild(h);
    var r = dishPlaces(d);
    var bar = el('div', 's-head');
    bar.appendChild(el('span', 's-count', r.all.length + ' 件'));
    if (r.all.length) {
      var mb = el('button', 'btn main s-map'); mb.appendChild(ic('map')); mb.appendChild(document.createTextNode('地図で見る'));
      mb.onclick = function () {
        var ids = {};
        r.all.forEach(function (p) { ids[p.id] = 1; });
        state.mapIds = ids;
        state.mapLabel = d.name;
        showMap();
      };
      bar.appendChild(mb);
    }
    box.appendChild(bar);
    if (!r.all.length) {
      box.appendChild(el('div', 's-none', 'この料理の店はまだ登録がありません。'));
      return;
    }
    var ul = el('ul', 'list s-list');
    r.all.forEach(function (p, i) {
      if (i === 0 && r.top.length) {
        var t = el('li', 'e-sec'); t.appendChild(ic('crown')); t.appendChild(document.createTextNode('おすすめ順'));
        ul.appendChild(t);
      }
      if (i === r.top.length && i > 0) ul.appendChild(el('li', 'e-sec', 'そのほか（★の高い順）'));
      var rank = i < Math.min(3, r.top.length) ? i + 1 : 0;
      ul.appendChild(cardEl(p, true, rank));
    });
    box.appendChild(ul);
  }

  // ---------- さがす画面 ----------
  var SHOW_MAX = 60, searchLimit = SHOW_MAX;
  function buildSearchUI() {
    var m = $('s-moods');
    if (!m) return;
    m.textContent = '';
    dict.moods.forEach(function (d) {
      var b = el('button', 'chip mood' + (state.moods.indexOf(d.id) >= 0 ? ' on' : ''), d.label);
      b.dataset.id = d.id;
      b.onclick = function () {
        var i = state.moods.indexOf(d.id);
        if (i >= 0) state.moods.splice(i, 1); else state.moods.push(d.id);
        b.classList.toggle('on', i < 0);
        searchLimit = SHOW_MAX;
        renderSearch();
      };
      m.appendChild(b);
    });
    var qk = $('s-quick');
    qk.textContent = '';
    (dict.quick || []).forEach(function (w) {
      var b = el('button', 'chip sub', w);
      b.onclick = function () { $('s-q').value = w; state.sq = w; searchLimit = SHOW_MAX; renderSearch(); };
      qk.appendChild(b);
    });
  }
  function syncMoodChips() {
    [].forEach.call($('s-moods').querySelectorAll('.chip'), function (b) {
      b.classList.toggle('on', state.moods.indexOf(b.dataset.id) >= 0);
    });
  }
  function nearBy(q) {
    var cats = [], kinds = [];
    tokensOf(q).forEach(function (t) {
      groupsOf(t).forEach(function (g) {
        (g.category || []).forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });
        (g.kind || []).forEach(function (k) { if (kinds.indexOf(k) < 0) kinds.push(k); });
      });
    });
    var res = [], label = '';
    if (cats.length || kinds.length) {
      res = state.all.filter(function (p) { return cats.indexOf(p.category) >= 0 || kinds.indexOf(p.kind) >= 0; });
      label = '同じジャンル（' + cats.concat(kinds).slice(0, 4).join('・') + '）';
    }
    if (!res.length && state.moods.length) {
      res = state.all.filter(function (p) {
        return state.moods.some(function (id) { var d = moodById(id); return d && ruleMatch(p, d, hayOf(p)); });
      });
      label = '選んだ「感じ」のどれかに合うもの';
    }
    if (!res.length) {
      res = state.all.filter(function (p) { return (+p.stars || 0) >= 5; });
      label = '推し（★5）';
    }
    return { items: res.sort(byStars).slice(0, 12), label: label };
  }
  function runSearch() {
    return state.all.filter(function (p) { return searchMatch(p, state.sq, state.moods); }).sort(byStars);
  }
  function renderSearch() {
    var box = $('s-result');
    if (!box) return;
    box.textContent = '';
    var q = state.sq.trim();
    if (!state.all.length) return;
    if (!q && !state.moods.length) {
      var h = el('div', 's-hint');
      var hb = el('div', 'big'); hb.appendChild(ic('search')); h.appendChild(hb);
      h.appendChild(el('div', null, 'キーワードを入れるか、「感じ」を選んでね。'));
      h.appendChild(el('div', 's-ex', '例: 小籠包 ／ 夜景 ／ 推し ／ 雨の日OK ／ sweets'));
      box.appendChild(h);
      return;
    }
    var items = runSearch();
    var head = el('div', 's-head');
    head.appendChild(el('span', 's-count', items.length + ' 件'));
    if (items.length) {
      var mb = el('button', 'btn main s-map'); mb.appendChild(ic('map')); mb.appendChild(document.createTextNode('地図で見る'));
      mb.onclick = function () {
        var ids = {};
        items.forEach(function (p) { ids[p.id] = 1; });
        state.mapIds = ids;
        state.mapLabel = 'さがす結果';
        showMap();
      };
      head.appendChild(mb);
    }
    box.appendChild(head);
    var ex = explain(q);
    if (ex) box.appendChild(el('div', 's-explain', '言い換えも含めて探しました: ' + ex));
    var ul = el('ul', 'list s-list');
    if (items.length) {
      items.slice(0, searchLimit).forEach(function (p) {
        ul.appendChild(cardEl(p, true));
      });
      box.appendChild(ul);
      if (items.length > searchLimit) {
        var more = el('button', 'btn s-more', 'もっと見る（残り ' + (items.length - searchLimit) + ' 件）');
        more.onclick = function () { searchLimit += SHOW_MAX; renderSearch(); };
        box.appendChild(more);
      }
      return;
    }
    var nb = nearBy(q);
    box.appendChild(el('div', 's-none', 'ぴったりの場所は見つかりませんでした。近い候補: ' + nb.label));
    nb.items.forEach(function (p) {
      ul.appendChild(cardEl(p, true));
    });
    box.appendChild(ul);
  }

  // ---------- ガイド ----------
  var GKEY = 'muimui-guide-done';
  function loadDone() {
    try { return JSON.parse(localStorage.getItem(GKEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveDone(d) { try { localStorage.setItem(GKEY, JSON.stringify(d)); } catch (e) {} }
  function renderGuide() {
    var g = $('guide');
    var open = {};
    [].forEach.call(g.querySelectorAll('details'), function (d) { open[d.dataset.id] = d.open; });
    g.textContent = '';
    if (featIndex.length) {
      var fb = el('div', 'gf');
      fb.appendChild(el('h2', 'gf-h', '特集'));
      featIndex.forEach(function (f) {
        var b = el('button', 'gf-card');
        var zh = f.title_zh || FEAT_ZH[f.id];
        var tx = el('span', 'gf-tx');
        if (zh) { var zi = el('span', 'gf-zh', zh); zi.lang = 'zh-Hant'; tx.appendChild(zi); }
        tx.appendChild(el('span', 'gf-t', f.title));
        if (f.subtitle) tx.appendChild(el('span', 'gf-s', f.subtitle));
        b.appendChild(tx);
        b.appendChild(ic('arrow-right'));
        b.onclick = function () { location.hash = '#feature=' + encodeURIComponent(f.id); };
        fb.appendChild(b);
      });
      g.appendChild(fb);
    }
    if (!guideData) return;
    if (featIndex.length) g.appendChild(el('h2', 'gf-h gf-h2', '旅のチェックリスト'));
    var done = loadDone();
    if (guideData.updated) g.appendChild(el('p', 'g-updated', '最終確認: ' + guideData.updated));
    guideData.sections.forEach(function (sec, si) {
      var id = String(sec.id || si);
      var det = el('details', 'g-sec');
      det.dataset.id = id;
      if (open[id]) det.open = true;
      var sum = el('summary');
      sum.appendChild(el('span', 'g-no', String(si + 1).padStart(2, '0')));
      sum.appendChild(document.createTextNode(sec.title || ''));
      var prog = el('span', 'g-prog');
      sum.appendChild(prog);
      det.appendChild(sum);
      var body = el('div', 'g-body');
      if (sec.intro) body.appendChild(el('p', 'g-intro', sec.intro));
      var items = Array.isArray(sec.items) ? sec.items : [];
      var boxes = [];
      function upd() {
        var n = boxes.filter(function (x) { return x.checked; }).length;
        prog.textContent = items.length ? n + '/' + items.length : '';
      }
      items.forEach(function (it) {
        var key = id + '|' + it.text;
        var row = el('label', 'g-item' + (done[key] ? ' done' : ''));
        var cb = el('input');
        cb.type = 'checkbox';
        cb.checked = !!done[key];
        cb.onchange = function () {
          var d = loadDone();
          if (cb.checked) d[key] = 1; else delete d[key];
          saveDone(d);
          row.classList.toggle('done', cb.checked);
          upd();
        };
        boxes.push(cb);
        row.appendChild(cb);
        var tx = el('div');
        tx.appendChild(el('div', 'g-text', it.text || ''));
        if (it.detail) tx.appendChild(el('div', 'g-detail', it.detail));
        if (Array.isArray(it.tags) && it.tags.length) {
          var tg = el('div', 'g-tags');
          it.tags.forEach(function (t) { tg.appendChild(el('span', 'tag', t)); });
          tx.appendChild(tg);
        }
        if (it.source && /^https?:\/\//i.test(it.source)) {
          var sr = el('div', 'g-src');
          var a = el('a', null, '出典: ' + (it.source_title || it.source));
          a.href = it.source; a.target = '_blank'; a.rel = 'noopener noreferrer';
          a.onclick = function (e) { e.stopPropagation(); };
          sr.appendChild(a);
          tx.appendChild(sr);
        }
        row.appendChild(tx);
        body.appendChild(row);
      });
      upd();
      det.appendChild(body);
      g.appendChild(det);
    });
  }

  // ---------- 状態表示 ----------
  function showState(icon, msg, btnText, btnFn) {
    var s = $('state');
    s.textContent = '';
    if (icon) { var bg = el('div', 'big'); bg.appendChild(ic(icon)); s.appendChild(bg); }
    s.appendChild(el('div', null, msg));
    if (btnText) {
      var b = el('button', 'btn main', btnText);
      b.onclick = btnFn;
      s.appendChild(b);
    }
    s.hidden = false;
  }
  function hideState() { $('state').hidden = true; }

  function render(fit) {
    var items = filtered();
    var key = [state.cat, state.kind, state.seen, state.q, state.area, state.min, state.mapIds ? Object.keys(state.mapIds).join() : ''].join('|');
    var changed = key !== listKey;
    if (changed) { listKey = key; listLimit = PAGE; }
    curItems = items;
    $('count').textContent = items.length + '件';
    syncSeg();
    $('btn-fopen').classList.toggle('on', state.area !== 'すべて' || state.min > 0);
    hideState();
    if (!state.all.length) return;
    if (!items.length) {
      showState('search', '条件に合う場所がありません。', '絞り込みを解除', function () {
        state.cat = 'すべて'; state.kind = 'すべて'; state.seen = 'all'; state.q = ''; $('q').value = ''; state.area = 'すべて'; state.min = 0;
        $('sel-stars').value = '0';
        syncSeg(); buildFilters(); render();
      });
    }
    renderList(items);
    if (map && mapShown()) {
      renderMarkers(items);
      updatePill();
      if (fit !== false && (state.view === 'map' || changed)) {
        if (state.area !== 'すべて' && AREAS[state.area]) map.setView(AREAS[state.area].c, AREAS[state.area].z);
        else if (isWide() && items.length === state.all.length) map.setView(AREAS['台北'].c, AREAS['台北'].z);
        else fitItems(items);
      }
    }
  }

  // ---------- 特集ページ（data/features/*.json） ----------
  var featIndex = [], featCache = {}, featMap = null, featId = null;
  function loadFeatures() {
    return (DEV ? fetchJson(BASE + 'features/index.json').catch(function () { return fetchJson('data/features/index.json'); }) : fetchJson('data/features/index.json')).then(function (d) {
      if (Array.isArray(d)) featIndex = d.filter(function (x) { return x && x.id && x.title; });
    }).catch(function () {});
  }
  // 簡単な Markdown: 箇条書き（- ）・**太字**・[文字](https://… か #feature=…)・「> 」で始まる行は書き手の声（朱の縦罫の引用）。HTML は通さない
  function inlineMd(parent, text) {
    var re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+|#[\w=-]+)\)/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[1] != null) {
        var hit = featNameHit(m[1]);
        if (hit) {
          var ga = el('a', 'f-gl');
          ga.appendChild(el('strong', null, m[1]));
          ga.appendChild(ic('external-link'));
          ga.href = hit.url; ga.target = '_blank'; ga.rel = 'noopener';
          ga.title = 'Google マップで開く';
          parent.appendChild(ga);
        } else parent.appendChild(el('strong', null, m[1]));
      }
      else {
        var a = el('a', null, m[2]);
        a.href = m[3];
        if (m[3].charAt(0) !== '#') { a.target = '_blank'; a.rel = 'noopener'; }
        parent.appendChild(a);
      }
      last = re.lastIndex;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }
  function mdBlock(text) {
    var box = el('div', 'f-md'), ul = null;
    String(text || '').split('\n').forEach(function (ln) {
      if (!ln.trim()) { ul = null; return; }
      var hd = /^\s*#{2,4}\s+(.*)$/.exec(ln);
      if (hd) { ul = null; var h = el('h4', 'f-md-h'); inlineMd(h, hd[1]); box.appendChild(h); return; }
      var v = /^\s*>\s+(.*)$/.exec(ln);
      if (v) {
        ul = null;
        var q = el('blockquote', 'f-voice');
        inlineMd(q, v[1]);
        box.appendChild(q);
        return;
      }
      var m = /^\s*[-・]\s+(.*)$/.exec(ln);
      if (m) {
        if (!ul) { ul = el('ul'); box.appendChild(ul); }
        var li = el('li'); inlineMd(li, m[1]); ul.appendChild(li);
      } else {
        ul = null;
        var p = el('p'); inlineMd(p, ln); box.appendChild(p);
      }
    });
    return box;
  }
  // 特集の中で名前が出てくる店・場所の索引（本文の太字の名前を Google マップへのリンクにする）
  var featNames = null;
  function nameKey(t) { return plain(String(t || '').replace(/[:：]\s*$/, '').replace(/[（(][^）)]*[）)]/g, '')); }
  function featNameAdd(name, url, n) {
    if (!featNames || !name) return;
    var k = nameKey(name);
    if (k && k.length >= 2 && !featNames[k]) featNames[k] = { url: url, n: n };
  }
  function featNameHit(text) {
    if (!featNames) return null;
    var k = nameKey(text);
    if (!k || k.length < 2) return null;
    if (featNames[k]) return featNames[k];
    var best = null;
    Object.keys(featNames).forEach(function (n) {
      if (n.length >= 3 && (k.indexOf(n) === 0 || n.indexOf(k) === 0) && (!best || n.length > best.length)) best = n;
    });
    return best ? featNames[best] : null;
  }
  function featGmaps(p) {
    return (p.gmaps_url && /^https?:\/\//i.test(p.gmaps_url)) ? p.gmaps_url
      : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.name_zh || p.name);
  }
  function featPopup(p, n) {
    var d = el('div', 'fp');
    d.appendChild(el('div', 'fp-n', n + '. ' + p.name));
    if (p.name_zh) { var fzz = el('div', 'zh', p.name_zh); fzz.lang = 'zh-Hant'; d.appendChild(fzz); }
    if (p.note) d.appendChild(el('div', 'fp-note', p.note));
    var a = el('a', 'btn main', 'Google マップで開く');
    a.href = featGmaps(p); a.target = '_blank'; a.rel = 'noopener';
    d.appendChild(a);
    return d;
  }
  // ---------- 特集 type: phrases（旅行中国語） ----------
  var tts = { voice: null, btns: [], bound: false, playing: null };
  function pickVoice() {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return null;
    var vs = window.speechSynthesis.getVoices() || [];
    function lg(v) { return String(v.lang || '').replace('_', '-').toLowerCase(); }
    // 華語の台湾の声 → 繁体の華語（広東語 yue・香港は除く）→ 大陸の華語。無ければボタンを出さない
    return vs.filter(function (v) { return /^(zh|cmn)-tw/.test(lg(v)); })[0] ||
      vs.filter(function (v) { return /hant/.test(lg(v)) && !/(yue|hk)/.test(lg(v)); })[0] ||
      vs.filter(function (v) { return /^(zh-cn|cmn)/.test(lg(v)) || lg(v) === 'zh'; })[0] || null;
  }
  function ttsRefresh() {
    tts.voice = pickVoice();
    tts.btns.forEach(function (b) { b.hidden = !tts.voice; });
  }
  // iOS Safari は声の一覧が遅れて届く。voiceschanged と数回の再確認で待つ
  function ttsInit() {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
    if (!tts.bound) {
      tts.bound = true;
      try { window.speechSynthesis.addEventListener('voiceschanged', ttsRefresh); } catch (e) {}
    }
    ttsRefresh();
    var n = 0;
    (function poll() { if (tts.voice || n++ > 8) return; setTimeout(function () { ttsRefresh(); poll(); }, 500); })();
  }
  function speak(text, btn) {
    if (!tts.voice) return;
    var ss = window.speechSynthesis;
    ss.cancel();
    if (tts.playing) tts.playing.classList.remove('on');
    var u = new SpeechSynthesisUtterance(text);
    u.voice = tts.voice; u.lang = tts.voice.lang; u.rate = 0.85;
    u.onend = u.onerror = function () { btn.classList.remove('on'); if (tts.playing === btn) tts.playing = null; };
    btn.classList.add('on'); tts.playing = btn;
    ss.speak(u);
  }
  function renderPhrases(box, f) {
    tts.btns = [];
    if (window.speechSynthesis) try { window.speechSynthesis.cancel(); } catch (e) {}
    (f.sections || []).forEach(function (sec, i) {
      var d = el('details', 'f-sec');
      if (i === 0) d.open = true;
      d.appendChild(el('summary', null, sec.title));
      var ul = el('ul', 'ph-list');
      (sec.phrases || []).forEach(function (p) {
        if (!p || !p.zh) return;
        var li = el('li', 'ph');
        var z = el('div', 'ph-zh', p.zh); z.lang = 'zh-Hant';
        li.appendChild(z);
        var b = el('button', 'ph-play');
        b.type = 'button'; b.hidden = !tts.voice;
        b.setAttribute('aria-label', '読み上げ: ' + p.zh);
        b.appendChild(ic('volume-2'));
        b.onclick = function () { speak(p.zh, b); };
        tts.btns.push(b);
        li.appendChild(b);
        if (p.pinyin) li.appendChild(el('div', 'ph-py', p.pinyin));
        if (p.kana) li.appendChild(el('div', 'ph-kana', p.kana));
        if (p.ja) li.appendChild(el('div', 'ph-ja', p.ja));
        if (p.note) li.appendChild(el('div', 'ph-note', p.note));
        ul.appendChild(li);
      });
      d.appendChild(ul);
      box.appendChild(d);
    });
    if (f.updated) box.appendChild(el('div', 'f-upd', '更新: ' + f.updated));
    ttsInit();
  }
  var LICENSE_URL = {
    'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/', 'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
    'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
    'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/', 'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/'
  };

  // ---------- 特集の図鑑・イチオシ・夜市の誌面 ----------
  function placeById(id) { return state.all.filter(function (p) { return p.id === id; })[0]; }
  // イチオシ: その店のカード（写真・★・行った・一言。押すと既存の詳細シート）を目立たせて並べる
  function picksBox(ids, label) {
    var list = (ids || []).map(placeById).filter(Boolean);
    if (!list.length) return null;
    var box = el('div', 'f-picks');
    var h = el('div', 'f-picks-h');
    h.appendChild(ic('stamp'));
    h.appendChild(document.createTextNode(label || 'イチオシ'));
    box.appendChild(h);
    var ul = el('ul', 'f-picks-l');
    list.forEach(function (p) {
      var li = cardEl(p, false, 0, 'li');
      var nm = li.querySelector('.name');
      if (nm) {
        var hit = featNameHit(p.name);
        if (hit && hit.n) { var badge = el('span', 'f-pin-n', String(hit.n)); nm.insertBefore(badge, nm.firstChild); }
        var gl = el('a', 'f-gl f-gl-ic');
        gl.appendChild(ic('external-link'));
        gl.href = featGmaps(p); gl.target = '_blank'; gl.rel = 'noopener';
        gl.title = 'Google マップで開く'; gl.setAttribute('aria-label', p.name + 'を Google マップで開く');
        gl.onclick = function (e) { e.stopPropagation(); };
        nm.appendChild(gl);
      }
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }
  function creditLine(x) {
    var c = el('div', 'g-cr');
    c.appendChild(document.createTextNode(x.credit || ''));
    if (x.license) {
      c.appendChild(document.createTextNode(' ／ '));
      var la = el(httpUrl(x.license_url || LICENSE_URL[x.license]) ? 'a' : 'span', null, x.license);
      var lu = x.license_url || LICENSE_URL[x.license];
      if (httpUrl(lu)) { la.href = lu; la.target = '_blank'; la.rel = 'noopener'; }
      c.appendChild(la);
    }
    if (httpUrl(x.source_url)) {
      c.appendChild(document.createTextNode(' ／ '));
      var sa = el('a', null, '元ページ');
      sa.href = x.source_url; sa.target = '_blank'; sa.rel = 'noopener';
      c.appendChild(sa);
    }
    return c;
  }
  // 図鑑: 写真・名前・中国語・説明の2列グリッド。写真は photo、無ければ dish（data/dishes.json の id）の1枚目
  function glossaryBox(g) {
    if (!g || !Array.isArray(g.items) || !g.items.length) return null;
    var box = el('section', 'f-gloss');
    box.appendChild(el('h3', 'f-gloss-h', g.title || '図鑑'));
    var ul = el('ul', 'f-gloss-l');
    g.items.forEach(function (it) {
      if (!it || !it.name) return;
      var li = el('li', 'g-it');
      var ph = it.photo && it.photo.src ? it.photo : photosOf(it.dish ? dishById(it.dish) : null)[0];
      if (ph) {
        var fig = el('div', 'g-ph');
        fig.appendChild(photoImg(ph, true, it.name));
        li.appendChild(fig);
      }
      li.appendChild(el('div', 'g-nm', it.name));
      if (it.name_zh) { var z = el('div', 'zh', it.name_zh); z.lang = 'zh-Hant'; li.appendChild(z); }
      if (it.desc) li.appendChild(el('p', 'g-ds', it.desc));
      if (ph) li.appendChild(creditLine(ph));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }
  function foodsBox(foods) {
    var list = (foods || []).filter(function (x) { return x && x.name; });
    if (!list.length) return null;
    var box = el('div', 'f-foods');
    var h = el('div', 'f-foods-h');
    h.appendChild(ic('utensils'));
    h.appendChild(document.createTextNode('食べたい物'));
    box.appendChild(h);
    var ul = el('ul', 'f-foods-l');
    list.forEach(function (x) {
      var li = el('li', 'f-food');
      var t = el('div', 'ff-t');
      t.appendChild(el('span', 'ff-n', x.name));
      if (x.name_zh && plain(x.name_zh) !== plain(x.name)) { var z = el('span', 'zh', x.name_zh); z.lang = 'zh-Hant'; t.appendChild(z); }
      li.appendChild(t);
      var m = [x.shop, x.price].filter(Boolean).join(' · ');
      if (m) li.appendChild(el('div', 'ff-m', m));
      if (x.desc) li.appendChild(el('p', 'ff-d', x.desc));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }
  // 誌面の夜市1つ: 番号・写真・規模・本文・イチオシ・食べたい物・詳しい歩き方（折りたたみ）・Google マップ
  function itemArticle(p) {
    var a = el('article', 'f-item');
    a.id = 'fi-' + p._n;
    var hd = el('header', 'fi-h');
    hd.appendChild(el('span', 'f-num rk', String(p._n)));
    var tt = el('div', 'fi-t');
    tt.appendChild(el('h3', 'fi-n', p.name));
    if (p.name_zh && plain(p.name_zh) !== plain(p.name)) { var z = el('div', 'zh', p.name_zh); z.lang = 'zh-Hant'; tt.appendChild(z); }
    hd.appendChild(tt);
    a.appendChild(hd);
    var ph = photosOf(p);
    if (ph.length) a.appendChild(photoStrip(ph, p.name + 'の写真'));
    var mt = [p.area, p.size_note].filter(Boolean).join(' · ');
    if (mt) a.appendChild(el('div', 'f-rmeta', mt));
    if (p.body) a.appendChild(mdBlock(p.body));
    var pk = picksBox(p.picks);
    if (pk) a.appendChild(pk);
    var fd = foodsBox(p.foods);
    if (fd) a.appendChild(fd);
    if (p.detail) {
      var d = el('details', 'f-sec f-detail');
      d.appendChild(el('summary', null, 'この夜市の詳しい歩き方'));
      d.appendChild(mdBlock(p.detail));
      a.appendChild(d);
    }
    var g = el('a', 'btn', 'Google マップ');
    g.appendChild(ic('external-link'));
    g.href = featGmaps(p); g.target = '_blank'; g.rel = 'noopener';
    a.appendChild(g);
    return a;
  }
  function renderFeature(f) {
    var box = $('feature');
    box.textContent = '';
    if (featMap) { featMap.remove(); featMap = null; }
    var back = el('button', 'e-back'); back.appendChild(ic('arrow-left')); back.appendChild(document.createTextNode('一覧にもどる'));
    back.onclick = function () { history.replaceState(null, '', location.pathname + location.search); showList(); };
    box.appendChild(back);
    var h = el('header', 'fh');
    h.appendChild(el('div', 'fh-k', '特集'));
    var fz = f.title_zh || FEAT_ZH[f.id];
    if (fz) { var fzh = el('div', 'fh-zh', fz); fzh.lang = 'zh-Hant'; h.appendChild(fzh); }
    h.appendChild(el('h2', 'fh-t', f.title));
    if (f.subtitle) h.appendChild(el('div', 'fh-s', f.subtitle));
    box.appendChild(h);
    if (f.type === 'phrases') { renderPhrases(box, f); return; }
    var ranking = f.type === 'ranking';
    var pins = ranking
      ? (f.items || []).filter(function (p) { return p && p.name; })
        .map(function (p, i) { return { p: p, r: +p.rank || i + 1 }; })
        .sort(function (a, b) { return a.r - b.r; })
        .map(function (x) { var o = {}; for (var k in x.p) o[k] = x.p[k]; o._n = x.r; o.note = o.size_note || ''; return o; })
      : (f.pins || []).filter(function (p) { return p && p.name; });
    function numOf(p, i) { return ranking ? p._n : i + 1; }
    // 本文の『イチオシ』（picks）に出てくる店も、上の地図にピンを立てる（同じ場所のピンがあれば足さない）
    var pickIds = [];
    (f.sections || []).forEach(function (sec) { (sec.picks || []).forEach(function (id) { if (pickIds.indexOf(id) < 0) pickIds.push(id); }); });
    if (ranking) (f.items || []).forEach(function (it) { (it.picks || []).forEach(function (id) { if (pickIds.indexOf(id) < 0) pickIds.push(id); }); });
    var near = function (a, b) { return Math.abs(a.lat - b.lat) < 0.0004 && Math.abs(a.lng - b.lng) < 0.0004; };
    var baseN = pins.reduce(function (mx, p, i) { return Math.max(mx, numOf(p, i)); }, 0);
    var extra = [];
    pickIds.map(placeById).filter(function (q) { return q && typeof q.lat === 'number' && typeof q.lng === 'number'; }).forEach(function (q) {
      var same = pins.some(function (p) { return typeof p.lat === 'number' && near(p, q) && nameKey(p.name).slice(0, 2) === nameKey(q.name).slice(0, 2); });
      if (!same) extra.push({ p: q, n: baseN + extra.length + 1 });
    });
    featNames = {};
    pins.forEach(function (p, i) { featNameAdd(p.name, featGmaps(p), numOf(p, i)); featNameAdd(p.name_zh, featGmaps(p), numOf(p, i)); });
    extra.forEach(function (x) { featNameAdd(x.p.name, featGmaps(x.p), x.n); featNameAdd(x.p.name_zh, featGmaps(x.p), x.n); });
    pickIds.map(placeById).filter(Boolean).forEach(function (q) { featNameAdd(q.name, featGmaps(q), null); featNameAdd(q.name_zh, featGmaps(q), null); });
    // 豪華版（sections・図鑑・写真・食べたい物・詳しい歩き方などがある ranking）は誌面で出す。無ければ今までの一覧
    var mag = ranking && ((f.sections || []).length || f.glossary || pins.some(function (p) { return photosOf(p).length || (p.foods || []).length || p.detail || (p.picks || []).length; }));
    function leadBox() { var lb = el('div', 'f-lead'); lb.appendChild(mdBlock(f.lead)); return lb; }
    if (ranking && f.lead) box.appendChild(leadBox());
    var mapDiv = el('div', 'f-map');
    // ピンが1つも無い特集（旅の準備など）は地図の枠を出さない
    if (pins.some(function (p) { return p.lat != null && p.lng != null; }) || extra.length) box.appendChild(mapDiv);
    var list = el('ol', 'f-pins');
    if (!mag) pins.forEach(function (p, i) {
      var li = el('li');
      li.appendChild(el('span', 'f-num' + (ranking ? ' rk' : ''), String(numOf(p, i))));
      var b = el('div', 'f-pbody');
      var pnm = el('a', 'name f-gl');
      pnm.appendChild(document.createTextNode(p.name));
      pnm.appendChild(ic('external-link'));
      pnm.href = featGmaps(p); pnm.target = '_blank'; pnm.rel = 'noopener';
      b.appendChild(pnm);
      if (p.name_zh && plain(p.name_zh) !== plain(p.name)) { var pz = el('div', 'zh', p.name_zh); pz.lang = 'zh-Hant'; b.appendChild(pz); }
      if (ranking) {
        var mt = [p.area, p.size_note].filter(Boolean).join(' · ');
        if (mt) b.appendChild(el('div', 'f-rmeta', mt));
        if (p.body) b.appendChild(mdBlock(p.body));
      } else if (p.note) { var mm = el('div', 'memo'); inlineMd(mm, p.note); b.appendChild(mm); }
      var a = el('a', 'btn', 'Google マップ');
      a.appendChild(ic('external-link'));
      a.href = featGmaps(p); a.target = '_blank'; a.rel = 'noopener';
      b.appendChild(a);
      li.appendChild(b);
      list.appendChild(li);
    });
    // 場所の一覧は地図のすぐ下に開いて置く（地図の番号と名前が離れないように）
    if (!mag && pins.length) {
      var pl = el('details', 'f-sec');
      pl.open = true;
      pl.appendChild(el('summary', null, (ranking ? '行く順のおすすめ（' : '場所の一覧（') + pins.length + '）'));
      pl.appendChild(list);
      box.appendChild(pl);
    }

    function secBlocks() {
      (f.sections || []).forEach(function (sec, i) {
        var d = el('details', 'f-sec');
        if (i === 0) d.open = true;
        d.appendChild(el('summary', null, sec.title));
        d.appendChild(mdBlock(sec.body));
        var spk = picksBox(sec.picks);
        if (spk) d.appendChild(spk);
        box.appendChild(d);
      });
      var gl = glossaryBox(f.glossary);
      if (gl) box.appendChild(gl);
    }
    if (mag) {
      secBlocks();
      var ih = el('h3', 'f-items-h', '行く順のおすすめ（' + pins.length + '）');
      box.appendChild(ih);
      var toc = el('nav', 'f-toc');
      toc.setAttribute('aria-label', '夜市へ移動');
      pins.forEach(function (p) {
        var t = el('button', 'f-toc-b');
        t.type = 'button';
        t.appendChild(el('span', 'f-toc-n', String(p._n)));
        t.appendChild(document.createTextNode(p.short || p.name));
        t.onclick = function () {
          var target = document.getElementById('fi-' + p._n);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        toc.appendChild(t);
      });
      box.appendChild(toc);
      pins.forEach(function (p) { box.appendChild(itemArticle(p)); });
    }
    var photos = (f.photos || []).filter(function (x) { return x && x.src; });
    if (photos.length) {
      var ph = el('div', 'f-photos');
      photos.forEach(function (x) {
        var fig = el('figure');
        var im = el('img'); im.src = x.src; im.alt = x.caption || ''; im.loading = 'lazy';
        fig.appendChild(im);
        var fc = el('figcaption');
        fc.appendChild(el('span', 'fc-c', x.caption || ''));
        var hasSrc = x.source_url && /^https?:\/\//i.test(x.source_url);
        var fm = el(hasSrc ? 'a' : 'span', 'fc-m');
        if (hasSrc) { fm.href = x.source_url; fm.target = '_blank'; fm.rel = 'noopener'; }
        fm.appendChild(document.createTextNode((x.credit || '') + ' ／ ' + (x.license || '') + (hasSrc ? ' ／ 元ページ' : '')));
        fc.appendChild(fm);
        var lu = LICENSE_URL[x.license];
        if (lu) { var la = el('a', 'fc-l', '（' + x.license + ' の規約）'); la.href = lu; la.target = '_blank'; la.rel = 'noopener'; fc.appendChild(la); }
        fig.appendChild(fc);
        ph.appendChild(fig);
      });
      box.appendChild(ph);
    }
    if (!mag) secBlocks();
    // 出典の断り書きは末尾（参考ページの上）
    if (!ranking && f.lead) box.appendChild(leadBox());
    if ((f.refs || []).length) {
      var r = el('div', 'f-refs');
      r.appendChild(el('div', 'e-group', '参考になるページ'));
      f.refs.forEach(function (x) {
        if (!x || !/^https?:\/\//i.test(x.url || '')) return;
        var a = el('a', 'f-ref', x.title || x.url); a.href = x.url; a.target = '_blank'; a.rel = 'noopener';
        r.appendChild(a);
      });
      box.appendChild(r);
    }
    if (f.updated) box.appendChild(el('div', 'f-upd', '更新: ' + f.updated));

    featNames = null; // 本文を組み終えたら索引を外す（ほかの画面の太字に効かせない）
    if (!mapDiv.isConnected) return;
    if (typeof L === 'undefined') { mapDiv.textContent = '地図ライブラリを読み込めませんでした。'; return; }
    featMap = L.map(mapDiv, { zoomControl: true, minZoom: 5, maxZoom: 19, scrollWheelZoom: false, zoomSnap: 0.25 });
    var c = f.center || [25.04, 121.54];
    featMap.setView(c, f.zoom || 14); // 点が2つ以上あれば下で fitBounds し直す
    addBase(featMap);
    var pts = [], fmarks = [];
    (f.lines || []).forEach(function (ln) {
      if (!Array.isArray(ln.coords) || ln.coords.length < 2) return;
      L.polyline(ln.coords, { color: '#b8321f', weight: 3, opacity: .9, dashArray: '6 6' }).addTo(featMap);
    });
    pins.forEach(function (p, i) {
      if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
      pts.push([p.lat, p.lng]);
      var ic = L.divIcon({ className: '', html: '<div class="f-pin">' + numOf(p, i) + '</div>', iconSize: [24, 24], iconAnchor: [12, 12] });
      var mk = L.marker([p.lat, p.lng], { icon: ic, title: p.name }).addTo(featMap).bindPopup(featPopup(p, numOf(p, i)), { minWidth: 200 });
      fmarks.push({ m: mk, n: numOf(p, i) });
    });
    extra.forEach(function (x) {
      pts.push([x.p.lat, x.p.lng]);
      var ic2 = L.divIcon({ className: '', html: '<div class="f-pin pk">' + x.n + '</div>', iconSize: [24, 24], iconAnchor: [12, 12] });
      var mk2 = L.marker([x.p.lat, x.p.lng], { icon: ic2, title: x.p.name }).addTo(featMap).bindPopup(featPopup(x.p, x.n), { minWidth: 200 });
      fmarks.push({ m: mk2, n: x.n, pk: true });
    });
    if (pts.length === 1) featMap.setView(pts[0], 16);
    if (pts.length > 1) featMap.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 16 });
    // 近いピンどうしは、画面上で少しだけ離して重ならないようにする
    function spreadPins() {
      if (!featMap) return;
      var pt = fmarks.map(function (x) { return featMap.latLngToContainerPoint(x.m.getLatLng()); });
      var off = fmarks.map(function () { return [0, 0]; });
      for (var i = 0; i < pt.length; i++) for (var j = i + 1; j < pt.length; j++) {
        var dx = pt[j].x - pt[i].x, dy = pt[j].y - pt[i].y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < 28) {
          if (d < 1) { dx = 1; dy = 0; d = 1; }
          var k = (28 - d) / 2 / d;
          off[i][0] -= dx * k; off[i][1] -= dy * k; off[j][0] += dx * k; off[j][1] += dy * k;
        }
      }
      fmarks.forEach(function (x, i) {
        x.m.setIcon(L.divIcon({ className: '', html: '<div class="f-pin' + (x.pk ? ' pk' : '') + '">' + x.n + '</div>', iconSize: [24, 24], iconAnchor: [12 - off[i][0], 12 - off[i][1]] }));
      });
    }
    featMap.on('zoomend', spreadPins);
    spreadPins();
    setTimeout(function () { if (featMap) { featMap.invalidateSize(); spreadPins(); } }, 50);
  }
  function showFeature(id) {
    var done = function (f) {
      if (!f) return;
      featId = id;
      setTab('feature');
      closeSheet();
      renderFeature(f);
      $('feature').scrollTop = 0;
    };
    if (featCache[id]) { done(featCache[id]); return; }
    if (!/^[\w-]+$/.test(id)) return;
    (DEV ? fetchJson(BASE + 'features/' + id + '.json').catch(function () { return fetchJson('data/features/' + id + '.json'); }) : fetchJson('data/features/' + id + '.json'))
      .then(function (f) { featCache[id] = f; done(f); })
      .catch(function () { showState('map-pin', '特集を読み込めませんでした。', '一覧にもどる', showList); });
  }

  // ---------- 起動 ----------
  var hashSeen = false; // 起動直後は何もしない（もうホーム）。ハッシュが付いた後に外れた時だけホームへ
  // 共有用リンク: #at=西門町（ワープ先の名前）か #at=25.04,121.51,16（緯度,経度,ズーム）で、地図をその場所で開く
  function openFromHash() {
    if (!location.hash || location.hash === '#') { if (hashSeen) goHome(); return; }
    hashSeen = true;
    if (location.hash === '#guide') { showGuide(); return; }
    var fm = /^#feature=([\w-]+)$/.exec(location.hash || '');
    if (fm) { showFeature(fm[1]); return; }
    var em = /^#eat(?:=([^&]*))?$/.exec(location.hash || '');
    if (em) { showEat(em[1] ? decodeURIComponent(em[1]) : null); return; }
    var sm = /^#search(?:=([^&]*))?(?:&m=(.*))?$/.exec(location.hash || '');
    if (sm) {
      state.sq = sm[1] ? decodeURIComponent(sm[1]) : '';
      state.moods = sm[2] ? decodeURIComponent(sm[2]).split(',').filter(function (id) { return moodById(id); }) : [];
      $('s-q').value = state.sq;
      syncMoodChips();
      searchLimit = SHOW_MAX;
      showSearch();
      return;
    }
    var m = /^#at=(.+)$/.exec(location.hash || '');
    if (!m) return;
    var v = decodeURIComponent(m[1]);
    var ll = /^(-?[\d.]+),(-?[\d.]+)(?:,(\d+))?$/.exec(v);
    var s = ll ? { lat: +ll[1], lng: +ll[2], zoom: +(ll[3] || 16) }
      : spots.filter(function (x) { return x.name === v || x.name_zh === v; })[0]
        || spots.filter(function (x) { return (x.name || '').indexOf(v) >= 0; })[0];
    if (!s) return;
    if (state.view !== 'map') showMap(true);
    if (map) { closeSheet(); map.setView([s.lat, s.lng], +s.zoom || 15); }
    if (s.name) showSpotStory(s);
  }
  window.addEventListener('hashchange', openFromHash);

  function setChromeH() { document.documentElement.style.setProperty('--chrome-h', $('chrome').offsetHeight + 'px'); }
  function init() {
    $('home').onclick = function (e) { e.preventDefault(); goHome(); };
    [].forEach.call($('seg').querySelectorAll('button'), function (b) {
      b.onclick = function () { state.mapIds = null; state.seen = b.dataset.seen; render(); };
    });
    if (wideMq.addEventListener) wideMq.addEventListener('change', function () { setTab(state.view); render(false); setChromeH(); });
    $('btn-list').onclick = showList;
    $('btn-map').onclick = showMap;
    $('btn-guide').onclick = showGuide;
    $('btn-search').onclick = showSearch;
    $('btn-eat').onclick = function () { showEat(null); };
    $('s-q').oninput = function () { state.sq = this.value; searchLimit = SHOW_MAX; renderSearch(); };
    $('s-clear').onclick = function () { state.sq = ''; state.moods = []; $('s-q').value = ''; syncMoodChips(); searchLimit = SHOW_MAX; renderSearch(); };
    $('spot-story-close').onclick = closeSpotStory;
    $('sheet-close').onclick = function () { closeSheet(); };
    $('near-close').onclick = closeNear;
    $('btn-warp').onclick = function () { closeWarp(); openWarp(); };
    $('btn-fopen').onclick = function () {
      var on = document.body.classList.toggle('fopen');
      this.setAttribute('aria-expanded', on ? 'true' : 'false');
      setChromeH();
    };
    // 下へ送ると題字と絞り込みが隠れ、上へ戻すと出る
    var lastY = 0;
    $('list').addEventListener('scroll', function () {
      var y = this.scrollTop, d = y - lastY;
      if (y < 48) document.body.classList.remove('scrolled');
      else if (d > 10) { setChromeH(); document.body.classList.add('scrolled'); }
      else if (d < -10) document.body.classList.remove('scrolled');
      lastY = y;
    }, { passive: true });
    $('warp-close').onclick = closeWarp;
    $('warp-back').onclick = closeWarp;
    $('q').oninput = function () { state.mapIds = null; state.q = this.value; render(); };
    $('sel-area').onchange = function () { state.mapIds = null; state.area = this.value; render(); };
    $('sel-stars').onchange = function () { state.mapIds = null; state.min = +this.value; render(); };

    showState(null, '読み込み中…');
    var extraReady = Promise.all([loadExtra(), loadFeatures()]).then(function () {
      $('btn-warp').hidden = !spots.length;
      $('btn-guide').hidden = !guideData && !featIndex.length;
      $('btn-eat').hidden = !dishes.length;
      buildMetro();
      if (state.all.length && state.view === 'list' && dishes.some(function (d) { return photosOf(d).length; })) render(false);
    });
    load().then(function (d) {
      var sample = d._sample;
      state.all = normalize(d);
      hideState();
      if (!state.all.length) {
        $('count').textContent = '0 件';
        $('list').textContent = '';
        showState('map-pin', 'まだ登録された場所がありません。');
        return;
      }
      buildFilters();
      setTab(state.view);
      render();
      var ar = {}; state.all.forEach(function (p) { if (p.area) ar[p.area] = (ar[p.area] || 0) + 1; });
      var top = Object.keys(ar).sort(function (x, y) { return ar[y] - ar[x]; }).slice(0, 2);
      $('brand-info').textContent = top.join('・') + 'ほか ' + state.all.length + '店';
      extraReady.then(openFromHash);
      if (sample) {
        var n = el('div', 'meta', '※ サンプルデータ表示中（data/places.json が無いため）');
        n.style.cssText = 'padding:6px 12px;background:#fff0c2';
        document.querySelector('.filters').appendChild(n);
      }
    }).catch(function () {
      $('list').textContent = '';
      showState('map-pin', 'データを読み込めませんでした。', '再読み込み', function () { location.reload(); });
    });
  }
  init();
})();
