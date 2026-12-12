/* 수익화·링크 설정 — 이 파일 하나만 고치면 12종 + 허브 전체에 반영됩니다.
   비워 두면 광고/제휴 슬롯은 "슬롯 안내" 점선 박스로만 보이고, 외부 스크립트는 0건 로드됩니다. */
window.SITE_CONFIG = {
  /* 배포 후 실제 주소로 바꾸세요 (sitemap.xml 도 같이: README 참고) */
  baseUrl: 'https://YOUR-ID.github.io/free-devtools/',

  /* Google AdSense: 승인 후 'ca-pub-XXXXXXXXXXXXXXXX' 입력. slots 의 값은 광고 단위 ID(숫자) */
  adsenseClient: '',
  adsenseSlots: { top: '', bottom: '' },

  /* Carbon Ads: 승인 후 받은 serve 스크립트 URL (예: https://cdn.carbonads.com/carbon.js?serve=XXXX&placement=YYYY) */
  carbonSrc: '',

  /* 제휴(affiliate) 배너 — 최대 2개. {title, desc, url} 채우면 슬롯에 표시 */
  affiliate: [
    { title: '', desc: '', url: '' },
    { title: '', desc: '', url: '' }
  ],

  /* 우리 무료 스타터 (Apify / MCP) */
  apifyUrl: 'https://apify.com/kdata-works'
};
