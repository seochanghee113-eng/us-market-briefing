/* ============================================================================
   subscribe-form.js — 무료 구독 폼 공통 처리
   대상: <form data-subscribe-form> (index.html #subscribe, subscribe.html)
   접수: Google Forms(formResponse) 우선 — 응답은 구글 시트에 자동 저장되고
         새 응답은 seochanghee113@gmail.com 으로 메일 알림이 간다.
         구글 설문이 막히면 ① 구글 설문 직접 작성 링크 ② 메일(mailto) 순서로 안내.
   폼 ID·entry 값은 subscribe.html 머리말의 A11Y 주석과 함께 관리한다.
   ============================================================================ */
(function () {
  'use strict';

  var RECIPIENT = 'zuvor79@naver.com';

  /* ── Google Forms 접수처 ────────────────────────────────────────────────
     설문: https://docs.google.com/forms/d/e/1FAIpQLSf4eUSp3X4CtIZGpjYFgKoSa3qmJscUAJmyWJLUTizRic5Kkg/viewform
     응답 시트: https://docs.google.com/spreadsheets/d/1IjKnXtVmoV8s5-3qxkxvRb6RVfI31J-YbypElGdOQz0/edit
     문항을 고치면 아래 entry 값을 설문 미리보기 소스에서 다시 확인한다. */
  var GF = {
    id: '1FAIpQLSf4eUSp3X4CtIZGpjYFgKoSa3qmJscUAJmyWJLUTizRic5Kkg',
    entry: {
      email: 'entry.1707560106',
      name: 'entry.2026429879',
      topics: 'entry.411005793',
      trace: 'entry.2022419161',
      consent: 'entry.1484033081'
    },
    consentValue: '동의합니다 (뉴스레터 발송 목적, 해지 요청 시 즉시 삭제)',
    frame: 'gf-sink-subscribe'
  };
  var GF_VIEW = 'https://docs.google.com/forms/d/e/' + GF.id + '/viewform';
  var GF_POST = 'https://docs.google.com/forms/d/e/' + GF.id + '/formResponse';

  var SHORT = {
    '미국·국내 증시 요약': '증시',
    '노후·연금·절세 인사이트': '노후',
    '공매·나라장터·상권 데이터 알림': '데이터'
  };
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  /* 숨은 iframe으로 formResponse에 POST한다(교차 출처 응답을 읽지 않아도 됨) */
  function sinkFrame() {
    var f = document.getElementById(GF.frame);
    if (!f) {
      f = document.createElement('iframe');
      f.id = GF.frame;
      f.name = GF.frame;
      f.title = '구글 설문 접수';
      f.style.cssText = 'display:none;width:0;height:0;border:0;';
      document.body.appendChild(f);
    }
    return f;
  }

  function postToGoogle(pairs, onDone) {
    var frame = sinkFrame();
    var form = document.createElement('form');
    form.action = GF_POST;
    form.method = 'POST';
    form.target = GF.frame;
    form.style.display = 'none';
    form.setAttribute('accept-charset', 'UTF-8');
    for (var i = 0; i < pairs.length; i++) {
      var input = document.createElement('input');
      input.type = 'hidden';
      input.name = pairs[i][0];
      input.value = pairs[i][1];
      form.appendChild(input);
    }
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      frame.removeEventListener('load', finish);
      onDone();
    }
    frame.addEventListener('load', finish);
    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
    /* 응답 화면이 늦게 떠도 사용자를 기다리게 하지 않는다 */
    setTimeout(finish, 9000);
  }

  function init(form) {
    var notice = form.querySelector('[data-subscribe-notice]');
    var button = form.querySelector('[data-subscribe-submit]');
    var mailLink = form.querySelector('[data-subscribe-mailto]');
    var emailEl = form.querySelector('input[name="email"]');
    var nameEl = form.querySelector('input[name="name"]');
    var traceEl = form.querySelector('input[name="trace"]');
    var consentEl = form.querySelector('input[name="consent"]');
    var topics = form.querySelectorAll('input[name="topics"]');
    if (!notice || !button || !emailEl) return;

    /* 유입 경로: ?from= 값 우선, 없으면 이전 페이지 호스트 */
    if (traceEl && !traceEl.value) {
      var from = '';
      try {
        var p = new URLSearchParams(window.location.search);
        from = p.get('from') || p.get('utm_source') || '';
      } catch (e) {}
      if (!from) {
        try {
          if (document.referrer && document.referrer.indexOf(location.host) === -1) {
            from = new URL(document.referrer).hostname;
          }
        } catch (e) {}
      }
      traceEl.value = from || '직접 방문';
    }

    function chosenTopics() {
      var out = [];
      for (var i = 0; i < topics.length; i++) if (topics[i].checked) out.push(topics[i].value);
      return out;
    }
    function chosenShort() {
      return chosenTopics().map(function (t) { return SHORT[t] || t; }).join('·') || '주제미선택';
    }
    function value(el) { return el ? String(el.value || '').trim() : ''; }
    function stamp() {
      try {
        return new Intl.DateTimeFormat('ko-KR', {
          timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hour12: false
        }).format(new Date());
      } catch (e) { return new Date().toISOString(); }
    }

    function buildSubject() {
      return '[구독신청] ' + chosenShort() + ' | ' + value(emailEl);
    }
    function buildBody() {
      var t = chosenTopics();
      return [
        '■ 구독 이메일: ' + (value(emailEl) || '-'),
        '■ 이름/닉네임: ' + (value(nameEl) || '-'),
        '■ 관심 주제: ' + (t.length ? t.join(', ') : '미선택(전체)'),
        '■ 개인정보 수집·이용 동의: ' + (consentEl && consentEl.checked ? '동의함' : '미동의'),
        '■ 유입 경로: ' + (value(traceEl) || '-'),
        '■ 신청 시각: ' + stamp() + ' (KST)',
        '',
        '— zuvor.pages.dev 무료 구독 신청 폼에서 접수'
      ].join('\n');
    }

    /* 구글 설문 미리 채움 링크(자동 접수가 막혔을 때 사용자가 한 번에 보낼 수 있게) */
    function prefillUrl() {
      var params = [];
      params.push(['usp', 'pp_url']);
      params.push([GF.entry.email, value(emailEl)]);
      if (value(nameEl)) params.push([GF.entry.name, value(nameEl)]);
      var t = chosenTopics();
      for (var i = 0; i < t.length; i++) params.push([GF.entry.topics, t[i]]);
      if (value(traceEl)) params.push([GF.entry.trace, value(traceEl)]);
      params.push([GF.entry.consent, GF.consentValue]);
      return GF_VIEW + '?' + params.map(function (p) {
        return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]);
      }).join('&');
    }

    function syncMailto() {
      if (!mailLink) return;
      mailLink.href = 'mailto:' + RECIPIENT +
        '?subject=' + encodeURIComponent(buildSubject()) +
        '&body=' + encodeURIComponent(buildBody());
    }

    /* 체크 상태를 라벨 색에 반영 (구형 브라우저 :has 대체) */
    function syncTopics() {
      for (var i = 0; i < topics.length; i++) {
        var label = topics[i].closest('.subtopic');
        if (label) label.classList.toggle('is-on', topics[i].checked);
      }
      clearNotice();
      syncMailto();
    }

    function showNotice(kind, html) {
      notice.hidden = false;
      notice.className = 'subnotice ' + kind;
      notice.innerHTML = html;
    }
    function clearNotice() {
      notice.hidden = true;
      notice.className = 'subnotice';
      notice.textContent = '';
    }

    for (var i = 0; i < topics.length; i++) topics[i].addEventListener('change', syncTopics);
    [emailEl, nameEl, consentEl].forEach(function (el) {
      if (el) el.addEventListener('input', function () { clearNotice(); syncMailto(); });
      if (el) el.addEventListener('change', function () { clearNotice(); syncMailto(); });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();

      var email = value(emailEl);
      if (!email) { showNotice('err', '받으실 이메일 주소를 입력해 주세요.'); emailEl.focus(); return; }
      if (!EMAIL_RE.test(email)) { showNotice('err', '이메일 주소 형식을 확인해 주세요.'); emailEl.focus(); return; }
      if (!chosenTopics().length) { showNotice('err', '관심 주제를 하나 이상 골라 주세요. (전체를 받으시려면 세 개 모두 선택)'); return; }
      if (!consentEl || !consentEl.checked) { showNotice('err', '개인정보 수집·이용에 동의해 주셔야 구독 신청이 됩니다.'); return; }

      var pairs = [
        [GF.entry.email, email],
        [GF.entry.name, value(nameEl)],
        [GF.entry.trace, value(traceEl) || '직접 방문'],
        [GF.entry.consent, GF.consentValue]
      ];
      var t = chosenTopics();
      for (var k = 0; k < t.length; k++) pairs.push([GF.entry.topics, t[k]]);

      var oldLabel = button.textContent;
      button.disabled = true;
      button.textContent = '신청 중…';
      clearNotice();

      var direct = prefillUrl();
      postToGoogle(pairs, function () {
        /* formResponse는 교차 출처라 성공 여부를 읽을 수 없다.
           접수가 확인되지 않는 경우를 대비해 직접 보낼 수 있는 길을 같이 남긴다. */
        showNotice('ok',
          '✅ 구독 신청이 접수되었습니다. 확인 후 다음 발송분부터 보내드립니다.<br />' +
          '<strong>2일 안에 메일이 오지 않으면</strong> <a href="mailto:' + RECIPIENT + '">' + RECIPIENT + '</a> 으로 알려 주세요. 바로 확인해 드립니다.<br />' +
          '잠시 뒤에도 확인 메일이 보이지 않으면 <a href="' + direct + '" target="_blank" rel="noopener">구글 설문에서 한 번 더 보내기</a> 또는 ' +
          '<a href="mailto:' + RECIPIENT + '">메일로 직접 신청</a>을 눌러 주세요. 해지는 언제든 메일 회신으로 하실 수 있습니다.');
        button.textContent = '구독 신청 접수됨';
        button.disabled = true;
      });
      /* 전송 자체가 막힌 경우(스크립트 오류·차단)를 위한 안전망 */
      setTimeout(function () {
        if (button.textContent === '신청 중…') {
          showNotice('err',
            '자동 접수가 되지 않았습니다. 아래 <strong>구글 설문으로 직접 보내기</strong>를 눌러 같은 내용을 보내 주시거나, ' +
            '<a href="mailto:' + RECIPIENT + '">' + RECIPIENT + '</a> 로 메일을 보내 주세요.<br />' +
            '<a href="' + direct + '" target="_blank" rel="noopener" style="text-decoration:underline">구글 설문으로 직접 보내기 →</a>');
          button.disabled = false;
          button.textContent = oldLabel;
        }
      }, 12000);
    });

    syncTopics();
    syncMailto();
  }

  var forms = document.querySelectorAll('form[data-subscribe-form]');
  for (var f = 0; f < forms.length; f++) init(forms[f]);
})();
