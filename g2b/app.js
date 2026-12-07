/* =========================================================================
   강사·용역 나라장터 입찰 레이더 — 앱 로직
   - 내장 실공고(data.js) + 공공데이터포털 실시간(조달청 입찰공고정보서비스·용역)
   - 등급: 🟢 72+ / 🟡 48+ / ⚪ 그 외 / 🔴 자격 blocker
   ========================================================================= */
(function () {
  'use strict';

  var DATA = window.G2B_DATA || { items: [], closed: [], presets: [], notes: [] };
  var LS = { key: 'g2b_key', path: 'g2b_path', kw: 'g2b_kw', days: 'g2b_days' };
  var KEYGROUPS = [
    { id: 'retire', words: ['노후', '은퇴', '생애설계', '퇴직', '중장년', '시니어', '고령', '신중년'] },
    { id: 'money', words: ['재무', '재정', '재테크', '금융', '자산', '투자', '보험', '경제'] },
    { id: 'fraud', words: ['사기', '예방', '보이스피싱', '피해'] },
    { id: 'humanities', words: ['인문', '교양', '강연', '특강', '아카데미', '명사', '문화'] },
    { id: 'trainer', words: ['강사', '강사양성', '전문강사', '교강사'] }
  ];

  var state = {
    q: '', preset: 'all', grade: '', org: '', contract: '', region: '', deadline: '', sort: 'fit',
    apiKey: '', apiPath: 'ad', apiKeyword: '', apiDays: '6',
    apiItems: [], apiAt: '', apiError: ''
  };
  /* 서버 프록시(/api/g2b)가 인증키를 대신 쓴다 — 방문자는 키를 넣지 않아도 실시간 공고를 받는다. */
  var PROXY = '/api/g2b';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function num(n) { return (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('ko-KR'); }
  function shortKRW(n) {
    if (n == null || isNaN(n)) return '—';
    if (n >= 100000000) {
      var eok = n / 100000000;
      var s = (eok >= 10 ? eok.toFixed(1) : eok.toFixed(2)).replace(/0+$/, '').replace(/\.$/, '');
      return s + '억원';
    }
    if (n >= 10000) return Math.round(n / 10000).toLocaleString('ko-KR') + '만원';
    return num(n) + '원';
  }

  /* ── 등급 판정 ───────────────────────────────────────────── */
  function scoreOf(it) {
    var f = it.fit || {};
    return (f.kw || 0) + (f.org || 0) + (f.lect || 0) + (f.budget || 0) + (f.region || 0);
  }
  function gradeOf(it) {
    if (!it.fit) return 'n';
    if (it.fit.blockers && it.fit.blockers.length) return 'r';
    var s = scoreOf(it);
    if (s >= 72) return 'g';
    if (s >= 48) return 'y';
    return 'n';
  }
  var GRADE = {
    g: { label: '🟢 강사 참여 추천', short: '🟢 추천' },
    y: { label: '🟡 검토', short: '🟡 검토' },
    n: { label: '⚪ 일반', short: '⚪ 일반' },
    r: { label: '🔴 자격 미달', short: '🔴 자격 미달' }
  };

  /* ── D-day ─────────────────────────────────────────────── */
  function dday(iso) {
    if (!iso) return { text: '일정 미확인', cls: 'over', days: 9999, over: false };
    var now = new Date();
    var close = new Date(iso);
    if (isNaN(close.getTime())) return { text: '일정 미확인', cls: 'over', days: 9999, over: false };
    var a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var b = new Date(close.getFullYear(), close.getMonth(), close.getDate());
    var days = Math.round((b - a) / 86400000);
    if (close <= now) return { text: '마감', cls: 'over', days: days, over: true };
    if (days <= 0) return { text: '오늘 마감', cls: 'urgent', days: 0, over: false };
    if (days <= 3) return { text: 'D-' + days, cls: 'urgent', days: days, over: false };
    if (days <= 7) return { text: 'D-' + days, cls: 'soon', days: days, over: false };
    return { text: 'D-' + days, cls: 'ok', days: days, over: false };
  }
  function fmtDT(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return (d.getMonth() + 1) + '/' + d.getDate() + '(' + w + ') ' + hh + ':' + mm;
  }

  /* ── 필터용 파생값 ──────────────────────────────────────── */
  function regionBucket(it) {
    var r = it.region || '';
    if (r === '전국') return '전국';
    if (/서울|경기|인천/.test(r)) return '수도권';
    if (r === '—' || r === '') return '전국';
    return '기타';
  }
  function matchesQuery(it, q) {
    if (!q) return true;
    var hay = [it.title, it.org, it.category, it.region, it.pblancNo, (it.keywords || []).join(' '), it.fit && it.fit.verdict]
      .join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w) > -1; });
  }
  function matchesPreset(it, presetId) {
    if (!presetId || presetId === 'all') return true;
    var p = (DATA.presets || []).filter(function (x) { return x.id === presetId; })[0];
    if (!p || !p.kw.length) return true;
    var hay = [it.title, (it.keywords || []).join(' '), it.category, (it.fit && it.fit.verdict) || ''].join(' ').toLowerCase();
    return p.kw.some(function (k) { return hay.indexOf(k.toLowerCase()) > -1; });
  }
  function allItems() {
    return (DATA.items || []).filter(function (it) { return it.kind !== 'closed'; }).concat(state.apiItems || []);
  }
  function visible() {
    var list = allItems().filter(function (it) {
      if (!matchesQuery(it, state.q)) return false;
      if (!matchesPreset(it, state.preset)) return false;
      if (state.grade && gradeOf(it) !== state.grade) return false;
      if (state.org && it.orgType !== state.org) return false;
      if (state.contract) {
        var c = it.contract || '';
        if (state.contract === '공모' ? it.kind !== 'gongmo' : (it.kind === 'gongmo' || c.indexOf(state.contract) === -1)) return false;
      }
      if (state.region && regionBucket(it) !== state.region) return false;
      if (state.deadline) {
        var d = dday(it.schedule && it.schedule.closeAt);
        if (d.over || d.days > Number(state.deadline)) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      if (state.sort === 'deadline') return dateVal(a) - dateVal(b);
      if (state.sort === 'budget') return (b.budget && b.budget.assigned || b.budget && b.budget.est || 0) - (a.budget && a.budget.assigned || a.budget && a.budget.est || 0);
      var rank = { g: 0, y: 1, n: 2, r: 3 };
      var ra = rank[gradeOf(a)], rb = rank[gradeOf(b)];
      if (ra !== rb) return ra - rb;
      return scoreOf(b) - scoreOf(a);
    });
    return list;
  }
  function dateVal(it) {
    var iso = it.schedule && it.schedule.closeAt;
    var t = iso ? new Date(iso).getTime() : 0;
    return isNaN(t) ? 0 : t;
  }

  /* ── 렌더: 헤더·KPI ─────────────────────────────────────── */
  function renderMeta() {
    var base = DATA.basisDate || '';
    $('metaLine').innerHTML =
      '기준 <b>' + esc(base) + '</b> · 내장 실공고 <b>' + (DATA.items || []).length + '건</b>' +
      ' · 지난 참고 <b>' + (DATA.closed || []).length + '건</b>' +
      (state.apiAt ? ' · 실시간 <b>' + state.apiItems.length + '건</b>(' + esc(state.apiAt) + ')' : '') +
      ' · <a href="https://www.g2b.go.kr/" target="_blank" rel="noopener">나라장터 원문</a>';
  }

  function renderKpis() {
    var list = allItems();
    var open = list.filter(function (it) { return !dday(it.schedule && it.schedule.closeAt).over; });
    var gg = open.filter(function (it) { return gradeOf(it) === 'g'; }).length;
    var soon = open.filter(function (it) { var d = dday(it.schedule && it.schedule.closeAt); return d.days <= 7; }).length;
    var next = open.map(function (it) { return dday(it.schedule && it.schedule.closeAt); }).sort(function (a, b) { return a.days - b.days; })[0];
    var sum = open.reduce(function (s, it) { var b = it.budget || {}; return s + (b.assigned || b.est || 0); }, 0);
    $('kpis').innerHTML =
      kpi('진행 중 공고', open.length + '건', (list.length - open.length) > 0 ? ('마감 ' + (list.length - open.length) + '건 별도') : '지금 마감된 건 없음', '') +
      kpi('🟢 강사 참여 추천', gg + '건', '수행사 제안·발주처 문의 대상', 'good') +
      kpi('7일 내 마감', soon + '건', next ? ('가장 급한 건 ' + next.text) : '없음', soon ? 'warn' : '') +
      kpi('확인된 예산 합계', shortKRW(sum), '진행 중·금액 공개분', '');
  }
  function kpi(k, v, s, cls) {
    return '<div class="kpi ' + (cls || '') + '"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div><div class="s">' + esc(s) + '</div></div>';
  }

  function renderPresets() {
    $('presets').innerHTML = (DATA.presets || []).map(function (p) {
      return '<button type="button" class="chip" data-preset="' + esc(p.id) + '" aria-pressed="' + (state.preset === p.id) + '">' + esc(p.label) + '</button>';
    }).join('');
  }
  function renderOrgOptions() {
    var set = {};
    allItems().forEach(function (it) { if (it.orgType) set[it.orgType] = 1; });
    var opts = '<option value="">전체</option>' + Object.keys(set).map(function (o) {
      return '<option value="' + esc(o) + '"' + (state.org === o ? ' selected' : '') + '>' + esc(o) + '</option>';
    }).join('');
    $('fOrg').innerHTML = opts;
  }

  /* ── 렌더: 목록 ─────────────────────────────────────────── */
  function itemCard(it) {
    var g = gradeOf(it);
    var d = dday(it.schedule && it.schedule.closeAt);
    var b = it.budget || {};
    var money = b.assigned || b.est;
    var per = (it.sessions && it.sessions.n >= 2 && money) ? Math.round(money / it.sessions.n) : null;
    var facts = [];
    facts.push('예산 <b>' + (money ? shortKRW(money) : '미공개') + '</b>');
    if (per) facts.push('회당 <b>약 ' + shortKRW(per) + '</b>(' + it.sessions.n + '회 단순 환산)');
    facts.push('마감 <b>' + fmtDT(it.schedule && it.schedule.closeAt) + '</b>');
    facts.push('계약 <b>' + esc(it.contract || '—') + '</b>');
    facts.push('지역 <b>' + esc(it.region || '—') + '</b>');
    var badges = [];
    badges.push('<span class="bdg">' + esc(it.category || '용역') + '</span>');
    if (it.orgType) badges.push('<span class="bdg">' + esc(it.orgType) + '</span>');
    if (it.kind === 'gongmo') badges.push('<span class="bdg">입찰 아님·공모</span>');
    if (it.kind === 'api') badges.push('<span class="bdg api">실시간·자동 판독</span>');
    if (it.fit && it.fit.blockers && it.fit.blockers.length) badges.push('<span class="bdg r">자격 ' + it.fit.blockers.length + '건 미달</span>');
    (it.roles || []).forEach(function (r) { badges.push('<span class="bdg g">' + esc(r) + '</span>'); });

    return '<article class="item ' + g + (d.over ? ' dead' : '') + '" role="listitem" tabindex="0" data-id="' + esc(it.id) + '">' +
      '<div class="itop"><div><div class="ititle">' + esc(it.title) + '</div>' +
      '<div class="iorg">' + esc(it.org || '') + ' · <span class="mono" style="font-size:11.5px">' + esc(it.pblancNo || '') + '</span></div></div>' +
      '<div style="text-align:right"><span class="grade ' + g + '">' + GRADE[g].short + '</span>' +
      '<div class="dday ' + d.cls + '" style="margin-top:6px;font-size:12.5px">' + d.text + '</div></div></div>' +
      '<div class="ifacts">' + facts.join('<span style="color:var(--faint)"> · </span>') + '</div>' +
      '<div class="badges">' + badges.join('') + '</div>' +
      (it.fit && it.fit.verdict ? '<div class="vline">' + esc(it.fit.verdict) + '</div>' : '') +
      '</article>';
  }

  function renderList() {
    var list = visible();
    var all = allItems();
    $('countLine').innerHTML = '총 <b>' + all.length + '건</b> 중 조건에 맞는 <b>' + list.length + '건</b>' +
      (state.preset !== 'all' ? ' · 프리셋 <b>' + esc(((DATA.presets || []).filter(function (p) { return p.id === state.preset; })[0] || {}).label || '') + '</b>' : '') +
      (state.q ? ' · 검색 "' + esc(state.q) + '"' : '');
    if (!list.length) {
      $('list').innerHTML = '<div class="card empty">조건에 맞는 공고가 없습니다. 프리셋을 <b>전체</b>로 바꾸거나 검색어를 지워 보세요.' +
        (state.apiError ? '<br><span style="color:var(--red)">' + esc(state.apiError) + '</span>' : '') + '</div>';
      return;
    }
    $('list').innerHTML = list.map(itemCard).join('');
  }

  function renderClosed() {
    var rows = (DATA.closed || []).map(function (c) {
      var g = c.contract === '수의계약' ? 'g' : 'n';
      return '<div class="closeditem">' +
        '<h4>' + esc(c.title) + '</h4>' +
        '<div class="cm">' + esc(c.org) + ' · <span class="mono" style="font-size:11.5px">' + esc(c.pblancNo) + '</span> · 마감 ' + fmtDT(c.closeAt) +
        ' · ' + esc(c.contract) + ' · ' + esc(c.award) + '</div>' +
        '<div class="cr">예산 <b>' + shortKRW(c.budget.assigned || c.budget.est) + '</b> · ' + esc(c.result) + '</div>' +
        '<div class="cw"><b>읽을 점</b> ' + esc(c.why) + '</div>' +
        '<div style="margin-top:4px"><a href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener" style="font-size:12px">공고 확인 →</a></div>' +
        '</div>';
    }).join('');
    $('closedList').innerHTML = rows;
  }

  /* ── 상세 모달 ──────────────────────────────────────────── */
  function openDetail(it) {
    var g = gradeOf(it);
    var d = dday(it.schedule && it.schedule.closeAt);
    var b = it.budget || {};
    var money = b.assigned || b.est;
    var per = (it.sessions && it.sessions.n >= 2 && money) ? Math.round(money / it.sessions.n) : null;
    var s = scoreOf(it);
    $('dTitle').textContent = it.title;
    $('dSub').innerHTML = esc(it.org || '') + ' · ' + esc(it.pblancNo || '') +
      '<span class="grade ' + g + '" style="margin-left:6px">' + GRADE[g].label + '</span>' +
      '<span class="dday ' + d.cls + '" style="margin-left:6px">' + d.text + '</span>';

    var body = '';
    body += '<dl class="kv">' +
      row('예산', (b.assigned ? '배정 <b>' + num(b.assigned) + '원</b>' + (b.est ? ' · 추정 ' + num(b.est) + '원' : '') : (b.est ? '추정 <b>' + num(b.est) + '원</b>' : '미공개')) +
        (b.note ? '<br><span style="color:var(--muted);font-size:12px">' + esc(it.budgetNote || '') + '</span>' : '')) +
      (per ? row('회당 환산', '약 <b>' + num(per) + '원</b> <span style="color:var(--muted);font-size:12px">(총액 ÷ ' + it.sessions.n + '회, 운영비 포함 · 강사료와 다름)</span>') : '') +
      (it.sessions ? row('규모', esc(it.sessions.label)) : '') +
      row('마감', '<b>' + fmtDT(it.schedule && it.schedule.closeAt) + '</b>' + (d.over ? ' <span style="color:var(--faint)">(지남)</span>' : '')) +
      (it.schedule && it.schedule.note ? row('일정·제출', esc(it.schedule.note)) : '') +
      row('계약·낙찰', esc(it.contract || '—') + ' · ' + esc(it.award || '—')) +
      row('제출 방식', esc(it.submit || '—')) +
      row('지역', esc(it.region || '—') + (it.regionLimit ? ' <span style="color:var(--muted);font-size:12px">/ ' + esc(it.regionLimit) + '</span>' : '')) +
      '</dl>';

    body += '<div class="sec2"><h4>참여 판독 — ' + esc(String(s)) + '점 / 100</h4>';
    var f = it.fit || {};
    body += bar('키워드', f.kw || 0, 35) + bar('발주기관', f.org || 0, 10) + bar('강사 비중', f.lect || 0, 30) +
      bar('규모', f.budget || 0, 5) + bar('접근성', f.region || 0, 10);
    if (it.kind === 'api') body += '<p style="font-size:12px;color:var(--muted);margin-top:6px">실시간 공고는 제목·기관·금액만으로 계산한 자동 판독입니다. 자격 요건은 공고문에서 확인하세요.</p>';
    body += '</div>';

    if (f.blockers && f.blockers.length) {
      body += '<div class="sec2"><h4>자격 차단 요인</h4>' +
        f.blockers.map(function (x) { return '<div class="elig no"><span class="mk">✕</span><span>' + esc(x) + '</span></div>'; }).join('') + '</div>';
    }
    if (it.eligibility && it.eligibility.length) {
      body += '<div class="sec2"><h4>참가 자격·조건</h4>' + it.eligibility.map(function (e) {
        var mk = e.status === 'no' ? '✕' : (e.status === 'ok' ? '✓' : '?');
        return '<div class="elig ' + e.status + '"><span class="mk">' + mk + '</span><span>' + esc(e.label) +
          (e.note ? ' <span class="note">— ' + esc(e.note) + '</span>' : '') + '</span></div>';
      }).join('') + '</div>';
    }
    if (f.verdict) body += '<div class="sec2"><h4>판독</h4><p>' + esc(f.verdict) + '</p></div>';
    if (it.roles && it.roles.length) {
      body += '<div class="sec2"><h4>현실적인 참여 방법</h4><p>' + it.roles.map(esc).join(' · ') +
        '<br><span style="font-size:12px;color:var(--muted)">개인은 사업자등록·업종등록 없이 투찰할 수 없으므로, 수행사(낙찰 후보)에 강의 제안을 넣거나 발주처 담당자에게 강사 문의를 하는 경로가 됩니다.</span></p></div>';
    }
    body += '<div class="actions">' +
      (it.sourceUrl ? '<a class="btn" href="' + esc(it.sourceUrl) + '" target="_blank" rel="noopener">공고 원문 보기 →</a>' : '') +
      '<button class="btn" id="dCopy" type="button">요약 복사</button></div>';
    if (it.evidence) body += '<p style="font-size:11.5px;color:var(--faint);margin-top:10px">확인 기록: ' + esc(it.evidence) + '</p>';
    $('dBody').innerHTML = body;
    $('detail').hidden = false;
    $('dClose').focus();
    var copy = $('dCopy');
    if (copy) copy.onclick = function () { copySummary(it); };
  }
  function row(k, v) { return '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>'; }
  function bar(label, val, max) {
    var pct = Math.max(0, Math.min(100, (val / max) * 100));
    return '<div class="bar"><span>' + esc(label) + '</span><span class="track"><span class="fill" style="width:' + pct + '%"></span></span><b>' + val + '/' + max + '</b></div>';
  }
  function copySummary(it) {
    var b = it.budget || {};
    var d = dday(it.schedule && it.schedule.closeAt);
    var txt = [
      it.title,
      it.org + ' · ' + it.pblancNo,
      '예산 ' + shortKRW(b.assigned || b.est) + (it.sessions && it.sessions.n >= 2 ? ' / 회당 약 ' + shortKRW(Math.round((b.assigned || b.est) / it.sessions.n)) : ''),
      '마감 ' + fmtDT(it.schedule && it.schedule.closeAt) + ' (' + d.text + ')',
      it.contract + ' · ' + it.award,
      '판독 ' + GRADE[gradeOf(it)].label + ' (' + scoreOf(it) + '/100)',
      it.sourceUrl || ''
    ].join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { alert('요약을 복사했습니다.'); }, function () { window.prompt('복사할 내용', txt); });
    } else { window.prompt('복사할 내용', txt); }
  }
  function closeDetail() { $('detail').hidden = true; }

  /* ── API ───────────────────────────────────────────────── */
  function loadSettings() {
    try { state.apiKey = localStorage.getItem(LS.key) || ''; } catch (e) { }
    try { state.apiPath = localStorage.getItem(LS.path) || 'ad'; } catch (e) { }
    try { state.apiKeyword = localStorage.getItem(LS.kw) || ''; } catch (e) { }
    try { state.apiDays = localStorage.getItem(LS.days) || '6'; } catch (e) { }
    if (!(Number(state.apiDays) >= 1 && Number(state.apiDays) <= 6)) state.apiDays = '6';
    $('apiKey').value = state.apiKey;
    $('apiPath').value = state.apiPath;
    $('apiKeyword').value = state.apiKeyword;
    $('apiDays').value = state.apiDays;
    renderApiStat();
  }
  function renderApiStat() {
    var dot = $('apiDot'), t = $('apiStat');
    if (state.apiKey) {
      dot.className = 'dot on';
      t.innerHTML = '내 키 사용 · ' + esc(state.apiKey.slice(0, 4)) + '…' + esc(state.apiKey.slice(-4)) +
        (state.apiAt ? ' · 마지막 호출 ' + esc(state.apiAt) + ' (' + state.apiItems.length + '건)' : ' · 아직 호출 안 함');
    } else {
      dot.className = 'dot on';
      t.innerHTML = '서버 연결 — 키 없이 실시간 조회' + (state.apiAt
        ? ' · 마지막 호출 ' + esc(state.apiAt) + ' (' + state.apiItems.length + '건)'
        : ' · [실시간 공고 불러오기]를 누르면 조달청 최신 공고를 바로 받아옵니다');
    }
  }
  function ymdhm(d) {
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') +
      String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  }
  function apiUrl() {
    var base = state.apiPath === 'old'
      ? 'https://apis.data.go.kr/1230000/BidPublicInfoService/getBidPblancListInfoServc'
      : 'https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServc02';
    var now = new Date();
    var days = Math.min(6, Math.max(1, Number(state.apiDays) || 6));
    var bgn = new Date(now.getTime() - days * 86400000);
    var p = [
      'serviceKey=' + encodeURIComponent(state.apiKey),
      'numOfRows=100', 'pageNo=1', 'type=json', 'inqryDiv=1',
      'inqryBgnDt=' + ymdhm(bgn), 'inqryEndDt=' + ymdhm(now)
    ];
    var kw = (state.apiKeyword || '').trim();
    if (kw) p.push('bidNtceNm=' + encodeURIComponent(kw));
    return base + '?' + p.join('&');
  }
  function proxyError(j) {
    var c = String((j && j.code) || '');
    if (c === 'NO_SERVER_KEY') return '실시간 서버가 아직 연결되지 않았습니다(서버 인증키 미설정). 아래 내장 공고로 계속 동작합니다.';
    if (c === 'FORBIDDEN_ORIGIN') return '이 주소에서는 실시간 조회를 쓸 수 없습니다. zuvor.pages.dev에서 열어 주세요.';
    if (c === '22') return '오늘 조회 한도를 넘었습니다. 잠시 뒤 다시 시도하세요.';
    return '실시간 조회 실패 — ' + ((j && j.error) || '알 수 없는 오류') + (c ? ' (code ' + c + ')' : '');
  }
  /* 키 없이 서버 프록시로 조회한다(기본 경로) */
  function proxyFetch(msg, days) {
    var q = new URLSearchParams({ days: String(days), rows: '100', page: '1' });
    var kw = (state.apiKeyword || '').trim();
    if (kw) q.set('kw', kw);
    msg.className = 'apimsg';
    msg.textContent = '조달청 나라장터에서 최근 ' + days + '일 공고를 불러오는 중… (서버 경유)';
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    fetch(PROXY + '?' + q.toString(), { signal: ctrl.signal, headers: { Accept: 'application/json' } })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, text: t }; }); })
      .then(function (res) {
        clearTimeout(timer);
        var j = null;
        try { j = JSON.parse(res.text); } catch (e) { j = null; }
        if (!j) throw new Error('서버 응답을 읽지 못했습니다(HTTP ' + res.status + ').');
        if (!j.ok) throw new Error(proxyError(j));
        var items = Array.isArray(j.items) ? j.items : [];
        applyApiItems(items);
        msg.className = 'apimsg ok';
        msg.textContent = '실시간 ' + (j.total || items.length) + '건 중 판독 가능 ' + state.apiItems.length + '건을 목록 위에 추가했습니다. (최근 ' + days + '일 · 서버 경유)';
        renderAll();
      })
      .catch(function (err) {
        clearTimeout(timer);
        state.apiError = err.name === 'AbortError' ? '응답 시간 초과(20초). 잠시 후 다시 시도하세요.' : String(err.message || err);
        msg.className = 'apimsg err';
        msg.textContent = '실패: ' + state.apiError;
        renderList();
      });
  }
  function apiFetch() {
    var msg = $('apiMsg');
    var days = Math.min(6, Math.max(1, Number(state.apiDays) || 6));
    if (!state.apiKey) { proxyFetch(msg, days); return; }
    msg.className = 'apimsg';
    msg.textContent = '불러오는 중… (조달청 서버 응답에 따라 최대 20초)';
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    fetch(apiUrl(), { signal: ctrl.signal })
      .then(function (r) { return r.text().then(function (t) { return { ok: r.ok, status: r.status, text: t }; }); })
      .then(function (res) {
        clearTimeout(timer);
        var json;
        try { json = JSON.parse(res.text); } catch (e) {
          throw new Error('응답이 JSON이 아닙니다(HTTP ' + res.status + '). 인증키·요청경로를 확인하세요. ' + res.text.slice(0, 120));
        }
        if (json.OpenAPI_ServiceResponse) {
          var h = json.OpenAPI_ServiceResponse.cmmMsgHeader || {};
          throw new Error('API 오류: ' + (h.returnAuthMsg || h.errMsg || '알 수 없음') + ' (code ' + (h.returnReasonCode || '-') + ')');
        }
        var head = (json.response && json.response.header) || {};
        if (head.resultCode && head.resultCode !== '00') {
          throw new Error('API 오류: ' + (head.resultMsg || 'resultCode ' + head.resultCode));
        }
        var body = (json.response && json.response.body) || {};
        var items = body.items;
        if (items && !Array.isArray(items)) items = items.item || [];
        if (!items || !Array.isArray(items)) items = [];
        applyApiItems(items);
        msg.className = 'apimsg ok';
        msg.textContent = '불러왔습니다: ' + items.length + '건 중 판독 가능 ' + state.apiItems.length + '건을 목록 위에 추가했습니다.';
        renderAll();
      })
      .catch(function (err) {
        clearTimeout(timer);
        state.apiError = err.name === 'AbortError' ? '응답 시간 초과(20초). 잠시 후 다시 시도하거나 인증키를 확인하세요.' : String(err.message || err);
        msg.className = 'apimsg err';
        msg.textContent = '실패: ' + state.apiError;
        renderList();
      });
  }
  function applyApiItems(raw) {
    var seen = {};
    (DATA.items || []).forEach(function (it) { seen[it.id] = 1; });
    var mapped = [];
    (raw || []).forEach(function (r) {
      var no = String(r.bidNtceNo || '').trim();
      var ord = String(r.bidNtceOrd || '000').trim();
      var id = 'api-' + no + '-' + ord;
      if (!no || seen[no]) return;
      seen[no] = 1;
      var close = String(r.bidClseDt || '').replace(/\./g, '-').replace(' ', 'T');
      if (!close) return;
      var title = r.bidNtceNm || '';
      var org = r.dminsttNm || r.ntceInsttNm || '';
      var est = Number(String(r.presmptPrce || '').replace(/[^0-9]/g, '')) || null;
      var assigned = Number(String(r.asignBdgtAmt || '').replace(/[^0-9]/g, '')) || null;
      var kwScore = 0;
      var hay = (title + ' ' + org).toLowerCase();
      var hit = [];
      KEYGROUPS.forEach(function (g) {
        var n = g.words.filter(function (w) { return hay.indexOf(w) > -1; }).length;
        if (n) { kwScore += Math.min(35, 18 + (n - 1) * 6); hit.push(g.id); }
      });
      var lect = 10;
      if (/강사|강연|특강|아카데미|명사/.test(title)) lect = 30;
      else if (/교육|연수|위탁운영|프로그램/.test(title)) lect = 22;
      else if (/이러닝|콘텐츠|플랫폼|개발/.test(title)) lect = 5;
      else if (/방과후|학원|진로|입시/.test(title)) lect = 10;
      var money = assigned || est || 0;
      var budgetScore = money >= 100000000 ? 5 : (money >= 50000000 ? 3 : 0);
      var regionTxt = (r.prtcptLmtRgnNm && String(r.rgnLmtYn).toUpperCase() === 'Y') ? r.prtcptLmtRgnNm : '전국';
      var regionScore = regionTxt === '전국' ? 10 : (/서울|경기|인천/.test(regionTxt) ? 10 : 3);
      var contractTxt = r.cntrctCnclsMthdNm || '—';
      mapped.push({
        id: id,
        kind: 'api',
        title: title,
        org: org,
        orgType: '—',
        region: regionTxt,
        regionLimit: regionTxt === '전국' ? '제한 없음' : '지역제한 있음',
        category: r.indstrytyNm || '용역',
        pblancNo: no + '-' + ord,
        budget: { est: est, assigned: assigned },
        budgetNote: '',
        sessions: null,
        schedule: { posted: String(r.bidNtceDt || '').slice(0, 10), closeAt: close, note: '조달청 API 응답 · ' + (r.bidMethdNm || '') },
        contract: /수의/.test(contractTxt) ? '수의계약' : (/제한/.test(contractTxt) ? '제한경쟁' : '일반경쟁'),
        award: contractTxt,
        submit: r.bidMethdNm || '—',
        eligibility: [],
        keywords: hit,
        fit: { kw: kwScore, org: 8, lect: lect, budget: budgetScore, region: regionScore, blockers: [], verdict: '' },
        roles: [],
        sourceName: '조달청 API',
        sourceUrl: r.bidNtceDtlUrl || r.ntceDtlUrl || 'https://www.g2b.go.kr/',
        evidence: 'API 수신 ' + new Date().toLocaleString('ko-KR')
      });
    });
    state.apiItems = mapped;
    state.apiAt = new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    state.apiError = '';
    renderMeta();
    renderOrgOptions();
    renderKpis();
  }

  /* ── 이벤트 ────────────────────────────────────────────── */
  function renderAll() {
    renderMeta(); renderKpis(); renderPresets(); renderOrgOptions(); renderList(); renderApiStat();
  }
  function bind() {
    var q = $('q');
    var t;
    q.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () { state.q = q.value.trim(); renderList(); }, 140);
    });
    $('presets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]');
      if (!b) return;
      state.preset = b.getAttribute('data-preset');
      renderPresets(); renderList();
    });
    function sel(id, key, many) {
      $(id).addEventListener('change', function () { state[key] = this.value; renderList(); });
    }
    sel('fGrade', 'grade'); sel('fOrg', 'org'); sel('fContract', 'contract');
    sel('fRegion', 'region'); sel('fDeadline', 'deadline'); sel('fSort', 'sort');
    $('resetBtn').addEventListener('click', function () {
      state.q = ''; state.preset = 'all'; state.grade = ''; state.org = ''; state.contract = '';
      state.region = ''; state.deadline = ''; state.sort = 'fit';
      q.value = '';
      ['fGrade', 'fOrg', 'fContract', 'fRegion', 'fDeadline'].forEach(function (id) { $(id).value = ''; });
      $('fSort').value = 'fit';
      renderPresets(); renderList();
    });
    $('apiBtn').addEventListener('click', function () {
      var box = $('apiBox');
      box.classList.toggle('show');
      /* 키가 없으면 "API 연동"을 누르는 것만으로 서버 경유 실시간 조회를 바로 시작한다 */
      if (box.classList.contains('show') && !state.apiKey) {
        state.apiPath = $('apiPath').value;
        state.apiKeyword = $('apiKeyword').value.trim();
        state.apiDays = $('apiDays').value;
        apiFetch();
      }
    });
    $('apiSave').addEventListener('click', function () {
      state.apiKey = $('apiKey').value.trim();
      state.apiPath = $('apiPath').value;
      state.apiKeyword = $('apiKeyword').value.trim();
      state.apiDays = $('apiDays').value;
      try {
        if (state.apiKey) localStorage.setItem(LS.key, state.apiKey); else localStorage.removeItem(LS.key);
        localStorage.setItem(LS.path, state.apiPath);
        localStorage.setItem(LS.kw, state.apiKeyword);
        localStorage.setItem(LS.days, state.apiDays);
      } catch (e) { }
      $('apiMsg').className = 'apimsg ok';
      $('apiMsg').textContent = state.apiKey ? '저장했습니다. [실시간 공고 불러오기]를 누르세요.' : '키를 비웠습니다.';
      renderApiStat();
    });
    $('apiClear').addEventListener('click', function () {
      state.apiKey = ''; state.apiItems = []; state.apiAt = '';
      $('apiKey').value = '';
      try { localStorage.removeItem(LS.key); } catch (e) { }
      $('apiMsg').className = 'apimsg';
      $('apiMsg').textContent = '키와 실시간 목록을 지웠습니다.';
      renderAll();
    });
    $('apiFetch').addEventListener('click', function () {
      state.apiPath = $('apiPath').value;
      state.apiKeyword = $('apiKeyword').value.trim();
      state.apiDays = $('apiDays').value;
      state.apiKey = $('apiKey').value.trim();
      apiFetch();
    });
    $('list').addEventListener('click', function (e) {
      var card = e.target.closest('.item');
      if (card) pick(card.getAttribute('data-id'));
    });
    $('list').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var card = e.target.closest('.item');
      if (card) { e.preventDefault(); pick(card.getAttribute('data-id')); }
    });
    $('dClose').addEventListener('click', closeDetail);
    $('detail').addEventListener('click', function (e) { if (e.target === this) closeDetail(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('detail').hidden) closeDetail(); });
  }
  function pick(id) {
    var it = allItems().filter(function (x) { return x.id === id; })[0];
    if (it) openDetail(it);
  }

  /* ── 시작 ──────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    loadSettings();
    bind();
    renderAll();
    renderClosed();
  });
})();
