/*
 * 2026 연말정산 시뮬레이터 — 화면 로직 (클라이언트 사이드 전용)
 * 서버 요청은 일절 발생하지 않습니다. localStorage에만 선택적으로 저장합니다.
 */
(function () {
  'use strict';

  var C = window.YearendCalc;
  var STORAGE_KEY = 'yearend-tax-sim-2026';

  var $ = function (id) { return document.getElementById(id); };

  var NUMBER_FIELDS = [
    'salary', 'withheld', 'depOthers', 'depSenior', 'depChild6', 'depDisabled', 'children8',
    'fourInsurances',
    'cardCredit', 'cardDebit', 'cardTransit', 'cardMarket', 'cardCulture',
    'lifeInsurance', 'disabledInsurance',
    'medGeneral', 'medUnlimited', 'medInfertility', 'eduTotal',
    'donationPolitical', 'donationHometown', 'donationOther',
    'mortgageInterest', 'rentLoanPrincipal', 'monthlyRent',
    'pensionP', 'pensionIrp'
  ];

  var DEFAULTS = { salary: 50000000, fourAuto: true }; // 일반 직장인 예시값 외에는 모두 0

  function fmt(won) {
    return (Number(won) || 0).toLocaleString('ko-KR');
  }
  function fmtSigned(won) {
    return (won > 0 ? '+' : '') + fmt(won) + '원';
  }
  function parseNum(el) {
    return Math.max(0, Math.floor(Number(String(el.value).replace(/[^0-9.]/g, '')) || 0));
  }
  function setNum(id, val) {
    $(id).value = val ? fmt(val) : '';
  }

  /* ── 입력 수집 ─────────────────────────────────── */
  function collectInput() {
    var inp = {};
    NUMBER_FIELDS.forEach(function (id) { inp[id] = parseNum($(id)); });
    inp.fourInsuranceAuto = $('fourAuto').checked;
    inp.mortgageLimitType = $('mortgageLimitType').value;
    return inp;
  }

  /* ── 화면 갱신 ─────────────────────────────────── */
  var currentAdditional = 0;

  function recalc() {
    var input = collectInput();
    var salary = input.salary;

    // 문화체육 30% 적용 여부 안내 (총급여 7천만원 이하만 적용)
    var cultureOk = salary <= 70000000;
    $('cultureField').classList.toggle('disabled', !cultureOk);
    $('cardCulture').disabled = false; // 값은 유지(다른 항목에 합쳐 입력하라는 안내만 표시)
    $('cultureUnit').textContent = cultureOk
      ? '원 (30%)'
      : '원 — 총급여 7천만원 초과는 30% 공제가 없습니다(신용/체크 칸에 포함하세요)';

    var rate = C.pensionRate(salary);
    $('pensionRateHint').innerHTML =
      '세액공제율: 총급여 5,500만원 이하 <b>15%</b>(지방세 포함 실질 16.5%) · 초과 <b>12%</b>(13.2%). ' +
      '현재 예상 적용율: <b>' + Math.round(rate * 100) + '%</b>';

    var input2 = collectInput();
    var base = C.compute(input2);
    var alloc = C.allocateAdditional(input2.pensionP, input2.pensionIrp, currentAdditional);

    // 슬라이더 범위를 남은 한도에 맞춤
    var slider = $('addSlider');
    slider.max = Math.max(100000, alloc.roomTotal);
    if (currentAdditional > alloc.roomTotal) { currentAdditional = alloc.roomTotal; slider.value = currentAdditional; alloc = C.allocateAdditional(input2.pensionP, input2.pensionIrp, currentAdditional); }
    $('addSliderVal').textContent = fmt(currentAdditional) + '원';
    if (Number(slider.value) !== currentAdditional) slider.value = currentAdditional;

    var sim = C.simulateAdditional(input, base, currentAdditional);
    render(input, base, sim);
  }

  function render(input, base, sim) {
    var refundEl = $('refundAmount');
    var refund = base.refund;
    if (refund >= 0) {
      $('refundLabel').textContent = '현재 기준 예상 환급액';
      refundEl.className = 'refund-amount pos';
      refundEl.innerHTML = fmt(refund) + '<small>원</small>';
      $('refundNote').textContent = base.withheld ? '기납부 세액 대비 환급 예상' : '기납부 세액을 입력하면 환급액까지 계산됩니다';
    } else {
      $('refundLabel').textContent = '예상 추가 납부액';
      refundEl.className = 'refund-amount neg';
      refundEl.innerHTML = fmt(-refund) + '<small>원</small>';
      $('refundNote').textContent = '기납부 세액보다 결정세액이 많은 상태 (지방소득세 별도)';
    }

    $('currentRows').innerHTML = [
      row('근로소득금액', fmt(base.earnedIncome) + '원'),
      row('소득공제 합계', fmt(base.personDeductions.total + base.insurance + base.comprehensive.allowed) + '원'),
      row('과세표준', fmt(base.taxable) + '원'),
      row('산출세액', fmt(base.computedTax) + '원'),
      row('세액공제 합계', '−' + fmt(base.credits.total) + '원'),
      row('결정세액(국세)', fmt(base.finalNational) + '원'),
      row('지방소득세(10%)', fmt(base.localTax) + '원'),
      row('<b>납부세액 합계</b>', '<b>' + fmt(base.decisionTotal) + '원</b>'),
      row('기납부 세액', fmt(base.withheld) + '원')
    ].join('');

    // 연금 추가 납입 결과
    $('simRows').innerHTML = [
      row('추가 납입액', fmt(sim.alloc.add) + '원'),
      row('　→ 연금저축 / IRP', fmt(sim.alloc.toSaving) + '원 / ' + fmt(sim.alloc.toIrp) + '원'),
      row('연금 세액공제 합계', fmt(sim.pensionCredit) + '원 (적용율 ' + Math.round(sim.sim.credits.pension.rate * 100) + '%)'),
      row('추가 절세액(국세)', '+' + fmt(sim.extraNationalSave) + '원'),
      row('추가 절세액(지방세 포함)', '<b>+' + fmt(sim.extraTotalSave) + '원</b>'),
      row('납입액 대비 절세율', sim.alloc.add ? Math.round(sim.extraTotalSave / sim.alloc.add * 1000) / 10 + '%' : '—'),
      row('추가 납입 후 예상 환급액', sim.refundAfter >= 0 ? '<b style="color:var(--up)">' + fmt(sim.refundAfter) + '원</b>' : '<b style="color:var(--down)">추가납부 ' + fmt(-sim.refundAfter) + '원</b>')
    ].join('');

    // 비교 바
    var scaleMax = Math.max(base.decisionTotal, sim.finalNationalAfter, 1);
    $('compareBars').innerHTML =
      barItem('현재 결정세액', base.decisionTotal, scaleMax, '') +
      barItem('추가 납입 후 결정세액', sim.finalNationalAfter, scaleMax, ' after');

    // 세액 바닥(더 납입해도 환급 안 됨) 경고
    var warn = $('floorWarn');
    if (sim.alloc.add > 0 && sim.wasted) {
      warn.className = 'warnbox show';
      warn.textContent = '⚠ 추가 절세가 가능한 납입 한도는 약 ' + fmt(sim.maxEffective) + '원입니다. 그 이상은 연금 세액공제가 결정세액이 0원인 바닥에 닿아 환급액이 더 늘지 않습니다.';
    } else if (sim.alloc.add === 0 && sim.maxEffective === 0 && sim.alloc.roomTotal > 0 && base.computedTax > 0) {
      warn.className = 'warnbox show';
      warn.textContent = '⚠ 현재 세액공제가 이미 산출세액 전부를 채우고 있어, 연금을 더 납입해도 환급액이 늘지 않습니다.';
    } else {
      warn.className = 'warnbox';
      warn.textContent = '';
    }

    // 한도·배분 추천
    var allocText = '연금저축 잔여 한도 ' + fmt(sim.alloc.roomSaving) + '원 · 합산 잔여 한도 ' + fmt(sim.alloc.roomTotal) + '원';
    if (sim.alloc.add > 0) {
      allocText += ' → 추천 배분: 연금저축 +' + fmt(sim.alloc.toSaving) + '원, IRP +' + fmt(sim.alloc.toIrp) + '원';
    } else if (sim.alloc.roomTotal > 0) {
      allocText += ' → ' + fmt(sim.alloc.roomTotal) + '원을 더 납입할 수 있습니다 (연금저축 우선, 이후 IRP).';
    } else {
      allocText += ' → 세액공제 한도(연 900만원)를 모두 채웠습니다.';
    }
    $('allocBox').textContent = allocText;

    renderDetail(base, sim);
  }

  function row(k, v) { return '<div class="row"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'; }
  function barItem(label, val, max, cls) {
    var pct = Math.max(2, Math.round(val / max * 100));
    return '<div class="bar-item">' + label + ' · ' + fmt(val) + '원' +
      '<div class="bar-track"><div class="bar-fill' + cls + '" style="width:' + pct + '%"></div></div></div>';
  }

  function renderDetail(base, sim) {
    var d = base;
    var rows = [];
    function tr(label, val, opt) {
      opt = opt || '';
      rows.push('<tr class="' + opt + '"><td>' + label + '</td><td>' + (val < 0 ? '−' + fmt(-val) : fmt(val)) + '원</td></tr>');
    }
    tr('① 총급여액', d.salary);
    tr('② 근로소득공제', -d.earnedIncomeDeduction);
    tr('③ 근로소득금액 (①−②)', d.earnedIncome, 'strong');
    var depCount = 1 + parseNum($('depOthers'));
    tr('인적공제 — 기본(본인 포함 ' + depCount + '인)', -d.personDeductions.basic, 'sub');
    if (d.personDeductions.senior) tr('　경로우대 추가공제', -d.personDeductions.senior, 'sub');
    if (d.personDeductions.child6) tr('　6세 이하 추가공제', -d.personDeductions.child6, 'sub');
    if (d.personDeductions.disabled) tr('　장애인 추가공제', -d.personDeductions.disabled, 'sub');
    tr('④ 4대보험료', -d.insurance);
    tr('⑤ 신용카드 등 소득공제', -d.card.total, 'sub');
    tr('　최저사용금액(총급여 25%)', d.card.minimum, 'sub');
    tr('　기본공제 ' + fmt(d.card.baseDed) + ' + 추가공제 ' + fmt(d.card.addDed) + ' (한도 ' + fmt(d.card.baseLimit) + '+' + fmt(d.card.addLimit) + ')', -d.card.total, 'sub');
    if (d.housing.total) {
      tr('⑥ 주택자금 소득공제', -d.housing.total, 'sub');
      if (d.housing.mortgageDed) tr('　주택담보대출 이자상환액 (한도 ' + fmt(d.housing.mortgageLimit) + ')', -d.housing.mortgageDed, 'sub');
      if (d.housing.rentLoanDed) tr('　전세대출 원리금 40%', -d.housing.rentLoanDed, 'sub');
    }
    tr('⑦ 소득공제 합계 (종합한도 ' + fmt(d.comprehensive.limit) + '원' + (d.comprehensive.excess ? ', 초과 ' + fmt(d.comprehensive.excess) + '원 합산' : '') + ')', -(d.personDeductions.total + d.insurance + d.comprehensive.allowed), 'strong');
    tr('⑧ 과세표준 (③−④−⑤−⑥⑦)', d.taxable, 'strong');
    tr('⑨ 산출세액 (기본세율)', d.computedTax, 'strong');
    tr('근로소득세액공제 (한도 ' + fmt(d.credits.wage.limit) + ')', -d.credits.wage.applied, 'sub');
    tr('연금계좌 세액공제 (' + fmt(d.credits.pension.eligible) + '원 × ' + Math.round(d.credits.pension.rate * 100) + '%)', -d.credits.pension.amount, 'sub');
    if (d.credits.insurance) tr('보험료 세액공제', -d.credits.insurance, 'sub');
    if (d.credits.medical.amount) tr('의료비 세액공제 (3% 문턱 ' + fmt(d.credits.medical.threshold) + '원 적용)', -d.credits.medical.amount, 'sub');
    if (d.credits.education) tr('교육비 세액공제', -d.credits.education, 'sub');
    if (d.credits.rent.amount) tr('월세액 세액공제', -d.credits.rent.amount, 'sub');
    if (d.credits.donation.amount) tr('기부금 세액공제 (정치 ' + fmt(d.credits.donation.political) + ' · 고향사랑 ' + fmt(d.credits.donation.hometown) + ' · 일반 ' + fmt(d.credits.donation.other) + ')', -d.credits.donation.amount, 'sub');
    if (d.credits.child.amount) tr('자녀세액공제 (' + d.credits.child.count + '명)', -d.credits.child.amount, 'sub');
    tr('⑩ 세액공제 합계', -d.credits.total, 'strong');
    tr('⑪ 결정세액 — 국세 (⑨−⑩)', d.finalNational, 'strong');
    tr('⑫ 지방소득세 (국세의 10%)', d.localTax);
    tr('⑬ 납부세액 합계 (⑪+⑫)', d.decisionTotal, 'strong');
    tr('⑭ 기납부 세액', d.withheld);
    tr('⑮ 환급(+) / 추가납부(−) — 국세', d.refund, 'strong');

    $('detailBody').innerHTML =
      '<table><thead><tr><th>항목</th><th>금액</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>' +
      '<p class="note">· 신용카드 추가공제는 전통시장·대중교통' + (d.card.cultureApplied ? '·문화체육' : '') + ' 공제액(' + fmt(d.card.specialDed) + '원)과 한도(' + fmt(d.card.addLimit) + '원) 중 작은 값까지 인정됩니다.</p>' +
      '<p class="note">· 연금 추가 납입 ' + fmt(sim.alloc.add) + '원 반영 시 결정세액(국세) ' + fmt(d.finalNational) + ' → ' + fmt(sim.finalNationalAfter) + '원. 지방소득세도 같은 비율로 줄어듭니다.</p>';
  }

  /* ── 저장 / 초기화 ─────────────────────────────── */
  function save() {
    var data = collectInput();
    data.__additional = currentAdditional;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      var m = $('savedMsg');
      m.style.display = 'inline';
      setTimeout(function () { m.style.display = 'none'; }, 1800);
    } catch (e) { /* 저장 불가 환경에서도 계산은 계속 동작 */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      NUMBER_FIELDS.forEach(function (id) {
        if (typeof data[id] === 'number') setNum(id, data[id]);
      });
      if (typeof data.fourAuto === 'boolean') $('fourAuto').checked = data.fourAuto;
      if (data.mortgageLimitType) $('mortgageLimitType').value = data.mortgageLimitType;
      if (typeof data.__additional === 'number') currentAdditional = data.__additional;
    } catch (e) { /* 손상된 저장값은 무시 */ }
  }
  function reset() {
    if (!confirm('입력한 값을 모두 지우고 초기화할까요?')) return;
    localStorage.removeItem(STORAGE_KEY);
    currentAdditional = 0;
    NUMBER_FIELDS.forEach(function (id) { setNum(id, 0); });
    $('salary').value = fmt(DEFAULTS.salary);
    $('fourAuto').checked = DEFAULTS.fourAuto;
    $('mortgageLimitType').value = 'fixedOrAmortize';
    $('addSlider').value = 0;
    recalc();
  }

  /* ── 이벤트 바인딩 ─────────────────────────────── */
  NUMBER_FIELDS.forEach(function (id) {
    var el = $(id);
    el.addEventListener('input', function () {
      var digits = el.value.replace(/[^0-9]/g, '');
      el.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      recalc();
    });
    el.addEventListener('focus', function () { el.select(); });
  });

  $('fourAuto').addEventListener('change', recalc);
  $('mortgageLimitType').addEventListener('change', recalc);
  $('addSlider').addEventListener('input', function () {
    currentAdditional = Number(this.value);
    recalc();
  });
  $('quickButtons').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-add]');
    if (!btn) return;
    var v = btn.getAttribute('data-add');
    var input = collectInput();
    var room = C.allocateAdditional(input.pensionP, input.pensionIrp, 9000000).roomTotal;
    if (v === 'max') currentAdditional = room;
    else if (v === 'optimal') {
      var base = C.compute(input);
      var eff = C.maxEffectiveAdditional(base, currentAdditional);
      currentAdditional = Math.min(eff, room);
    } else currentAdditional = Math.min(Number(v), room);
    Array.prototype.forEach.call($('quickButtons').children, function (b) { b.classList.remove('on'); });
    btn.classList.add('on');
    recalc();
  });
  $('saveBtn').addEventListener('click', save);
  $('resetBtn').addEventListener('click', reset);

  load();
  recalc();
})();
