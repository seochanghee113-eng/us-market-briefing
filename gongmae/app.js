/* =========================================================================
   온비드 공매 × 실거래가 '진짜 할인율' 판독기 — 엔진/UI
   의존: data.js (window.GONGMAE_DATA)
   ========================================================================= */
(function () {
  'use strict';

  var D = window.GONGMAE_DATA || { items: [], lawd: [], prpt: [] };
  var LS = { key: 'gongmae.key', prefs: 'gongmae.prefs', custom: 'gongmae.custom', markets: 'gongmae.markets' };
  var $ = function (id) { return document.getElementById(id); };

  var state = {
    grade: 'all', kind: 'all', sort: 'real', q: '', conservative: true,
    custom: [], markets: {}, apiKey: '',
    onbidResults: [], molit: null
  };

  /* ─────────────── 유틸 ─────────────── */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : null;
  }
  function won(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }
  function shortWon(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var neg = n < 0; n = Math.abs(Math.round(n));
    var s;
    if (n >= 1e8) {
      var e = Math.floor(n / 1e8), m = Math.round((n - e * 1e8) / 1e4);
      s = e + '억' + (m ? ' ' + m.toLocaleString('ko-KR') + '만' : '');
    } else if (n >= 1e4) {
      var mm = n / 1e4;
      s = (mm >= 100 ? Math.round(mm).toLocaleString('ko-KR') : (Math.round(mm * 10) / 10).toLocaleString('ko-KR')) + '만';
    } else {
      s = n.toLocaleString('ko-KR');
    }
    return (neg ? '-' : '') + s + '원';
  }
  function pct(x, d) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    var s = x.toFixed(d === undefined ? 1 : d);
    return (x > 0 ? '+' : '') + s + '%';
  }
  function kst(s) {
    if (!s) return null;
    var v = String(s);
    if (/T\d\d:\d\d$/.test(v)) v += '+09:00';
    if (/^\d{4}-\d\d-\d\d$/.test(v)) v += 'T00:00+09:00';
    var d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  function fmtDt(s) {
    var d = kst(s); if (!d) return '일정 미확인';
    var k = new kst9(d);
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    return k.getUTCFullYear() + '-' + p(k.getUTCMonth() + 1) + '-' + p(k.getUTCDate()) + ' ' + p(k.getUTCHours()) + ':' + p(k.getUTCMinutes());
  }
  /* KST 달력 날짜의 UTC 자정 타임스탬프 — D-day를 달력일 기준으로 센다 */
  function kst9(d) { return new Date(d.getTime() + 9 * 3600000); }
  function kstDayNum(d) {
    var k = kst9(d);
    return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
  }
  function todayKstNum() {
    var n = kst9(new Date());
    return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  }
  function dday(item) {
    var end = kst(item.bidEnd);
    if (!end) {
      if (kst(item.bidStart)) return { text: '일정 확인', cls: '' };
      return { text: '일정 미확인', cls: '' };
    }
    if (end.getTime() < Date.now()) return { text: '입찰 마감', cls: '' };
    var days = Math.round((kstDayNum(end) - todayKstNum()) / 86400000);
    if (days <= 0) return { text: '오늘 마감', cls: 'dday' };
    if (days <= 3) return { text: 'D-' + days, cls: 'dday' };
    if (days <= 10) return { text: 'D-' + days, cls: 'dday soon' };
    return { text: 'D-' + days, cls: '' };
  }
  function periodText(item) {
    var s = item.bidStart ? fmtDt(item.bidStart) : null;
    var e = item.bidEnd ? fmtDt(item.bidEnd) : null;
    if (s && e) return s + ' ~ ' + e;
    if (s) return s + ' ~ 종료 미확인';
    if (e) return '시작 미확인 ~ ' + e;
    return '일정 미확인 (공고문 확인)';
  }
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function pctl(a, p) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; });
    var i = Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * p)));
    return s[i];
  }
  function sumCosts(list) {
    return (list || []).reduce(function (a, c) { return a + (num(c.amount) || 0); }, 0);
  }

  /* ─────────────── 판독 엔진 ─────────────── */
  function gradeOf(rate, weight, critical, hasMarket) {
    if (critical) return 'red';
    if (!hasMarket || rate === null) return 'yellow';
    if (rate < 5) return 'red';
    if (rate >= 20 && weight <= 3) return 'green';
    return 'yellow';
  }
  function gradeMeta(g) {
    if (g === 'green') return { label: '🟢 실속', cls: 'green', short: '실속' };
    if (g === 'red') return { label: '🔴 권리함정', cls: 'red', short: '함정' };
    return { label: '🟡 확인필요', cls: 'yellow', short: '확인' };
  }
  function evaluate(item, conservative) {
    var costs = item.costs || [];
    var minBid = num(item.minBid);
    var totalAll = (minBid || 0) + sumCosts(costs);
    var totalConfirmed = (minBid || 0) + sumCosts(costs.filter(function (c) { return !c.uncertain; }));
    var total = conservative ? totalAll : totalConfirmed;
    var market = item.market && num(item.market.value) ? num(item.market.value) : null;
    var appraisal = num(item.appraisal);
    var displayRate = (appraisal && minBid) ? (appraisal - minBid) / appraisal * 100 : null;
    var realRateAll = (market && minBid) ? (market - totalAll) / market * 100 : null;
    var realRateConfirmed = (market && minBid) ? (market - totalConfirmed) / market * 100 : null;
    var realRate = conservative ? realRateAll : realRateConfirmed;
    var rights = item.rights || [];
    var critical = rights.some(function (r) { return r.level === 'critical'; });
    var weight = rights.reduce(function (a, r) { return a + (r.level === 'critical' ? 0 : (num(r.weight) || 1)); }, 0);
    var hasMarket = !!(market && minBid);
    var grade = gradeOf(realRate, weight, critical, hasMarket);
    var gradeAlt = gradeOf(conservative ? realRateConfirmed : realRateAll, weight, critical, hasMarket);
    var deposit = (item.costs || []).filter(function (c) { return /보증금/.test(c.label || ''); })
      .reduce(function (a, c) { return a + (num(c.amount) || 0); }, 0);
    return {
      minBid: minBid, appraisal: appraisal, market: market,
      total: total, totalAll: totalAll, totalConfirmed: totalConfirmed,
      costSum: sumCosts(costs), costSumView: conservative ? sumCosts(costs) : sumCosts(costs.filter(function (c) { return !c.uncertain; })),
      uncertainSum: sumCosts(costs.filter(function (c) { return c.uncertain; })),
      displayRate: displayRate, realRate: realRate, realRateAll: realRateAll, realRateConfirmed: realRateConfirmed,
      diff: (market && minBid) ? market - total : null,
      grade: grade, gradeAlt: gradeAlt, weight: weight, critical: critical,
      hasMarket: hasMarket, pending: !hasMarket, deposit: deposit
    };
  }
  function allItems() {
    var base = (D.items || []).concat(state.custom || []);
    return base.map(function (it) {
      var ov = state.markets && state.markets[it.id];
      if (ov) {
        var copy = {}; for (var k in it) copy[k] = it[k];
        copy.market = ov; copy.marketFrom = 'api';
        return copy;
      }
      return it;
    });
  }
  function findItem(id) {
    var list = allItems();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ─────────────── KPI ─────────────── */
  function renderKpis() {
    var items = allItems();
    var evs = items.map(function (i) { return evaluate(i, state.conservative); });
    var g = { green: 0, yellow: 0, red: 0 };
    evs.forEach(function (e) { g[e.grade]++; });
    var dr = evs.map(function (e) { return e.displayRate; }).filter(function (v) { return v !== null; });
    var rr = evs.map(function (e) { return e.realRate; }).filter(function (v) { return v !== null; });
    var avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
    var adr = avg(dr), arr = avg(rr);
    var risk = 0;
    items.forEach(function (it) {
      var e = evaluate(it, state.conservative);
      if (e.critical) risk += e.deposit;
    });
    var gap = (adr !== null && arr !== null) ? arr - adr : null;

    var html = '';
    html += '<div class="kpi"><div class="k">오늘 판독한 물건</div><div class="v">' + items.length + '건</div>' +
      '<div class="split"><span class="g">🟢 ' + g.green + '</span><span class="y">🟡 ' + g.yellow + '</span><span class="r">🔴 ' + g.red + '</span></div>' +
      '<div class="s">온비드 실조회 + 실시간 추가</div></div>';
    html += '<div class="kpi warn"><div class="k">평균 표시 할인율</div><div class="v">' + (adr === null ? '—' : pct(adr)) + '</div>' +
      '<div class="s">감정가 대비 · ' + dr.length + '건 평균</div></div>';
    html += '<div class="kpi ' + (arr !== null && arr >= 15 ? 'good' : 'gap') + '"><div class="k">평균 진짜 할인율</div><div class="v">' + (arr === null ? '—' : pct(arr)) + '</div>' +
      '<div class="s">시세 대비 · 시세 확인 ' + rr.length + '건' + (gap === null ? '' : ' · 표시 대비 ' + gap.toFixed(1) + 'p') + '</div></div>';
    html += '<div class="kpi gap"><div class="k">걸러낸 인수 위험</div><div class="v">' + shortWon(risk) + '</div>' +
      '<div class="s">🔴 물건의 선순위 임차인 보증금 합계</div></div>';
    $('kpi').innerHTML = html;
  }

  /* ─────────────── 목록 ─────────────── */
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = allItems().filter(function (it) {
      var e = evaluate(it, state.conservative);
      if (state.grade !== 'all' && e.grade !== state.grade) return false;
      if (state.kind !== 'all' && it.kind !== state.kind) return false;
      if (q) {
        var hay = (it.title + ' ' + it.sub + ' ' + it.id + ' ' + (it.typeName || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var evCache = {};
    list.forEach(function (it) { evCache[it.id] = evaluate(it, state.conservative); });
    list.sort(function (a, b) {
      var ea = evCache[a.id], eb = evCache[b.id];
      if (state.sort === 'ending') {
        var da = kst(a.bidEnd), db = kst(b.bidEnd);
        return (da ? da.getTime() : Infinity) - (db ? db.getTime() : Infinity);
      }
      if (state.sort === 'cost') {
        return (ea.total || Infinity) - (eb.total || Infinity);
      }
      if (state.sort === 'display') {
        return (eb.displayRate === null ? -Infinity : eb.displayRate) - (ea.displayRate === null ? -Infinity : ea.displayRate);
      }
      return (eb.realRate === null ? -Infinity : eb.realRate) - (ea.realRate === null ? -Infinity : ea.realRate);
    });
    return { list: list, ev: evCache };
  }

  function cardHtml(item, ev) {
    var gm = gradeMeta(ev.grade);
    var dd = dday(item);
    var rights = (item.rights || []);
    var rt = rights.slice(0, 3).map(function (r) {
      return '<span class="rtag ' + (r.level === 'critical' ? 'critical' : 'caution') + '">' + esc(r.tag) + '</span>';
    }).join('');
    if (rights.length > 3) rt += '<span class="rtag">+' + (rights.length - 3) + '</span>';

    var disp = ev.displayRate === null
      ? (item.appraisal ? '—' : '감정가 없음')
      : pct(ev.displayRate);
    var dispCls = ev.displayRate === null ? 'dim' : 'dim';
    var realCls = ev.grade === 'green' ? 'green' : (ev.grade === 'red' ? 'red' : 'yellow');
    var realTxt = ev.realRate === null ? '판독 보류' : pct(ev.realRate);
    var realSub;
    if (ev.market === null) {
      realSub = item.market && item.market.basis ? '시세 미확인 — ' + esc(item.market.basis.slice(0, 42)) + '…' : '시세를 확인해야 계산됩니다';
    } else if (ev.diff >= 0) {
      realSub = '시세 ' + shortWon(ev.market) + ' 대비 ' + shortWon(ev.diff) + ' 저렴';
    } else {
      realSub = '시세 ' + shortWon(ev.market) + '보다 ' + shortWon(-ev.diff) + ' 비쌈';
    }
    var barMax = 100;
    var bw = function (v) {
      if (v === null) return 0;
      return Math.max(0, Math.min(100, v)) / barMax * 100;
    };
    var costNote = ev.uncertainSum > 0
      ? '추정 ' + shortWon(ev.uncertainSum) + ' 포함'
      : '확정 비용';

    var count = 0;
    var costsLine = '';
    (item.costs || []).forEach(function (c) {
      if (count >= 2) return;
      if (!c.amount) return;
      if (!state.conservative && c.uncertain) return;
      costsLine += '<span class="rtag">' + esc(c.label) + ' ' + shortWon(c.amount) + '</span>';
      count++;
    });
    if (!state.conservative && ev.uncertainSum > 0) {
      costsLine += '<span class="rtag">추정 ' + shortWon(ev.uncertainSum) + ' 제외</span>';
    }

    return '<article class="item" data-grade="' + ev.grade + '" data-id="' + esc(item.id) + '">' +
      '<div class="item-top">' +
        '<span class="grade g-' + gm.cls + '">' + gm.label + '</span>' +
        '<span class="chip">' + esc(item.typeName || '') + '</span>' +
        (dd.text ? '<span class="chip ' + dd.cls + '">' + dd.text + '</span>' : '') +
        (item.failCount ? '<span class="chip">' + item.failCount + '회 유찰</span>' : '') +
      '</div>' +
      '<h3>' + esc(item.title) + '</h3>' +
      '<div class="loc">' + esc(item.sub) + ' · <span class="mono">' + esc(item.id) + '</span></div>' +
      '<div class="numbers">' +
        '<div class="nrow dim"><span class="k">감정가</span><span class="v">' + (item.appraisal ? shortWon(item.appraisal) : '없음') + '</span></div>' +
        '<div class="nrow"><span class="k">최저입찰가</span><span class="v">' + shortWon(item.minBid) + '</span></div>' +
        '<div class="nrow ' + dispCls + '"><span class="k">표시 할인율</span><span class="v' + (ev.displayRate === null ? '' : ' del') + '">' + disp + '</span></div>' +
        '<div class="nrow cost"><span class="k">+ 인수·부대비용' + (state.conservative ? '' : ' (확정만)') + '</span><span class="v">' + (ev.costSumView ? '+' + shortWon(ev.costSumView) : '0원') + '</span></div>' +
        '<div class="nrow total"><span class="k">실질 취득원가</span><span class="v">' + shortWon(ev.total) + '</span></div>' +
        '<div class="nrow"><span class="k">시세 (실거래 기준)</span><span class="v">' + (ev.market ? shortWon(ev.market) : '미확인') + '</span></div>' +
      '</div>' +
      '<div class="rate-box">' +
        '<div class="rate-main">' +
          '<div class="rate-label">진짜 할인율</div>' +
          '<div class="rate-val ' + (ev.realRate === null ? 'none' : realCls) + '">' + realTxt + '</div>' +
          '<div class="rate-sub">' + realSub + '</div>' +
        '</div>' +
        '<div class="bars" aria-hidden="true">' +
          '<div class="bar-line"><span>표시</span><div class="track"><i style="width:' + bw(ev.displayRate) + '%"></i></div></div>' +
          '<div class="bar-line"><span>진짜</span><div class="track"><i class="' + realCls + '" style="width:' + bw(ev.realRate) + '%"></i></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="tags">' + rt + costsLine + '</div>' +
      (ev.gradeAlt !== ev.grade
        ? '<div class="alt-note">다른 기준으로 보면 <b>' + gradeMeta(ev.gradeAlt).label + '</b> (' + (state.conservative ? '확정 비용만' : '추정 포함') + ')</div>'
        : '') +
      '<div class="item-actions">' +
        '<button class="btn primary" type="button" data-action="detail" data-id="' + esc(item.id) + '">상세 판독</button>' +
        (item.link ? '<a class="btn" href="' + esc(item.link) + '" target="_blank" rel="noopener">온비드 원문 ↗</a>' : '') +
      '</div>' +
    '</article>';
  }

  function renderBoard() {
    var f = filtered();
    $('board').innerHTML = f.list.map(function (it) { return cardHtml(it, f.ev[it.id]); }).join('');
    $('empty').hidden = f.list.length > 0;
    var counts = { all: 0, green: 0, yellow: 0, red: 0 };
    allItems().forEach(function (it) {
      counts.all++;
      counts[evaluate(it, state.conservative).grade]++;
    });
    document.querySelectorAll('[data-count]').forEach(function (b) {
      b.textContent = counts[b.getAttribute('data-count')] || 0;
    });
    renderKpis();
  }

  /* ─────────────── 상세 모달 ─────────────── */
  function costRowsHtml(item) {
    var rows = '<div class="costrow"><div class="lbl">최저입찰가</div><div class="amt">' + won(item.minBid) + '</div></div>';
    (item.costs || []).forEach(function (c) {
      rows += '<div class="costrow' + (c.uncertain ? ' unc' : '') + '">' +
        '<div class="lbl">+ ' + esc(c.label) + (c.uncertain ? '<span class="uflag">추정</span>' : '') + '</div>' +
        '<div class="amt">' + won(c.amount) + '</div>' +
        (c.note ? '<div class="note">' + esc(c.note) + '</div>' : '') +
        '</div>';
    });
    return rows;
  }
  function detailHtml(item, ev) {
    var gm = gradeMeta(ev.grade);
    var rights = item.rights || [];
    var m = item.market;
    var conf = m && m.confidence === 'high' ? '신뢰 높음' : (m && m.confidence === 'low' ? '신뢰 낮음(추정)' : '보통');
    var h = '';

    h += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">' +
      '<span class="grade g-' + gm.cls + '">' + gm.label + '</span>' +
      '<span class="chip">' + esc(item.typeName || '') + '</span>' +
      (item.failCount ? '<span class="chip">' + item.failCount + '회 유찰</span>' : '') +
      '<span class="chip mono">' + esc(item.id) + '</span></div>';

    h += '<div class="kv" style="margin-bottom:12px">' +
      '<div class="k">표시 할인율 (감정가 대비)</div><div class="v">' + (ev.displayRate === null ? '계산 불가' : pct(ev.displayRate)) + '</div>' +
      '<div class="k">실질 취득원가 (보수)</div><div class="v">' + won(ev.totalAll) + '</div>' +
      '<div class="k">진짜 할인율 (현재 설정)</div><div class="v" style="color:var(--' + (ev.grade === 'green' ? 'green' : ev.grade === 'red' ? 'red' : 'amber') + ')">' + (ev.realRate === null ? '판독 보류' : pct(ev.realRate)) + '</div>' +
      '<div class="k">확정 비용만 적용 시</div><div class="v">' + won(ev.totalConfirmed) + ' · ' + (ev.realRateConfirmed === null ? '판독 불가' : pct(ev.realRateConfirmed)) + '</div>' +
      (ev.displayRate !== null && ev.realRate !== null
        ? '<div class="k">감정가 착시 (표시 − 진짜)</div><div class="v">' + (ev.displayRate - ev.realRate).toFixed(1) + 'p</div>'
        : '') +
      '</div>';

    h += '<h3>입찰 조건</h3><div class="kv">' +
      '<div class="k">매각주체</div><div class="v">' + esc(item.org || '—') + '</div>' +
      '<div class="k">회차</div><div class="v">' + (item.round ? item.round + '회차' : '미확인') + '</div>' +
      '<div class="k">입찰기간</div><div class="v">' + periodText(item) + '</div>' +
      '<div class="k">입찰보증금 (10%)</div><div class="v">' + won((ev.minBid || 0) * (item.depositRate || 0.1)) + '</div>' +
      '<div class="k">잔금·인도</div><div class="v" style="max-width:340px">' + esc(item.payTerms || '공고문 확인') + '</div>' +
      '</div>';

    h += '<h3>시세 근거</h3>';
    if (m && m.value) {
      h += '<div class="marketbox"><div class="big">' + won(m.value) + '</div>' +
        (m.low && m.high ? '<div style="font-size:12px;color:var(--muted)">범위 ' + shortWon(m.low) + ' ~ ' + shortWon(m.high) + '</div>' : '') +
        '<div class="basis">' + esc(m.basis || '') + '</div>' +
        '<div class="src">출처 ' + esc(m.source || '—') + ' · 기준 ' + esc(m.asOf || '—') + ' · ' + conf + (item.marketFrom === 'api' ? ' · API 적용' : '') + '</div></div>';
    } else {
      h += '<div class="marketbox"><div style="font-weight:800;color:var(--muted)">시세 미확인</div><div class="basis">' +
        esc(m && m.basis ? m.basis : '실거래 표본이 없어 시세를 산정하지 못했습니다. 국토부 실거래가 API로 확인하거나 계산기에 직접 시세를 넣어 판독하세요.') + '</div></div>';
    }

    h += '<h3>실질 취득원가 구성</h3><div class="costlist">' + costRowsHtml(item) +
      '<div class="costrow" style="background:var(--bg)"><div class="lbl" style="font-weight:900">= 실질 취득원가</div><div class="amt" style="font-weight:900">' + won(ev.totalAll) + '</div>' +
      (ev.uncertainSum ? '<div class="note">주황색 ‘추정’ 항목 합계 ' + won(ev.uncertainSum) + ' — 공고문에서 확정해야 합니다.</div>' : '') +
      '</div></div>';

    h += '<h3>권리·리스크 체크</h3><div class="rlist">';
    if (!rights.length) h += '<div class="rrow caution"><span class="ico">!</span><div><div class="t">확인된 특이사항 없음</div><div class="n">다만 공고문·등기부·전입세대 확인은 필수입니다.</div></div></div>';
    rights.forEach(function (r) {
      h += '<div class="rrow ' + (r.level === 'critical' ? 'critical' : 'caution') + '"><span class="ico">' +
        (r.level === 'critical' ? '⛔' : '⚠️') + '</span><div><div class="t">' + esc(r.tag) + '</div><div class="n">' + esc(r.note || '') + '</div></div></div>';
    });
    h += '</div>';

    if (ev.market) {
      h += '<h3>민감도 — 비용이 늘면 할인율은</h3><table class="sens"><thead><tr><th>시나리오</th><th>진짜 할인율</th></tr></thead><tbody>';
      var base = ev.totalAll;
      var rows = [['보수 판독 (추정 포함)', ev.realRateAll], ['확정 비용만', ev.realRateConfirmed]];
      var add = function (label, extra) { rows.push([label, (ev.market - (base + extra)) / ev.market * 100]); };
      add('수리·명도비 +200만원', 2000000);
      add('체납관리비 +500만원', 5000000);
      if (item.kind === 'estate') { add('인수 보증금 +5,000만원', 50000000); add('인수 보증금 +1억원', 100000000); }
      rows.forEach(function (r) {
        h += '<tr><td>' + esc(r[0]) + '</td><td class="' + (r[1] < 0 ? 'neg' : '') + '">' + (r[1] === null ? '—' : pct(r[1])) + '</td></tr>';
      });
      h += '</tbody></table>';
    }

    h += '<h3>판독 소견</h3><div class="verdict">' + esc(
      (item.marketFrom === 'api' && item.market)
        ? '국토부 실거래가로 시세를 적용한 판독입니다. 실제 거래는 층·향·상태에 따라 달라지므로 공고문·현장과 함께 보십시오. 남은 확인 항목은 아래 권리·리스크 체크에 그대로 남아 있습니다.'
        : (item.verdict || '')
    ) + '</div>';
    if (item.note) h += '<h3>메모</h3><div class="terms">' + esc(item.note) + '</div>';

    h += '<div class="sheet-actions">' +
      '<button class="btn primary" type="button" data-action="toCalc" data-id="' + esc(item.id) + '">이 조건으로 계산기 열기</button>' +
      (item.link ? '<a class="btn" href="' + esc(item.link) + '" target="_blank" rel="noopener">온비드 원문 ↗</a>' : '') +
      (item.marketFrom === 'api'
        ? '<button class="btn ghost" type="button" data-action="resetMarket" data-id="' + esc(item.id) + '">API 시세 되돌리기</button>' : '') +
      (String(item.id).indexOf('api-') === 0 || item.source === '온비드 API'
        ? '<button class="btn ghost" type="button" data-action="removeItem" data-id="' + esc(item.id) + '">목록에서 삭제</button>' : '') +
      '</div>';
    return h;
  }
  function openDetail(id) {
    var item = findItem(id);
    if (!item) return;
    var ev = evaluate(item, state.conservative);
    $('modalTitle').textContent = item.title;
    $('modalSub').textContent = item.sub;
    $('modalBody').innerHTML = detailHtml(item, ev);
    $('modal').hidden = false;
    document.body.style.overflow = 'hidden';
    $('modalClose').focus();
  }
  function closeDetail() {
    $('modal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ─────────────── 계산기 ─────────────── */
  var MONEY = ['cAppraisal', 'cMinBid', 'cMarket', 'cDeposit', 'cArrears', 'cVat', 'cRepair', 'cEtc'];
  function moneyVal(id) { return num($(id).value); }
  function setMoney(id, v) { $(id).value = (v || v === 0) ? Number(v).toLocaleString('ko-KR') : ''; }

  function calcModel() {
    var minBid = moneyVal('cMinBid');
    var costs = [
      { label: '인수 보증금', amount: moneyVal('cDeposit') || 0 },
      { label: '체납관리비', amount: moneyVal('cArrears') || 0 },
      { label: '부가세', amount: moneyVal('cVat') || 0 },
      { label: '수리·명도비', amount: moneyVal('cRepair') || 0 },
      { label: '기타 비용', amount: moneyVal('cEtc') || 0 }
    ].filter(function (c) { return c.amount > 0; });
    var rights = [];
    if ($('cShare').checked) rights.push({ tag: '지분물건', level: 'critical', weight: 3, note: '' });
    if ($('cTenant').checked) rights.push({ tag: '선순위 임차인', level: 'critical', weight: 3, note: '' });
    if ($('cOccupied').checked) rights.push({ tag: '점유자·명도 책임', level: 'caution', weight: 2, note: '' });
    var market = moneyVal('cMarket');
    return {
      id: 'calc', kind: 'estate', title: '계산기', sub: '', appraisal: moneyVal('cAppraisal'),
      minBid: minBid, market: market ? { value: market, basis: '직접 입력', source: '입력', asOf: '', confidence: 'medium' } : null,
      costs: costs, rights: rights, link: null
    };
  }
  function renderCalc() {
    var model = calcModel();
    var ev = evaluate(model, true);
    var market = ev.market, minBid = ev.minBid;
    var big = $('calcRate'), badge = $('calcGrade'), cmp = $('calcCmp'), rows = $('calcRows');
    var alertBox = $('calcAlert'), be = $('calcBreakeven');

    if (!minBid || !market) {
      big.className = 'big none'; big.textContent = '—';
      badge.className = 'badge2 none'; badge.textContent = '최저입찰가와 시세를 입력하세요';
      cmp.textContent = '실질 취득원가와 시세를 비교합니다.';
      rows.innerHTML = '';
      be.hidden = true; alertBox.hidden = true;
      return;
    }
    var gm = gradeMeta(ev.grade);
    big.className = 'big ' + gm.cls;
    big.textContent = pct(ev.realRate);
    badge.className = 'badge2 ' + gm.cls;
    badge.textContent = gm.label + (ev.pending ? ' (판독 보류)' : '');
    var diff = market - ev.total;
    cmp.innerHTML = '실질 취득원가 <b style="color:var(--text)">' + won(ev.total) + '</b> · 시세 ' + won(market) +
      ' · ' + (diff >= 0 ? '차익 ' + won(diff) : '역전 ' + won(-diff));

    var other = ev.costSum;
    rows.innerHTML =
      '<div class="orow"><span class="k">감정가</span><span class="v">' + (ev.appraisal ? won(ev.appraisal) : '—') + '</span></div>' +
      '<div class="orow"><span class="k">표시 할인율</span><span class="v">' + (ev.displayRate === null ? '—' : pct(ev.displayRate)) + '</span></div>' +
      '<div class="orow"><span class="k">+ 부대비용</span><span class="v">' + shortWon(other) + '</span></div>' +
      '<div class="orow total"><span class="k">실질 취득원가</span><span class="v">' + won(ev.total) + '</span></div>' +
      '<div class="orow"><span class="k">시세</span><span class="v">' + won(market) + '</span></div>' +
      (ev.displayRate !== null ? '<div class="orow"><span class="k">감정가 착시</span><span class="v">' + (ev.displayRate - ev.realRate).toFixed(1) + 'p</span></div>' : '');

    var target = num($('cRate').value); if (target === null) target = 15;
    var max0 = market - (minBid + other);
    var maxT = market * (1 - target / 100) - (minBid + other);
    be.hidden = false;
    be.innerHTML = '인수 보증금 손익분기 — <b>' + shortWon(max0) + '</b>까지는 시세와 같아집니다. ' +
      (maxT >= 0
        ? '‘' + target + '% 이상 남기려면’ <b>' + shortWon(maxT) + '</b>까지만 인수해야 합니다.'
        : '‘' + target + '% 이상 남기기’는 이미 불가능합니다 — 최저입찰가와 비용을 합치면 시세의 ' + (100 - target) + '%를 넘습니다.') +
      '<span style="display:block;margin-top:4px">현재 인수 보증금 ' + shortWon(moneyVal('cDeposit') || 0) + '</span>';

    alertBox.hidden = false;
    if (ev.critical) {
      alertBox.className = 'alert red';
      alertBox.textContent = '⛔ 권리함정 — ' + ($('cShare').checked ? '지분물건은 시세 비교 자체가 성립하지 않습니다. ' : '') +
        ($('cTenant').checked ? '선순위 임차인 보증금을 인수하면 실질 취득원가가 그만큼 올라갑니다. ' : '') +
        '가격이 아니라 권리를 먼저 확인하세요.';
    } else if (ev.realRate < 0) {
      alertBox.className = 'alert red';
      alertBox.textContent = '⛔ 시세보다 비쌉니다(가격함정). 감정가 할인율이 커도 의미가 없습니다.';
    } else if (ev.realRate < 5) {
      alertBox.className = 'alert';
      alertBox.textContent = '⚠️ 시세 대비 메리트가 5% 미만입니다. 수리비가 조금만 늘어도 손해로 뒤집힙니다.';
    } else if (ev.realRate >= 20 && ev.weight <= 3) {
      alertBox.className = 'alert green';
      alertBox.textContent = '🟢 실속 — 시세 대비 ' + pct(ev.realRate) + ' 남고, 지분·보증금 인수 같은 중대 함정은 없습니다. 공고문·등기부 확인으로 마무리하세요.';
    } else {
      alertBox.className = 'alert';
      alertBox.textContent = '🟡 확인필요 — 할인은 있으나 ' + (ev.realRate < 20 ? '20% 미만이거나 ' : '') + '점유·임차인·부가세 등 확인할 것이 남아 있습니다.';
    }
  }
  function fillCalcFrom(item) {
    setMoney('cAppraisal', item.appraisal || '');
    setMoney('cMinBid', item.minBid || '');
    setMoney('cMarket', item.market && item.market.value ? item.market.value : '');
    var buckets = { deposit: 0, arrears: 0, vat: 0, repair: 0, etc: 0 };
    (item.costs || []).forEach(function (c) {
      var l = c.label || '', a = num(c.amount) || 0;
      if (/보증금/.test(l)) buckets.deposit += a;
      else if (/관리비/.test(l)) buckets.arrears += a;
      else if (/부가세/.test(l)) buckets.vat += a;
      else if (/명도|수리|정비/.test(l)) buckets.repair += a;
      else buckets.etc += a;
    });
    setMoney('cDeposit', buckets.deposit); setMoney('cArrears', buckets.arrears);
    setMoney('cVat', buckets.vat); setMoney('cRepair', buckets.repair); setMoney('cEtc', buckets.etc);
    var rights = item.rights || [];
    $('cShare').checked = rights.some(function (r) { return /지분/.test(r.tag); });
    $('cTenant').checked = rights.some(function (r) { return /임차인/.test(r.tag) || /보증금/.test(r.tag); });
    $('cOccupied').checked = rights.some(function (r) { return /점유|명도|인도/.test(r.tag); });
    renderCalc();
    closeDetail();
    $('calculator').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ─────────────── API ─────────────── */
  /* 기본 경로: 서버 프록시(/api/gongmae)가 인증키를 대신 쓴다 — 방문자는 키를 넣지 않아도 된다.
     인증키를 직접 넣은 방문자는 예전처럼 브라우저에서 data.go.kr을 직접 호출한다(선택). */
  var PROXY = '/api/gongmae';
  var API_ENDPOINTS = {
    onbid: 'https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2',
    apt: 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev',
    rh: 'https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade',
    offi: 'https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade'
  };
  var ERR = {
    '30': '등록되지 않은 서비스키입니다. ① 이 API에 활용신청이 승인됐는지 ② 일반 인증키(Decoding) 값을 넣었는지 확인하세요.',
    '20': '접근이 거부됐습니다(ACCESS_DENIED). 활용신청 승인 상태를 확인하세요.',
    '22': '요청 한도를 넘었습니다. 잠시 후 다시 시도하세요.',
    '11': '필수 입력값이 빠졌습니다. 조회 조건을 확인하세요.',
    '12': '없거나 폐기된 API 주소입니다.',
    '10': '잘못된 요청입니다. 입력 형식을 확인하세요.'
  };
  function status(msg, kind) {
    var el = $('apiStatus');
    el.className = 'status show ' + (kind || 'info');
    el.innerHTML = msg;
  }
  function errText(code, detail) {
    var c = String(code || '').trim();
    if (ERR[c]) return ERR[c] + (detail ? ' <span style="font-weight:600">(' + esc(detail) + ')</span>' : '');
    if (detail) return 'API 오류 — ' + esc(detail);
    return 'API가 오류를 돌려줬습니다. 인증키와 활용신청 상태를 확인하세요.';
  }
  function buildUrl(base, params) {
    var q = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v === null || v === undefined || v === '') return;
      var sv = String(v);
      if (k === 'serviceKey' && /%[0-9A-Fa-f]{2}/.test(sv)) q.push(k + '=' + sv);
      else q.push(encodeURIComponent(k) + '=' + encodeURIComponent(sv));
    });
    return base + '?' + q.join('&');
  }
  async function getText(url) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    try {
      var res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json, application/xml, text/xml, */*' } });
      var text = await res.text();
      return { status: res.status, ok: res.ok, text: text };
    } finally { clearTimeout(timer); }
  }
  function netError(e) {
    var m = (e && e.name === 'AbortError') ? '20초 안에 응답이 없었습니다.' : (e && e.message ? e.message : String(e));
    status('요청이 브라우저에서 차단됐거나 네트워크가 끊겼습니다.<br><span style="font-weight:600">(' + esc(m) + ')</span><br>' +
      '· 회사망·광고차단 확장·보안 프로그램이 <span class="mono">apis.data.go.kr</span>을 막는 경우가 있습니다.<br>' +
      '· 아래 <b>응답 붙여넣기</b>에 포털에서 받은 원문을 넣으면 같은 파서로 판독할 수 있습니다.', 'err');
  }
  async function getJson(url) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 25000);
    try {
      var res = await fetch(url, { headers: { Accept: 'application/json' } });
      var text = await res.text();
      try { return JSON.parse(text); }
      catch (e) { return { ok: false, code: 'BAD_JSON', error: '서버 응답을 읽지 못했습니다(HTTP ' + res.status + ').' }; }
    } finally { clearTimeout(timer); }
  }
  function proxyErr(j) {
    var c = String((j && j.code) || '');
    if (c === 'NO_SERVER_KEY') return '실시간 서버가 아직 연결되지 않았습니다(서버 인증키 미설정). 위 11건 실측과 응답 붙여넣기로 모든 기능을 그대로 쓸 수 있습니다.';
    if (c === 'FORBIDDEN_ORIGIN') return '이 주소에서는 실시간 조회를 쓸 수 없습니다. zuvor.pages.dev에서 열어 주세요.';
    if (ERR[c]) return ERR[c] + (j && j.error ? ' <span style="font-weight:600">(' + esc(j.error) + ')</span>' : '');
    return '실시간 조회에 실패했습니다 — ' + esc((j && j.error) || '알 수 없는 오류');
  }

  function parseOnbidText(text, httpStatus) {
    var data;
    try { data = JSON.parse(text); }
    catch (e) {
      if (/^\s*</.test(text)) {
        var doc = new DOMParser().parseFromString(text, 'text/xml');
        var gw = doc.getElementsByTagName('OpenAPI_ServiceResponse')[0];
        if (gw) {
          var codeEl = doc.getElementsByTagName('returnReasonCode')[0];
          var authEl = doc.getElementsByTagName('returnAuthMsg')[0];
          return { error: errText(codeEl ? codeEl.textContent.trim() : '', authEl ? authEl.textContent.trim() : '응답이 XML 오류로 돌아왔습니다') };
        }
        return { error: 'JSON이 아닌 응답이 왔습니다. 인증키·승인 상태를 확인하세요.' };
      }
      return { error: '응답을 JSON으로 읽지 못했습니다' + (httpStatus ? ' (HTTP ' + httpStatus + ')' : '') + '.' };
    }
    if (data && data.OpenAPI_ServiceResponse) {
      var h = data.OpenAPI_ServiceResponse.cmmMsgHeader || {};
      return { error: errText(h.returnReasonCode || '', h.returnAuthMsg || h.errMsg || '') };
    }
    var root = (data && data.response) || data || {};
    var head = root.header;
    if (head && head.resultCode && head.resultCode !== '00') {
      return { error: errText(head.resultCode, head.resultMsg) };
    }
    var body = root.body;
    if (!body) {
      if (data && data.cmmMsgHeader) return { error: errText(data.cmmMsgHeader.returnReasonCode || '', data.cmmMsgHeader.returnAuthMsg || '') };
      return { error: '예상한 응답 구조가 아닙니다. 온비드 물건목록 API 응답인지 확인하세요.' };
    }
    var raw = body.items && body.items.item;
    if (!raw) raw = [];
    if (!Array.isArray(raw)) raw = [raw];
    return { items: raw, total: Number(body.totalCount) || raw.length };
  }

  var ONBID_BASE = 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do';
  function onbidLink(id, type) {
    return ONBID_BASE + '?srchCltrType=' + (type === 'car' ? '0002' : '0001') +
      '&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=' + encodeURIComponent(id);
  }
  function parseOnbidDate(s) {
    if (!s) return null;
    var v = String(s).replace(/[^0-9]/g, '');
    if (v.length < 12 || v.slice(0, 4) === '2999') return null;
    return v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8) + 'T' + v.slice(8, 10) + ':' + v.slice(10, 12);
  }
  function onbidToItem(raw) {
    var id = raw.cltrMngNo
      ? raw.cltrMngNo + (raw.pbctCdtnNo ? '-' + raw.pbctCdtnNo : '')
      : ('api-' + Math.random().toString(36).slice(2, 9));
    var minBid = num(String(raw.lowstBidPrcIndctCont || '').replace(/[^0-9]/g, ''));
    var appraisal = num(raw.apslEvlAmt);
    var isCar = /차량|자동차/.test(raw.cltrUsgMclsCtgrNm || '') || raw.prptDivCd === '0004';
    var rights = [];
    if (raw.alcYn === 'Y') rights.push({ tag: '지분물건', level: 'critical', weight: 3, note: '지분물건(alcYn=Y) — 단독 처분·임대 불가, 시세 비교가 성립하지 않습니다.' });
    if (raw.evcRsbyTrgtCont && /매수/.test(raw.evcRsbyTrgtCont)) rights.push({ tag: '인도 책임 매수인', level: 'caution', weight: 2, note: '온비드 표시: 인도·인수 책임 ' + raw.evcRsbyTrgtCont });
    if (num(raw.usbdNft) >= 10) rights.push({ tag: '장기 유찰 ' + raw.usbdNft + '회', level: 'caution', weight: 2, note: '10회 이상 유찰 — 가격이 시장과 맞지 않거나 권리·점유 문제가 있다는 신호입니다. 유찰 사유를 공고문에서 확인하세요.' });
    rights.push({ tag: '임대차·체납 미확인', level: 'caution', weight: 2, note: '실시간 목록 API에는 임차인·보증금·체납관리비·부가세가 없습니다. 물건상세와 공고문으로 확인하세요.' });
    return {
      id: id, kind: isCar ? 'car' : 'estate',
      title: raw.onbidCltrNm || '이름 없는 물건',
      sub: [raw.lctnSdnm, raw.lctnSggnm, raw.lctnEmdNm].filter(Boolean).join(' ') + ' · 온비드 실시간',
      org: raw.orgNm || '',
      typeName: (raw.cltrUsgMclsCtgrNm || '부동산') + (raw.dspsMthodNm ? ' · ' + raw.dspsMthodNm : ''),
      tags: [raw.pbctStatNm || '입찰', raw.pbctNsq ? raw.pbctNsq + '회차' : '', raw.usbdNft ? raw.usbdNft + '회 유찰' : ''].filter(Boolean),
      appraisal: appraisal || null,
      minBid: minBid || null,
      round: num(raw.pbctNsq), failCount: num(raw.usbdNft),
      bidStart: parseOnbidDate(raw.cltrBidBgngDt), bidEnd: parseOnbidDate(raw.cltrBidEndDt),
      depositRate: 0.1, payTerms: '공고문 확인',
      area: num(raw.bldSqms), lawd: null, dong: raw.lctnEmdNm || null,
      market: null, costs: [], rights: rights,
      verdict: '온비드 API에서 실시간으로 불러온 물건입니다. 시세를 확인하기 전에는 판독을 보류합니다. 아래 ‘국토부 실거래가’에서 지역·면적을 지정해 시세를 적용하면 진짜 할인율이 계산됩니다.',
      note: [raw.apslEvlAmt ? '감정가 ' + won(appraisal) : '감정가 없음', raw.lowstBidPrcIndctCont ? '최저입찰가 원문 ' + raw.lowstBidPrcIndctCont : '', raw.bldSqms ? '건물 ' + raw.bldSqms + '㎡' : '', raw.landSqms ? '토지 ' + raw.landSqms + '㎡' : ''].filter(Boolean).join(' · '),
      link: onbidLink(raw.cltrMngNo, isCar ? 'car' : 'estate'),
      source: '온비드 API'
    };
  }

  function renderOnbidResults() {
    var items = state.onbidResults;
    if (!items.length) { $('onbidResults').innerHTML = ''; return; }
    var rows = items.slice(0, 100).map(function (raw, i) {
      var ratio = num(raw.apslEvlAmt) && num(String(raw.lowstBidPrcIndctCont || '').replace(/[^0-9]/g, ''))
        ? (1 - num(String(raw.lowstBidPrcIndctCont).replace(/[^0-9]/g, '')) / num(raw.apslEvlAmt)) * 100 : null;
      return '<tr><td><div style="font-weight:700">' + esc(raw.onbidCltrNm || '') + '</div>' +
        '<div class="mini mono">' + esc(raw.cltrMngNo || '') + ' · ' + esc(raw.cltrUsgMclsCtgrNm || '') +
        (raw.alcYn === 'Y' ? ' · <b style="color:var(--red)">지분</b>' : '') + '</div></td>' +
        '<td class="n">' + (raw.apslEvlAmt ? shortWon(num(raw.apslEvlAmt)) : '—') + '</td>' +
        '<td class="n">' + (raw.lowstBidPrcIndctCont ? shortWon(num(String(raw.lowstBidPrcIndctCont).replace(/[^0-9]/g, ''))) : '비공개') + '</td>' +
        '<td class="n">' + (ratio === null ? '—' : pct(ratio)) + '</td>' +
        '<td class="n">' + (raw.usbdNft != null ? raw.usbdNft + '회' : '—') + '</td>' +
        '<td><button class="btn" type="button" data-action="addOnbid" data-idx="' + i + '">+ 판독기</button></td></tr>';
    }).join('');
    $('onbidResults').innerHTML = '<div class="api-sub">온비드 결과 ' + items.length + '건 <span style="font-weight:400;color:var(--faint)">— 지분은 자동 🔴, 나머지는 시세 확인 전까지 🟡</span></div>' +
      '<div style="overflow-x:auto"><table class="res-table"><thead><tr><th>물건</th><th style="text-align:right">감정가</th><th style="text-align:right">최저가</th><th style="text-align:right">표시↓</th><th style="text-align:right">유찰</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  async function loadOnbid() {
    var key = state.apiKey;
    var prpts = Array.prototype.slice.call(document.querySelectorAll('#prptList input:checked')).map(function (c) { return c.value; });
    if (!prpts.length) { status('재산유형을 하나 이상 선택하세요.', 'warn'); return; }
    var rows = Number($('obRows').value) || 50;
    var fails = num($('obFails').value);
    status('온비드에서 입찰 중·예정 물건을 불러오는 중…', 'info');

    /* 키가 없으면 서버 프록시로 조회한다(기본 경로) */
    if (!key) {
      var q = new URLSearchParams({
        op: 'list', prptDivCd: prpts.join(','), pvctTrgtYn: 'N', numOfRows: String(rows), pageNo: '1'
      });
      if ($('obSido').value) q.set('lctnSdnm', $('obSido').value);
      if ($('obSgg').value.trim()) q.set('lctnSggnm', $('obSgg').value.trim());
      if (fails) q.set('usbdNftStart', String(fails));
      try {
        var j = await getJson(PROXY + '?' + q.toString());
        if (!j.ok) { status(proxyErr(j), 'err'); return; }
        state.onbidResults = j.items || [];
        if (!state.onbidResults.length) {
          status('조건에 맞는 물건이 없습니다. 시도·시군구를 넓히거나 재산유형을 추가해 보세요.', 'warn');
          renderOnbidResults();
          return;
        }
        status('온비드 ' + (j.total || 0) + '건 중 ' + state.onbidResults.length + '건을 불러왔습니다. (입찰 중·예정, 수의계약 제외 · 서버 경유)', 'ok');
        renderOnbidResults();
      } catch (e) { netError(e); }
      return;
    }

    var params = {
      serviceKey: key, pageNo: 1, numOfRows: rows, resultType: 'json',
      prptDivCd: prpts.join(','), pvctTrgtYn: 'N', dspsMthodCd: '0001'
    };
    if ($('obSido').value) params.lctnSdnm = $('obSido').value;
    if ($('obSgg').value.trim()) params.lctnSggnm = $('obSgg').value.trim();
    if (fails) params.usbdNftStart = fails;
    try {
      var r = await getText(buildUrl(API_ENDPOINTS.onbid, params));
      var parsed = parseOnbidText(r.text, r.status);
      if (parsed.error) { status(parsed.error, 'err'); return; }
      state.onbidResults = parsed.items;
      status('온비드 ' + parsed.total + '건 중 ' + parsed.items.length + '건을 불러왔습니다. (입찰 중·예정, 수의계약 제외)', 'ok');
      renderOnbidResults();
    } catch (e) { netError(e); }
  }

  /* ── 국토부 실거래가 ── */
  function childText(el, names) {
    for (var i = 0; i < names.length; i++) {
      var n = el.getElementsByTagName(names[i])[0];
      if (n && n.textContent && n.textContent.trim()) return n.textContent.trim();
    }
    return '';
  }
  function parseMolitXml(text) {
    var doc;
    try { doc = new DOMParser().parseFromString(text, 'text/xml'); }
    catch (e) { return { error: 'XML을 읽지 못했습니다.' }; }
    if (doc.getElementsByTagName('parsererror').length) return { error: 'XML 형식이 아닙니다. 국토부 실거래가 응답인지 확인하세요.' };
    var gw = doc.getElementsByTagName('OpenAPI_ServiceResponse')[0];
    if (gw) {
      var gcode = (gw.getElementsByTagName('returnReasonCode')[0] || {}).textContent;
      var gauth = (gw.getElementsByTagName('returnAuthMsg')[0] || {}).textContent;
      return { error: errText(gcode, gauth) };
    }
    var code = (doc.getElementsByTagName('resultCode')[0] || {}).textContent;
    if (code && code !== '000' && code !== '00') {
      return { error: errText(code, (doc.getElementsByTagName('resultMsg')[0] || {}).textContent || '') };
    }
    var nodes = doc.getElementsByTagName('item');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var name = childText(el, ['아파트', '연립다세대', '단지명', 'offiNm', '건물명', '아파트명']);
      var dong = childText(el, ['법정동', 'umdNm']);
      var area = num(childText(el, ['전용면적', 'excluUseAr', '계약면적']));
      var priceMan = num(childText(el, ['거래금액', 'dealAmount']));
      if (!priceMan) continue;
      var y = childText(el, ['년', 'dealYear']), mo = childText(el, ['월', 'dealMonth']), d = childText(el, ['일', 'dealDay']);
      out.push({
        name: name, dong: dong, jibun: childText(el, ['지번', 'jibun']),
        area: area, price: priceMan * 10000,
        floor: childText(el, ['층', 'floor']),
        date: y && mo ? y + '-' + ('0' + mo).slice(-2) + (d ? '-' + ('0' + d).slice(-2) : '') : '',
        buildYear: childText(el, ['건축년도', 'buildYear']),
        canceled: !!childText(el, ['해제사유발생일']),
        dealType: childText(el, ['거래유형', 'dealingGbn'])
      });
    }
    return { items: out, total: Number((doc.getElementsByTagName('totalCount')[0] || {}).textContent) || out.length, code: code, kind: detectMolitKind(doc) };
  }
  function detectMolitKind(doc) {
    if (doc.getElementsByTagName('offiNm').length || doc.getElementsByTagName('offiNm2').length) return 'offi';
    if (doc.getElementsByTagName('연립다세대').length) return 'rh';
    if (doc.getElementsByTagName('아파트').length) return 'apt';
    return null;
  }
  function ymLabel(ym) {
    return /^\d{6}$/.test(String(ym)) ? String(ym).slice(0, 4) + '-' + String(ym).slice(4) : String(ym || '');
  }

  function renderMolitResults(res) {
    var ref = num($('mAreaRef').value);
    var tol = (num($('mArea').value) || 0) / 100;
    var usable = res.items.filter(function (t) { return t.price && t.area && !t.canceled; });
    var scoped = ref ? usable.filter(function (t) { return Math.abs(t.area - ref) / ref <= tol; }) : usable;
    var perSqm = scoped.map(function (t) { return t.price / t.area; });
    var medSqm = median(perSqm);
    var medTotal = median(scoped.map(function (t) { return t.price; }));
    var kindName = { apt: '아파트', rh: '연립·다세대', offi: '오피스텔' }[res.kind || $('mKind').value];
    var ym = ($('mMonth').value || '').replace('-', '');
    state.molit = {
      res: res, usable: usable, scoped: scoped, perSqm: medSqm, medTotal: medTotal,
      lowSqm: pctl(perSqm, 0.25), highSqm: pctl(perSqm, 0.75), ref: ref, kindName: kindName, ym: ym,
      lawd: $('mLawd').value.trim()
    };
    var head = '<div class="api-sub">국토부 ' + kindName + ' 실거래 ' + res.items.length + '건 ' +
      (res.total && res.total !== res.items.length ? '(전체 ' + res.total + '건 중 ' + res.items.length + '건)' : '') + '</div>';
    if (!scoped.length) {
      $('molitResults').innerHTML = head + '<div class="status show warn" style="margin-top:8px">조건에 맞는 거래가 없습니다. 기준 면적을 비우거나 ±%를 넓히고, 계약년월을 바꿔 보세요.</div>';
      return;
    }
    var rows = scoped.slice(0, 10).map(function (t) {
      return '<tr><td>' + esc(t.dong) + ' ' + esc(t.jibun) + '<div class="mini">' + esc(t.name || '—') + ' · ' + esc(t.buildYear) + '년</div></td>' +
        '<td class="n">' + (t.area ? t.area.toFixed(2) + '㎡' : '—') + '</td>' +
        '<td class="n">' + shortWon(t.price) + '</td>' +
        '<td class="n">' + (t.area ? shortWon(t.price / t.area) + '/㎡' : '—') + '</td>' +
        '<td class="n">' + esc(t.floor || '—') + '층<div class="mini">' + esc(t.date) + '</div></td></tr>';
    }).join('');
    var options = allItems().filter(function (it) { return it.kind === 'estate'; })
      .map(function (it) { return '<option value="' + esc(it.id) + '"' + (ref && it.area && Math.abs(it.area - ref) / ref <= tol ? ' selected' : '') + '>' + esc(it.title) + (it.area ? ' · ' + it.area + '㎡' : '') + '</option>'; }).join('');
    $('molitResults').innerHTML = head +
      '<div class="marketbox" style="margin:6px 0 10px"><div class="big">㎡당 중위 ' + shortWon(medSqm) + '</div>' +
      '<div style="font-size:12px;color:var(--muted)">' + scoped.length + '건 기준 · 범위 ' + shortWon(state.molit.lowSqm) + '~' + shortWon(state.molit.highSqm) + '/㎡' +
      (ref ? ' · 기준 면적 ' + ref + '㎡ ±' + (num($('mArea').value) || 0) + '%' : '') + '</div>' +
      '<div class="basis">면적을 지정한 물건에는 <b>㎡당 중위가 × 물건 면적</b>로 시세를 적용합니다. 지정이 없으면 중위 거래금액 ' + shortWon(medTotal) + '을 시세로 씁니다.</div></div>' +
      '<div style="overflow-x:auto"><table class="res-table"><thead><tr><th>동·지번</th><th style="text-align:right">면적</th><th style="text-align:right">거래금액</th><th style="text-align:right">㎡당</th><th style="text-align:right">층·계약일</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="apply-row"><select id="applyTarget">' + options + '</select>' +
      '<button class="btn primary" type="button" data-action="applyMarket">중위 실거래가를 시세로 적용</button></div>';
  }

  async function loadMolit() {
    var key = state.apiKey;
    var lawd = $('mLawd').value.trim();
    if (!/^\d{5}$/.test(lawd)) { status('법정동코드 5자리를 입력하세요. 예: 강북구 11305, 은평구 11380', 'warn'); return; }
    var ym = ($('mMonth').value || '').replace('-', '');
    if (!/^\d{6}$/.test(ym)) { status('계약년월을 선택하세요.', 'warn'); return; }
    var kind = $('mKind').value;
    var url = key
      ? buildUrl(API_ENDPOINTS[kind], { serviceKey: key, LAWD_CD: lawd, DEAL_YMD: ym, pageNo: 1, numOfRows: 1000 })
      : PROXY + '?op=trade&kind=' + encodeURIComponent(kind) + '&lawd=' + encodeURIComponent(lawd) + '&ym=' + encodeURIComponent(ym) + '&numOfRows=1000';
    status('국토부 실거래가를 불러오는 중… (응답이 XML이라 1~3초 걸립니다)', 'info');
    try {
      var r = await getText(url);
      /* 프록시는 정상 XML 대신 JSON 오류를 돌려줄 수 있다 */
      if (!key && /^\s*\{/.test(r.text)) {
        var j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
        if (j && j.ok === false) { status(proxyErr(j), 'err'); return; }
      }
      var parsed = parseMolitXml(r.text);
      if (parsed.error) { status(parsed.error, 'err'); return; }
      if (!parsed.items.length) {
        status('해당 지역·월의 거래가 0건입니다. 계약 신고가 30일 늦게 반영되므로 <b>한 달 전</b>을 조회해 보세요.', 'warn');
        return;
      }
      status('실거래 ' + parsed.items.length + '건을 불러왔습니다.', 'ok');
      renderMolitResults(parsed);
    } catch (e) { netError(e); }
  }

  function applyMarketToItem() {
    if (!state.molit) return;
    var sel = $('applyTarget');
    if (!sel) return;
    var item = findItem(sel.value);
    if (!item) { status('적용할 물건을 고르세요.', 'warn'); return; }
    var m = state.molit;
    var value, low, high, basis;
    if (item.area) {
      value = Math.round(m.perSqm * item.area);
      low = Math.round(m.lowSqm * item.area);
      high = Math.round(m.highSqm * item.area);
      basis = '국토부 ' + m.kindName + ' 실거래 ' + m.scoped.length + '건 중위 ' + won(m.perSqm) + '/㎡ × ' + item.area + '㎡ (' + ymLabel(m.ym) + ')';
    } else {
      value = Math.round(m.medTotal); low = Math.round(m.medTotal * 0.9); high = Math.round(m.medTotal * 1.1);
      basis = '국토부 ' + m.kindName + ' 실거래 ' + m.scoped.length + '건 중위 거래금액 (' + ymLabel(m.ym) + ') — 면적 미확인 물건';
    }
    state.markets[item.id] = {
      value: value, low: low, high: high, basis: basis,
      source: '국토부 실거래(API)', asOf: ymLabel(m.ym), confidence: 'high'
    };
    try { localStorage.setItem(LS.markets, JSON.stringify(state.markets)); } catch (e) { }
    renderBoard();
    status('「' + esc(item.title) + '」 시세를 ' + won(value) + '으로 적용했습니다. 카드와 상세 판독에 반영됩니다.', 'ok');
    openDetail(item.id);
  }

  /* ─────────────── 이벤트 바인딩 ─────────────── */
  function savePrefs() {
    try { localStorage.setItem(LS.prefs, JSON.stringify({ grade: state.grade, kind: state.kind, sort: state.sort, conservative: state.conservative })); } catch (e) { }
  }
  function loadPrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(LS.prefs) || '{}');
      if (p.grade) state.grade = p.grade;
      if (p.kind) state.kind = p.kind;
      if (p.sort) state.sort = p.sort;
      if (typeof p.conservative === 'boolean') state.conservative = p.conservative;
    } catch (e) { }
    try { state.custom = JSON.parse(localStorage.getItem(LS.custom) || '[]') || []; } catch (e) { state.custom = []; }
    try { state.markets = JSON.parse(localStorage.getItem(LS.markets) || '{}') || {}; } catch (e) { state.markets = {}; }
    try { state.apiKey = localStorage.getItem(LS.key) || ''; } catch (e) { state.apiKey = ''; }
  }

  function bind() {
    // 필터
    $('q').addEventListener('input', function () { state.q = this.value; renderBoard(); });
    $('gradeFilter').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-grade]'); if (!b) return;
      state.grade = b.getAttribute('data-grade');
      Array.prototype.forEach.call(this.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
      savePrefs(); renderBoard();
    });
    $('kind').addEventListener('change', function () { state.kind = this.value; savePrefs(); renderBoard(); });
    $('sort').addEventListener('change', function () { state.sort = this.value; savePrefs(); renderBoard(); });
    $('conservative').addEventListener('change', function () { state.conservative = this.checked; savePrefs(); renderBoard(); renderCalc(); });

    // 카드/모달 클릭 위임
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var act = btn.getAttribute('data-action');
      if (act === 'detail') { openDetail(btn.getAttribute('data-id')); }
      else if (act === 'toCalc') { var it = findItem(btn.getAttribute('data-id')); if (it) fillCalcFrom(it); }
      else if (act === 'removeItem') {
        var id = btn.getAttribute('data-id');
        state.custom = state.custom.filter(function (i) { return i.id !== id; });
        delete state.markets[id];
        try { localStorage.setItem(LS.custom, JSON.stringify(state.custom)); localStorage.setItem(LS.markets, JSON.stringify(state.markets)); } catch (err) { }
        closeDetail(); renderBoard();
      }
      else if (act === 'addOnbid') {
        var idx = Number(btn.getAttribute('data-idx'));
        var raw = state.onbidResults[idx];
        if (!raw) return;
        var item = onbidToItem(raw);
        if (allItems().some(function (i) { return i.id === item.id; })) { status('이미 목록에 있는 물건입니다.', 'warn'); return; }
        state.custom.push(item);
        try { localStorage.setItem(LS.custom, JSON.stringify(state.custom)); } catch (err) { }
        renderBoard(); openDetail(item.id);
        status('목록에 추가했습니다. ‘국토부 실거래가’로 시세를 적용하면 진짜 할인율이 계산됩니다.', 'ok');
      }
      else if (act === 'applyMarket') { applyMarketToItem(); }
      else if (act === 'resetMarket') {
        var rid = btn.getAttribute('data-id');
        delete state.markets[rid];
        try { localStorage.setItem(LS.markets, JSON.stringify(state.markets)); } catch (err) { }
        closeDetail(); renderBoard();
        status('이 물건에 적용한 API 시세를 되돌렸습니다. 기본 시세를 다시 씁니다.', 'warn');
      }
    });

    $('modalClose').addEventListener('click', closeDetail);
    $('modal').addEventListener('click', function (e) { if (e.target === this) closeDetail(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('modal').hidden) closeDetail(); });

    // 계산기
    MONEY.forEach(function (id) {
      $(id).addEventListener('input', function () {
        var raw = this.value.replace(/[^0-9]/g, '');
        this.value = raw ? Number(raw).toLocaleString('ko-KR') : '';
        renderCalc();
      });
    });
    $('cRate').addEventListener('input', renderCalc);
    ['cShare', 'cTenant', 'cOccupied'].forEach(function (id) { $(id).addEventListener('change', renderCalc); });

    // 프리셋
    var presetItems = (D.items || []).filter(function (i) { return i.market && i.market.value && i.minBid; }).slice(0, 5);
    $('presets').innerHTML = presetItems.map(function (i) {
      return '<button type="button" data-preset="' + esc(i.id) + '">' + esc(i.title.replace(/\(.*?\)/g, '').trim()) + '</button>';
    }).join('');
    $('presets').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-preset]'); if (!b) return;
      var it = findItem(b.getAttribute('data-preset')); if (it) { fillCalcFrom(it); }
    });

    // API 키
    $('apiKey').value = state.apiKey;
    updateKeyBadge();
    $('toggleKey').addEventListener('click', function () {
      var inp = $('apiKey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      this.textContent = inp.type === 'password' ? '보기' : '가리기';
    });
    $('saveKey').addEventListener('click', function () {
      var v = $('apiKey').value.trim();
      state.apiKey = v;
      try { if (v) localStorage.setItem(LS.key, v); else localStorage.removeItem(LS.key); } catch (e) { }
      updateKeyBadge();
      status(v ? '인증키를 이 브라우저에 저장했습니다. 이제 온비드·실거래가를 조회할 수 있습니다.' : '인증키를 비웠습니다.', v ? 'ok' : 'warn');
    });
    $('clearKey').addEventListener('click', function () {
      state.apiKey = ''; $('apiKey').value = '';
      try { localStorage.removeItem(LS.key); } catch (e) { }
      updateKeyBadge(); status('저장된 인증키를 삭제했습니다.', 'warn');
    });
    $('loadOnbid').addEventListener('click', loadOnbid);
    $('loadMolit').addEventListener('click', loadMolit);
    $('parsePaste').addEventListener('click', function () {
      var t = $('pasteBox').value.trim();
      if (!t) { status('붙여넣은 내용이 없습니다.', 'warn'); return; }
      if (/^\s*[\[{]/.test(t)) {
        var parsed = parseOnbidText(t, 200);
        if (parsed.error) { status(parsed.error, 'err'); return; }
        state.onbidResults = parsed.items;
        status('붙여넣은 온비드 응답에서 ' + parsed.items.length + '건을 읽었습니다.', 'ok');
        renderOnbidResults();
      } else if (/^\s*</.test(t)) {
        var pm = parseMolitXml(t);
        if (pm.error) { status(pm.error, 'err'); return; }
        if (!pm.items.length) { status('읽은 거래가 0건입니다. 국토부 실거래가 XML인지 확인하세요.', 'warn'); return; }
        status('붙여넣은 실거래 응답에서 ' + pm.items.length + '건을 읽었습니다.', 'ok');
        renderMolitResults(pm);
      } else {
        status('JSON(온비드) 또는 XML(국토부) 응답을 붙여넣으세요.', 'warn');
      }
    });
  }
  function updateKeyBadge() {
    var b = $('keyBadge');
    if (state.apiKey) { b.className = 'badge on'; b.textContent = '내 키 사용 · ' + state.apiKey.slice(0, 4) + '…' + state.apiKey.slice(-4); }
    else { b.className = 'badge on'; b.textContent = '서버 연결 · 키 없이 조회'; }
  }

  function init() {
    loadPrefs();
    // 초기 UI 상태 반영
    $('conservative').checked = state.conservative;
    $('kind').value = state.kind;
    $('sort').value = state.sort;
    Array.prototype.forEach.call(document.querySelectorAll('#gradeFilter button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-grade') === state.grade);
    });
    // 재산유형 체크박스
    $('prptList').innerHTML = (D.prpt || []).map(function (p) {
      return '<label><input type="checkbox" value="' + esc(p.code) + '"' + (p.code === '0007' || p.code === '0005' ? ' checked' : '') + ' />' + esc(p.name) + '</label>';
    }).join('');
    // 법정동코드 datalist
    $('lawdList').innerHTML = (D.lawd || []).map(function (l) {
      return '<option value="' + esc(l.code) + '">' + esc(l.sido + ' ' + l.name) + '</option>';
    }).join('');
    bind();
    renderBoard();
    renderCalc();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
