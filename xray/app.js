/* 은퇴·창업용 인력·상권 X-ray — 판독 엔진 + UI */
(function () {
  'use strict';
  var D = window.XRAY_DATA;
  if (!D) return;
  var $ = function (id) { return document.getElementById(id); };
  var state = { gu: '전체', grade: '전체', sort: 'score' };
  var LS_KEY = 'xray.apiKey';

  /* ───────── 숫자·문장 도우미 ───────── */
  function n(v, d) { if (v === null || v === undefined || isNaN(v)) return '—'; return Number(v).toLocaleString('ko-KR', { maximumFractionDigits: d === undefined ? 1 : d, minimumFractionDigits: 0 }); }
  function won(v) { var m = Math.round(v / 10000); return n(m, 0) + '만원'; }
  function wonShort(v) { if (v >= 100000000) return n(v / 100000000, 2) + '억원'; return won(v); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pct(v, d) { if (v === null || v === undefined) return '—'; return (v > 0 ? '+' : '') + Number(v).toFixed(d === undefined ? 1 : d) + '%'; }
  function wonPerM2(v) { return n(v, 1) + '천원/㎡'; }

  /* ───────── 판독 엔진 ───────── */
  var AREA = 33; // 33㎡ = 10평

  function delta(series) {
    var s = series.map(function (p) { return p[1]; });
    if (s.length < 13) return { m3: 0, m12: 0 };
    return { m3: (s[12] - s[9]) / s[9] * 100, m12: (s[12] - s[0]) / s[0] * 100 };
  }
  var SEOUL = delta(D.nps['서울'].series);

  function npsOf(gu) {
    var x = D.nps[gu] || D.nps['서울'];
    return delta(x.series);
  }

  function read(d) {
    var np = npsOf(d.gu);
    var j = clamp(50 + 8 * (np.m3 - SEOUL.m3) + 8 * (np.m12 - SEOUL.m12), 0, 100);
    var s = clamp(45 + 12 * (D.bench.seoulClosure - d.closeRate) + 8 * (d.perStoreQ / 4000 - 1) + 3 * d.salesChg, 0, 100);
    var rent33 = d.rent * 1000 * AREA;
    var monthSales = d.perStoreQ * 10000 / 3;
    var burden = rent33 / monthSales * 100;
    var r = clamp(100 - (burden - 5) * 5 - Math.max(0, d.vacancy - 4) * 1.5, 0, 100);
    var total = 0.30 * j + 0.35 * s + 0.35 * r;
    var grade = total >= 65 ? 'g' : (total >= 45 ? 'y' : 'r');
    var bepDaily = rent33 / (d.ticket * 0.65) / 30; // 임대료만 회수(원가율 35% 가정)
    var perStoreWorkers = d.stores ? d.workers / d.stores : 0;
    var storesPer1000Flow = d.flow ? d.stores / (d.flow * 10) : 0; // 유동 1,000명당 점포
    return {
      j: j, s: s, r: r, total: total, grade: grade,
      np: np, rent33: rent33, monthSales: monthSales, burden: burden,
      bepDaily: bepDaily, perStoreWorkers: perStoreWorkers, storesPer1000Flow: storesPer1000Flow,
      rent10: monthSales * 0.10
    };
  }

  var GLABEL = { g: '🟢', y: '🟡', r: '🔴' };
  var GNAME = { g: '적정 진입', y: '조건 확인', r: '위험 신호' };

  function axisLine(m) {
    var out = [];
    if (m.j >= 52) out.push('일자리는 서울 평균보다 견조');
    else if (m.j >= 45) out.push('일자리는 서울 평균과 비슷');
    else out.push('일자리는 서울 평균보다 빠르게 감소');
    if (m.burden >= 20) out.push('임대료가 월매출의 ' + n(m.burden, 0) + '%');
    else if (m.burden >= 12) out.push('임대료 부담 ' + n(m.burden, 0) + '%');
    else out.push('임대료 부담 ' + n(m.burden, 0) + '%로 낮음');
    return out.join(' · ');
  }

  function advice(d, m) {
    if (m.burden >= 20) return '33㎡ 월세가 ' + won(m.rent33) + ' — 하루 ' + n(m.bepDaily, 0) + '건을 팔아야 임대료만 나옵니다. 월세를 ' + won(m.rent10) + ' 이하로 낮추지 못하면 같은 업종이라도 다른 동네가 낫습니다.';
    if (m.s < 45) {
      var clo = '폐업률 ' + n(d.closeRate) + '%(' + (d.closeRate > D.bench.seoulClosure ? '서울 2.3%보다 높음' : '서울 2.3%보다 낮음') + ')';
      var tail = d.salesChg < 0
        ? '분기 매출이 ' + pct(d.salesChg) + ' 줄고 점포당 분기매출 ' + n(d.perStoreQ, 0) + '만원이라, 손님이 줄어드는 상권에서 경쟁이 세집니다.'
        : '점포당 분기매출 ' + n(d.perStoreQ, 0) + '만원으로 매출 여력이 얇습니다.';
      return clo + ' · ' + tail + ' 동종 점포 밀도와 객단가를 먼저 확인하세요.';
    }
    if (m.j < 45) return '구 사업장가입자가 12개월 ' + pct(m.np.m12) + '로 줄었습니다. 직장인 수요에 기대는 업종이면 보수적으로 보세요.';
    if (m.grade === 'y' && m.total >= 60) return '세 축에 큰 흠은 없지만 종합 ' + n(m.total, 1) + '점으로 🟢 기준(65)에 못 미칩니다. 월세를 조금만 낮추면 넘어갑니다 — 아래 시뮬레이터로 확인하세요.';
    return '세 축 모두 무난합니다. 다만 이 값은 상권 평균이지 내 가게가 아니므로, 아래 시뮬레이터로 손익분기를 확인하세요.';
  }

  /* ───────── KPI ───────── */
  function renderKpis() {
    var rows = D.list.map(function (d) { return { d: d, m: read(d) }; });
    var g = rows.filter(function (x) { return x.m.grade === 'g'; }).length;
    var y = rows.filter(function (x) { return x.m.grade === 'y'; }).length;
    var r = rows.filter(function (x) { return x.m.grade === 'r'; }).length;
    var worst = rows.slice().sort(function (a, b) { return b.m.burden - a.m.burden; })[0];
    var best = rows.slice().sort(function (a, b) { return a.m.burden - b.m.burden; })[0];
    var seoul = D.nps['서울'].series;
    var s0 = seoul[0][1], s1 = seoul[seoul.length - 1][1];
    $('kpis').innerHTML =
      card('표본 상권', D.list.length + '곳', '은평·서대문·마포·영등포·강남 · 2026년 2분기', '') +
      card('판독 등급', GLABEL.g + ' ' + g + ' · ' + GLABEL.y + ' ' + y + ' · ' + GLABEL.r + ' ' + r, '🟢 일자리+적정임대 / 🟡 조건부 / 🔴 위험', '') +
      card('임대부담 최고', n(worst.m.burden, 1) + '%', worst.d.name + ' · 33㎡ 월세 ' + won(worst.m.rent33), 'bad') +
      card('임대부담 최저', n(best.m.burden, 1) + '%', best.d.name + ' · 33㎡ 월세 ' + won(best.m.rent33), 'good');
    function card(k, v, s, cls) {
      return '<div class="kpi ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
    }
    // 서울 전체 가입자 추이 문장은 상세 카드에서 사용
    window.__seoulNps = { from: s0, to: s1, chg: (s1 - s0) / s0 * 100 };
  }

  /* ───────── 스파크라인 ───────── */
  function sparkline(trend) {
    if (!trend || trend.length < 2) return '';
    var vals = trend.map(function (t) { return t[1]; });
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
    var w = 240, h = 34, pad = 3;
    var pts = vals.map(function (v, i) {
      var x = pad + i * (w - pad * 2) / (vals.length - 1);
      var y = h - pad - (v - min) / (max - min || 1) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="34" preserveAspectRatio="none" aria-hidden="true">' +
      '<polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity=".55"/></svg>';
  }

  /* ───────── 필터·카드 ───────── */
  function guList() {
    var s = ['전체'];
    D.list.forEach(function (d) { if (s.indexOf(d.gu) < 0) s.push(d.gu); });
    return s;
  }
  function renderChips() {
    $('guChips').innerHTML = guList().map(function (g) {
      return '<button class="chip" data-gu="' + g + '" aria-pressed="' + (state.gu === g) + '">' + g + '</button>';
    }).join('');
    var grades = [['전체', '전체'], ['g', '🟢 적정'], ['y', '🟡 조건'], ['r', '🔴 위험']];
    $('gradeChips').innerHTML = grades.map(function (g) {
      return '<button class="chip" data-grade="' + g[0] + '" aria-pressed="' + (state.grade === g[0]) + '">' + g[1] + '</button>';
    }).join('');
    $('guChips').onclick = function (e) {
      var b = e.target.closest('[data-gu]'); if (!b) return;
      state.gu = b.getAttribute('data-gu'); renderChips(); renderList();
    };
    $('gradeChips').onclick = function (e) {
      var b = e.target.closest('[data-grade]'); if (!b) return;
      state.grade = b.getAttribute('data-grade'); renderChips(); renderList();
    };
  }

  function sortRows(rows) {
    var s = state.sort;
    return rows.sort(function (a, b) {
      if (s === 'rent') return a.m.burden - b.m.burden;
      if (s === 'rentdesc') return b.m.burden - a.m.burden;
      if (s === 'close') return a.d.closeRate - b.d.closeRate;
      if (s === 'workers') return b.d.workers - a.d.workers;
      if (s === 'sales') return b.d.sales - a.d.sales;
      return b.m.total - a.m.total;
    });
  }

  function renderList() {
    var rows = D.list.map(function (d) { return { d: d, m: read(d) }; })
      .filter(function (x) { return state.gu === '전체' || x.d.gu === state.gu; })
      .filter(function (x) { return state.grade === '전체' || x.m.grade === state.grade; });
    rows = sortRows(rows);
    if (!rows.length) { $('list').innerHTML = '<div class="empty">조건에 맞는 상권이 없습니다. 필터를 풀어 보세요.</div>'; return; }
    $('list').innerHTML = rows.map(function (x) {
      var d = x.d, m = x.m;
      return '<article class="dcard ' + m.grade + '">' +
        '<div class="dhead">' +
          '<div class="badge">' + GLABEL[m.grade] + '</div>' +
          '<div><h3>' + d.name + '</h3><p>' + d.gu + ' ' + d.dong + ' · ' + d.type + ' · ' + d.note + '</p></div>' +
          '<div class="dscore"><div class="n">' + n(m.total, 0) + '</div><div class="l">' + GNAME[m.grade] + '</div></div>' +
        '</div>' +
        '<div class="bars">' +
          bar('일자리 J', m.j) + bar('상권 S', m.s) + bar('임대 R', m.r) +
        '</div>' +
        '<div class="minis">' +
          mini('직장인구', n(d.workers, 0) + '<small>명</small>') +
          mini('폐업률', n(d.closeRate) + '<small>% (' + d.openN + '/' + d.closeN + ')</small>') +
          mini('㎡당 월세', n(d.rent, 1) + '<small>천원</small>') +
          mini('공실률', n(d.vacancy) + '<small>%</small>') +
        '</div>' +
        '<div class="verdict"><b>월세가 월매출의 ' + n(m.burden, 1) + '%</b> — ' + axisLine(m) + '. ' + advice(d, m) + '</div>' +
        '<button class="dmore" data-open="' + d.id + '">자세히 · 계산 과정 보기 →</button>' +
      '</article>';
    }).join('');
    $('list').onclick = function (e) {
      var b = e.target.closest('[data-open]'); if (!b) return;
      openDetail(b.getAttribute('data-open'));
    };
    function bar(label, v) {
      return '<div class="bar"><span>' + label + '</span><span class="track"><span class="fill" style="width:' + v.toFixed(1) + '%"></span></span><span class="v">' + v.toFixed(0) + '</span></div>';
    }
    function mini(k, v) { return '<div class="mini"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>'; }
  }

  /* ───────── 상세 ───────── */
  function openDetail(id) {
    var d = D.list.filter(function (x) { return x.id === id; })[0];
    if (!d) return;
    var m = read(d);
    $('dlgTitle').textContent = GLABEL[m.grade] + ' ' + d.name + ' — 종합 ' + n(m.total, 1) + '점';
    $('dlgSub').textContent = d.gu + ' ' + d.dong + ' · ' + d.type + ' · ' + d.note + ' · 기준 ' + D.asOf.sangkwon;

    var calc =
      '<div class="calcstep">' +
      '<b>① 일자리</b> ' + d.gu + ' 사업장가입자 3개월 ' + pct(m.np.m3, 2) + ' · 12개월 ' + pct(m.np.m12, 2) + ' (서울 ' + pct(SEOUL.m3, 2) + ' · ' + pct(SEOUL.m12, 2) + ')<br>' +
      '<span class="mono">J = 50 + 8×(' + m.np.m3.toFixed(2) + '−(' + SEOUL.m3.toFixed(2) + ')) + 8×(' + m.np.m12.toFixed(2) + '−(' + SEOUL.m12.toFixed(2) + ')) = ' + m.j.toFixed(1) + '</span></div>' +
      '<div class="calcstep"><b>② 상권</b> 폐업률 ' + n(d.closeRate) + '% · 점포당 분기매출 ' + n(d.perStoreQ, 0) + '만원 · 매출변화 ' + pct(d.salesChg) + '<br>' +
      '<span class="mono">S = 45 + 12×(2.3−' + d.closeRate + ') + 8×(' + (d.perStoreQ / 4000).toFixed(2) + '−1) + 3×(' + d.salesChg + ') = ' + m.s.toFixed(1) + '</span></div>' +
      '<div class="calcstep"><b>③ 임대</b> ㎡당 ' + n(d.rent, 1) + '천원 × 33㎡ = 월 ' + won(m.rent33) + ' / 점포당 월매출 ' + won(m.monthSales) + ' = <b>' + n(m.burden, 1) + '%</b><br>' +
      '<span class="mono">R = 100 − (' + m.burden.toFixed(1) + '−5)×5 − max(0,' + d.vacancy + '−4)×1.5 = ' + m.r.toFixed(1) + '</span></div>' +
      '<div class="calcstep"><b>종합</b> <span class="mono">0.30×' + m.j.toFixed(1) + ' + 0.35×' + m.s.toFixed(1) + ' + 0.35×' + m.r.toFixed(1) + ' = ' + m.total.toFixed(1) + '</span> → ' + GLABEL[m.grade] + ' ' + GNAME[m.grade] + '</div>';

    var kv = [
      ['분기 매출(카드 추정)', n(d.sales, 1) + '억원', pct(d.salesChg) + ' (전분기)'],
      ['점포 수 / 개·폐업', n(d.stores, 0) + '개', '개업 ' + d.openN + ' · 폐업 ' + d.closeN],
      ['폐업률', n(d.closeRate) + '%', '서울 중간값 2.3%'],
      ['점포당 분기 매출', n(d.perStoreQ, 0) + '만원', '월 ' + won(m.monthSales)],
      ['분기 유동인구', n(d.flow, 1) + '만명', pct(d.flowChg)],
      ['직장인구', n(d.workers, 0) + '명', '점포당 ' + n(m.perStoreWorkers, 1) + '명'],
      ['㎡당 월 임대료', n(d.rent, 1) + '천원', '33㎡ → ' + won(m.rent33)],
      ['공실률', n(d.vacancy) + '%', '한국부동산원'],
      ['평균 결제액', n(d.ticket, 0) + '원', '객단가 대용'],
      ['프랜차이즈 비중', n(d.franchise) + '%', '상권 변화 ' + d.stage],
      ['평균 영업기간', d.opMonths + '개월', '폐업 점포 ' + d.clMonths + '개월'],
      ['임대료 회수선', '하루 ' + n(m.bepDaily, 1) + '건', '원가율 35% 가정']
    ].map(function (x) {
      return '<div class="kvitem">' + x[0] + '<b>' + x[1] + '</b>' + x[2] + '</div>';
    }).join('');

    var trend = '';
    if (d.trend && d.trend.length) {
      trend = '<h4>8개 분기 추이 (매출·점포·폐업률)</h4>' +
        '<div style="color:var(--accent)">' + sparkline(d.trend) + '</div>' +
        '<table><thead><tr><th>분기</th><th>매출(억)</th><th>점포</th><th>폐업률</th></tr></thead><tbody>' +
        d.trend.map(function (t) {
          return '<tr><td>' + t[0] + '</td><td>' + n(t[1], 1) + '</td><td>' + n(t[2], 0) + '</td><td>' + n(t[3]) + '%</td></tr>';
        }).join('') + '</tbody></table>';
    }
    var top = '';
    if (d.top && d.top.length) {
      top = '<h4>매출 상위 업종</h4><ul style="margin-left:16px;color:var(--muted);font-size:13px">' +
        d.top.map(function (t) {
          return '<li>' + t[0] + ' — ' + n(t[1], 1) + '억원 · 점포 ' + n(t[2], 0) + '개</li>';
        }).join('') + '</ul>';
    }

    $('dlgBody').innerHTML =
      '<h4>계산 과정 (그대로 검산)</h4>' + calc +
      '<h4>실측 지표</h4><div class="kv">' + kv + '</div>' +
      trend + top +
      '<h4>해석</h4><p>' + axisLine(m) + '. ' + advice(d, m) + '</p>' +
      '<h4>출처</h4><p>서울시 상권분석서비스(' + D.asOf.sangkwon + ') · 한국부동산원 상업용부동산 임대동향조사(' + D.asOf.rent + ') · 국민연금공단 빅데이터(' + D.asOf.nps + '). 상권 코드 ' + d.code + ', 행정동 ' + d.adongCd + '.</p>' +
      '<div class="rowline"><button class="btn" id="toSim">이 상권 값으로 시뮬레이터 돌리기</button></div>';

    $('toSim').onclick = function () {
      fillSim(d, m);
      $('dlg').close();
      $('simCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (typeof $('dlg').showModal === 'function') $('dlg').showModal(); else $('dlg').setAttribute('open', '');
  }
  $('dlgClose').onclick = function () { $('dlg').close(); };
  $('dlg').addEventListener('click', function (e) { if (e.target === $('dlg')) $('dlg').close(); });

  /* ───────── 시뮬레이터 ───────── */
  var simNote = '', simRef = '';
  function fillSim(d, m) {
    // 국민연금 구 단위 실제 순증감에 맞춘 예시 입·퇴사 (이직 0.8%/월 가정 — 화면에 명시)
    var ser = (D.nps[d.gu] || D.nps['서울']).series;
    var base = Math.round(ser[ser.length - 1][1] / 100) * 100 || 300;
    var np = npsOf(d.gu);
    var net = Math.round(base * np.m12 / 100 / 12); // 12개월 변화율의 월평균
    var turn = Math.max(1, Math.round(base * 0.008));
    $('sIn').value = turn + Math.max(0, net);
    $('sOut').value = turn + Math.max(0, -net);
    $('sBase').value = base;
    simRef = d.name + ' 상권 평균 ' + n(m.total, 0) + '점(' + GLABEL[m.grade] + ')';
    simNote = d.gu + '의 국민연금 사업장가입자 12개월 변화(' + pct(np.m12, 2) + ')를 월평균 ' + (net >= 0 ? '+' : '') + n(net, 0) + '명으로 바꾸고, 이직 0.8%/월을 더해 입·퇴사를 채웠습니다. 실제 입·퇴사는 국민연금 API로 사업장 단위 조회하세요.';
    $('sSame').value = Math.max(1, Math.round(d.stores * 0.11));
    $('sTotal').value = d.stores;
    $('sFlow').value = d.flow;
    $('sArea').value = 33;
    $('sRentUnit').value = d.rent;
    $('sTicket').value = d.ticket;
    var labor = parseFloat($('sLabor').value) || 0, fixc = parseFloat($('sFixed').value) || 0, cost = parseFloat($('sCost').value);
    if (isNaN(cost)) cost = 35;
    var contrib = d.ticket * (1 - cost / 100);
    var rent = d.rent * 1000 * 33;
    var bepFull = contrib > 0 ? (rent + labor * 10000 + fixc * 10000) / contrib / 30 : 0;
    $('sDay').value = Math.max(3, Math.round(bepFull * 1.5));
    runSim();
  }

  function simRead() {
    function v(id) { var x = parseFloat(($(id).value || '').replace(/,/g, '')); return isNaN(x) ? 0 : x; }
    var i = {
      inN: v('sIn'), outN: v('sOut'), base: v('sBase'), same: v('sSame'), total: v('sTotal'),
      flow: v('sFlow'), area: v('sArea'), rentUnit: v('sRentUnit'), ticket: v('sTicket'),
      day: v('sDay'), cost: v('sCost'), labor: v('sLabor'), fixed: v('sFixed')
    };
    i.net = i.inN - i.outN;
    i.netRate = i.base ? i.net / i.base * 100 : 0;
    i.rent = i.rentUnit * 1000 * i.area;
    i.monthSales = i.ticket * i.day * 30;
    i.cogs = i.monthSales * i.cost / 100;
    i.gross = i.monthSales - i.cogs;
    i.fixedCost = i.rent + i.labor * 10000 + i.fixed * 10000;
    i.profit = i.gross - i.fixedCost;
    i.contribution = i.ticket * (1 - i.cost / 100);
    i.bepDay = i.contribution > 0 ? i.fixedCost / i.contribution / 30 : 0;
    i.burden = i.monthSales > 0 ? i.rent / i.monthSales * 100 : (i.rent > 0 ? 999 : 0);
    i.margin = i.bepDay > 0 ? (i.day - i.bepDay) / i.bepDay * 100 : 0;
    i.density = i.total > 0 ? i.same / i.total * 100 : 0;
    i.flowPerSame = i.same > 0 ? i.flow * 10000 / i.same : 0; // 동종 점포 1곳당 분기 유동인구
    // 축
    var annual = i.netRate * 12;
    i.j = clamp(50 + 8 * (annual - SEOUL.m12), 0, 100);
    i.s = clamp(50 + i.margin * 0.2 - (i.density - 5) * 2.5, 0, 100);
    i.r = clamp(100 - (i.burden - 5) * 5, 0, 100);
    i.score = 0.30 * i.j + 0.35 * i.s + 0.35 * i.r;
    i.grade = i.score >= 65 ? 'g' : (i.score >= 45 ? 'y' : 'r');
    // 개선 조건
    i.rentFor10 = i.monthSales * 0.10;
    i.dayFor10 = i.contribution > 0 ? (i.rent / 0.10) / (i.ticket * 30) : 0;
    return i;
  }

  function pickGrade(j, s, r) {
    var t = 0.30 * j + 0.35 * s + 0.35 * r;
    return { total: t, grade: t >= 65 ? 'g' : (t >= 45 ? 'y' : 'r') };
  }

  function runSim() {
    var i = simRead();
    var why = [];
    if (i.net >= 0) why.push('일자리: 순증감 +' + n(i.net, 0) + '명/월 (' + pct(i.netRate, 2) + ', 연환산 ' + pct(i.netRate * 12, 1) + ')');
    else why.push('일자리: 순감 ' + n(i.net, 0) + '명/월 (' + pct(i.netRate, 2) + ', 연환산 ' + pct(i.netRate * 12, 1) + ') — 서울 12개월 ' + pct(SEOUL.m12, 2) + '와 비교');
    why.push('경쟁: 동종 ' + n(i.same, 0) + '곳이 전체 ' + n(i.total, 0) + '곳의 ' + n(i.density, 1) + '%' + (i.flowPerSame ? ' · 동종 1곳당 분기 유동 ' + n(i.flowPerSame / 10000, 1) + '만명' : ''));
    why.push('임대: 월세 ' + won(i.rent) + ' / 예상 월매출 ' + won(i.monthSales) + ' = ' + n(i.burden, 1) + '%' + (i.burden >= 20 ? ' (20% 초과 — 위험 구간)' : i.burden >= 12 ? ' (12~20% — 주의 구간)' : ' (12% 미만 — 감당 가능)'));

    var fix = [];
    if (i.burden > 10) {
      var g10 = pickGrade(i.j, i.s, clamp(100 - (10 - 5) * 5, 0, 100));
      fix.push('월세를 ' + won(i.rentFor10) + ' 이하(현재 ' + won(i.rent) + ')로 낮추면 임대부담 10% → 종합 ' + n(g10.total, 0) + '점 ' + GLABEL[g10.grade]);
      fix.push('또는 하루 ' + n(i.dayFor10, 0) + '건 이상 팔면 임대부담 10% 이하 (현재 목표 ' + n(i.day, 0) + '건)');
    }
    if (i.day < i.bepDay) fix.push('지금 조건은 손익분기 미달 — 하루 ' + n(i.bepDay, 1) + '건이 손익분기입니다.');
    else fix.push('손익분기 하루 ' + n(i.bepDay, 1) + '건 대비 목표 ' + n(i.day, 0) + '건 → 안전마진 +' + n(i.margin, 0) + '%');

    var sens = '';
    var days = [0.6, 0.8, 1, 1.2, 1.4].map(function (f) { return Math.max(1, Math.round(i.day * f)); });
    var rents = [0.7, 0.85, 1, 1.15, 1.3].map(function (f) { return Math.round(i.rent * f / 10000); });
    sens = '<h4 style="font-size:13px;font-weight:800;margin-top:14px">민감도 — 하루 건수(행) × 월세(열) 종합점수</h4>' +
      '<table><thead><tr><th>건수 \\ 월세</th>' + rents.map(function (r) { return '<th>' + n(r, 0) + '만</th>'; }).join('') + '</tr></thead><tbody>' +
      days.map(function (dv) {
        return '<tr><td><b>' + n(dv, 0) + '건</b></td>' + rents.map(function (rv) {
          var ms = i.ticket * dv * 30;
          var b = ms > 0 ? (rv * 10000) / ms * 100 : 999;
          var rr = clamp(100 - (b - 5) * 5, 0, 100);
          var bepD = i.contribution > 0 ? (rv * 10000 + i.labor * 10000 + i.fixed * 10000) / i.contribution / 30 : 0;
          var mgn = bepD > 0 ? (dv - bepD) / bepD * 100 : 0;
          var ss = clamp(50 + mgn * 0.2 - (i.density - 5) * 2.5, 0, 100);
          var p = pickGrade(i.j, ss, rr);
          var cls = p.grade === 'g' ? 'ok' : (p.grade === 'r' ? 'hot' : '');
          return '<td class="' + cls + '">' + n(p.total, 0) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';

    $('simOut').innerHTML =
      '<div class="sim-head"><span class="gbig ' + i.grade + '">' + GLABEL[i.grade] + ' ' + n(i.score, 1) + '점 · ' + GNAME[i.grade] + '</span>' +
        '<span class="sub" style="margin:0">J ' + n(i.j, 0) + ' · S ' + n(i.s, 0) + ' · R ' + n(i.r, 0) + ' (0.30 / 0.35 / 0.35)' + (simRef ? ' · ' + simRef : '') + '</span></div>' +
      '<div class="sim-grid2">' +
        stat('예상 월매출', won(i.monthSales), '객단가×' + n(i.day, 0) + '건×30일', '') +
        stat('월세', won(i.rent), n(i.area, 0) + '㎡ × ' + n(i.rentUnit, 1) + '천원', '') +
        stat('임대부담률', n(i.burden, 1) + '%', '월매출 대비', i.burden >= 20 ? 'r' : i.burden >= 12 ? 'y' : 'g') +
        stat('손익분기', '하루 ' + n(i.bepDay, 1) + '건', '인건비·고정비 포함', i.day >= i.bepDay ? 'g' : 'r') +
      '</div>' +
      '<div class="sim-grid2" style="margin-top:10px">' +
        stat('월 순이익(추정)', won(i.profit), i.profit >= 0 ? '흑자' : '적자', i.profit >= 0 ? 'g' : 'r') +
        stat('안전마진', (i.margin > 0 ? '+' : '') + n(i.margin, 0) + '%', '목표 건수 vs 손익분기', i.margin >= 30 ? 'g' : i.margin >= 0 ? 'y' : 'r') +
        stat('동종 점포 밀도', n(i.density, 1) + '%', '전체 ' + n(i.total, 0) + '곳 중 ' + n(i.same, 0) + '곳', i.density <= 8 ? 'g' : i.density <= 15 ? 'y' : 'r') +
        stat('인력 순증감', (i.net >= 0 ? '+' : '') + n(i.net, 0) + '명', '월 · 연환산 ' + pct(i.netRate * 12, 1), i.net >= 0 ? 'g' : 'r') +
      '</div>' +
      '<ul class="sim-why">' + why.map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ul>' +
      '<div class="sim-fix">' + fix.map(function (f) { return '<div>' + f + '</div>'; }).join('') + '</div>' +
      (simNote ? '<p class="sub" style="margin-top:8px">※ ' + simNote + '</p>' : '') + sens;

    function stat(k, v, s, cls) {
      return '<div class="stat ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
    }
  }

  function renderSimPresets() {
    $('simPresets').innerHTML = D.list.map(function (d) {
      return '<button data-sim="' + d.id + '">' + d.name + '</button>';
    }).join('');
    $('simPresets').onclick = function (e) {
      var b = e.target.closest('[data-sim]'); if (!b) return;
      var d = D.list.filter(function (x) { return x.id === b.getAttribute('data-sim'); })[0];
      if (d) fillSim(d, read(d));
    };
  }

  /* ───────── API ───────── */
  var API = {
    nps: 'https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2',
    store: 'https://apis.data.go.kr/B553077/api/open/sdsc2',
    molit: 'https://apis.data.go.kr/1613000'
  };
  var key = '';
  try { key = localStorage.getItem(LS_KEY) || ''; } catch (e) { key = ''; }
  $('apiKey').value = key;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function msg(text, cls) {
    var el = $('apiMsg');
    el.className = 'msg on ' + (cls || 'info');
    el.innerHTML = text;
  }
  var ERR = {
    '30': '등록되지 않은 서비스키(30) — 이 API에 활용신청이 승인됐는지, <b>Decoding</b> 키인지 확인하세요.',
    '20': '접근이 거부됐습니다(20) — 활용신청 상태를 확인하세요.',
    '10': '요청 변수가 잘못됐습니다(10) — 사업장명·코드를 확인하세요.',
    '22': '일일 호출 한도를 넘었습니다(22). 내일 다시 시도하세요.',
    '12': '없는 서비스입니다(12) — 경로나 API명을 확인하세요.'
  };
  function errText(txt) {
    if (!txt) return '응답이 비어 있습니다.';
    var code = (txt.match(/returnReasonCode"?\s*[:>]\s*"?(\d+)/) || txt.match(/resultCode"?\s*[:>]\s*"?(\d+)/) || [])[1];
    var raw = (txt.match(/returnAuthMsg"?\s*[:>]\s*"?([^"<]+)/) || txt.match(/resultMsg"?\s*[:>]\s*"?([^"<]+)/) || [])[1];
    if (code && ERR[code]) return ERR[code] + (raw ? ' <span class="mono">(' + esc(raw.trim()) + ')</span>' : '');
    if (/SERVICE_KEY_IS_NOT_REGISTERED|등록되지 않은/.test(txt)) return ERR['30'];
    if (/LIMITED_NUMBER/.test(txt)) return ERR['22'];
    if (/INVALID_REQUEST/.test(txt)) return ERR['10'];
    var m = txt.match(/<OpenAPI_ServiceResponse[\s\S]{0,300}?<\/OpenAPI_ServiceResponse>/);
    return m ? 'API 오류: <span class="mono">' + esc(m[0]).slice(0, 240) + '</span>' : 'API 응답을 해석하지 못했습니다.';
  }

  function get(url) {
    return fetch(url, { headers: { Accept: 'application/json, application/xml, text/xml, */*' } })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, text: t }; }); });
  }

  function apiErr(o) {
    try {
      var t = JSON.stringify(o);
      return /SERVICE_KEY_IS_NOT_REGISTERED|LIMITED_NUMBER|INVALID_REQUEST|NO_OPENAPI|returnReasonCode|errMsg|resultCode":\s*"(?:1[0-9]|2[0-9]|3[0-9])/.test(t);
    } catch (e) { return false; }
  }

  function digItems(obj) {
    var out = [];
    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || out.length || depth > 7) return;
      if (Array.isArray(o)) {
        if (o.length && typeof o[0] === 'object' && !Array.isArray(o[0])) { out = o; return; }
        o.forEach(function (x) { walk(x, depth + 1); });
        return;
      }
      Object.keys(o).forEach(function (k) { walk(o[k], depth + 1); });
    })(obj, 0);
    return out;
  }

  function xmlParse(text) {
    try {
      var doc = new DOMParser().parseFromString(text, 'text/xml');
      if (!doc || !doc.getElementsByTagName || doc.getElementsByTagName('parsererror').length) return null;
    var items = Array.prototype.slice.call(doc.getElementsByTagName('item')).map(function (it) {
      var o = {};
      Array.prototype.forEach.call(it.children, function (c) {
        var v = (c.textContent || '').trim();
        o[c.tagName] = v;
        if (c.children.length) Array.prototype.forEach.call(c.children, function (cc) {
          o[cc.tagName] = (cc.textContent || '').trim();
        });
      });
      return o;
    });
    var head = {};
    ['resultCode', 'resultMsg', 'errMsg', 'returnReasonCode', 'returnAuthMsg', 'totalCount'].forEach(function (t) {
      var el = doc.getElementsByTagName(t)[0];
      if (el) head[t] = (el.textContent || '').trim();
    });
    return { items: items, head: head };
    } catch (e) { return null; }
  }

  function fmtCell(v) {
    if (v === null || v === undefined || v === '') return '—';
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 40);
  }

  function table(items, cols, max) {
    if (!items.length) return '<p class="sub">표시할 항목이 없습니다.</p>';
    var keys = cols || Object.keys(items[0]).slice(0, 8);
    return '<div style="overflow:auto"><table><thead><tr>' + keys.map(function (k) { return '<th>' + fmtCell(k) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      items.slice(0, max || 20).map(function (it) {
        return '<tr>' + keys.map(function (k) { return '<td>' + fmtCell(it[k]) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* 키가 없으면 서버 프록시(/api/xray)가 대신 조회한다 — 방문자는 키를 넣지 않아도 된다. */
  var PROXY = '/api/xray';
  function refreshKey() {
    try { key = (localStorage.getItem(LS_KEY) || '').trim(); } catch (e) { key = ''; }
    return key;
  }
  function px(url) {
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = JSON.parse(t); } catch (e) { j = null; }
        if (!j) return { ok: false, code: 'BAD_JSON', error: '서버 응답을 읽지 못했습니다(HTTP ' + r.status + ').' };
        return j;
      });
    });
  }
  function pxErr(j) {
    var c = String((j && j.code) || '');
    if (c === 'NO_SERVER_KEY') return '실시간 서버가 아직 연결되지 않았습니다(서버 인증키 미설정). 내장 실측값과 <b>응답 붙여넣기</b> 탭으로 그대로 쓸 수 있습니다.';
    if (c === 'FORBIDDEN_ORIGIN') return '이 주소에서는 실시간 조회를 쓸 수 없습니다. zuvor.pages.dev에서 열어 주세요.';
    if (c === '05') return '국민연금 API가 서버 경유 요청에 응답하지 않습니다(05 서비스 연결실패). <b>위에 내 인증키를 저장하면 브라우저에서 직접 조회</b>됩니다. (상가·실거래·내장 실측값은 그대로 동작합니다.)';
    if (ERR[c]) return ERR[c];
    return '실시간 조회 실패 — ' + esc((j && j.error) || '알 수 없는 오류') + (c ? ' <span class="mono">(code ' + esc(c) + ')</span>' : '');
  }

  $('keySave').onclick = function () {
    var v = ($('apiKey').value || '').trim();
    if (!v) { msg('키가 비어 있습니다.', 'err'); return; }
    try { localStorage.setItem(LS_KEY, v); } catch (e) { msg('이 브라우저에 저장하지 못했습니다(시크릿 모드일 수 있습니다).', 'err'); return; }
    key = v;
    msg('인증키를 이 기기에만 저장했습니다. 서버로 전송하지 않습니다.', 'ok');
  };
  $('keyDel').onclick = function () {
    try { localStorage.removeItem(LS_KEY); } catch (e) { }
    key = ''; $('apiKey').value = '';
    msg('저장된 키를 지웠습니다.', 'ok');
  };

  document.querySelectorAll('.tab').forEach(function (t) {
    t.onclick = function () {
      document.querySelectorAll('.tab').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
      document.querySelectorAll('.pane').forEach(function (p) { p.setAttribute('data-on', p.getAttribute('data-pane') === t.getAttribute('data-pane') ? '1' : '0'); });
    };
  });

  /* ① 국민연금 */
  var npsRows = [];
  function showNpsSearch(items) {
    npsRows = items;
    msg('사업장 ' + items.length + '건을 찾았습니다. 한 곳을 고르면 월별 가입자·입퇴사 추이를 불러옵니다.', 'ok');
    $('npsRes').innerHTML =
      '<h4>검색 결과</h4><div style="overflow:auto"><table><thead><tr><th>사업장명</th><th>사업자번호(앞6)</th><th>가입자수</th><th>주소</th><th></th></tr></thead><tbody>' +
      items.slice(0, 12).map(function (it, idx) {
        var nm = it.wkplNm || it.wkplNm2 || it.jnngpNm || '—';
        var bizno = it.bzowrRgstNo || '—';
        var cnt = it.jnngpCnt || it.totJnngpCnt || it.gjngpCnt || '—';
        var addr = it.wkplRoadNmDtlAddr || it.wkplRoadAddr || it.ldongAddr || it.wkplAddr || '—';
        return '<tr><td>' + fmtCell(nm) + '</td><td>' + fmtCell(bizno) + '</td><td>' + fmtCell(cnt) + '</td><td>' + fmtCell(addr) + '</td>' +
          '<td><button class="dmore" data-nps="' + idx + '">추이 →</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="sub" style="margin-top:8px">※ 표시 항목은 응답 구조에 따라 달라집니다. 상세·기간별 조회는 식별번호(seq)가 필요하며, 응답에 seq가 없으면 이 화면에서 열 수 없습니다.</p>';
    $('npsRes').onclick = function (e) {
      var b = e.target.closest('[data-nps]'); if (!b) return;
      npsSeries(items[+b.getAttribute('data-nps')]);
    };
  }
  $('npsGo').onclick = function () {
    refreshKey();
    var name = ($('npsName').value || '').trim();
    if (!name) { msg('사업장명은 필수입니다. 예: 삼성전자(주)', 'err'); return; }
    var biz = ($('npsBiz').value || '').replace(/[^0-9]/g, '');
    $('npsRes').innerHTML = '';
    if (!key) {
      msg('국민연금 사업장 내역을 조회 중… (서버 경유)', 'info');
      px(PROXY + '?op=nps&name=' + encodeURIComponent(name) + '&rows=30' + (biz ? '&bizno=' + biz : ''))
        .then(function (j) {
          if (!j.ok) { msg(pxErr(j), 'err'); return; }
          var items = j.items || [];
          if (!items.length) { msg('검색 결과가 없습니다. 사업장명을 더 짧게(예: 삼성전자) 입력해 보세요. 공개 범위는 3인 이상 법인·10인 이상 개인사업장입니다.', 'err'); return; }
          showNpsSearch(items);
        }).catch(function (e) { msg('네트워크 오류: ' + e.message, 'err'); });
      return;
    }
    var q = 'serviceKey=' + encodeURIComponent(key) + '&wkplNm=' + encodeURIComponent(name) +
      '&pageNo=1&numOfRows=30&dataType=json';
    if (biz) q += '&bzowrRgstNo=' + biz;
    msg('국민연금 사업장 내역을 조회 중…', 'info');
    get(API.nps + '/getBassInfoSearchV2?' + q).then(function (r) {
      var j = null; try { j = JSON.parse(r.text); } catch (e) { }
      if (!j) { msg(errText(r.text), 'err'); return; }
      var items = digItems(j);
      if (!items.length) {
        msg(apiErr(j) ? errText(r.text) : '검색 결과가 없습니다. 사업장명을 더 짧게(예: 삼성전자) 입력해 보세요. 공개 범위는 3인 이상 법인·10인 이상 개인사업장입니다.', 'err');
        return;
      }
      showNpsSearch(items);
    }).catch(function (e) { msg('네트워크 오류: ' + e.message + ' — 회사망·광고차단이 apis.data.go.kr을 막는 경우가 있습니다.', 'err'); });
  };

  function ymList(n) {
    var d = new Date(2026, 9, 1); // 기준 2026-10 (사이트 내장 기준월)
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push(d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0'));
      d.setMonth(d.getMonth() - 1);
    }
    return out;
  }

  function npsSeries(item) {
    var seq = item.seq || item.bplcSeq || item.wkplSeq || item.idenNo;
    if (!seq) { msg('이 응답에 식별번호(seq)가 없어 기간별 추이를 조회할 수 없습니다. 사업장 상세 화면에서 seq를 확인하거나 응답을 붙여넣기 탭에 넣어 주세요.', 'err'); return; }
    var months = ymList(6);
    var got = [];
    msg('월별 가입자·취득·상실을 6개월치 불러오는 중…', 'info');
    (function next(i) {
      if (i >= months.length) { drawNps(item, got); return; }
      var req;
      if (key) {
        var url = API.nps + '/getPdAcctoSttusInfoSearchV2?serviceKey=' + encodeURIComponent(key) +
          '&seq=' + encodeURIComponent(seq) + '&dataCrtYm=' + months[i] + '&pageNo=1&numOfRows=10&dataType=json';
        req = get(url).then(function (r) {
          var j = null; try { j = JSON.parse(r.text); } catch (e) { }
          return j ? digItems(j) : [];
        });
      } else {
        req = px(PROXY + '?op=npsSeries&seq=' + encodeURIComponent(seq) + '&ym=' + months[i])
          .then(function (j) { return (j && j.ok && j.items) ? j.items : []; });
      }
      req.then(function (it) {
        if (it.length) got.push(it[0]);
        next(i + 1);
      }).catch(function () { next(i + 1); });
    })(0);
  }

  function drawNps(item, rows) {
    if (!rows.length) { msg('기간별 현황 응답이 비어 있습니다. (해당 API는 seq와 기준월이 맞아야 응답합니다.)', 'err'); return; }
    var keys = Object.keys(rows[0]).filter(function (k) {
      return /cnt|amt|ym|Yn|Nm|Cd/.test(k) && !/addr|Addr/.test(k);
    }).slice(0, 8);
    var latest = rows[0];
    var inN = +(latest.newAcqCnt || latest.nwacptCnt || latest.sinqCnt || 0);
    var outN = +(latest.lssJnngpCnt || latest.lsJnngpCnt || latest.slCnt || 0);
    var base = +(latest.jnngpCnt || latest.totJnngpCnt || 0);
    msg('월별 현황 ' + rows.length + '개월을 불러왔습니다.', 'ok');
    $('npsRes').innerHTML =
      '<h4>월별 현황 (최근 → 과거)</h4>' + table(rows, keys, 12) +
      '<div class="rowline"><button class="btn ghost" id="npsToSim">최근 달 입·퇴사를 시뮬레이터에 넣기</button></div>' +
      '<p class="sub" style="margin-top:8px">입사·퇴사 항목명은 응답 구조에 따라 다릅니다. 자동 인식이 안 되면 표의 값을 보고 시뮬레이터에 직접 넣으세요.</p>';
    $('npsToSim').onclick = function () {
      if (inN) $('sIn').value = inN;
      if (outN) $('sOut').value = outN;
      if (base) $('sBase').value = base;
      runSim();
      $('simCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  /* ② 상가업소 */
  var storePresets = [
    ['응암1동', '1138058000'], ['불광1동', '1138052000'], ['충현동(충정로)', '1141056500'],
    ['신촌동', '1141058500'], ['도화동(공덕)', '1144058500'], ['상암동', '1144074000'],
    ['여의동', '1156054000'], ['역삼1동', '1168064000'], ['서교동(홍대)', '1144066000']
  ];
  $('storePresets').innerHTML = storePresets.map(function (p) {
    return '<button data-dong="' + p[1] + '">' + p[0] + '</button>';
  }).join('');
  $('storePresets').onclick = function (e) {
    var b = e.target.closest('[data-dong]'); if (!b) return;
    $('storeDong').value = b.getAttribute('data-dong');
    document.querySelectorAll('#storePresets button').forEach(function (x) { x.classList.toggle('on', x === b); });
  };

  function renderStore(items, total, name) {
    var filtered = items;
    if (name) filtered = items.filter(function (it) { return (it.indsMclsNm || '').indexOf(name) >= 0 || (it.indsSclsNm || '').indexOf(name) >= 0 || (it.indsLclsNm || '').indexOf(name) >= 0; });
    if (!filtered.length) { msg('업종 필터에 맞는 점포가 없습니다. 업종을 비우고 다시 시도하세요.', 'err'); return; }
    var byInd = {};
    filtered.forEach(function (it) {
      var k = it.indsMclsNm || it.indsSclsNm || '기타';
      byInd[k] = (byInd[k] || 0) + 1;
    });
    var top = Object.keys(byInd).sort(function (a, b) { return byInd[b] - byInd[a]; }).slice(0, 10);
    msg('조회 완료 — 표본 ' + n(items.length, 0) + '건' + (total ? ' / 전체 ' + n(total, 0) + '건' : '') + (name ? ' · 업종 필터 "' + name + '" ' + n(filtered.length, 0) + '건' : ''), 'ok');
    $('storeRes').innerHTML =
      '<h4>업종 분포(표본 상위 10)</h4>' +
      '<div style="overflow:auto"><table><thead><tr><th>업종</th><th>점포</th><th>비중</th></tr></thead><tbody>' +
      top.map(function (k) {
        return '<tr><td>' + fmtCell(k) + '</td><td>' + n(byInd[k], 0) + '</td><td>' + n(byInd[k] / filtered.length * 100, 1) + '%</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="rowline"><button class="btn ghost" id="storeToSim">이 숫자를 경쟁 밀도에 넣기</button></div>' +
      '<h4 style="margin-top:12px">표본 미리보기</h4>' + table(items, ['bizesNm', 'indsMclsNm', 'indsSclsNm', 'rdnmAdr', 'flrNo'], 8);
    $('storeToSim').onclick = function () {
      var same = name ? filtered.length : Math.max(1, Math.round(filtered.length * 0.11));
      $('sSame').value = same;
      $('sTotal').value = total || items.length;
      runSim();
      $('simCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  $('storeGo').onclick = function () {
    refreshKey();
    var dong = ($('storeDong').value || '').replace(/[^0-9]/g, '');
    if (!dong) { msg('행정동 코드를 입력하세요. (예: 1138058000 = 은평구 응암1동)', 'err'); return; }
    var ind = ($('storeInd').value || '').trim();
    var code = (ind.match(/^[A-Z]\d{2,5}$/i) || [])[0];
    var name = code ? '' : ind;
    msg('상가업소를 조회 중… (최대 1,000건)' + (key ? '' : ' · 서버 경유'), 'info');
    $('storeRes').innerHTML = '';

    /* 키가 없으면 서버 프록시로 조회한다(기본 경로) */
    if (!key) {
      px(PROXY + '?op=store&dong=' + encodeURIComponent(dong) + '&rows=1000' + (code ? '&ind=' + encodeURIComponent(code) : ''))
        .then(function (j) {
          if (!j.ok) { msg(pxErr(j), 'err'); return; }
          var items = j.items || [];
          if (!items.length) { msg('점포가 없습니다. 행정동 8자리(예: 11380580) 또는 시군구 5자리(예: 11380) 코드를 확인하세요.', 'err'); return; }
          renderStore(items, j.total || 0, name);
        }).catch(function (e) { msg('네트워크 오류: ' + e.message, 'err'); });
      return;
    }

    var q = 'serviceKey=' + encodeURIComponent(key) + '&divId=adongCd&key=' + dong +
      '&pageNo=1&numOfRows=1000&type=json';
    if (code) q += '&indsMclsCd=' + code;
    get(API.store + '/storeListInDong?' + q).then(function (r) {
      var j = null; try { j = JSON.parse(r.text); } catch (e) { }
      if (!j) { msg(errText(r.text), 'err'); return; }
      var items = digItems(j);
      var total = 0;
      (function find(o) { if (!o || typeof o !== 'object' || total) return; if (o.totalCount) { total = +o.totalCount; return; } Object.keys(o).forEach(function (k) { find(o[k]); }); })(j);
      if (!items.length) { msg(apiErr(j) ? errText(r.text) : '점포가 없거나 응답 구조를 읽지 못했습니다. 행정동 코드(8자리)를 확인하세요.', 'err'); return; }
      renderStore(items, total, name);
    }).catch(function (e) { msg('네트워크 오류: ' + e.message, 'err'); });
  };

  /* ③ 실거래가 */
  var MOLIT = {
    nrg: '/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade',
    apt: '/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev',
    offi: '/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade'
  };
  function renderMolit(items, ym) {
    var rows = items.map(function (it) {
      var amt = parseFloat(String(it.dealAmount || it.거래금액 || '').replace(/[^0-9.]/g, ''));
      /* 아파트·오피스텔은 전용면적, 상업업무용은 건물면적(buildingAr)/대지면적(landAr)을 쓴다 */
      var ar = parseFloat(String(it.excluUseAr || it.buildingAr || it.totalFloorAr || it.전용면적 || it.landAr || it.platArea || '').replace(/[^0-9.]/g, ''));
      return {
        name: it.umdNm || it.법정동 || it.offiNm || '—',
        use: it.buildingUse || it.buildingType || it.건물용도 || it.aptNm || '—',
        area: ar, won: amt,
        floor: it.floor || it.층 || '—',
        year: it.buildYear || it.건축년도 || '—',
        m2: amt && ar ? amt * 10000 / ar : 0
      };
    }).filter(function (x) { return x.m2 > 0; });
    if (!rows.length) { msg('거래는 있으나 면적·금액을 읽지 못했습니다. 응답을 붙여넣기 탭에 넣어 확인해 보세요.', 'err'); return; }
    var m2s = rows.map(function (x) { return x.m2; }).sort(function (a, b) { return a - b; });
    var med = m2s[Math.floor(m2s.length / 2)];
    var rentUnit = parseFloat(($('sRentUnit').value || '0'));
    var yieldTxt = rentUnit > 0 && med > 0 ? (rentUnit * 1000 * 12 / med * 100).toFixed(2) + '%' : '—';
    msg('거래 ' + n(rows.length, 0) + '건 — ㎡당 중위 ' + wonShort(med) + ' (표본 ' + n(rows.length, 0) + '건)', 'ok');
    $('molitRes').innerHTML =
      '<div class="sim-grid2" style="margin-top:6px">' +
        '<div class="stat"><div class="k">㎡당 중위 매기가</div><div class="v" style="font-size:16px">' + wonShort(med) + '</div><div class="s">' + n(med / 10000, 0) + '만원/㎡</div></div>' +
        '<div class="stat"><div class="k">표본 거래</div><div class="v">' + n(rows.length, 0) + '건</div><div class="s">' + ym.slice(0, 4) + '년 ' + ym.slice(4) + '월 계약</div></div>' +
        '<div class="stat"><div class="k">표면 임대수익률</div><div class="v" style="font-size:16px">' + yieldTxt + '</div><div class="s">시뮬레이터 ㎡당 임대료 기준</div></div>' +
        '<div class="stat"><div class="k">㎡당 임대료</div><div class="v">' + n(rentUnit, 1) + '천원</div><div class="s">연 ' + n(rentUnit * 12, 0) + '천원/㎡</div></div>' +
      '</div>' +
      '<h4 style="margin-top:12px">거래 표본 (㎡당가 오름차순 20건)</h4>' +
      '<div style="overflow:auto"><table><thead><tr><th>법정동</th><th>용도</th><th>전용㎡</th><th>금액</th><th>㎡당</th><th>층</th><th>건축</th></tr></thead><tbody>' +
      rows.sort(function (a, b) { return a.m2 - b.m2; }).slice(0, 20).map(function (x) {
        return '<tr><td>' + fmtCell(x.name) + '</td><td>' + fmtCell(x.use) + '</td><td>' + n(x.area, 2) + '</td><td>' + n(x.won, 0) + '만</td><td>' + n(x.m2 / 10000, 1) + '만</td><td>' + fmtCell(x.floor) + '</td><td>' + fmtCell(x.year) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="sub" style="margin-top:8px">표면 임대수익률은 <b>연 임대료 ÷ 매매가</b>입니다. 공실·관리비·세금은 빼지 않았습니다.</p>';
  }

  $('mGo').onclick = function () {
    refreshKey();
    var lawd = ($('mLawd').value || '').replace(/[^0-9]/g, '');
    var ym = ($('mYm').value || '').replace(/[^0-9]/g, '');
    var kind = $('mKind').value;
    if (lawd.length !== 5 || ym.length !== 6) { msg('시군구 코드 5자리(예: 11380 은평구)와 계약년월 6자리(예: 202609)를 넣으세요.', 'err'); return; }
    msg('실거래가를 조회 중…' + (key ? '' : ' (서버 경유)'), 'info');
    $('molitRes').innerHTML = '';

    /* 키가 없으면 서버 프록시로 조회한다(기본 경로) */
    if (!key) {
      fetch(PROXY + '?op=trade&kind=' + encodeURIComponent(kind) + '&lawd=' + lawd + '&ym=' + ym + '&rows=200',
        { headers: { Accept: 'application/xml, text/xml, */*' } })
        .then(function (r) { return r.text().then(function (t) { return { status: r.status, text: t }; }); })
        .then(function (r) {
          if (/^\s*\{/.test(r.text)) {
            var j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
            if (j && j.ok === false) { msg(pxErr(j), 'err'); return; }
          }
          var x = xmlParse(r.text);
          if (!x) { msg(errText(r.text), 'err'); return; }
          if (!x.items.length) {
            if (x.head && x.head.returnReasonCode) {
              msg(kind === 'nrg' ? '상업업무용 실거래 API는 이 사이트 계정에 아직 활용신청이 없어 조회할 수 없습니다. 아파트·오피스텔로 확인하거나, 응답 붙여넣기 탭을 쓰세요.' : errText(r.text), 'err');
              return;
            }
            msg('해당 월에 거래가 없습니다. 계약 신고가 늦게 반영되니 계약년월을 한 달 앞당겨 보세요.', 'err');
            return;
          }
          renderMolit(x.items, ym);
        }).catch(function (e) { msg('네트워크 오류: ' + e.message, 'err'); });
      return;
    }

    var url = API.molit + MOLIT[kind] + '?serviceKey=' + encodeURIComponent(key) +
      '&LAWD_CD=' + lawd + '&DEAL_YMD=' + ym + '&pageNo=1&numOfRows=200';
    get(url).then(function (r) {
      var parsed = null;
      try { parsed = JSON.parse(r.text); } catch (e) { }
      var items = [];
      if (parsed) { items = digItems(parsed); if (!items.length && apiErr(parsed)) { msg(errText(r.text), 'err'); return; } }
      else { var x = xmlParse(r.text); if (x) { items = x.items; if (!items.length && x.head.returnReasonCode) { msg(errText(r.text), 'err'); return; } } }
      if (!items.length) { msg('해당 월에 거래가 없거나 응답을 읽지 못했습니다. ' + (/SERVICE_KEY|LIMITED|INVALID/.test(r.text) ? errText(r.text) : '계약년월을 한 달 앞당겨 보세요.'), 'err'); return; }
      renderMolit(items, ym);
    }).catch(function (e) { msg('네트워크 오류: ' + e.message, 'err'); });
  };

  /* 붙여넣기 파서 */
  $('pasteGo').onclick = function () {
    var txt = ($('pasteBox').value || '').trim();
    if (!txt) { msg('응답을 붙여넣으세요.', 'err'); return; }
    var items = [], head = null;
    if (/^[\{\[]/.test(txt)) {
      try { var j = JSON.parse(txt); items = digItems(j); if (j.response && j.response.header) head = j.response.header; } catch (e) { msg('JSON 형식이 아닙니다: ' + e.message, 'err'); return; }
    } else {
      var x = xmlParse(txt);
      if (!x) { msg('XML도 JSON도 아닙니다. 응답 전체를 붙여넣었는지 확인하세요.', 'err'); return; }
      items = x.items; head = x.head;
      if (!items.length && head && (head.returnReasonCode || head.errMsg)) { msg(errText(txt), 'err'); return; }
    }
    if (!items.length) { msg('항목(item)을 찾지 못했습니다. 목록형 응답인지 확인하세요.', 'err'); return; }
    var keys = Object.keys(items[0]);
    msg('항목 ' + n(items.length, 0) + '건을 해석했습니다.' + (head && head.resultMsg ? ' (' + head.resultMsg + ')' : ''), 'ok');
    $('pasteRes').innerHTML = '<h4>해석 결과</h4>' + table(items, keys.slice(0, 8), 20) +
      '<div class="rowline"><button class="btn ghost" id="pasteToSim">표본 건수를 경쟁 밀도에 넣기</button></div>';
    $('pasteToSim').onclick = function () {
      $('sSame').value = Math.max(1, Math.round(items.length * 0.11));
      $('sTotal').value = items.length;
      runSim();
      $('simCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  };

  /* ───────── 초기화 ───────── */
  $('sortSel').onchange = function () { state.sort = this.value; renderList(); };
  ['sIn', 'sOut', 'sBase', 'sSame', 'sTotal', 'sFlow', 'sArea', 'sRentUnit', 'sTicket', 'sDay', 'sCost', 'sLabor', 'sFixed']
    .forEach(function (id) { $(id).addEventListener('input', runSim); });

  renderKpis();
  renderChips();
  renderList();
  renderSimPresets();
  runSim();

  // 첫 카드에 계산 근거를 자연스럽게 노출 (사용자가 바로 검산 가능)
  if (D.list.length) { window.__read = read; }
})();
