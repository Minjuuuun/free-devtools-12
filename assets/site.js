/* 공통 헬퍼 + 광고/제휴 슬롯 활성화. 외부 요청은 config.js 에 값이 있을 때만 발생. */
(function () {
  var Site = window.Site = {};
  Site.$ = function (s, r) { return (r || document).querySelector(s); };
  Site.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  Site.debounce = function (fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 120); }; };
  Site.msg = function (el, text, kind) { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); };
  Site.copy = function (text, btn) {
    var done = function () { if (!btn) return; var o = btn.textContent; btn.textContent = '복사됨 ✓'; setTimeout(function () { btn.textContent = o; }, 1200); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    else fallback();
    function fallback() { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) {} document.body.removeChild(t); }
  };
  Site.download = function (name, text, mime) {
    var b = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  Site.readFile = function (input, cb) {
    var f = input.files && input.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { cb(String(r.result), f.name); }; r.readAsText(f);
  };
  Site.esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-copy]'); if (!b) return;
    var t = document.getElementById(b.getAttribute('data-copy')); if (!t) return;
    Site.copy('value' in t ? t.value : t.textContent, b);
  });

  function init() {
    var C = window.SITE_CONFIG || {};
    var slots = Site.$$('.ad-slot'), loaded = false;
    slots.forEach(function (el) {
      var kind = el.getAttribute('data-ad');
      if (C.adsenseClient && C.adsenseSlots && C.adsenseSlots[kind]) {
        if (!loaded) { var s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous'; s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(C.adsenseClient); document.head.appendChild(s); loaded = true; }
        el.className += ' filled'; el.innerHTML = '';
        var ins = document.createElement('ins'); ins.className = 'adsbygoogle'; ins.style.display = 'block';
        ins.setAttribute('data-ad-client', C.adsenseClient); ins.setAttribute('data-ad-slot', C.adsenseSlots[kind]); ins.setAttribute('data-ad-format', 'auto'); ins.setAttribute('data-full-width-responsive', 'true');
        el.appendChild(ins); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
      } else if (C.carbonSrc && kind === 'top') {
        el.className += ' filled'; el.innerHTML = ''; var cs = document.createElement('script'); cs.async = true; cs.id = '_carbonads_js'; cs.src = C.carbonSrc; el.appendChild(cs);
      }
    });
    Site.$$('.aff-slot').forEach(function (el) {
      var a = (C.affiliate || [])[Number(el.getAttribute('data-aff') || 0)];
      if (a && a.url && a.title) {
        el.className += ' filled';
        el.innerHTML = '<a rel="sponsored noopener nofollow" target="_blank" href="' + Site.esc(a.url) + '"><b>' + Site.esc(a.title) + '</b></a><span>' + Site.esc(a.desc || '') + '</span><small>제휴 링크 · 구매 시 수수료를 받을 수 있습니다</small>';
      }
    });
    Site.$$('a[data-apify]').forEach(function (a) { if (C.apifyUrl) a.href = C.apifyUrl; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
