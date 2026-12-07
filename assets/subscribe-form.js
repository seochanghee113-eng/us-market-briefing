/* ============================================================================
   subscribe-form.js — 무료 구독 폼 공통 처리
   대상: <form data-subscribe-form> (index.html #subscribe, subscribe.html)
   전송: FormSubmit AJAX — 강의 신청 페이지(request.html)에서 이미 인증을 마친
         zuvor79@naver.com 주소를 그대로 쓴다. 새 주소로 FormSubmit을 걸지 않는다.
   메일 제목은 반드시 [구독신청] 으로 시작해 받은편지함에서 구독자 DB를 구분한다.
   ============================================================================ */
(function () {
  'use strict';

  var RECIPIENT = 'zuvor79@naver.com';
  var AJAX_ENDPOINT = 'https://formsubmit.co/ajax/' + RECIPIENT;
  var SHORT = {
    '미국·국내 증시 요약': '증시',
    '노후·연금·절세 인사이트': '노후',
    '공매·나라장터·상권 데이터 알림': '데이터'
  };
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

      var payload = {
        _subject: buildSubject(),
        _template: 'table',
        _captcha: 'false',
        _honey: '',
        '구독 이메일': email,
        '이름/닉네임': value(nameEl),
        '관심 주제': chosenTopics().join(', '),
        '유입 경로': value(traceEl),
        '신청 시각': stamp() + ' (KST)',
        name: value(nameEl) || email,
        email: email,
        message: buildBody()
      };

      var oldLabel = button.textContent;
      button.disabled = true;
      button.textContent = '신청 중…';
      clearNotice();

      fetch(AJAX_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (json) {
          var ok = res.ok && json && (json.success === true || json.success === 'true');
          if (!ok) throw new Error((json && json.message) || ('HTTP ' + res.status));
          return json;
        });
      }).then(function () {
        showNotice('ok',
          '✅ 구독 신청이 접수되었습니다. 확인 후 다음 발송분부터 보내드립니다.<br />' +
          '받은편지함에 아무것도 보이지 않으면 스팸함을 한 번 확인해 주세요. 언제든 메일 회신으로 해지하실 수 있습니다.');
        button.textContent = '구독 신청 완료';
        button.disabled = true;
      }).catch(function () {
        showNotice('err',
          '자동 접수가 되지 않았습니다. 잠시 뒤 다시 눌러 보시거나, 아래 <strong>메일로 직접 신청</strong>을 눌러 같은 내용을 보내 주세요. (' +
          '<a href="mailto:' + RECIPIENT + '">' + RECIPIENT + '</a>)<br />' +
          '<a href="#" data-native-submit style="text-decoration:underline">또는 접수 페이지로 직접 보내기 →</a>');
        var alt = notice.querySelector('[data-native-submit]');
        if (alt) {
          alt.addEventListener('click', function (ev) {
            ev.preventDefault();
            // 자동 접수가 막힌 경우 FormSubmit 접수 페이지로 폼을 그대로 넘긴다
            HTMLFormElement.prototype.submit.call(form);
          });
        }
        button.disabled = false;
        button.textContent = oldLabel;
      });
    });

    syncTopics();
    syncMailto();
  }

  var forms = document.querySelectorAll('form[data-subscribe-form]');
  for (var f = 0; f < forms.length; f++) init(forms[f]);
})();
