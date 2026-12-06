/* =========================================================================
   온비드 공매 × 실거래가 '진짜 할인율' 판독기 — 기본 데이터
   기준: 2026-12-06 10:00~11:10 KST 온비드 로그인 없이 실조회 + 국토부 실거래 집계
   - appraisal(감정가) / minBid(최저입찰가) / market(시세) 단위: 원
   - costs: 실질 취득원가에 더하는 부대비용. uncertain=true 는 금액 미확정 추정치
   - rights: level 'critical' 이면 등급 🔴, 'caution' 은 weight(1~3)로 위험 가중
   ========================================================================= */
window.GONGMAE_DATA = {
  generatedAt: '2026-12-06T16:40:00+09:00',
  basisDate: '2026-12-06',
  items: [
    {
      id: '2026-1100-065318',
      kind: 'car',
      title: '현대 투싼 2021년식 (파산자산)',
      sub: '서울 마포구 성암로 330 DMC첨단산업센터 지하주차장',
      org: '(주)유진케임텍 파산재단',
      typeName: '차량 · 파산자산',
      tags: ['파산자산', '3회차', '서울 보관'],
      appraisal: null,
      minBid: 10000000,
      round: 3,
      failCount: 2,
      bidStart: '2026-12-01T10:00',
      bidEnd: '2026-12-16T16:00',
      depositRate: 0.1,
      payTerms: '법원 매각허가일로부터 5영업일 내 현금 일시불',
      area: null,
      lawd: null,
      dong: null,
      market: {
        value: 19000000, low: 18500000, high: 19500000,
        basis: '2021 투싼 1.6T 2WD 실매물 3건(6.6만·8.2만·8.4만km) 1,740~1,920만원, 8.7만km 기준 1,850~1,950만원',
        source: '카비오 낙찰·중고차 실매물', asOf: '2026-12-06', confidence: 'medium'
      },
      costs: [
        { label: '정비·소모품', amount: 500000, uncertain: false, note: '엔진오일·타이어 등 최소 정비 가정(실물 상태 미확인)' },
        { label: '탁송·이전등록 대행', amount: 300000, uncertain: false, note: '마포 상암 보관소 → 은평, 견인 탁송 + 대행' }
      ],
      rights: [
        { tag: '감정가 없음', level: 'caution', weight: 1, note: '파산자산 — 감정평가·성능점검기록부 없음. 실물 상태 확인 필수' },
        { tag: '데이터 누락', level: 'caution', weight: 1, note: '배기량 0cc·연료 "확인필요"로 표기 — 실물에서 확인' },
        { tag: '법원 허가 절차', level: 'caution', weight: 1, note: '매각허가 후 5영업일 내 잔금 → 인수까지 수 주 소요' }
      ],
      verdict: '3회차 1,000만원은 2021년식 8.7만km 시세 1,900만원의 53% 수준입니다. 정비비를 200만원 더 써도 30% 이상 남습니다. 다만 감정가·성능점검 자료가 없으므로, 서울 시내 보관소에서 직접 상태를 확인한 뒤 응찰해야 합니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0002&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-1100-065318'
    },
    {
      id: '2026-10487-001',
      kind: 'car',
      title: '기아 K8 2022년식 (시동불능)',
      sub: '인천 영종구 운북동 572-26 오토마트 인천보관소',
      org: '한국자산관리공사',
      typeName: '차량 · 압류재산',
      tags: ['시동불능', '46회차', '직전 낙찰 1,500만'],
      appraisal: 11000000,
      minBid: 11000000,
      round: 46,
      failCount: 45,
      bidStart: '2026-12-21T14:00',
      bidEnd: '2026-12-23T17:00',
      depositRate: 0.1,
      payTerms: '3,000만원 미만 — 매각결정일로부터 7일 내 일시불',
      area: null,
      lawd: null,
      dong: null,
      market: {
        value: 15400000, low: 15000000, high: 18900000,
        basis: '카비오 2022 K8 2.5 가솔린 10~15만km 낙찰 중위 1,540만원(6건) · 실매물 1,590~2,050만원',
        source: '카비오 낙찰 중위', asOf: '2026-12-06', confidence: 'high'
      },
      costs: [
        { label: '시동불능 원인 수리', amount: 1500000, uncertain: true, note: '배터리~연료펌프 범위. 원인 미상이라 30만~300만원으로 봄' },
        { label: '탁송', amount: 400000, uncertain: false, note: '인천 영종 → 은평 탁송' }
      ],
      rights: [
        { tag: '시동불능', level: 'caution', weight: 2, note: '원인 미상. 시동이 걸리지 않는 상태로 인도 — 수리비 상한 없음' },
        { tag: '이력 미확인', level: 'caution', weight: 1, note: '사고이력·실주행·상태점검은 전적으로 입찰자 책임' },
        { tag: '보관료', level: 'caution', weight: 1, note: '납부 후 15일 경과분부터 매수인 정산' }
      ],
      verdict: '1,100만원에 잡히면 정상 주행 시세(1,700~1,900만원)보다 400만원 이상 쌉니다. 다만 직전 33회차에서 1,499만원에 낙찰된 기록이 있어 경쟁이 붙으면 메리트가 급감합니다. 1,500만원 이하에서만 실속입니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0002&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-10487-001'
    },
    {
      id: '2026-1100-065315',
      kind: 'car',
      title: '현대 그랜저 2020년식 (파산자산)',
      sub: '서울 마포구 성암로 330 DMC첨단산업센터 지하주차장',
      org: '(주)유진케임텍 파산재단',
      typeName: '차량 · 파산자산',
      tags: ['파산자산', '3회차', '투싼과 같은 보관소'],
      appraisal: null,
      minBid: 10000000,
      round: 3,
      failCount: 2,
      bidStart: '2026-12-01T10:00',
      bidEnd: '2026-12-16T16:00',
      depositRate: 0.1,
      payTerms: '법원 매각허가일로부터 5영업일 내 현금 일시불',
      area: null,
      lawd: null,
      dong: null,
      market: {
        value: 15500000, low: 14000000, high: 17000000,
        basis: '2020 그랜저 실매물·호가 1,400~1,700만원(중위 1,550만원 가정)',
        source: '중고차 시황(추정)', asOf: '2026-12-06', confidence: 'low'
      },
      costs: [
        { label: '정비·소모품', amount: 2000000, uncertain: true, note: '주행거리 표기가 없어 소모품·정비를 보수적으로 계상' },
        { label: '탁송·이전등록 대행', amount: 300000, uncertain: false, note: '상암 보관소 → 은평' }
      ],
      rights: [
        { tag: '주행거리 미표기', level: 'caution', weight: 2, note: '주행거리·성능점검 정보 없음 — 답사에서 계기판 확인 필수' },
        { tag: '감정가 없음', level: 'caution', weight: 1, note: '파산자산 — 감정평가 미실시' },
        { tag: '법원 허가 절차', level: 'caution', weight: 1, note: '매각허가 후 5영업일 내 잔금' }
      ],
      verdict: '3회차 1,000만원이면 시세 1,550만원 대비 20% 남짓 남습니다. 정비비가 300만원을 넘으면 메리트가 사라지고, 주행거리를 확인하지 못하면 응찰할 이유도 없습니다. 투싼과 같은 보관소라 함께 답사할 수 있습니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0002&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-1100-065315'
    },
    {
      id: '2026-1000-056501',
      kind: 'estate',
      title: '강북구 수유동 평강하우스 701호',
      sub: '서울 강북구 수유동 50-14 (도봉로77길 31) · 다세대 43.81㎡ + 토지 14.846㎡',
      org: '신영부동산신탁',
      typeName: '부동산 · 다세대주택',
      tags: ['2021년 준공', '신탁 공매', '7회차'],
      appraisal: 462000000,
      minBid: 297000000,
      round: 7,
      failCount: 6,
      bidStart: '2026-12-08T09:00',
      bidEnd: '2026-12-08T18:00',
      depositRate: 0.1,
      payTerms: '계약 후 30일 내 일시불',
      area: 43.81,
      lawd: '11305',
      dong: '수유동',
      market: {
        value: 378000000, low: 350000000, high: 400000000,
        basis: '수유동 연립·다세대 5년 이하 신축 평당 2,851만원(국토부 2025.10~2026.09) × 13.25평 = 3.78억 · 2021년 준공 45~46㎡ 실거래 3.92~4.0억',
        source: '국토부 실거래 집계', asOf: '2026-12-06', confidence: 'medium'
      },
      costs: [
        { label: '부가세(별도)', amount: 29700000, uncertain: true, note: '공고문에 "부가세 별도 발생" 명시 — 낙찰가 10%로 가정. 과세 여부·금액은 공고문 확인 필요' },
        { label: '명도·점유 정리', amount: 5000000, uncertain: true, note: '다세대주택으로 이용 중 — 인도·명도 책임 낙찰자' },
        { label: '체납관리비', amount: 2000000, uncertain: true, note: '발생일과 무관하게 전액 매수인 부담' },
        { label: '수리·소모품', amount: 3000000, uncertain: true, note: '2021년 준공이나 점유 상태 미확인' }
      ],
      rights: [
        { tag: '점유자 있음', level: 'caution', weight: 2, note: '이용상태 "다세대주택으로 이용 중" — 인도·명도 책임 낙찰자' },
        { tag: '부가세 별도', level: 'caution', weight: 2, note: '낙찰대금과 별도로 부가세가 발생한다고 공고 — 과세 여부 확인' },
        { tag: '관리비 전액 부담', level: 'caution', weight: 1, note: '관리비 체납분 전액 매수인 부담' },
        { tag: '6회 유찰', level: 'caution', weight: 1, note: '유찰 사유가 점유·부가세로 보임 — 공매공고안 확인' }
      ],
      verdict: '감정가 4.62억 → 2.97억(36%↓)만 보면 1순위지만, 부가세·명도·체납관리비를 넣으면 시세 3.78억 대비 실질 할인은 11% 안팎입니다. 2021년 준공 신축급에 역 2개가 도보권이라는 조건은 좋으므로, 공고문에서 부가세 과세 여부와 점유 형태를 확인한 뒤 판단하십시오.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-1000-056501'
    },
    {
      id: '2024-1200-095295',
      kind: 'estate',
      title: '은평구 구산동 308-160 제401호',
      sub: '서울 은평구 구산동 308-160 · 다세대 54.85㎡ + 토지 27.662㎡',
      org: '(주)무궁화신탁',
      typeName: '부동산 · 다세대주택',
      tags: ['집에서 가장 가까움', '신탁 공매', '15회 유찰'],
      appraisal: 200000000,
      minBid: 194900000,
      round: 3,
      failCount: 15,
      bidStart: '2026-12-08T10:00',
      bidEnd: '2026-12-08T16:00',
      depositRate: 0.1,
      payTerms: '계약 후 30일 내 일시불 (4회차 1.756억 12-15 · 5회차 1.582억 12-22 예정)',
      area: 54.85,
      lawd: '11380',
      dong: '구산동',
      market: {
        value: 260000000, low: 222000000, high: 320000000,
        basis: '구산동 연립·다세대 최근 1년 실거래 264건 평균 평당 1,747만원(중위 2.25억) × 16.6평 = 2.9억 · 실제 2.22~3.2억',
        source: '국토부 실거래 집계', asOf: '2026-12-06', confidence: 'medium'
      },
      costs: [
        { label: '명도·점유 정리', amount: 5000000, uncertain: true, note: '신탁 공매 — 인도·인수 책임 낙찰자, 점유 형태 미공개' },
        { label: '체납관리비', amount: 2000000, uncertain: true, note: '관리비 체납분 매수인 부담 가능' },
        { label: '수리·소모품', amount: 3000000, uncertain: true, note: '내부 상태 미확인' }
      ],
      rights: [
        { tag: '15회 유찰', level: 'caution', weight: 2, note: '직전 사이클에서 1.32억까지 내려가도 유찰 — 임차인·대지권·위반건축물 의심' },
        { tag: '임차인 비공개', level: 'caution', weight: 2, note: '신탁 공매는 임대차 정보를 공개하지 않음 — 보증금 인수 위험' },
        { tag: '신탁 인도 책임', level: 'caution', weight: 1, note: '인도·인수 책임 낙찰자' }
      ],
      verdict: '집(응암동)에서 가장 가까운 후보입니다. 시세 2.6억 대비 2.05억이면 21% 남지만, 15회 유찰과 임차인 비공개가 걸립니다. 등기부·전입세대·공매공고로 보증금을 확인하기 전에는 🟢로 올릴 수 없습니다. 보증금 1억을 인수하면 진짜 할인율은 -17%로 뒤집힙니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2024-1200-095295'
    },
    {
      id: '2024-04393-020',
      kind: 'estate',
      title: '은평구 갈현동 갈현상가 816호 외 8개 호실',
      sub: '서울 은평구 갈현동 548 (유)갈현상가 제8층 816호 · 근린생활시설',
      org: '한국자산관리공사',
      typeName: '부동산 · 근린생활시설',
      tags: ['보증금 1.5억 인수', '9개 호실 동일 구조', '전세 피해 물건'],
      appraisal: 141000000,
      minBid: 56400000,
      round: null,
      failCount: null,
      bidStart: null,
      bidEnd: null,
      depositRate: 0.1,
      payTerms: '공고문 확인 (압류재산 — 3,000만원 미만 7일 / 이상 30일)',
      area: null,
      lawd: '11380',
      dong: '갈현동',
      market: {
        value: 141000000, low: null, high: null,
        basis: '시세 미확인 — 감정가(2026)로 대체. 소형 상가 호실은 실거래 표본이 없음',
        source: '감정가 대체', asOf: '2026-12-06', confidence: 'low'
      },
      costs: [
        { label: '선순위 임차인 보증금 인수', amount: 150000000, uncertain: false, note: '전입 2022-08-01 · 확정일 2022-07-08 · 배분요구 2026-01-30 — 반환 의무 승계' },
        { label: '명도·점유 정리', amount: 3000000, uncertain: true, note: '인도 책임 매수인' },
        { label: '체납관리비', amount: 2000000, uncertain: true, note: '공고문 확인' },
        { label: '수리·소모품', amount: 2000000, uncertain: true, note: '상가 호실 내부' }
      ],
      rights: [
        { tag: '선순위 임차인', level: 'critical', weight: 3, note: '보증금 1억 5,000만원 — 5,640만원에 낙찰받아도 실질 2억 이상' },
        { tag: '9개 호실 동일', level: 'critical', weight: 2, note: '816호 외 8개 호실이 같은 구조 — 전세 피해 물건' },
        { tag: '인도 책임', level: 'caution', weight: 2, note: '명도는 매수인 책임' }
      ],
      verdict: '표시 할인 60%의 정체는 전세 피해 물건입니다. 5,640만원에 낙찰받아도 임차보증금 1.5억 반환 의무가 따라붙어 실질 취득원가는 2.1억을 넘습니다. 어떤 가격에서도 실속이 아닙니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2024-04393-020'
    },
    {
      id: '2026-03303-006',
      kind: 'estate',
      title: '송파구 잠실동 249-2 제504호 (지분)',
      sub: '건물 8.69㎡ · 토지 3.015㎡ 지분만 매각 · 12회 유찰',
      org: '한국자산관리공사',
      typeName: '부동산 · 공유지분',
      tags: ['#지분물건', '12회 유찰', '92%↓'],
      appraisal: 154000000,
      minBid: 12320000,
      round: null,
      failCount: 12,
      bidStart: null,
      bidEnd: null,
      depositRate: 0.1,
      payTerms: '공고문 확인',
      area: null,
      lawd: '11710',
      dong: '잠실동',
      market: null,
      costs: [],
      rights: [
        { tag: '지분물건', level: 'critical', weight: 3, note: '건물·토지 지분만 매각 — 단독 처분·임대 불가, 환금성 사실상 없음' },
        { tag: '시세 산정 불가', level: 'caution', weight: 2, note: '온전한 호실이 아니라 공유지분이라 시세 비교가 성립하지 않음' }
      ],
      verdict: '감정가 1.54억 → 1,232만원(92%↓)은 지분이라서 가능한 숫자입니다. 온전한 소유권이 아니므로 시세 대비 할인율 자체를 계산할 수 없고, 되팔 대상도 마땅치 않습니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-03303-006'
    },
    {
      id: '2026-06541-003',
      kind: 'estate',
      title: '동작구 노량진동 노량진큐브스테이트 1503호 (지분)',
      sub: '건물 8.96㎡ 지분만 매각',
      org: '한국자산관리공사',
      typeName: '부동산 · 공유지분',
      tags: ['#지분물건', '80%↓'],
      appraisal: 113000000,
      minBid: 22600000,
      round: null,
      failCount: null,
      bidStart: null,
      bidEnd: null,
      depositRate: 0.1,
      payTerms: '공고문 확인',
      area: null,
      lawd: '11590',
      dong: '노량진동',
      market: null,
      costs: [],
      rights: [
        { tag: '지분물건', level: 'critical', weight: 3, note: '건물 8.96㎡ 지분 — 공유자와의 관계·분할 협의 없이는 사용 불가' },
        { tag: '시세 산정 불가', level: 'caution', weight: 2, note: '지분이라 시세 비교 불가' }
      ],
      verdict: '1.13억 → 2,260만원(80%↓)도 지분이라 나온 숫자입니다. 지분만 사면 다른 공유자의 동의 없이 팔 수도, 빌려줄 수도 없습니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-06541-003'
    },
    {
      id: '2026-13383-001',
      kind: 'estate',
      title: '서대문구 북가좌동 우진그랜드파크 201호 (지분)',
      sub: '서울 서대문구 북가좌동 300-18 · 201호 지분',
      org: '한국자산관리공사',
      typeName: '부동산 · 공유지분',
      tags: ['#지분물건', '12-07 입찰 개시', '60%↓'],
      appraisal: 361200000,
      minBid: 144480000,
      round: null,
      failCount: null,
      bidStart: '2026-12-07T00:00',
      bidEnd: null,
      depositRate: 0.1,
      payTerms: '공고문 확인',
      area: null,
      lawd: '11410',
      dong: '북가좌동',
      market: null,
      costs: [],
      rights: [
        { tag: '지분물건', level: 'critical', weight: 3, note: '201호 전체가 아니라 지분 — 면적·권리 범위 확인 필수' },
        { tag: '시세 산정 불가', level: 'caution', weight: 2, note: '지분이라 시세 비교 불가' }
      ],
      verdict: '12-07 입찰이 시작됩니다. 감정가 3.61억 → 1.44억(60%↓)은 지분이라서 나온 숫자이지, 201호를 1.44억에 사는 것이 아닙니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-13383-001'
    },
    {
      id: '2026-1000-058040',
      kind: 'estate',
      title: '구로구 개봉동 370-7 제103동 202·302호',
      sub: '서울 구로구 개봉동 370-7 · 도시형생활주택 30~34㎡ 2개 호실',
      org: '한국자산관리공사',
      typeName: '부동산 · 도시형생활주택',
      tags: ['감정가 부풀림', '전입세대주', '7회 유찰'],
      appraisal: 441000000,
      minBid: 246000000,
      round: null,
      failCount: 6,
      bidStart: null,
      bidEnd: null,
      depositRate: 0.1,
      payTerms: '공고문 확인',
      area: 32,
      lawd: '11530',
      dong: '개봉동',
      market: {
        value: 200000000, low: 178000000, high: 223000000,
        basis: '개봉동 30~34㎡ 도시형 실거래 1.78~2.23억(하나아이파크빌 29.99㎡ 2.23억, 상떼그린힐 29.90㎡ 2.1억)',
        source: '국토부 실거래 집계', asOf: '2026-12-06', confidence: 'medium'
      },
      costs: [
        { label: '명도·점유 정리', amount: 3000000, uncertain: true, note: '전입세대주 존재(2026-06-09)' },
        { label: '체납관리비', amount: 2000000, uncertain: true, note: '공고문 확인' },
        { label: '수리·소모품', amount: 3000000, uncertain: true, note: '2개 호실 내부' }
      ],
      rights: [
        { tag: '감정가 괴리', level: 'caution', weight: 2, note: '감정가 4.41억이 시세(2.0억)의 2배 — 감정가 자체가 부풀려짐' },
        { tag: '전입세대주', level: 'caution', weight: 2, note: '전입세대주 존재(2026-06-09) — 명도·인수 확인' },
        { tag: '시세 이상', level: 'critical', weight: 3, note: '최저가 2.46억이 시세 2.0억보다 23% 비쌈 — 가격 함정' }
      ],
      verdict: '감정가 대비 44% 할인이 아니라, 시세 대비 23% 비싼 물건입니다. 7회 유찰은 가격이 시장과 맞지 않아서입니다. 감정가가 시세의 2배인 사례라 "감정가 할인율"의 허수를 보여주는 표본입니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-1000-058040'
    },
    {
      id: '2026-0900-048162',
      kind: 'estate',
      title: '종로구 인의동 효성주얼리시티 지하2층 SG2029호',
      sub: '서울 종로구 인의동 48-2 · 근린생활시설 토지 10.2㎡ / 건물 38.02㎡ · 지하 2층',
      org: '신탁사 공매(공고문 기준)',
      typeName: '부동산 · 근린생활시설',
      tags: ['99.3%↓', '48회차', '시세 미확인'],
      appraisal: 716000000,
      minBid: 5061866,
      round: 48,
      failCount: 46,
      bidStart: '2026-12-07T10:00',
      bidEnd: '2026-12-07T17:00',
      depositRate: 0.1,
      payTerms: '계약 후 30일 내 일시불 (49회차 500만원 12-08)',
      area: 38.02,
      lawd: '11110',
      dong: '인의동',
      market: null,
      costs: [
        { label: '부가세(별도)', amount: 506187, uncertain: true, note: '공고상 부가세 대상 여부 기재 — 낙찰가 10%로 가정' }
      ],
      rights: [
        { tag: '48회 유찰', level: 'caution', weight: 2, note: '47회 유찰로 가격만 내려간 결과 — 수요가 없는 물건' },
        { tag: '감정가 착시', level: 'caution', weight: 2, note: '감정가 7.16억은 2026년 평가지만, 지하 2층 38㎡ 점포의 시세가 아님' },
        { tag: '부가세·관리비 별도', level: 'caution', weight: 1, note: '낙찰대금과 별도 부가세, 관리비 전체 체납분 매수인 부담' },
        { tag: '시세 미확인', level: 'caution', weight: 1, note: '실거래 표본이 없어 진짜 할인율을 계산할 수 없음' }
      ],
      verdict: '99.3% 할인은 47회 유찰로 가격만 내려간 결과입니다. 시세를 확인할 수 없어 판독을 보류합니다. 감정가를 시세로 착각하면 "7억짜리를 506만원에"라는 함정에 빠집니다. 이 물건이 바로 이 앱이 필요한 이유입니다.',
      link: 'https://www.onbid.co.kr/op/cltrpbancinf/cltr/cltrcdtnsrch/CltrCdtnSrchController/mvmnCltrCdtnSrchClg.do?srchCltrType=0001&pageUnit=10&searchCltrMnmtNoYn=Y&srchCltrMnmtNo=2026-0900-048162'
    }
  ],

  /* 국토부 실거래가 API 지역코드(법정동코드 앞 5자리) — 자주 쓰는 지역만 */
  lawd: [
    { code: '11110', name: '종로구', sido: '서울' },
    { code: '11140', name: '중구', sido: '서울' },
    { code: '11170', name: '용산구', sido: '서울' },
    { code: '11200', name: '성동구', sido: '서울' },
    { code: '11215', name: '광진구', sido: '서울' },
    { code: '11230', name: '동대문구', sido: '서울' },
    { code: '11260', name: '중랑구', sido: '서울' },
    { code: '11290', name: '성북구', sido: '서울' },
    { code: '11305', name: '강북구', sido: '서울' },
    { code: '11320', name: '도봉구', sido: '서울' },
    { code: '11350', name: '노원구', sido: '서울' },
    { code: '11380', name: '은평구', sido: '서울' },
    { code: '11410', name: '서대문구', sido: '서울' },
    { code: '11440', name: '마포구', sido: '서울' },
    { code: '11470', name: '양천구', sido: '서울' },
    { code: '11500', name: '강서구', sido: '서울' },
    { code: '11530', name: '구로구', sido: '서울' },
    { code: '11545', name: '금천구', sido: '서울' },
    { code: '11560', name: '영등포구', sido: '서울' },
    { code: '11590', name: '동작구', sido: '서울' },
    { code: '11620', name: '관악구', sido: '서울' },
    { code: '11650', name: '서초구', sido: '서울' },
    { code: '11680', name: '강남구', sido: '서울' },
    { code: '11710', name: '송파구', sido: '서울' },
    { code: '11740', name: '강동구', sido: '서울' },
    { code: '41131', name: '성남시 수정구', sido: '경기' },
    { code: '41133', name: '성남시 중원구', sido: '경기' },
    { code: '41135', name: '성남시 분당구', sido: '경기' },
    { code: '41190', name: '부천시', sido: '경기' },
    { code: '41281', name: '고양시 덕양구', sido: '경기' },
    { code: '41285', name: '고양시 일산동구', sido: '경기' },
    { code: '41287', name: '고양시 일산서구', sido: '경기' },
    { code: '41360', name: '남양주시', sido: '경기' },
    { code: '41450', name: '하남시', sido: '경기' },
    { code: '41461', name: '용인시 처인구', sido: '경기' },
    { code: '41463', name: '용인시 기흥구', sido: '경기' },
    { code: '41465', name: '용인시 수지구', sido: '경기' },
    { code: '41480', name: '파주시', sido: '경기' },
    { code: '41570', name: '김포시', sido: '경기' },
    { code: '41610', name: '광주시', sido: '경기' },
    { code: '28110', name: '인천 미추홀구', sido: '인천' },
    { code: '28140', name: '인천 연수구', sido: '인천' },
    { code: '28177', name: '인천 부평구', sido: '인천' },
    { code: '28200', name: '인천 계양구', sido: '인천' }
  ],

  /* 온비드 재산유형 코드 */
  prpt: [
    { code: '0007', name: '압류재산' },
    { code: '0005', name: '기타일반재산' },
    { code: '0008', name: '수탁재산' },
    { code: '0013', name: '파산자산' }
  ]
};
