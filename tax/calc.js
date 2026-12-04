/*
 * 2026년 귀속 연말정산 계산 엔진 (클라이언트 사이드 전용)
 * 근거: 소득세법(법률 제21221호, 2025.12.23. 일부개정)·조세특례제한법(법률 제21467호),
 *       국세청 2026년 귀속 연말정산 신고안내 기준. 간이 계산기이며 실제 정산 결과와 다를 수 있습니다.
 *
 * 이 파일에는 어떠한 개인 정보·실제 수치도 포함되어 있지 않습니다.
 * 모든 계산은 브라우저(또는 테스트 런타임)에서만 수행되고, 어디로도 전송되지 않습니다.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.YearendCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ── 상수 (2026년 귀속) ─────────────────────────────── */

  // 소득세법 제55조 기본세율 (2023년 귀속 이후 구간 그대로 적용)
  var TAX_BRACKETS = [
    { upTo: 14000000, rate: 0.06, base: 0 },
    { upTo: 50000000, rate: 0.15, base: 840000 },
    { upTo: 88000000, rate: 0.24, base: 6240000 },
    { upTo: 150000000, rate: 0.35, base: 15360000 },
    { upTo: 300000000, rate: 0.38, base: 37060000 },
    { upTo: 500000000, rate: 0.40, base: 94060000 },
    { upTo: 1000000000, rate: 0.42, base: 174060000 },
    { upTo: Infinity, rate: 0.45, base: 384060000 }
  ];

  var PENSION_SAVING_CAP = 6000000;   // 연금저축 세액공제 한도
  var PENSION_TOTAL_CAP = 9000000;    // 연금저축 + 퇴직연금(IRP) 합산 한도
  var PENSION_RATE_HIGH = 0.15;       // 총급여 5,500만원 이하
  var PENSION_RATE_LOW = 0.12;        // 총급여 5,500만원 초과
  var SALARY_PENSION_55 = 55000000;

  var CARD_CULTURE_SALARY_CAP = 70000000; // 문화체육 30% 공제 상한 기준 총급여
  var CARD_EXTRA_LIMIT = 3000000;     // 전통시장·대중교통(·문화체육) 추가공제 한도 (7천 이하)
  var CARD_EXTRA_LIMIT_70 = 2000000;  // 〃 (7천 초과)
  var CARD_COMPREHENSIVE_LIMIT = 25000000; // 소득공제 종합한도 (조특법 제132조의2)

  var MED_THRESHOLD_RATE = 0.03;      // 의료비 세액공제 총급여 3% 문턱
  var MED_GENERAL_CAP = 7000000;      // 일반 의료비 세액공제 대상금액 한도
  var INSURANCE_CAP = 1000000;        // 보장성보험료 세액공제 대상금액 한도
  var RENT_TAX_CAP = 10000000;        // 월세 세액공제 대상금액 한도
  var RENT_SALARY_CAP = 80000000;     // 월세 세액공제 적용 총급여 상한
  var RENT_LOAN_RATE_CAP = 4000000;   // 전세대출 원리금(40%) 공제 한도
  var WAGE_CREDIT_COMPREHENSIVE = CARD_COMPREHENSIVE_LIMIT; // 별칭

  // 장기주택저당차입금 이자상환액 소득공제 한도 (소득세법 제52조 ⑤⑥)
  var MORTGAGE_LIMITS = {
    fixedAndAmortize: 20000000, // 15년 이상 + 고정금리 + 비거치식
    fixedOrAmortize: 18000000,  // 15년 이상 + (고정금리 or 비거치식)
    none15: 800000,             // 15년 이상 (기타)
    ten: 600000                 // 10년 이상 15년 미만 (고정금리 or 비거치식)
  };

  // 국민연금 4.75% + 건강보험(본인) 3.545% + 장기요양(건보의 12.95%) 추정용 보험료율
  var INSURANCE_ESTIMATE_RATE = 0.0475 + 0.0709 * 0.5 + 0.0709 * 0.5 * 0.1295;

  /* ── 유틸 ──────────────────────────────────────────── */

  function n(v) {
    var x = Number(v);
    return isFinite(x) && x > 0 ? Math.floor(x) : 0;
  }
  function min(a, b) { return a < b ? a : b; }
  function max(a, b) { return a > b ? a : b; }

  /* ── 1. 근로소득공제 (소득세법 제47조, 시행령 제93조) ── */
  function earnedIncomeDeduction(salary) {
    var s = salary;
    if (s <= 5000000) return Math.floor(s * 0.8);
    if (s <= 15000000) return 4000000 + Math.floor((s - 5000000) * 0.5);
    if (s <= 45000000) return 9000000 + Math.floor((s - 15000000) * 0.15);
    if (s <= 100000000) return 13600000 + Math.floor((s - 45000000) * 0.05);
    if (s <= 120000000) return 16500000 + Math.floor((s - 100000000) * 0.02);
    return min(20000000, 17000000 + Math.floor((s - 120000000) * 0.01));
  }

  /* ── 2. 기본세율 산출세액 ──────────────────────────── */
  function baseTax(taxable) {
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (taxable <= TAX_BRACKETS[i].upTo || i === TAX_BRACKETS.length - 1) {
        return Math.max(0, Math.floor(TAX_BRACKETS[i].base + (taxable - (i === 0 ? 0 : TAX_BRACKETS[i - 1].upTo)) * TAX_BRACKETS[i].rate));
      }
    }
    return 0;
  }

  /* ── 3. 근로소득세액공제 (소득세법 제59조) ──────────── */
  function wageCreditLimit(salary) {
    if (salary <= 33000000) return 740000;
    if (salary <= 70000000) return max(660000, Math.floor(740000 - (salary - 33000000) * 0.008));
    if (salary <= 120000000) return max(500000, Math.floor(660000 - (salary - 70000000) * 0.5));
    return max(200000, Math.floor(500000 - (salary - 120000000) * 0.5));
  }
  function wageEarnedTaxCredit(computedTax, salary) {
    if (computedTax <= 0) return 0;
    var base = computedTax <= 1300000
      ? Math.floor(computedTax * 0.55)
      : 715000 + Math.floor((computedTax - 1300000) * 0.3);
    return min(base, wageCreditLimit(salary));
  }

  /* ── 4. 신용카드 등 소득공제 (조특법 제126조의2) ────── */
  function cardDeduction(salary, input) {
    var is70Under = salary <= CARD_CULTURE_SALARY_CAP;
    var children = n(input.children8);
    var credit = n(input.cardCredit);
    var debit = n(input.cardDebit);
    var transit = n(input.cardTransit);
    var market = n(input.cardMarket);
    var culture = is70Under ? n(input.cardCulture) : 0; // 7천 초과 시 문화체육 30% 미적용

    var baseLimit = is70Under
      ? (children === 0 ? 3000000 : children === 1 ? 3500000 : 4000000)
      : (children === 0 ? 2500000 : children === 1 ? 2750000 : 3000000);
    var addLimit = is70Under ? CARD_EXTRA_LIMIT : CARD_EXTRA_LIMIT_70;

    var d15 = Math.floor(credit * 0.15);
    var d30 = Math.floor((debit + culture) * 0.30);
    var d40 = Math.floor((transit + market) * 0.40);

    // 최저사용금액(총급여 25%)은 공제율이 낮은 신용카드 → 체크·문화 → 전통·교통 순으로 채운 것으로 봄
    var minimum = Math.floor(salary * 0.25);
    var ex15 = min(credit, minimum);
    var ex30 = min(debit + culture, max(0, minimum - ex15));
    var ex40 = max(0, minimum - ex15 - ex30);
    var exclusionCost = ex15 * 0.15 + ex30 * 0.30 + ex40 * 0.40;

    var gross = d15 + d30 + d40 - Math.floor(exclusionCost);
    if (gross < 0) gross = 0;
    var baseDed = min(gross, baseLimit);
    var overLimit = max(0, gross - baseLimit);
    var specialDed = d40 + (is70Under ? Math.floor(culture * 0.3) : 0);
    var addDed = min(overLimit, specialDed, addLimit);

    return {
      is70Under: is70Under,
      minimum: minimum,
      d15: d15, d30: d30, d40: d40,
      gross: gross,
      baseLimit: baseLimit,
      baseDed: baseDed,
      overLimit: overLimit,
      specialDed: specialDed,
      addLimit: addLimit,
      addDed: addDed,
      total: baseDed + addDed,
      cultureApplied: is70Under
    };
  }

  /* ── 5. 연금계좌 세액공제 대상금액 (소득세법 제59조의3) ─ */
  function pensionEligible(pensionSaving, irp) {
    var p = min(n(pensionSaving), PENSION_SAVING_CAP);
    return min(p + n(irp), PENSION_TOTAL_CAP);
  }
  function pensionRate(salary) {
    return salary <= SALARY_PENSION_55 ? PENSION_RATE_HIGH : PENSION_RATE_LOW;
  }

  /* ── 본 계산 ───────────────────────────────────────── */
  function compute(input) {
    var salary = n(input.salary);
    var withheld = n(input.withheld);
    // 근로소득금액
    var eid = earnedIncomeDeduction(salary);
    var earnedIncome = max(0, salary - eid);

    // 인적공제
    var basic = (1 + n(input.depOthers)) * 1500000;
    var senior = n(input.depSenior) * 1000000;
    var child6 = n(input.depChild6) * 100000;
    var disabled = n(input.depDisabled) * 2000000;

    // 4대보험료 (미입력 시 추정)
    var insuranceAuto = false;
    var insurance;
    if (input.fourInsuranceAuto) {
      insurance = Math.floor(salary * INSURANCE_ESTIMATE_RATE);
      insuranceAuto = true;
    } else {
      insurance = n(input.fourInsurances);
    }

    // 신용카드 등 소득공제
    var card = cardDeduction(salary, input);

    // 주택자금 소득공제
    var mortgageLimit = MORTGAGE_LIMITS[input.mortgageLimitType] || MORTGAGE_LIMITS.fixedOrAmortize;
    var mortgageDed = min(n(input.mortgageInterest), mortgageLimit);
    var rentLoanDed = min(Math.floor(n(input.rentLoanPrincipal) * 0.4), RENT_LOAN_RATE_CAP);
    var housingTotal = mortgageDed + rentLoanDed;

    // 소득공제 종합한도(2,500만) 적용 대상 = 신용카드 + 주택자금
    var cappedGroup = card.total + housingTotal;
    var comprehensiveExcess = max(0, cappedGroup - CARD_COMPREHENSIVE_LIMIT);
    var cappedAllowed = min(cappedGroup, CARD_COMPREHENSIVE_LIMIT);

    // 과세표준
    var taxable = max(0, earnedIncome - basic - senior - child6 - disabled - insurance - cappedAllowed + comprehensiveExcess);

    // 산출세액
    var computedTax = baseTax(taxable);

    // 세액공제
    var wageTC = wageEarnedTaxCredit(computedTax, salary);

    var pRate = pensionRate(salary);
    var pElig = pensionEligible(input.pensionP, input.pensionIrp);
    var pensionTC = Math.floor(pElig * pRate);

    var insuranceTC = Math.floor(min(n(input.lifeInsurance), INSURANCE_CAP) * 0.12)
      + Math.floor(min(n(input.disabledInsurance), INSURANCE_CAP) * 0.15);

    var medThreshold = Math.floor(salary * MED_THRESHOLD_RATE);
    var medGeneralEligible = max(0, min(n(input.medGeneral), MED_GENERAL_CAP) - medThreshold);
    var medUnlimitedEligible = n(input.medUnlimited) + n(input.medInfertility);
    var medicalTC = Math.floor((medGeneralEligible + medUnlimitedEligible) * 0.15);

    var educationTC = Math.floor(n(input.eduTotal) * 0.15);

    var rentEligible = min(n(input.monthlyRent), RENT_TAX_CAP);
    var rentTC = (salary <= RENT_SALARY_CAP && rentEligible > 0)
      ? Math.floor(rentEligible * (salary <= SALARY_PENSION_55 ? 0.17 : 0.15))
      : 0;

    var pol = n(input.donationPolitical);
    var hom = n(input.donationHometown);
    var oth = n(input.donationOther);
    var polTC = Math.floor(min(pol, 100000) * 100 / 110) + Math.floor(max(0, pol - 100000) * 0.15);
    var homTC = Math.floor(min(hom, 100000) * 100 / 110)
      + (hom <= 100000 ? 0
        : hom <= 200000 ? Math.floor((hom - 100000) * 0.4)
          : 40000 + Math.floor((hom - 200000) * 0.15));
    var othTC = Math.floor(oth * 0.15);
    var donationTC = polTC + homTC + othTC;

    // 자녀세액공제 (2025년 귀속부터 적용, 8세 이상 자녀)
    var c8 = n(input.children8);
    var childTC = c8 === 0 ? 0 : c8 === 1 ? 250000 : c8 === 2 ? 550000 : 550000 + (c8 - 2) * 400000;

    var creditTotal = wageTC + pensionTC + insuranceTC + medicalTC + educationTC + rentTC + donationTC + childTC;

    var finalNational = max(0, computedTax - creditTotal);
    var localTax = Math.floor(finalNational * 0.1);
    var decisionTotal = finalNational + localTax;
    var refund = withheld - finalNational; // 양수=환급, 음수=추가납부(국세). 지방소득세는 별도 납부.

    return {
      salary: salary,
      withheld: withheld,
      earnedIncomeDeduction: eid,
      earnedIncome: earnedIncome,
      personDeductions: {
        basic: basic, senior: senior, child6: child6, disabled: disabled,
        total: basic + senior + child6 + disabled
      },
      insurance: insurance,
      card: card,
      housing: { mortgageDed: mortgageDed, mortgageLimit: mortgageLimit, rentLoanDed: rentLoanDed, total: housingTotal },
      comprehensive: { groupTotal: cappedGroup, limit: CARD_COMPREHENSIVE_LIMIT, excess: comprehensiveExcess, allowed: cappedAllowed },
      taxable: taxable,
      computedTax: computedTax,
      credits: {
        wage: { limit: wageCreditLimit(salary), applied: wageTC },
        pension: { eligible: pElig, rate: pRate, amount: pensionTC },
        insurance: insuranceTC,
        medical: { threshold: medThreshold, eligible: medGeneralEligible + medUnlimitedEligible, amount: medicalTC },
        education: educationTC,
        rent: { eligible: rentEligible, amount: rentTC },
        donation: { political: polTC, hometown: homTC, other: othTC, amount: donationTC },
        child: { count: c8, amount: childTC },
        total: creditTotal
      },
      finalNational: finalNational,
      localTax: localTax,
      decisionTotal: decisionTotal,
      refund: refund
    };
  }

  /* ── 연금 추가 납입 시뮬레이터 ──────────────────────── */
  // 추가 납입액에 대해 "연금저축 잔여한도 우선, 이후 IRP" 배분을 계산
  function allocateAdditional(currentP, currentIrp, additional) {
    var pUsed = min(n(currentP), PENSION_SAVING_CAP);
    var roomSaving = PENSION_SAVING_CAP - pUsed;              // 연금저축 잔여 한도
    var curElig = pensionEligible(currentP, currentIrp);
    var roomTotal = PENSION_TOTAL_CAP - curElig;              // 합산 한도 잔여
    var add = min(max(0, Math.floor(additional)), roomTotal);
    var toSaving = min(add, roomSaving);
    var toIrp = add - toSaving;
    // 주의: 연금저축 납입액이 이미 600만 초과라 남는 한도가 0이면 전액 IRP로 배분
    return { add: add, toSaving: toSaving, toIrp: toIrp, roomSaving: roomSaving, roomTotal: roomTotal };
  }

  // 연금 추가 납입으로 실제 절세되는 상한(결정세액이 0이 되는 지점) 계산
  function maxEffectiveAdditional(base, additional) {
    var rate = pensionRate(base.salary);
    if (rate === 0) return 0;
    // 기준(추가 0원) 세액공제 중 연금 제외 합계
    var others = base.credits.total - base.credits.pension.amount;
    var room = base.computedTax - others;
    if (room <= 0) return 0;
    return Math.floor(room / rate);
  }

  function simulateAdditional(input, base, additional) {
    var alloc = allocateAdditional(input.pensionP, input.pensionIrp, additional);
    var simInput = {};
    for (var k in input) simInput[k] = input[k];
    simInput.pensionP = n(input.pensionP) + alloc.toSaving;
    simInput.pensionIrp = n(input.pensionIrp) + alloc.toIrp;
    var sim = compute(simInput);
    var extraCredit = sim.credits.pension.amount - base.credits.pension.amount;
    var extraNationalSave = base.finalNational - sim.finalNational;
    var extraTotalSave = extraNationalSave + Math.floor(extraNationalSave * 0.1);
    var maxEff = maxEffectiveAdditional(base, additional);
    return {
      alloc: alloc,
      sim: sim,
      pensionEligible: sim.credits.pension.eligible,
      pensionCredit: sim.credits.pension.amount,
      extraCredit: extraCredit,
      extraNationalSave: extraNationalSave,
      extraTotalSave: extraTotalSave,
      refundAfter: sim.refund,
      finalNationalAfter: sim.finalNational,
      wasted: alloc.add > 0 && alloc.add > maxEff, // 추가 절세 상한을 넘은 납입분이 있는지
      maxEffective: maxEff
    };
  }

  return {
    TAX_BRACKETS: TAX_BRACKETS,
    MORTGAGE_LIMITS: MORTGAGE_LIMITS,
    INSURANCE_ESTIMATE_RATE: INSURANCE_ESTIMATE_RATE,
    PENSION_SAVING_CAP: PENSION_SAVING_CAP,
    PENSION_TOTAL_CAP: PENSION_TOTAL_CAP,
    earnedIncomeDeduction: earnedIncomeDeduction,
    baseTax: baseTax,
    wageCreditLimit: wageCreditLimit,
    wageEarnedTaxCredit: wageEarnedTaxCredit,
    cardDeduction: cardDeduction,
    pensionEligible: pensionEligible,
    pensionRate: pensionRate,
    compute: compute,
    allocateAdditional: allocateAdditional,
    maxEffectiveAdditional: maxEffectiveAdditional,
    simulateAdditional: simulateAdditional
  };
});
