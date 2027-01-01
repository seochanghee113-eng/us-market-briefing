/* ─────────────────────────────────────────────────────────────
   쿠팡 파트너스 제휴 도서 추천 — 중앙 도서 목록 + 자동 순환
   2027-01-01 「7권 자동순환」 적용.

   · 새 쿠팡 파트너스 링크는 아래 BOOKS 배열에만 추가·수정하면
     이 스크립트를 불러오는 모든 페이지의 "📚 함께 읽으면 좋은 책" 카드에 반영됩니다.
   · 각 페이지의 .bookrec-grid 에 있는 기존 카드 수만큼(보통 2권, 3권·1권 페이지도 있음)
     접속·새로고침할 때마다 다른 책을 무작위로 골라 채웁니다.
     한 페이지 안에 추천 슬롯이 여러 개면 같은 책이 겹치지 않습니다.
   · .bookrec-grid 에 data-bookrec-theme="investing|pension|ai|general" 이 있으면
     그 주제에 맞는 책을 한 자리 이상 우선 배치합니다(나머지는 전체 7권에서 무작위).
   · JS를 실행하지 않는 크롤러를 위해 HTML 안의 정적 카드(폴백)는 그대로 둡니다.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  /* ▼▼ 도서 목록 — 새 링크는 이 배열에만 추가/수정하면 됩니다 ▼▼
     id    : 중복 방지용 고유 키 (영문·숫자·하이픈)
     url   : 쿠팡 파트너스 단축 링크
     title : 도서명(카드에 표시)
     meta  : 저자 · 출판사(카드에 표시)
     tag   : 카드 상단 짧은 분류 라벨(카드에 표시)
     tags  : 주제 가중치용 키워드 — investing / pension / ai / general
     cta   : 카드 하단 문구
     rel   : 링크 rel 속성
     image : 표지 이미지 URL (선택, 비워 두면 표시하지 않음)
  */
  var BOOKS = [
    {
      id: 'laoer-infinite',
      url: 'https://link.coupang.com/a/jh984JJxy8',
      title: '라오어의 미국주식 무한매수법',
      meta: '라오어 · 알키',
      tag: '무한매수',
      tags: ['investing', 'leverage'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    },
    {
      id: 'money-psychology',
      url: 'https://link.coupang.com/a/jiaglPWCbI',
      title: '돈의 심리학 (50만 부 기념 뉴 에디션)',
      meta: '모건 하우절 · 인플루엔셜',
      tag: '투자 원칙',
      tags: ['investing'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    },
    {
      id: 'magic-pension',
      url: 'https://link.coupang.com/a/jiaceYNA0y',
      title: '마법의 연금 굴리기 (전면 개정판)',
      meta: '김성일 · 에이지21',
      tag: '연금',
      tags: ['pension'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    },
    {
      id: 'park-pension',
      url: 'https://link.coupang.com/a/jiadAeRhVA',
      title: '박곰희 연금 부자 수업',
      meta: '박곰희 · 인플루엔셜',
      tag: '연금',
      tags: ['pension'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    },
    {
      id: 'pension-tax-formula',
      url: 'https://link.coupang.com/a/jiahIv2rV6',
      title: '연금 절세 공식',
      meta: '김규현 · 알에이치코리아',
      tag: '절세',
      tags: ['pension'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    },
    {
      id: 'laoer-value-rebalancing',
      url: 'https://link.coupang.com/a/jiaaSxTNCu',
      title: '라오어의 미국주식 밸류 리밸런싱',
      meta: '라오어 · 알키',
      tag: '밸류 리밸런싱',
      tags: ['investing', 'leverage'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    },
    {
      id: 'ai-god-birth',
      url: 'https://link.coupang.com/a/jiaeZAIRDE',
      title: 'AI, 신의 탄생 인간의 종말',
      meta: '엘리에저 유드코스키·네이트 소아레스 · 상상스퀘어',
      tag: 'AI',
      tags: ['ai'],
      cta: '쿠팡에서 보기 ↗',
      rel: 'sponsored noopener',
      image: ''
    }
  ];

  /* 주제 페이지에서 주제 책이 한 자리 이상 들어갈 확률 (0~1) */
  var THEME_BOOST = 0.7;
  var DEFAULT_CTA = '쿠팡에서 보기 ↗';
  var DEFAULT_REL = 'sponsored noopener';

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function hasTag(book, theme) {
    return (book.tags || []).indexOf(theme) !== -1;
  }

  /* count권을 고른다. theme 이 있으면 주제 책을 한 자리 이상 우선 배치.
     usedIds 는 같은 페이지 안에서 이미 뽑힌 책의 id 목록. */
  function pickBooks(count, theme, usedIds) {
    var avail = BOOKS.filter(function (b) { return usedIds.indexOf(b.id) === -1; });
    if (avail.length < count) avail = BOOKS.slice(); /* 슬롯이 도서 수보다 많을 때만 */

    var picks = [];
    var rest = shuffle(avail);
    var themePool = (theme && theme !== 'general')
      ? avail.filter(function (b) { return hasTag(b, theme); })
      : [];

    if (themePool.length && count > 0 && Math.random() < THEME_BOOST) {
      var lead = themePool[Math.floor(Math.random() * themePool.length)];
      picks.push(lead);
      rest = rest.filter(function (b) { return b.id !== lead.id; });
    }
    while (picks.length < count && rest.length) {
      picks.push(rest.shift());
    }
    return shuffle(picks);
  }

  function detectTheme(grid) {
    var explicit = grid.getAttribute('data-bookrec-theme');
    if (explicit) return explicit;
    /* 속성이 없는 페이지는 HTML 폴백 카드의 링크를 도서 목록과 대조해 주제를 추정 */
    var found = {};
    var items = grid.querySelectorAll('.bookrec-item');
    for (var i = 0; i < items.length; i++) {
      var href = items[i].getAttribute('href') || '';
      for (var k = 0; k < BOOKS.length; k++) {
        if (BOOKS[k].url === href) {
          (BOOKS[k].tags || []).forEach(function (tg) { found[tg] = true; });
        }
      }
    }
    if (found.ai) return 'ai';
    if (found.pension) return 'pension';
    if (found.investing) return 'investing';
    return 'general';
  }

  function appendSpan(parent, cls, text) {
    var span = document.createElement('span');
    span.className = cls;
    span.textContent = text;
    parent.appendChild(span);
  }

  function makeCard(book) {
    var a = document.createElement('a');
    a.className = 'bookrec-item';
    a.href = book.url;
    a.target = '_blank';
    a.rel = book.rel || DEFAULT_REL;
    a.setAttribute('data-book-id', book.id || '');
    if (book.image) {
      var img = document.createElement('img');
      img.className = 'bookrec-thumb';
      img.src = book.image;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      a.appendChild(img);
    }
    appendSpan(a, 'bookrec-tag', book.tag || '');
    appendSpan(a, 'bookrec-title', book.title || '');
    appendSpan(a, 'bookrec-meta', book.meta || '');
    appendSpan(a, 'bookrec-cta', book.cta || DEFAULT_CTA);
    return a;
  }

  function init() {
    if (!BOOKS.length) return;
    var grids = document.querySelectorAll('.bookrec-grid');
    if (!grids.length) return;
    var usedIds = [];
    for (var i = 0; i < grids.length; i++) {
      var grid = grids[i];
      if (grid.getAttribute('data-bookrec-done') === '1') continue;
      var existing = grid.querySelectorAll('.bookrec-item');
      var count = existing.length || parseInt(grid.getAttribute('data-bookrec-count') || '2', 10);
      if (!count) continue;
      var picks = pickBooks(count, detectTheme(grid), usedIds);
      if (!picks.length) continue;
      var frag = document.createDocumentFragment();
      for (var p = 0; p < picks.length; p++) {
        usedIds.push(picks[p].id);
        frag.appendChild(makeCard(picks[p]));
      }
      while (grid.firstChild) grid.removeChild(grid.firstChild);
      grid.appendChild(frag);
      grid.setAttribute('data-bookrec-done', '1');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
