/* 비워 둔 광고와 제휴는 표시하지 않으며 외부 스크립트도 불러오지 않습니다. */
const config = {
  baseUrl: 'https://minjuuuun.github.io/free-devtools-12/',
  adsenseClient: '',
  adsenseSlots: { top: '', bottom: '' },
  carbonSrc: '',
  affiliate: [
    { title: '', desc: '', url: '' },
    { title: '', desc: '', url: '' }
  ]
};
if (typeof module !== 'undefined' && module.exports) module.exports = config;
else window.SITE_CONFIG = config;
