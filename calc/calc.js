/* 2026 귀속 무료 절세 계산기 — 순수 계산 함수 + DOM 바인딩
   · 외부 요청·저장 없음 (입력값은 브라우저 안에서만 계산)
   · 순수 함수(computeStockTax·computePensionCredit 등)는 quickjs 테스트에서 그대로 실행한다. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.TaxCalc = api;
  if (typeof window === 'undefined' && root) root.TaxCalc = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { api.init(); });
    } else {
      api.init();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ── 2026년 귀속 기준 상수 ────────────────────────────────────────────
  var BASIC_DEDUCTION = 2500000;   // 해외주식 양도소득 기본공제 250만 원
  var STOCK_RATE = 0.22;           // 양도소득세 20% + 지방소득세 2%
  var STOCK_STATE_RATE = 0.20;     // 양도소득세 20%
  var DEFAULT_FX = 1330;           // 원/달러 참고 환율 (2026-12-29 매매기준율 1,330.10원)
  var PENSION_CAP = 6000000;       // 연금저축 세액공제 한도 600만 원
  var COMBINED_CAP = 9000000;      // 연금저축 + IRP·DC 합산 한도 900만 원
  var RATE_LOW = 0.165;            // 총급여 5,500만 원 이하 (지방소득세 포함)
  var RATE_HIGH = 0.132;           // 총급여 5,500만 원 초과 (지방소득세 포함)

  // ── 파싱 도우미 ──────────────────────────────────────────────────────
  function parseAmount(v) {
    if (typeof v === 'number') return (isFinite(v) && v > 0) ? v : 0;
    var raw = String(v == null ? '' : v).trim();
    if (raw.charAt(0) === '-') return 0;
    var s = raw.replace(/[^0-9]/g, '');
    if (!s) return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function parseRate(v) {
    if (typeof v === 'number') return (isFinite(v) && v > 0) ? v : 0;
    var s = String(v == null ? '' : v).replace(/,/g, '').replace(/[^0-9.]/g, '');
    var n = Number(s);
    return (isFinite(n) && n > 0) ? n : 0;
  }

  function toKRW(amount, mode, fx) {
    var n = parseAmount(amount);
    if (mode === 'usd') {
      var rate = parseRate(fx);
      return Math.round(n * rate);
    }
    return Math.round(n);
  }

  // ── 해외주식 양도소득세 ─────────────────────────────────────────────
  // 순양도소득 = 이익 − 손실,
  // 과세표준 = max(0, 순양도소득 − 250만 원),
  // 세액 = 과세표준 × 22% (양도소득세 20% + 지방소득세 2%)
  function computeStockTax(input) {
    var src = input || {};
    var profit = parseAmount(src.profit);
    var loss = parseAmount(src.loss);
    var extraGain = parseAmount(src.extraGain);

    var totalProfit = profit + extraGain;
    var netIncome = totalProfit - loss;
    var netPositive = Math.max(0, netIncome);
    var taxable = Math.max(0, netIncome - BASIC_DEDUCTION);
    var tax = Math.round(taxable * STOCK_RATE);
    var stateTax = Math.round(taxable * STOCK_STATE_RATE);
    var localTax = tax - stateTax;

    // 추가 매도(extraGain)를 제외한 기본 세액
    var baseNetIncome = profit - loss;
    var baseNetPositive = Math.max(0, baseNetIncome);
    var baseTaxable = Math.max(0, baseNetIncome - BASIC_DEDUCTION);
    var baseTax = Math.round(baseTaxable * STOCK_RATE);
    var baseStateTax = Math.round(baseTaxable * STOCK_STATE_RATE);
    var baseLocalTax = baseTax - baseStateTax;
    var extraTax = tax - baseTax;

    // 세금이 0원이 되려면 추가로 상계해야 하는 손실 = 현재 과세표준
    var additionalLossForZero = taxable;
    // 이익 전체 기준으로 세금이 0원이 되는 총 손실 금액
    var totalLossForZero = Math.max(0, totalProfit - BASIC_DEDUCTION);
    // 이익보다 큰 손실 (남는 손실이 생기는 경우)
    var lossExceedsProfit = loss > totalProfit;

    return {
      profit: profit,
      loss: loss,
      extraGain: extraGain,
      totalProfit: totalProfit,
      netIncome: netIncome,
      netPositive: netPositive,
      taxable: taxable,
      tax: tax,
      stateTax: stateTax,
      localTax: localTax,
      baseNetPositive: baseNetPositive,
      baseTaxable: baseTaxable,
      baseTax: baseTax,
      baseStateTax: baseStateTax,
      baseLocalTax: baseLocalTax,
      extraTax: extraTax,
      additionalLossForZero: additionalLossForZero,
      totalLossForZero: totalLossForZero,
      lossExceedsProfit: lossExceedsProfit
    };
  }

  // ── 연금저축·IRP 세액공제 ───────────────────────────────────────────
  // 공제대상 합산액 = min(연금저축 min(x, 600만) + IRP, 900만)
  // 예상 환급액 = 공제대상 합산액 × (16.5% | 13.2%)
  function computePensionCredit(input) {
    var src = input || {};
    var bracket = src.bracket === 'over' ? 'over' : 'low';
    var rate = bracket === 'over' ? RATE_HIGH : RATE_LOW;
    var pension = parseAmount(src.pension);
    var irp = parseAmount(src.irp);

    var pensionEligible = Math.min(pension, PENSION_CAP);
    var combinedEligible = Math.min(pensionEligible + irp, COMBINED_CAP);
    var irpEligible = combinedEligible - pensionEligible;

    var credit = Math.round(combinedEligible * rate);
    var remaining = COMBINED_CAP - combinedEligible;
    var additionalCredit = Math.round(remaining * rate);

    // 남은 한도를 어디에 넣어야 하는지: 연금저축 여유 → IRP·DC 순
    var pensionRoom = Math.max(0, PENSION_CAP - pensionEligible);
    var pensionAdd = Math.min(remaining, pensionRoom);
    var irpAdd = remaining - pensionAdd;

    var overPension = Math.max(0, pension - PENSION_CAP);
    var overIrp = Math.max(0, irp - irpEligible);
    var totalPaid = pension + irp;

    return {
      bracket: bracket,
      rate: rate,
      pension: pension,
      irp: irp,
      pensionEligible: pensionEligible,
      irpEligible: irpEligible,
      combinedEligible: combinedEligible,
      credit: credit,
      remaining: remaining,
      additionalCredit: additionalCredit,
      pensionRoom: pensionRoom,
      pensionAdd: pensionAdd,
      irpAdd: irpAdd,
      overPension: overPension,
      overIrp: overIrp,
      totalPaid: totalPaid,
      excessNotEligible: Math.max(0, totalPaid - combinedEligible),
      maxCredit: Math.round(COMBINED_CAP * rate)
    };
  }

  // ── DOM 바인딩 ──────────────────────────────────────────────────────
  function init() {
    function $(id) { return document.getElementById(id); }
    if (!$('stockProfit') || !$('pensionInput')) return;

    function fmt(n) {
      return Math.round(Number(n) || 0).toLocaleString('ko-KR');
    }
    function won(n) { return fmt(n) + '원'; }
    function fmtRate(rate) {
      return (Math.round(rate * 1000) / 10) + '%';
    }
    function fmtFx(v) {
      return (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('ko-KR');
    }
    function setText(id, text) {
      var el = $(id);
      if (el) el.textContent = text;
    }
    function setHTML(id, html) {
      var el = $(id);
      if (el) el.innerHTML = html;
    }
    function each(selector, fn) {
      Array.prototype.forEach.call(document.querySelectorAll(selector), fn);
    }

    // 숫자 입력: 천 단위 콤마 자동 정리
    function attachMoneyFormat(input) {
      if (!input) return;
      input.addEventListener('input', function () {
        var digits = input.value.replace(/[^0-9]/g, '');
        if (digits.length > 15) digits = digits.slice(0, 15);
        input.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      });
    }

    attachMoneyFormat($('stockProfit'));
    attachMoneyFormat($('stockLoss'));
    attachMoneyFormat($('pensionInput'));
    attachMoneyFormat($('irpInput'));

    // 환율: 숫자와 소수점 하나만 허용
    var fxInput = $('stockFx');
    if (fxInput) {
      fxInput.addEventListener('input', function () {
        var cleaned = fxInput.value.replace(/[^0-9.]/g, '');
        var parts = cleaned.split('.');
        if (parts.length > 2) cleaned = parts[0] + '.' + parts.slice(1).join('');
        fxInput.value = cleaned.slice(0, 8);
        renderStock();
      });
    }

    // ── 해외주식 상태·렌더 ──
    function stockInputs() {
      var modeEl = document.querySelector('input[name="stockMode"]:checked');
      var mode = modeEl ? modeEl.value : 'krw';
      var fx = parseRate(fxInput ? fxInput.value : DEFAULT_FX);
      var profitRaw = parseAmount($('stockProfit').value);
      var lossRaw = parseAmount($('stockLoss').value);
      var extraEl = $('stockExtra');
      var extraGain = extraEl ? (Number(extraEl.value) || 0) : 0;
      return {
        mode: mode,
        fx: fx,
        profitRaw: profitRaw,
        lossRaw: lossRaw,
        profitKRW: toKRW(profitRaw, mode, fx),
        lossKRW: toKRW(lossRaw, mode, fx),
        extraGain: extraGain
      };
    }

    function updateExtraQuick() {
      var extraEl = $('stockExtra');
      if (!extraEl) return;
      var cur = Number(extraEl.value) || 0;
      each('#stockExtraQuick button', function (b) {
        b.classList.toggle('on', Number(b.getAttribute('data-extra')) === cur);
      });
    }

    function renderStock() {
      var s = stockInputs();
      var stock = {
        profit: s.profitKRW,
        loss: s.lossKRW,
        extraGain: s.extraGain
      };
      var r = computeStockTax(stock);
      var isUsd = s.mode === 'usd';

      setText('profitUnit', isUsd ? '달러($)' : '원');
      setText('lossUnit', isUsd ? '달러($)' : '원');
      var fxField = $('fxField');
      if (fxField) fxField.hidden = !isUsd;

      if ($('stockExtraVal')) $('stockExtraVal').textContent = won(s.extraGain);

      // 기본 손익(추가 매도 제외) 행 — 추가 매도는 아래 extra-box에서 증분으로 보여 준다.
      setText('rProfit', won(r.profit));
      setText('rLoss', won(r.loss));
      setText('rNet', won(r.baseNetPositive));
      setText('rDeduct', won(BASIC_DEDUCTION));
      setText('rTaxable', won(r.baseTaxable));
      setText('rState', won(r.baseStateTax));
      setText('rLocal', won(r.baseLocalTax));
      setText('rTotal', won(r.baseTax));

      if (s.extraGain > 0) {
        setText('stockBigLabel', '추가 매도 반영 예상 세액');
        setText('stockBigSub', '기본 세액 ' + won(r.baseTax) + ' + 추가 매도분 ' + won(r.extraTax));
      } else {
        setText('stockBigLabel', '예상 양도소득세');
        setText('stockBigSub', '과세표준 ' + won(r.taxable) + ' × 22%');
      }
      setHTML('stockTaxBig', fmt(r.tax) + '<small>원</small>');

      var extraBox = $('stockExtraBox');
      if (extraBox) {
        extraBox.hidden = !(s.extraGain > 0);
        setText('rExtraGain', won(s.extraGain));
        setText('rExtraTax', won(r.extraTax));
        setText('rExtraTaxable', won(r.taxable));
        setText('rTotalWithExtra', won(r.tax));
      }

      var fxNote = $('stockFxNote');
      if (fxNote) {
        if (isUsd) {
          fxNote.hidden = false;
          if (s.fx <= 0) {
            fxNote.innerHTML = '⚠️ 환율을 입력하면 원화로 환산해 계산합니다.';
          } else {
            fxNote.innerHTML = '💱 달러 입력을 환율 <b>' + fmtFx(s.fx) + '원/달러</b>로 원화 환산했습니다. (이익 $' +
              fmt(s.profitRaw) + ' → ' + won(r.profit) + ' · 손실 $' + fmt(s.lossRaw) + ' → ' + won(r.loss) + ')';
          }
        } else {
          fxNote.hidden = true;
          fxNote.textContent = '';
        }
      }

      var tip = $('stockZeroTip');
      if (tip) {
        if (r.totalProfit <= 0 && r.loss <= 0) {
          tip.innerHTML = '<b>💡 실전 팁</b><br />이익·손실을 입력하면 <b>세금을 0원으로 만드는 손실 상계 금액</b>을 바로 알려 드립니다.';
        } else if (r.taxable === 0) {
          if (r.lossExceedsProfit) {
            tip.innerHTML = '<b>✅ 세금 0원</b><br />손실이 이익보다 커서 과세표준이 0원입니다. 남는 손실은 올해 세금에서 더 돌려받을 수 없습니다.';
          } else {
            tip.innerHTML = '<b>✅ 세금 0원</b><br />순양도소득 ' + won(r.netPositive) +
              '이 기본공제 250만 원 이하라 낼 세금이 없습니다.';
          }
        } else {
          tip.innerHTML = '<b>💡 세금 0원이 되려면</b><br />지금보다 <b>손실 ' + won(r.additionalLossForZero) +
            '을 더 상계</b>하면 세금이 0원이 됩니다. (총 손실 ' + won(r.totalLossForZero) +
            ' 필요 · 지금 세금 ' + won(r.tax) + ' 절감)';
        }
      }
    }

    // ── 연금저축·IRP 상태·렌더 ──
    function pensionInputs() {
      var b = document.querySelector('input[name="salaryBracket"]:checked');
      return {
        bracket: b ? b.value : 'low',
        pension: parseAmount($('pensionInput').value),
        irp: parseAmount($('irpInput').value)
      };
    }

    function renderPension() {
      var r = computePensionCredit(pensionInputs());

      setText('pRate', r.bracket === 'over' ? '13.2% (5,500만 초과)' : '16.5% (5,500만 이하)');
      setText('pPensionPaid', won(r.pension));
      setText('pPensionEligible', won(r.pensionEligible));
      setText('pIrpPaid', won(r.irp));
      setText('pIrpEligible', won(r.irpEligible));
      setText('pCombined', won(r.combinedEligible));
      setText('pCredit', won(r.credit));
      setHTML('creditBig', fmt(r.credit) + '<small>원</small>');
      setText('creditSub', '공제대상 ' + won(r.combinedEligible) + ' × ' + fmtRate(r.rate));

      var remainText = $('pensionRemainText');
      if (remainText) {
        if (r.remaining <= 0) {
          remainText.innerHTML = '남은 한도 <b>0원</b> — 2026년 세액공제 한도(합산 최대 900만 원)를 모두 채웠습니다.';
        } else {
          var how;
          if (r.pensionAdd > 0 && r.irpAdd > 0) {
            how = '연금저축에 <b>' + won(r.pensionAdd) + '</b>, IRP·DC에 <b>' + won(r.irpAdd) + '</b>을 더 넣으면';
          } else if (r.pensionAdd > 0) {
            how = '연금저축에 <b>' + won(r.pensionAdd) + '</b>을 더 넣으면';
          } else {
            how = 'IRP·DC에 <b>' + won(r.irpAdd) + '</b>을 더 넣으면';
          }
          remainText.innerHTML = '남은 세액공제 한도 <b>' + won(r.remaining) + '</b>.<br />' + how +
            ' 최대 <b>' + won(r.additionalCredit) + '</b>을 더 돌려받을 수 있습니다.';
        }
      }

      var warn = $('pensionWarnBox');
      if (warn) {
        var warns = [];
        if (r.overPension > 0) {
          warns.push('연금저축 납입액 중 <b>' + won(r.overPension) +
            '</b>은 연금저축 한도(600만 원)를 넘어 세액공제 대상이 아닙니다. 넘지 않게 나눠 IRP·DC로 넣어야 공제 한도가 살아납니다.');
        }
        if (r.overIrp > 0) {
          warns.push('IRP·DC 납입액 중 <b>' + won(r.overIrp) +
            '</b>은 합산 한도(900만 원)를 넘어 세액공제 대상이 아닙니다.');
        }
        if (warns.length) {
          warn.hidden = false;
          warn.innerHTML = warns.map(function (w) { return '⚠️ ' + w; }).join('<br />');
        } else {
          warn.hidden = true;
          warn.innerHTML = '';
        }
      }
    }

    // ── 결과 복사 ──
    function stockCopyText() {
      var s = stockInputs();
      var r = computeStockTax({ profit: s.profitKRW, loss: s.lossKRW, extraGain: s.extraGain });
      var lines = [
        '[2026 귀속 해외주식 양도소득세 계산]',
        '• 실현 이익 ' + won(r.profit) + ' − 실현 손실 ' + won(r.loss) + ' = 순양도소득 ' + won(r.netPositive),
        '• 기본공제 ' + won(BASIC_DEDUCTION) + ' 차감 → 과세표준 ' + won(r.taxable),
        '• 세액 ' + won(r.baseTax) + ' (양도소득세 ' + won(r.baseStateTax) + ' + 지방소득세 ' + won(r.baseLocalTax) + ')'
      ];
      if (r.extraGain > 0) {
        lines.push('• 추가 매도 차익 ' + won(r.extraGain) + ' 반영 → 반영 후 총 세액 ' + won(r.tax) + ' (증가 ' + won(r.extraTax) + ')');
      }
      if (s.mode === 'usd') lines.push('• 환율 ' + fmtFx(s.fx) + '원/달러 적용');
      if (r.taxable > 0) lines.push('• 세금 0원이 되려면 손실 ' + won(r.additionalLossForZero) + ' 추가 상계 필요');
      else lines.push('• 현재 세금 0원');
      lines.push('※ 결제일(T+2 영업일) 기준 · 2026년 귀속은 2026-12-29 미국 정규장 매매분까지');
      lines.push('※ 간편 추정치입니다. 실제 신고는 홈택스·세무 전문가 확인.');
      lines.push('https://zuvor.pages.dev/calc/');
      return lines.join('\n');
    }

    function pensionCopyText() {
      var r = computePensionCredit(pensionInputs());
      var bracketLabel = r.bracket === 'over' ? '총급여 5,500만 원 초과' : '총급여 5,500만 원 이하';
      var lines = [
        '[2026 귀속 연금저축·IRP 세액공제 계산]',
        '• ' + bracketLabel + ' · 적용 세율 ' + fmtRate(r.rate),
        '• 연금저축 납입 ' + won(r.pension) + ' → 인정 ' + won(r.pensionEligible),
        '• IRP·DC 납입 ' + won(r.irp) + ' → 인정 ' + won(r.irpEligible),
        '• 공제대상 합산 ' + won(r.combinedEligible),
        '• 예상 세액공제 환급액: ' + won(r.credit),
        '• 남은 한도: ' + won(r.remaining) +
          (r.remaining > 0 ? ' (더 넣으면 최대 ' + won(r.additionalCredit) + ' 추가 환급)' : '')
      ];
      lines.push('※ 간편 추정치입니다. 실제 환급액은 결정세액 한도·홈택스 기준으로 확인.');
      lines.push('https://zuvor.pages.dev/calc/');
      return lines.join('\n');
    }

    function fallbackCopy(text) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '0';
      ta.style.width = '1px';
      ta.style.height = '1px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }

    function copyWithFeedback(text, msgEl) {
      function done(ok) {
        if (!msgEl) return;
        msgEl.textContent = ok ? '복사됨 ✓' : '복사 실패 — 길게 눌러 직접 복사해 주세요';
        clearTimeout(msgEl._timer);
        msgEl._timer = setTimeout(function () { msgEl.textContent = ''; }, 2600);
      }
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
          function () { done(true); },
          function () { done(fallbackCopy(text)); }
        );
      } else {
        done(fallbackCopy(text));
      }
    }

    // ── 탭 ──
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
    function activateTab(tab, updateHash) {
      tabs.forEach(function (t) {
        var selected = t === tab;
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.tabIndex = selected ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel) panel.hidden = !selected;
      });
      if (updateHash) {
        var key = tab.id === 'tab-pension' ? '#pension' : '#stock';
        try { history.replaceState(null, '', key); } catch (e) { /* noop */ }
      }
    }
    tabs.forEach(function (tab, idx) {
      tab.addEventListener('click', function () { activateTab(tab, true); });
      tab.addEventListener('keydown', function (ev) {
        var key = ev.key;
        if (key === 'ArrowRight' || key === 'ArrowLeft') {
          ev.preventDefault();
          var next = tabs[(idx + (key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          activateTab(next, true);
          next.focus();
        } else if (key === 'Home' || key === 'End') {
          ev.preventDefault();
          var target = key === 'Home' ? tabs[0] : tabs[tabs.length - 1];
          activateTab(target, true);
          target.focus();
        }
      });
    });
    var initialTab = (location.hash === '#pension') ? $('tab-pension') : $('tab-stock');
    activateTab(initialTab || tabs[0], false);

    // ── 이벤트 연결 ──
    $('stockProfit').addEventListener('input', renderStock);
    $('stockLoss').addEventListener('input', renderStock);
    each('input[name="stockMode"]', function (el) {
      el.addEventListener('change', renderStock);
    });

    var extraEl = $('stockExtra');
    if (extraEl) {
      extraEl.addEventListener('input', function () {
        renderStock();
        updateExtraQuick();
      });
    }
    var extraQuick = $('stockExtraQuick');
    if (extraQuick) {
      extraQuick.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-extra]') : null;
        if (!btn) return;
        extraEl.value = btn.getAttribute('data-extra');
        renderStock();
        updateExtraQuick();
      });
    }

    $('pensionInput').addEventListener('input', renderPension);
    $('irpInput').addEventListener('input', renderPension);
    each('input[name="salaryBracket"]', function (el) {
      el.addEventListener('change', renderPension);
    });

    var pensionQuick = $('pensionQuick');
    if (pensionQuick) {
      pensionQuick.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
        if (!btn) return;
        var pv = btn.getAttribute('data-pension');
        var iv = btn.getAttribute('data-irp');
        if (pv !== null) $('pensionInput').value = Number(pv).toLocaleString('ko-KR');
        if (iv !== null) $('irpInput').value = Number(iv).toLocaleString('ko-KR');
        renderPension();
      });
    }

    if ($('stockCopyBtn')) {
      $('stockCopyBtn').addEventListener('click', function () {
        copyWithFeedback(stockCopyText(), $('stockCopyMsg'));
      });
    }
    if ($('pensionCopyBtn')) {
      $('pensionCopyBtn').addEventListener('click', function () {
        copyWithFeedback(pensionCopyText(), $('pensionCopyMsg'));
      });
    }

    renderStock();
    renderPension();
    updateExtraQuick();
  }

  return {
    BASIC_DEDUCTION: BASIC_DEDUCTION,
    STOCK_RATE: STOCK_RATE,
    STOCK_STATE_RATE: STOCK_STATE_RATE,
    DEFAULT_FX: DEFAULT_FX,
    PENSION_CAP: PENSION_CAP,
    COMBINED_CAP: COMBINED_CAP,
    RATE_LOW: RATE_LOW,
    RATE_HIGH: RATE_HIGH,
    parseAmount: parseAmount,
    parseRate: parseRate,
    toKRW: toKRW,
    computeStockTax: computeStockTax,
    computePensionCredit: computePensionCredit,
    init: init
  };
});
