
// Egypt Deals userscript v2.6.11 — embedded app copy (includes Dream 2000 support;
// v2.6.11: seller filter also accepts Amazon Resale. v2.6.10: power toggle in the panel header disables the whole script (page reloads
// clean; tapping the paused circle re-enables it). v2.6.9: Amazon-only panel cleanup (no cross-store compare UI), card badges only on
// listing/deals pages (not the homepage), hide-sponsored filter, 70% min-discount chip,
// and the circle keeps a 12px margin inside the visual viewport. v2.6.8: watched products auto-check every 2 hours, price history is recorded,
// and good drops notify in-page. v2.6.7: circle/float positioning uses the visual viewport so the menu stays
// visible on Jumia Arabic's wider layout viewport. v2.6.6: menu defaults to a draggable circle; «📌 ثبّت الدايرة» locks its
// movement and «🔓 حرّك الدايرة» unlocks it. v2.6.5: top bar sizes to the visual viewport so it stays fully visible on
// Jumia's wider layout viewport. v2.6.4: top bar spans the full viewport width (100vw) so it cannot render
// half-width on Jumia. v2.6.3: menu defaults to a fixed top bar (always visible) with a header button
// to switch to the floating draggable panel and back; a watchdog re-anchors the
// panel if it ever ends up off-screen. v2.6.2 kept the dragged panel inside the viewport so it cannot be
// dragged off-screen and disappear. v2.6.1 hides the Jumia FAQ/links/footer bottom block and restores the script
// icon if Jumia removes it. v2.6.0 ports the browser-copy updates: hide suggested/browsing-history sections
// and the Amazon footer, panel description removed, seller/auto-compare/live-sort
// options and favorites/watch/share/export buttons moved into Filters.
// app-only changes vs the browser copy: min discount 35% default + adjustable
// «أقل خصم» control in the Filters section + 3-column grid for single-column
// pages. The browser copy stays at a fixed 20% with no control/grid override.)
// the browser copy at ~/workspace/goals/egypt-deals-sorter-userscript/files/
// amazon-eg-auto-loader.user.js does NOT have Dream 2000 support yet)
(function () {
  'use strict';

  // ================= الموقع الحالي =================
  const HOST = location.hostname.toLowerCase();
  const SITE = HOST.includes('jumia') ? 'jumia' : HOST.includes('noon') ? 'noon' : HOST.includes('dream2000') ? 'dream2000' : 'amazon';
  const SITE_LABEL = { amazon: 'أمازون مصر', jumia: 'جوميا مصر', noon: 'نون مصر', dream2000: 'دريم 2000' }[SITE];
  const SITE_LABELS = { amazon: 'أمازون', jumia: 'جوميا', noon: 'نون', dream2000: 'دريم 2000' };
  const OTHER_SITES = ['amazon', 'jumia', 'noon', 'dream2000'].filter(s => s !== SITE);
  const SITE_ORIGIN = { amazon: 'https://www.amazon.eg', jumia: 'https://www.jumia.com.eg', noon: 'https://www.noon.com', dream2000: 'https://dream2000.com' };

  const MAX_PAGES = 400;
  // أقل خصم يتعرض — إعداد محفوظ بيتغير من «أقل خصم» في قسم الفلاتر
  // (الافتراضي 35% في نسخة التطبيق؛ سكريبت المتصفح لسه 20% ثابت).
  // القيمة المحفوظة بتتطبق بعد تعريف دوال التخزين تحت (loadMinDiscount).
  let MIN_DISCOUNT = 35;

  // صفحات العروض في أمازون (/deals و /whitefriday — صفحات الجمعة البيضاء):
  // كروتها من نوع dcl-product ومتوزعة على أقسام/كاروسيلات، ومبتدعمش ترقيم
  // صفحات (?page=N بترجّع نفس الـ HTML) — العروض الزيادة بتتحمل بزر
  // «اعرض المزيد من العروض» — فليها معاملة خاصة في التحميل والترتيب
  function isDealsPage() {
    return SITE === 'amazon' && /^\/(deals|whitefriday)(\/|$)/.test(location.pathname);
  }

  // صفحات قوائم المنتجات بس — الصفحة الرئيسية وصفحة المنتج مفيهومش علامات
  // ولا فلاتر عشان الشكل يفضل نضيف
  function isListingPage() {
    if (SITE !== 'amazon') return true;
    if (isDealsPage()) return true;
    return /^\/(s|b|gp\/browse\.html|gp\/goldbox|gp\/bestsellers|gp\/new-releases|gp\/movers-and-shakers)(\/|$)/.test(location.pathname) ||
      /[?&](k|node)=/.test(location.search);
  }

  // حالة التشغيل والفلاتر
  let isLoading = false, isScanning = false, stopRequested = false;
  let mainContainer = null; // الحاوية الرئيسية للمنتجات — مبتتشالش أبداً عشان التحميل يفضل شغال
  let amazonOnly = false, priceMin = null, priceMax = null, rating4 = false, realOnly = false, marketOnly = false;
  let hideSponsored = true;

  // ================= تخزين (GM مع بدائل) =================
  const memStore = {};
  function storeGet(key, def) {
    try {
      if (typeof GM_getValue === 'function') {
        const v = GM_getValue(key, undefined);
        if (v !== undefined && v !== null) return v;
      }
    } catch (e) { /* تجاهل */ }
    try {
      const v = localStorage.getItem('egDeals_' + key);
      if (v !== null) return v;
    } catch (e) { /* تجاهل */ }
    return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : def;
  }
  function storeSet(key, val) {
    try { if (typeof GM_setValue === 'function') GM_setValue(key, val); } catch (e) { /* تجاهل */ }
    try { localStorage.setItem('egDeals_' + key, val); } catch (e) { /* تجاهل */ }
    memStore[key] = val;
  }

  // زرار الطاقة: تعطيل السكريبت كله أو تشغيله — الحالة محفوظة
  function scriptEnabled() {
    return storeGet('scriptEnabledV1', '1') !== '0';
  }
  function setScriptEnabled(on) {
    storeSet('scriptEnabledV1', on ? '1' : '0');
  }
  function storeJSON(key, def) {
    const raw = storeGet(key, null);
    if (raw === null || raw === undefined) return def;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (e) { return def; }
  }
  function storeJSONSet(key, obj) { storeSet(key, JSON.stringify(obj)); }

  // أقل خصم: اقرأ القيمة المحفوظة (لو فيه) وطبّقها، وخزّن أي تغيير من الفلاتر
  function loadMinDiscount() {
    const v = parseInt(storeGet('minDiscountV1', '35'), 10);
    if (!isNaN(v) && v >= 0 && v <= 90) MIN_DISCOUNT = v;
  }
  function setMinDiscount(v) {
    const n = Math.max(0, Math.min(90, Math.round(v) || 0));
    MIN_DISCOUNT = n;
    storeSet('minDiscountV1', String(n));
    return n;
  }
  loadMinDiscount();

  // ================= أدوات مساعدة =================

  function toWesternDigits(s) {
    if (!s) return '';
    return String(s)
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  }

  function parsePrice(text) {
    if (!text) return null;
    let t = toWesternDigits(text);
    t = t.replace(/[^\d.,]/g, '');
    if (!t) return null;
    if (t.includes(',') && t.includes('.')) {
      t = t.replace(/,/g, '');
    } else if (t.includes(',') && !t.includes('.')) {
      const parts = t.split(',');
      const last = parts[parts.length - 1];
      if (last.length === 2 && parts.length === 2) t = t.replace(',', '.');
      else t = t.replace(/,/g, '');
    } else {
      t = t.replace(/,/g, '');
    }
    const n = parseFloat(t);
    return isNaN(n) ? null : n;
  }

  function parsePercent(text) {
    if (!text) return null;
    const t = toWesternDigits(text);
    const m = t.match(/(\d+(?:\.\d+)?)\s*%/);
    if (!m) return null;
    const n = parseFloat(m[1]);
    return isNaN(n) ? null : n;
  }

  function formatPercent(p) {
    if (p % 1 === 0) return Math.round(p) + '%';
    return p.toFixed(1) + '%';
  }

  function formatPrice(n) {
    if (n === null || n === undefined) return '';
    return Math.round(n).toLocaleString('en-US') + ' ج';
  }

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  function hashString(s) {
    let h = 0;
    s = String(s || '');
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return 'h' + Math.abs(h);
  }

  function absUrl(href, origin) {
    if (!href) return '';
    try { return new URL(href, origin || location.origin).toString(); } catch (e) { return href; }
  }

  function cleanUrl(u) {
    try { const x = new URL(u); x.search = ''; x.hash = ''; return x.toString(); } catch (e) { return u; }
  }

  function firstText(card, selectors) {
    for (const sel of selectors) {
      try {
        const el = card.querySelector(sel);
        if (!el) continue;
        const t = (el.getAttribute && el.tagName === 'IMG' ? el.getAttribute('alt') : el.textContent) || '';
        const clean = t.replace(/\s+/g, ' ').trim();
        if (clean.length > 2) return clean;
      } catch (e) { /* تجاهل */ }
    }
    return '';
  }

  // ================= تاريخ الأسعار =================
  const HISTORY_KEY = 'historyV1';
  let historyCache = null, historyDirty = false;

  function getHistory() {
    if (!historyCache) historyCache = storeJSON(HISTORY_KEY, {});
    return historyCache;
  }
  function recordPrice(pkey, price) {
    if (!pkey || !price) return;
    const h = getHistory();
    const now = Date.now();
    const arr = h[pkey] || [];
    const last = arr.length ? arr[arr.length - 1] : null;
    if (last && (now - last.t) < 6 * 3600 * 1000 && last.p === price) return;
    arr.push({ p: price, t: now });
    const cutoff = now - 90 * 24 * 3600 * 1000;
    h[pkey] = arr.filter(s => s.t > cutoff).slice(-40);
    historyDirty = true;
  }
  function saveHistory() {
    if (!historyDirty || !historyCache) return;
    storeJSONSet(HISTORY_KEY, historyCache);
    historyDirty = false;
  }
  // لازم يتنده قبل recordPrice عشان يقارن مع العينات القديمة بس
  function getDropInfo(pkey, price) {
    const arr = getHistory()[pkey] || [];
    if (!arr.length) return null;
    const last = arr[arr.length - 1];
    let drop = null;
    if (last && last.p > price) {
      const amt = last.p - price;
      const pct = amt / last.p;
      if (pct >= 0.05 && amt >= 10) drop = { amt: Math.round(amt), pct: pct };
    }
    let lowest = false;
    const prevMin = Math.min.apply(null, arr.map(s => s.p));
    if (price < prevMin) lowest = true;
    if (!drop && !lowest) return null;
    return { drop: drop, lowest: lowest };
  }

  // ================= المفضلة =================
  const FAVS_KEY = 'favsV1';
  function getFavs() { return storeJSON(FAVS_KEY, {}); }
  function saveFavs(f) { storeJSONSet(FAVS_KEY, f); }
  function isFav(pkey) { return !!getFavs()[pkey]; }
  function toggleFav(info) {
    const favs = getFavs();
    if (favs[info.key]) {
      delete favs[info.key];
    } else {
      favs[info.key] = {
        site: info.site, title: info.title, price: info.price, oldPrice: info.oldPrice,
        discount: info.discount, url: info.url, img: info.img || '', ts: Date.now()
      };
      const keys = Object.keys(favs);
      if (keys.length > 200) {
        keys.sort((a, b) => favs[a].ts - favs[b].ts);
        for (let i = 0; i < keys.length - 200; i++) delete favs[keys[i]];
      }
    }
    saveFavs(favs);
    return !!favs[info.key];
  }

  // ================= متابعة الأسعار =================
  const WATCH_KEY = 'watchV1';
  function getWatch() { return storeJSON(WATCH_KEY, {}); }
  function saveWatch(w) { storeJSONSet(WATCH_KEY, w); }
  function isWatched(pkey) { return !!getWatch()[pkey]; }
  function toggleWatch(info) {
    const watch = getWatch();
    if (watch[info.key]) {
      delete watch[info.key];
    } else {
      watch[info.key] = {
        site: info.site, title: info.title, price: info.price, oldPrice: info.oldPrice,
        discount: info.discount, url: info.url, img: info.img || '', ts: Date.now(),
        lastPrice: null, lastCheck: 0
      };
      const keys = Object.keys(watch);
      if (keys.length > 200) {
        keys.sort((a, b) => watch[a].ts - watch[b].ts);
        for (let i = 0; i < keys.length - 200; i++) delete watch[keys[i]];
      }
    }
    saveWatch(watch);
    return !!watch[info.key];
  }
  // تسجيل سعر جديد في سجل المنتج وحساب هل هو عرض حلو يستاهل تنبيه
  function recordWatchPrice(all, key, now) {
    const item = all[key];
    if (!item) return null;
    const history = Array.isArray(item.history) ? item.history : [];
    const prev = history.length ? history[history.length - 1].price : (item.lastPrice != null ? item.lastPrice : item.price);
    history.push({ ts: Date.now(), price: now });
    while (history.length > 50) history.shift();
    item.history = history;
    item.lastPrice = now;
    item.lastCheck = Date.now();
    const lowest = Math.min.apply(null, history.map(h => h.price));
    const dropPct = prev > 0 ? ((prev - now) / prev) * 100 : 0;
    const goodDeal = now < prev && (dropPct >= 5 || now <= lowest);
    return { prev: prev, dropPct: dropPct, lowest: lowest, goodDeal: goodDeal };
  }

  function showDealToast(text) {
    try {
      document.querySelector('#eg-deals-toast')?.remove();
      const toast = document.createElement('div');
      toast.id = 'eg-deals-toast';
      toast.textContent = text;
      toast.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#067d62;color:#fff;font-weight:800;font-size:14px;line-height:1.5;padding:12px 16px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:92vw;text-align:center;cursor:pointer;font-family:system-ui,sans-serif;';
      toast.addEventListener('click', () => { toast.remove(); openWatch(); });
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 15000);
    } catch (e) { /* تجاهل */ }
  }

  function updateWatchCount() {
    if (!watchListBtn) return;
    const all = getWatch();
    const n = Object.keys(all).length;
    const drops = Object.values(all).filter(f => f.lastPrice !== null && f.lastPrice !== undefined && f.lastPrice < f.price).length;
    watchListBtn.textContent = '👁️ المتابعة (' + n + ')' + (drops > 0 ? ' ⬇️' + drops : '');
  }

  // ================= كاش المقارنات (12 ساعة) =================
  const CMP_KEY = 'compareV1';
  let cmpCache = null;
  function getCmpCache() {
    if (!cmpCache) {
      cmpCache = storeJSON(CMP_KEY, {});
      const now = Date.now();
      let changed = false;
      Object.keys(cmpCache).forEach(k => {
        if (!cmpCache[k] || now - cmpCache[k].ts > 12 * 3600 * 1000) { delete cmpCache[k]; changed = true; }
      });
      if (changed) storeJSONSet(CMP_KEY, cmpCache);
    }
    return cmpCache;
  }

  // ================= طلب شبكة عابر للمواقع =================
  function gmGet(url, timeoutMs) {
    return new Promise(resolve => {
      if (typeof GM_xmlhttpRequest === 'function') {
        let done = false;
        const finish = v => { if (!done) { done = true; resolve(v); } };
        try {
          GM_xmlhttpRequest({
            method: 'GET', url: url, timeout: timeoutMs || 20000,
            headers: { 'Accept': 'text/html,application/xhtml+xml' },
            onload: res => finish(res.status >= 200 && res.status < 300 ? res.responseText : null),
            onerror: () => finish(null),
            ontimeout: () => finish(null),
            onabort: () => finish(null)
          });
          setTimeout(() => finish(null), (timeoutMs || 20000) + 2000);
        } catch (e) { finish(null); }
      } else {
        fetch(url, { credentials: 'omit' })
          .then(r => r.ok ? r.text() : null)
          .catch(() => null)
          .then(resolve);
      }
    });
  }

  // ================= قراءة الكروت (أمازون / جوميا / نون / دريم 2000) =================

  function getAsin(card) {
    const d = card.getAttribute && card.getAttribute('data-asin');
    if (d && /^[A-Z0-9]{10}$/.test(d.trim())) return d.trim();
    const a = card.querySelector ? card.querySelector('a[href*="/dp/"], a[href*="/gp/product/"]') : null;
    if (a) {
      const m = (a.getAttribute('href') || '').match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/);
      if (m) return m[1];
    }
    return d ? d.trim() : '';
  }

  // نسبة الخصم من كارت أمازون: من البادج المكتوب أو من حساب السعر قبل/بعد الخصم
  function getAmazonDiscount(card) {
    let percent = null;
    let current = null;
    let list = null;

    const badgeSelectors = [
      '.savingsPercentage', '.a-badge-text', '[data-a-badge-text]',
      '.s-coupon-highlight-color', 'span.a-color-price'
    ];
    for (const sel of badgeSelectors) {
      const els = card.querySelectorAll(sel);
      for (const el of els) {
        const p = parsePercent(el.textContent || '');
        if (p !== null && p > 0 && p < 100) percent = Math.max(percent || 0, p);
      }
    }
    if (percent === null) {
      const smallTexts = card.querySelectorAll('span, div');
      for (const el of smallTexts) {
        if (el.children.length === 0) {
          const txt = (el.textContent || '').trim();
          if (txt.length < 30 && txt.includes('%')) {
            const p = parsePercent(txt);
            if (p !== null && p > 0 && p < 100) { percent = Math.max(percent || 0, p); break; }
          }
        }
      }
      if (percent !== null && percent < 5) percent = null;
    }

    const priceEls = card.querySelectorAll('span.a-price:not(.a-text-price) > span.a-offscreen, span.a-price[data-a-size="xl"] > span.a-offscreen');
    for (const el of priceEls) {
      const v = parsePrice(el.textContent || '');
      if (v !== null && v > 0) { current = v; break; }
    }
    if (current === null) {
      const anyPrice = card.querySelector('span.a-price > span.a-offscreen');
      if (anyPrice) current = parsePrice(anyPrice.textContent || '');
    }

    const listSelectors = [
      'span.a-price.a-text-price > span.a-offscreen',
      'span[data-a-strike="true"] span.a-offscreen',
      '.a-text-price span.a-offscreen',
      'span.a-price.a-text-price'
    ];
    for (const sel of listSelectors) {
      const el = card.querySelector(sel);
      if (el) {
        const v = parsePrice(el.textContent || '');
        if (v !== null && v > 0) { list = v; break; }
      }
    }

    let finalPercent = 0;
    if (percent !== null) finalPercent = percent;
    if (current !== null && list !== null && list > current) {
      finalPercent = Math.max(finalPercent, ((list - current) / list) * 100);
    }
    return { percent: Math.round(finalPercent * 10) / 10, current, list };
  }

  function amazonInfo(card, origin) {
    const d = getAmazonDiscount(card);
    const title = firstText(card, ['h2 a span', 'h2 span', '.dcl-product-label', '.a-size-medium.a-color-base', 'a.a-link-normal span.a-size-base-plus', 'img.s-image', 'img']);
    let rating = null;
    const starEl = card.querySelector('[aria-label*="out of 5"], [aria-label*="من 5"]');
    if (starEl) {
      const m = (starEl.getAttribute('aria-label') || '').match(/(\d+(?:\.\d+)?)/);
      if (m) rating = parseFloat(m[1]);
    }
    const linkEl = card.querySelector('a[href*="/dp/"], a[href*="/gp/product/"]');
    const imgEl = card.querySelector('img.s-image, img');
    const id = getAsin(card) || hashString(title);
    return {
      site: 'amazon', id: id, key: 'amazon|' + id, title: title,
      price: d.current, oldPrice: d.list, discount: d.percent, rating: rating,
      url: linkEl ? cleanUrl(absUrl(linkEl.getAttribute('href'), origin)) : '',
      img: imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : ''
    };
  }

  function jumiaInfo(card, origin) {
    const title = firstText(card, ['h3.name', 'h3', 'img']);
    const text = card.textContent || '';
    let price = parsePrice((card.querySelector('.prc') || {}).textContent || '');
    if (price === null) {
      const m = toWesternDigits(text).match(/([\d,.]+)\s*جنيه/);
      if (m) price = parsePrice(m[1]);
    }
    let oldPrice = parsePrice((card.querySelector('.old') || {}).textContent || '');
    if (oldPrice === null && price !== null) {
      const nums = toWesternDigits(text).match(/[\d,]+\.\d{2}/g) || [];
      for (const n of nums) {
        const v = parsePrice(n);
        if (v !== null && v > price) { oldPrice = v; break; }
      }
    }
    let discount = parsePercent((card.querySelector('.bdg._dsct, ._dsct') || {}).textContent || '');
    if (discount === null) {
      const m = toWesternDigits(text).match(/-(\d+(?:\.\d+)?)\s*%/);
      if (m) discount = parseFloat(m[1]);
    }
    if (price !== null && oldPrice !== null && oldPrice > price) {
      discount = Math.max(discount || 0, ((oldPrice - price) / oldPrice) * 100);
    }
    let rating = null;
    const revEl = card.querySelector('.rev');
    if (revEl) {
      const m = (revEl.textContent || '').match(/(\d\.\d)/);
      if (m) rating = parseFloat(m[1]);
    }
    if (rating === null) {
      const starsIn = card.querySelector('.stars .in, .stars-in');
      if (starsIn && starsIn.style && starsIn.style.width) {
        const w = parseFloat(starsIn.style.width);
        if (!isNaN(w) && w > 0) rating = Math.round((w / 20) * 10) / 10;
      }
    }
    const linkEl = card.querySelector('a.core, a[href]');
    const href = linkEl ? linkEl.getAttribute('href') || '' : '';
    const imgEl = card.querySelector('img.img, img');
    let id = '';
    const idM = href.match(/-(\d+)\.html/);
    if (idM) id = idM[1];
    else if (card.getAttribute && card.getAttribute('data-sku')) id = card.getAttribute('data-sku');
    else id = hashString(title);
    return {
      site: 'jumia', id: id, key: 'jumia|' + id, title: title,
      price: price, oldPrice: oldPrice, discount: Math.round((discount || 0) * 10) / 10, rating: rating,
      url: href ? cleanUrl(absUrl(href, origin)) : '',
      img: imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : ''
    };
  }

  function noonInfo(card, origin) {
    const title = firstText(card, ['h2', 'img']);
    const text = toWesternDigits(card.textContent || '');
    // السعر الحالي: الرقم بعد EGP أو قبل "جنيه"
    let price = null, priceIdx = -1;
    let m = text.match(/EGP\s*([\d,]+(?:\.\d+)?)/i);
    if (m) { price = parsePrice(m[1]); priceIdx = m.index + m[0].length; }
    if (price === null) {
      m = text.match(/([\d,]+(?:\.\d+)?)\s*جنيه/);
      if (m) { price = parsePrice(m[1]); priceIdx = m.index + m[0].length; }
    }
    // السعر القديم: عنصر مشطوب أولاً، وبعدين أول رقم كبير بعد السعر الحالي
    let oldPrice = null;
    const strikeEl = card.querySelector('del, s, [data-qa*="old"], [style*="line-through"]');
    if (strikeEl) oldPrice = parsePrice(strikeEl.textContent || '');
    if (oldPrice === null && price !== null && priceIdx >= 0) {
      const after = text.slice(priceIdx);
      const nums = after.match(/[\d,]+(?:\.\d+)?/g) || [];
      for (const n of nums) {
        const v = parsePrice(n);
        if (v !== null && v >= price) { oldPrice = v; break; }
      }
    }
    // الخصم: "24% OFF" أو "خصم 24%" أو "-24%"
    let discount = null;
    m = text.match(/(\d+(?:\.\d+)?)\s*%\s*OFF/i) || text.match(/خصم\s*(\d+(?:\.\d+)?)\s*%/) || text.match(/-(\d+(?:\.\d+)?)\s*%/);
    if (m) discount = parseFloat(m[1]);
    if (price !== null && oldPrice !== null && oldPrice > price) {
      discount = Math.max(discount || 0, ((oldPrice - price) / oldPrice) * 100);
    }
    // التقييم: span فيه رقم عشري لوحده (زي "4.3")، أو نمط "4.3 1.1K" في النص
    let rating = null;
    const spans = card.querySelectorAll('span, div');
    for (const el of spans) {
      if (el.children.length !== 0) continue;
      const t = (el.textContent || '').trim();
      if (/^\d\.\d$/.test(t)) {
        const v = parseFloat(t);
        if (v >= 0 && v <= 5) { rating = v; break; }
      }
    }
    if (rating === null) {
      const rm = text.match(/(\d\.\d)\s+[\d.,]+[Kk]?\b/);
      if (rm) {
        const v = parseFloat(rm[1]);
        if (v >= 0 && v <= 5) rating = v;
      }
    }
    const linkEl = (card.tagName === 'A') ? card : card.querySelector('a[href*="/p/"], a[href]');
    const href = linkEl ? linkEl.getAttribute('href') || '' : '';
    const imgEl = card.querySelector('img');
    let id = '';
    const idM = href.match(/\/(N[0-9A-Z]+)\/p\//);
    if (idM) id = idM[1];
    else {
      const src = imgEl ? (imgEl.getAttribute('src') || '') : '';
      const pz = src.match(/pzsku\/([A-Z0-9]+)/);
      if (pz) id = pz[1];
    }
    if (!id) id = hashString(title);
    return {
      site: 'noon', id: id, key: 'noon|' + id, title: title,
      price: price, oldPrice: oldPrice, discount: Math.round((discount || 0) * 10) / 10, rating: rating,
      url: href ? cleanUrl(absUrl(href, origin)) : '',
      img: imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : ''
    };
  }

  // دريم 2000 (Shopify — تم التحقق من الـ HTML الحقيقي لصفحات المجموعات والبحث):
  // الكارت .product-card__wrapper، العنوان .product-card__title a (رابط واحد —
  // نص العنوان نفسه بيتكرر في tooltip جواه فبناخد الـ a مش العنصر كله)،
  // السعر الحالي .product-card__price span.price (أو .main-price لو مفيش خصم)،
  // والسعر القديم .compare-at-price. مفيش بادج نسبة خصم — النسبة بتتحسب.
  function dreamInfo(card, origin) {
    const title = firstText(card, ['.product-card__title a', '.product-card__title', 'img']);
    const priceEl = card.querySelector('.product-card__price .main-price')
      || card.querySelector('.product-card__price span.price');
    let price = priceEl ? parsePrice(priceEl.textContent || '') : null;
    if (price === null) {
      const dp = card.querySelector('[data-price]');
      if (dp) {
        const cents = parseInt(dp.getAttribute('data-price') || '', 10);
        if (!isNaN(cents) && cents > 0) price = cents / 100;
      }
    }
    const oldEl = card.querySelector('.compare-at-price');
    const oldPrice = oldEl ? parsePrice(oldEl.textContent || '') : null;
    let discount = 0;
    if (price !== null && oldPrice !== null && oldPrice > price) {
      discount = ((oldPrice - price) / oldPrice) * 100;
    }
    // التقييم: الكارت بيعرض عدد المراجعات بس "(0)" من غير قيمة نجوم — مفيش تقييم
    const rating = null;
    const linkEl = card.querySelector('a.link-product-variant[href], .product-card__title a[href], a[href*="/products/"]');
    const href = linkEl ? linkEl.getAttribute('href') || '' : '';
    const imgEl = card.querySelector('img.product-card__image, img');
    let id = '';
    const pidEl = card.querySelector('[data-product-id]');
    if (pidEl && pidEl.getAttribute('data-product-id')) id = pidEl.getAttribute('data-product-id');
    else {
      const hm = href.match(/\/products\/([^/?#]+)/);
      if (hm) id = hm[1];
    }
    if (!id) id = hashString(title);
    return {
      site: 'dream2000', id: id, key: 'dream2000|' + id, title: title,
      price: price, oldPrice: oldPrice, discount: Math.round(discount * 10) / 10, rating: rating,
      url: href ? cleanUrl(absUrl(href, origin)) : '',
      img: imgEl ? (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '') : ''
    };
  }

  function getCardInfo(card, site, origin) {
    if (site === 'jumia') return jumiaInfo(card, origin);
    if (site === 'noon') return noonInfo(card, origin);
    if (site === 'dream2000') return dreamInfo(card, origin);
    return amazonInfo(card, origin);
  }

  // تحقق سريع إن العنصر كارت منتج فعلاً (من غير استخراج كامل — عشان السرعة)
  function isValidCard(el, site) {
    if (!el || !el.querySelector) return false;
    if (site === 'amazon') return !!getAsin(el);
    if (site === 'jumia') return !!el.querySelector('.prc');
    if (site === 'dream2000') return !!el.querySelector('.product-card__title') && !!el.querySelector('.product-card__price');
    // نون: لازم عنوان h2 + سعر ظاهر
    if (!el.querySelector('h2')) return false;
    const t = el.textContent || '';
    return /EGP|جنيه|% OFF|خصم/i.test(t);
  }

  function getCardsFromDoc(doc, site, origin) {
    const selectors = site === 'amazon'
      ? ['div[data-component-type="s-search-result"]', '[data-component-type="s-deal-card"]', '.dcl-product', '.zg-item-immersion', 'div[data-asin]:not([data-asin=""])', 'li[data-asin]:not([data-asin=""])']
      : site === 'jumia'
        ? ['article.prd', 'article[class*="prd"]', 'article']
        : site === 'dream2000'
          ? ['.product-card__wrapper']
          : ['[data-qa="product-card"]', 'a[href*="/egypt-"][href*="/p/"]', 'a[href*="/p/"]'];
    const seen = new Set();
    let cards = [];
    selectors.forEach(sel => {
      let els = [];
      try { els = doc.querySelectorAll(sel); } catch (e) { /* تجاهل */ }
      els.forEach(el => {
        if (seen.has(el)) return;
        seen.add(el);
        if (!isValidCard(el, site)) return;
        cards.push(el);
      });
    });
    // شيل أي كارت جواه كارت تاني (عشان ما نعدّش المنتج مرتين)
    cards = cards.filter(c => !cards.some(o => o !== c && o.contains(c)));
    return cards;
  }

  // إخفاء أقسام السلع المقترحة («سلع أخرى قد تهمك» و«ذات صلة بالسلع التي
  // شاهدتها» و«استناداً إلى سجل الاستعراض الخاص بك» وترجماتهم الإنجليزية) —
  // بنخفي حاوية القسم كله، وبنستبعد كروته من getCards عشان متدخلش في
  // الترتيب أو المقارنة أو التصدير
  const HIDDEN_SECTION_PATTERNS = [
    /سلع\s+أ?خرى\s+قد\s+تهمك/,
    /ذات\s+صلة\s+بالسلع\s+التي\s+شاهدتها/,
    /استنادا\s+إ?لى\s+سجل\s+الاستعراض\s+الخاص\s+بك/,
    /other items you may like/i,
    /related to items you(?:'| ha)?ve viewed/i,
    /(?:based on|inspired by) your browsing history/i
  ];

  function normalizeSectionText(s) {
    // شيل التشكيل والتطويل عشان «استنادًا» و«استنادا» يطابقوا نفس النمط
    return String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim();
  }

  function findHiddenSectionTarget(el) {
    let target = el.closest('.a-carousel-container');
    if (target) return target;
    target = el.closest('[data-cel-widget]');
    if (target) return target;
    let node = el.parentElement;
    for (let i = 0; i < 7 && node; i++) {
      if (node.querySelector && node.querySelector('.a-carousel-container, [data-asin], a[href*="/dp/"]')) return node;
      node = node.parentElement;
    }
    return el.closest('section, .a-section') || el.parentElement;
  }

  function hideSectionFromElement(el) {
    const target = findHiddenSectionTarget(el);
    if (!target || target === document.body || target === document.documentElement) return;
    if (target.id === 'eg-deals-root' || target.id === 'eg-deals-grid') return;
    if (target.classList && target.classList.contains('s-main-slot')) return;
    if (target.querySelector && target.querySelector('#eg-deals-root')) return;
    // حماية: متخفيش حاوية ضخمة فيها نتائج البحث الأساسية
    if (target.querySelectorAll && target.querySelectorAll('div[data-component-type="s-search-result"]').length > 40) return;
    target.dataset.egHiddenSection = '1';
    target.style.setProperty('display', 'none', 'important');
  }

  // إخفاء الجزء الأسفل من صفحة أمازون: صندوق «مشاهدة التوصيات الخاصة بك»
  // وتذييل الصفحة كله (من «الرجوع للأعلى» لحد حقوق النشر)
  function hidePageFooter() {
    if (!scriptEnabled()) return;
    if (SITE === 'amazon') {
      document.querySelectorAll('#navFooter, #rhf').forEach(el => {
        el.dataset.egHiddenSection = '1';
        el.style.setProperty('display', 'none', 'important');
      });
      return;
    }
    if (SITE === 'jumia') hideJumiaBottom();
  }

  // إخفاء الجزء الأسفل من صفحة جوميا: قسم الأسئلة الشائعة وروابطه وتذييل
  // الصفحة كله وشريط ملفات تعريف الارتباط — من غير ما نمس قائمة المنتجات
  function hideJumiaBottom() {
    const hideEl = el => {
      if (!el || el === document.body || el === document.documentElement) return;
      if (el.id === 'eg-deals-root') return;
      if (el.querySelector && el.querySelector('#eg-deals-root, article.prd')) return;
      el.dataset.egHiddenSection = '1';
      el.style.setProperty('display', 'none', 'important');
    };
    document.querySelectorAll('footer').forEach(hideEl);
    const climbWithoutProducts = el => {
      let target = el;
      let node = el.parentElement;
      for (let i = 0; i < 8 && node && node !== document.body; i++) {
        if (node.querySelector && node.querySelector('article.prd')) break;
        target = node;
        node = node.parentElement;
      }
      return target;
    };
    const findByText = re => {
      let found = null;
      document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"],div,span,p').forEach(el => {
        if (found) return;
        if (el.closest && el.closest('#eg-deals-root')) return;
        const text = normalizeSectionText(el.textContent);
        if (text.length <= 120 && re.test(text)) found = el;
      });
      return found;
    };
    const faq = findByText(/ال[أا]سئلة الشائعة/);
    if (faq) hideEl(climbWithoutProducts(faq));
    const cookies = findByText(/ملفات تعريف الارتباط/);
    if (cookies) hideEl(climbWithoutProducts(cookies));
  }

  function hideRelatedSections() {
    if (!scriptEnabled()) return;
    try {
      hidePageFooter();
      const seen = new Set();
      const process = el => {
        if (!el || seen.has(el)) return;
        seen.add(el);
        hideSectionFromElement(el);
      };
      document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"],.a-carousel-heading,.a-carousel-header-row').forEach(h => {
        if (HIDDEN_SECTION_PATTERNS.some(p => p.test(normalizeSectionText(h.textContent)))) process(h);
      });
      // بحث بالنص نفسه — عنوان القسم ممكن يكون span أو div مش وسم عنوان
      if (document.body && document.createTreeWalker) {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            const parent = node.parentElement;
            if (!parent || parent.closest('#eg-deals-root, script, style, noscript')) return NodeFilter.FILTER_REJECT;
            const text = normalizeSectionText(node.nodeValue);
            if (text.length < 10 || !/(سلع|الاستعراض|browsing|items)/i.test(text)) return NodeFilter.FILTER_REJECT;
            return HIDDEN_SECTION_PATTERNS.some(p => p.test(text)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
          }
        });
        let node;
        while ((node = walker.nextNode())) process(node.parentElement);
      }
    } catch (e) { /* تجاهل */ }
  }

  function getCards() {
    return getCardsFromDoc(document, SITE, location.origin)
      .filter(c => !(c.closest && c.closest('[data-eg-hidden-section="1"]')));
  }

  // الحاوية اللي فيها أغلب الكروت (عشان نضيف الصفحات الجديدة ورا بعض فيها)
  // بعض المواقع بتغلّف كل كارت في div لوحده — فبنجرّب الأب، بعدين الجد، بعدين جد الجد،
  // وأول مستوى بيجمع 50%+ من الكروت هو الحاوية الصح
  function getMainParent() {
    const cards = getCards();
    if (!cards.length) return document.querySelector('div.s-main-slot') || document.body;
    for (let depth = 0; depth <= 2; depth++) {
      const counts = new Map();
      cards.forEach(c => {
        let anc = c;
        for (let i = 0; i <= depth; i++) {
          anc = anc.parentElement;
          if (!anc) break;
        }
        if (!anc || anc === document.body || anc === document.documentElement) return;
        counts.set(anc, (counts.get(anc) || 0) + 1);
      });
      let best = null, bestCount = 0;
      counts.forEach((n, p) => { if (n > bestCount) { bestCount = n; best = p; } });
      if (best && bestCount >= Math.max(2, cards.length * 0.5)) return best;
    }
    return cards[0].parentElement || document.body;
  }

  const cardInfoMap = new WeakMap();
  function getInfo(card) {
    let info = cardInfoMap.get(card);
    if (!info) {
      info = getCardInfo(card, SITE, location.origin);
      cardInfoMap.set(card, info);
    }
    return info;
  }

  // ================= البادجات وأزرار الكارت =================

  function badgeCss(bg) {
    return 'color:#fff;font-weight:800;font-size:12px;padding:3px 7px;border-radius:999px;' +
      'box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap;background:' + bg + ';';
  }
  function miniBtnCss() {
    return 'background:#fff;color:#131921;border:1px solid #d5d9d9;font-weight:800;font-size:12px;' +
      'padding:3px 7px;border-radius:999px;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.2);white-space:nowrap;';
  }

  function decorateCard(card) {
    if (card.dataset.egDone === '1') return getInfo(card);
    const info = getInfo(card);
    card.dataset.egDone = '1';
    card.dataset.egPrice = info.price !== null ? String(info.price) : '';
    card.dataset.egOld = info.oldPrice !== null ? String(info.oldPrice) : '';
    card.dataset.egDiscount = String(info.discount || 0);
    card.dataset.egRating = info.rating !== null ? String(info.rating) : '';
    card.dataset.egKey = info.key;

    // تاريخ السعر: احسب النزول قبل ما تسجّل السعر الحالي
    if (info.price) {
      info.dropInfo = getDropInfo(info.key, info.price);
      recordPrice(info.key, info.price);
    }

    try {
      const style = window.getComputedStyle(card);
      if (style.position === 'static') card.style.position = 'relative';
    } catch (e) { card.style.position = 'relative'; }

    const box = document.createElement('div');
    box.className = 'eg-controls';
    box.style.cssText = 'position:absolute;top:6px;right:6px;z-index:5;display:flex;flex-wrap:wrap;gap:4px;' +
      'justify-content:flex-end;max-width:92%;direction:rtl;font-family:system-ui,sans-serif;';
    // مهم: الكارت في نون هو رابط نفسه — وقّف النقر هنا عشان الأزرار متفتحش المنتج
    box.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });

    if (info.discount > 0) {
      const b = document.createElement('span');
      b.className = 'eg-badge-discount';
      b.textContent = 'خصم ' + formatPercent(info.discount);
      let bg = '#067d62';
      if (info.discount >= 50) bg = '#cc0c39';
      else if (info.discount >= 30) bg = '#e67a00';
      b.style.cssText = badgeCss(bg);
      box.appendChild(b);
    }

    if (info.dropInfo && info.dropInfo.drop) {
      const b = document.createElement('span');
      b.textContent = '⬇️ نزل ' + formatPrice(info.dropInfo.drop.amt);
      b.style.cssText = badgeCss('#1f7a1f');
      box.appendChild(b);
    } else if (info.dropInfo && info.dropInfo.lowest) {
      const b = document.createElement('span');
      b.textContent = '🏷️ أقل سعر سجّلناه';
      b.style.cssText = badgeCss('#7b5ea7');
      box.appendChild(b);
    }

    const stamp = document.createElement('span');
    stamp.className = 'eg-stamp';
    stamp.style.cssText = badgeCss('#565959');
    stamp.style.display = 'none';
    box.appendChild(stamp);

    const favBtn = document.createElement('button');
    favBtn.className = 'eg-btn-fav';
    favBtn.type = 'button';
    favBtn.textContent = isFav(info.key) ? '❤️' : '🤍';
    favBtn.style.cssText = miniBtnCss();
    favBtn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      const on = toggleFav(info);
      favBtn.textContent = on ? '❤️' : '🤍';
      updateFavCount();
    });
    box.appendChild(favBtn);

    const watchBtn = document.createElement('button');
    watchBtn.className = 'eg-btn-watch';
    watchBtn.type = 'button';
    watchBtn.title = 'متابعة السعر';
    watchBtn.textContent = isWatched(info.key) ? '🔔' : '👁️';
    watchBtn.style.cssText = miniBtnCss();
    watchBtn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      const on = toggleWatch(info);
      watchBtn.textContent = on ? '🔔' : '👁️';
      updateWatchCount();
    });
    box.appendChild(watchBtn);

    const cmpLine = document.createElement('div');
    cmpLine.className = 'eg-cmp-line';
    cmpLine.style.cssText = 'display:none;width:100%;background:rgba(255,255,255,.95);color:#131921;' +
      'font-size:11px;font-weight:700;padding:3px 6px;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.2);line-height:1.5;';
    box.appendChild(cmpLine);

    card.appendChild(box);
    return info;
  }

  function decorateCards(cards) {
    if (!scriptEnabled() || !isListingPage()) return;
    cards.forEach(c => {
      try { decorateCard(c); } catch (e) { /* تجاهل */ }
    });
    saveHistory();
  }

  // ================= الفلاتر والترتيب =================

  // فلتر البائع (أمازون بس): أمازون مش بيكتب اسم البائع في نتائج البحث، وروابط
  // فلتر البائع (p_6 / emi) اتجربت على amazon.eg ورجعت صفر نتائج حتى لمنتجات
  // Amazon Basics — فالفلتر بيعتمد على علامة برايم أو "الشحن من أمازون".
  function isAmazonCard(card) {
    try {
      if (card.querySelector('i.a-icon-prime, .a-icon-prime, [aria-label*="Prime"]')) return true;
    } catch (e) { /* تجاهل */ }
    const text = card.textContent || '';
    return /Ships from Amazon|Fulfilled by Amazon|Amazon Resale|Sold by Amazon|تشحن من أمازون|الشحن من أمازون|يباع من Amazon/i.test(text);
  }

  // onlyCards اختياري: لو اتمرر، الفلترة بتتطبق على الكروت دي بس (المحمّل
  // بيمرر الكروت الجديدة بس عشان ميلفّش على آلاف المنتجات مع كل صفحة)
  function isSponsoredCard(card) {
    try {
      const t = (card.getAttribute && card.getAttribute('data-component-type')) || '';
      if (/sponsored/i.test(t)) return true;
      const txt = card.textContent || '';
      return /\bSponsored\b|ممول|إعلان مدفوع/i.test(txt);
    } catch (e) { return false; }
  }

  function applyAllFilters(onlyCards) {
    if (!scriptEnabled() || !isListingPage()) return { total: 0, visible: 0 };
    const cards = onlyCards || getCards();
    let visible = 0;
    cards.forEach(card => {
      let show = true;
      if (card.dataset.egNoDiscount === '1') show = false;
      // أقل خصم: أخفي الكارت لو خصمه معروف وأقل من الحد الأدنى (أو من غير خصم)
      // — الكروت اللي لسه متقيّمتش (مفيش egDiscount) بتتعدّى من القاعدة دي،
      // والكروت المخفية هنا بترجع تظهر لو المستخدم قلّل الحد من الفلاتر
      if (show) {
        const dd = parseFloat(card.dataset.egDiscount || '');
        if (!isNaN(dd) && (!dd || dd < MIN_DISCOUNT)) show = false;
      }
      if (show && hideSponsored && isSponsoredCard(card)) show = false;
      if (show && SITE === 'amazon' && amazonOnly && !isAmazonCard(card)) show = false;
      if (show && (priceMin !== null || priceMax !== null)) {
        const p = parseFloat(card.dataset.egPrice || '');
        if (!isNaN(p)) {
          if (priceMin !== null && p < priceMin) show = false;
          if (priceMax !== null && p > priceMax) show = false;
        }
      }
      if (show && rating4) {
        const r = parseFloat(card.dataset.egRating || '');
        if (!isNaN(r) && r < 4) show = false;
      }
      if (show && realOnly && card.dataset.egVerdict === 'fake') show = false;
      if (show && marketOnly && card.dataset.egVerdict !== 'verified') show = false;
      card.style.display = show ? '' : 'none';
      if (show) visible++;
    });
    return { total: cards.length, visible: visible };
  }

  // شيل الكارت من الصفحة خالص — ولو الغلاف بتاعه بقى فاضي، شيله هو كمان
  // عشان ميسبش فراغ في الشبكة (نون بالذات بتغلّف كل كارت في div لوحده).
  // الحاوية الرئيسية نفسها مبتتشالش أبداً عشان التحميل يفضل شغال.
  function removeCard(card) {
    try {
      const parent = card.parentElement;
      card.remove();
      if (parent && parent !== mainContainer && parent !== document.body && parent !== document.documentElement && parent.children.length === 0) {
        parent.remove();
      }
    } catch (e) {
      try { card.style.display = 'none'; } catch (e2) { /* تجاهل */ }
    }
  }

  // ترتيب الكروت الظاهرة من أكبر خصم لأصغر خصم.
  // المشكلة اللي كانت موجودة: الكود القديم كان بيرتّب بس الكروت اللي أبوها المباشر
  // هو نفس الحاوية — لكن بعض المواقع (نون بالذات) بتغلّف كل كارت في div لوحده،
  // فكل كارت كان له أب مختلف والترتيب مكنش بيحرّك حاجة خالص.
  // الحل: بنجرّب مستويات الأسلاف (الأب، الجد، جد الجد) وأول مستوى بيجمع 50%+
  // من الكروت بنرتّب الوحدات جواه — والوحدة هي الكارت نفسه أو الغلاف بتاعه.
  function sortVisibleCards(visible) {
    for (let depth = 0; depth <= 2; depth++) {
      const groups = new Map();
      visible.forEach(card => {
        let container = card, unit = card;
        for (let i = 0; i <= depth; i++) {
          unit = container;
          container = container.parentElement;
          if (!container) break;
        }
        if (!container || container === document.body || container === document.documentElement) return;
        if (!groups.has(container)) groups.set(container, []);
        groups.get(container).push({ unit: unit, card: card, d: parseFloat(card.dataset.egDiscount || '0') });
      });
      let best = null;
      groups.forEach(items => { if (!best || items.length > best.length) best = items; });
      if (!best || best.length < Math.max(2, visible.length * 0.5)) continue;
      // تأكد إن الوحدات صغيرة (كل وحدة فيها كارت واحد تقريباً) — لو الحاوية عالية
      // أوي والوحدات كبيرة (كل وحدة فيها كروت كتير)، المستوى ده غلط ونجرّب غيره
      const uniqUnits = new Set(best.map(it => it.unit));
      if (uniqUnits.size < best.length * 0.8) continue;
      let moved = 0;
      groups.forEach((items, container) => {
        if (items.length < 2) return;
        const seenUnits = new Set();
        const uniq = items.filter(it => { if (seenUnits.has(it.unit)) return false; seenUnits.add(it.unit); return true; });
        if (uniq.length < 2) return;
        uniq.sort((a, b) => b.d - a.d);
        // حرّك بس الوحدات اللي مش في مكانها الصح — القايمة غالباً مرتبة أصلاً
        // (خصوصاً في الترتيب الحي)، فتحريك آلاف المنتجات كل مرة كان بيهنّج الصفحة.
        // الوحدة في مكانها الصح لو اللي قبلها في الصفحة هو نفس اللي قبلها في الترتيب.
        let prevUnit = null;
        uniq.forEach(it => {
          try {
            if (prevUnit === null) {
              // أول وحدة: لو في وحدة تانية من القايمة قبلها على طول، انقلها للأول
              if (it.unit.previousElementSibling && uniq.some(u => u.unit === it.unit.previousElementSibling)) {
                container.insertBefore(it.unit, container.firstChild);
                moved++;
              }
            } else if (it.unit.previousElementSibling !== prevUnit) {
              container.insertBefore(it.unit, prevUnit.nextSibling);
              moved++;
            }
          } catch (e) { /* تجاهل */ }
          prevUnit = it.unit;
        });
      });
      return moved > 0;
    }
    return false;
  }

  // صفحة العروض (/deals): الكروت متوزعة على أقسام وكاروسيلات كتير، فالترتيب
  // العادي جوه حاوية واحدة مينفعش — بنجمّع كل الكروت الظاهرة في شبكة واحدة
  // مرتبة من أكبر خصم لأصغر خصم، فوق أقسام العروض، وبنخفي الأقسام اللي فضيت
  function gatherDealsCards(visible) {
    try {
      if (!visible.length) return false;
      const sorted = visible.slice().sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
      let grid = document.getElementById('eg-deals-grid');
      if (!grid) {
        grid = document.createElement('div');
        grid.id = 'eg-deals-grid';
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;padding:10px 6px;';
        // حط الشبكة قبل أول قسم عروض في الصفحة
        let anchor = null;
        for (const c of sorted) {
          const s = c.closest ? c.closest('.dcl-container') : null;
          if (s) { anchor = s; break; }
        }
        if (anchor && anchor.parentElement) anchor.parentElement.insertBefore(grid, anchor);
        else document.body.appendChild(grid);
      }
      sorted.forEach(card => {
        const parent = card.parentElement;
        grid.appendChild(card);
        // شيل الغلاف الفاضي اللي كان حوالين الكارت (عنصر الكاروسيل)
        if (parent && parent !== grid && parent !== document.body && parent !== document.documentElement && parent.children.length === 0) {
          try { parent.remove(); } catch (e) { /* تجاهل */ }
        }
      });
      // أخفي أقسام العروض اللي فضيت بعد التجميع
      document.querySelectorAll('.dcl-container').forEach(sec => {
        if (!sec.querySelector('.dcl-product')) sec.style.display = 'none';
      });
      return true;
    } catch (e) {
      console.warn('[Egypt Deals] gather error', e);
      return false;
    }
  }

  // opts.sort === false: فلترة بس من غير إعادة ترتيب — الكروت بتفضل بترتيب
  // المتجر (الوضع الافتراضي — أسرع، والترتيب بيتعمل بزرار «رتّب حسب الخصم»)
  function sortByDiscount(opts) {
    if (!scriptEnabled()) return null;
    try {
      const cards = getCards();
      if (!cards.length) return null;
      marketOnly = false; // الترتيب بيرجّع عرض الكل
      decorateCards(cards);
      let hidden = 0;
      const visible = [];
      cards.forEach(card => {
        let d = parseFloat(card.dataset.egDiscount || '');
        if (isNaN(d)) {
          try {
            d = getInfo(card).discount || 0;
            card.dataset.egDiscount = String(d);
          } catch (e) { d = 0; }
        }
        // أخفي أي منتج من غير خصم أو خصمه أقل من الحد الأدنى — إخفاء مش إزالة
        // من الـ DOM، عشان لو المستخدم قلّل «أقل خصم» من الفلاتر، المنتجات
        // ترجع تظهر فوراً من غير ريفرش
        if (!d || d < MIN_DISCOUNT) {
          card.style.display = 'none';
          hidden++;
        } else {
          card.dataset.egNoDiscount = '';
          card.style.display = '';
          visible.push(card);
        }
      });
      // صفحة العروض: جمّع كل الكروت في شبكة واحدة مرتبة — الترتيب العادي
      // مينفعش مع الكروت المتوزعة على كاروسيلات
      if (opts && opts.sort === false) {
        // ترتيب مطفي: فلترة بس من غير إعادة ترتيب
      } else if (isDealsPage()) gatherDealsCards(visible);
      else sortVisibleCards(visible);
      applyAllFilters();
      detectAndApplyThreeCol();
      const shown = visible.filter(c => c.style.display !== 'none').length;
      return { sorted: shown, hidden: hidden };
    } catch (e) {
      console.warn('[Egypt Deals] sort error', e);
      return { sorted: 0, hidden: 0, error: true };
    }
  }

  // ================= شبكة 3 أعمدة =================
  // لو صفحة المنتجات بتتعرض في عمود واحد (منتج واحد في كل صف)، حوّلها
  // لشبكة 3 منتجات جنب بعض — بس لو الصفحة فعلاً عمود واحد؛ الصفحات اللي
  // أصلاً متعددة الأعمدة مبتتلمسش. القرار بيتقاس من أبعاد الكروت الفعلية
  // على الشاشة، والحاوية لازم تكون حاوية منتجات فعلاً (أغلب أبنائها
  // المباشرين وحدات منتجات) — غير كده بنتخطى بأمان من غير ما نخمّن.
  // صفحة العروض (/deals) مستثناة: gatherDealsCards بيعملها شبكة بنفسه.
  let threeColState = 'unknown'; // unknown | applied | skipped
  function injectThreeColCss() {
    if (document.getElementById('eg-3col-style')) return;
    const st = document.createElement('style');
    st.id = 'eg-3col-style';
    st.textContent =
      '.eg-3col{display:grid !important;grid-template-columns:repeat(3,minmax(0,1fr)) !important;gap:8px !important;}' +
      '.eg-3col>*{min-width:0 !important;width:auto !important;max-width:none !important;margin:0 !important;}' +
      '.eg-3col img{max-width:100% !important;height:auto !important;}';
    (document.head || document.documentElement).appendChild(st);
  }
  function detectAndApplyThreeCol() {
    try {
      if (threeColState === 'applied') return true;
      if (threeColState === 'skipped') return false;
      if (isDealsPage()) { threeColState = 'skipped'; return false; }
      // البنية (الحاوية والوحدات) من كل الكروت — حتى المخفية بالفلتر، لأنها
      // لسه أبناء الحاوية؛ والقياس من الكروت الظاهرة بس (المخفية أبعادها صفر)
      const allCards = getCards().filter(c => c.isConnected);
      const visibleSet = new Set(allCards.filter(c => c.style.display !== 'none'));
      if (visibleSet.size < 3) return false;
      // لاقي الحاوية والوحدات بنفس منطق الترتيب (أول مستوى بيجمع 50%+ من الكروت)
      for (let depth = 0; depth <= 2; depth++) {
        const groups = new Map();
        allCards.forEach(card => {
          let container = card, unit = card;
          for (let i = 0; i <= depth; i++) {
            unit = container;
            container = container.parentElement;
            if (!container) break;
          }
          if (!container || container === document.body || container === document.documentElement) return;
          if (!groups.has(container)) groups.set(container, []);
          groups.get(container).push({ unit: unit, card: card });
        });
        let best = null, bestContainer = null;
        groups.forEach((items, container) => { if (!best || items.length > best.length) { best = items; bestContainer = container; } });
        if (!best || best.length < Math.max(3, allCards.length * 0.5)) continue;
        const uniqUnits = new Set(best.map(it => it.unit));
        if (uniqUnits.size < best.length * 0.8) continue;
        // الحاوية لازم تكون حاوية منتجات فعلاً — أغلب أبنائها المباشرين وحدات منتجات
        const childEls = Array.from(bestContainer.children || []);
        const unitKids = childEls.filter(el => uniqUnits.has(el)).length;
        if (childEls.length && unitKids < childEls.length * 0.7) continue;
        // قيس الوحدات الظاهرة: عمود واحد لو كلها على نفس الخط الشمال ومتراصة رأسياً
        const visibleUnits = best.filter(it => visibleSet.has(it.card)).map(it => it.unit);
        const rects = [];
        for (const unit of visibleUnits.slice(0, 6)) {
          try { const r = unit.getBoundingClientRect(); if (r && r.width > 0) rects.push(r); } catch (e) { /* تجاهل */ }
        }
        if (rects.length < 3) continue;
        const lefts = rects.map(r => Math.round(r.left));
        const tops = rects.map(r => Math.round(r.top));
        const singleCol = (Math.max.apply(null, lefts) - Math.min.apply(null, lefts) <= 5) &&
          tops.every((t, i) => i === 0 || t > tops[i - 1] + 5);
        if (!singleCol) { threeColState = 'skipped'; return false; }
        injectThreeColCss();
        bestContainer.classList.add('eg-3col');
        threeColState = 'applied';
        return true;
      }
      return false;
    } catch (e) { return false; }
  }

  // ================= التنقل بين الصفحات =================

  function getPageParam() {
    if (SITE === 'amazon' && /\/(gp\/bestsellers|gp\/new-releases|gp\/movers-and-shakers)/.test(location.pathname)) return 'pg';
    return 'page';
  }

  function buildPageUrl(pageNum) {
    const url = new URL(location.href);
    url.searchParams.set(getPageParam(), String(pageNum));
    return url.toString();
  }

  function getCurrentPage() {
    const n = parseInt(new URL(location.href).searchParams.get(getPageParam()) || '1', 10);
    return isNaN(n) || n < 1 ? 1 : n;
  }

  // أكبر رقم صفحة ظاهر في روابط التنقل (لو معروف)
  // إجمالي عدد المنتجات في القسم من نص الموقع نفسه ("1-24 من أكثر من 7,000 النتائج")
  // أدق بكتير من تخمين عدد الصفحات من روابط التنقل — اللي ممكن يطلع رقم غلط
  // (روابط تانية في الصفحة فيها page= برقم صغير) ويخلي التقدّم 99% والفاضل 0 بدري
  function getTotalResults() {
    try {
      const txt = (document.body ? document.body.innerText : '') || '';
      // حوّل الأرقام العربية المشرقية (٠-٩) لأرقام عادية
      const norm = txt.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
      let m = null;
      if (SITE === 'dream2000') {
        // دريم 2000: العدد الكلي في عنصر مخفي <p id="FacetsProductCount">6291 منتجات</p>
        // (innerText مبيشوفش العناصر المخفية، فبنقراه من textContent مباشرة)
        const countEl = document.querySelector('#FacetsProductCount');
        if (countEl) {
          const n = parseInt(toWesternDigits(countEl.textContent || '').replace(/[^\d]/g, ''), 10);
          if (!isNaN(n) && n > 0) return n;
        }
        return null;
      }
      if (SITE === 'amazon') {
        m = norm.match(/من أكثر من\s*([\d,]+)\s*(?:النتائج|نتيجة)/) || norm.match(/من\s*([\d,]+)\s*(?:النتائج|نتيجة)/) || norm.match(/of\s+(?:over\s+)?([\d,]+)\s+results/i);
      } else {
        // جوميا ونون: "1,234 منتج" — بشرط الرقم ميكونش صغير عشان ميلقطش عنوان منتج
        m = norm.match(/([\d,]+)\s*منتج(?!ات)/) || norm.match(/([\d,]+)\s*products?\b/i);
        if (m) {
          const n = parseInt(m[1].replace(/,/g, ''), 10);
          if (isNaN(n) || n < 10) return null;
          return n;
        }
        return null;
      }
      if (m) {
        const n = parseInt(m[1].replace(/,/g, ''), 10);
        if (n > 0) return n;
      }
    } catch (e) { /* تجاهل */ }
    return null;
  }

  function getMaxPageFromPagination() {
    let max = 1;
    // دور جوه حاوية التنقل بس لو موجودة — عشان روابط تانية في الصفحة
    // (فلاتر أو "شوف الكل") برقم page متبوّظش العدد الكلي
    const nav = document.querySelector('.s-pagination-container, .s-pagination, ul.a-pagination, .pg-w, .pagination, [data-qa="pagination"]');
    (nav || document).querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href') || '';
      const m = href.match(/[?&](?:page|pg)=(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > max && n <= 1000) max = n;
      }
      const cls = (a.getAttribute('class') || '').toLowerCase();
      if (cls.includes('pagin') || cls.includes('pg')) {
        const t = (a.textContent || '').trim();
        if (/^\d{1,3}$/.test(t)) {
          const n = parseInt(t, 10);
          if (n > max && n <= 1000) max = n;
        }
      }
    });
    // جوميا: نص زي "1/50" في منطقة التنقل
    const pgEl = document.querySelector('.pg-w, .pagination');
    if (pgEl) {
      const mm = (pgEl.textContent || '').match(/(\d+)\s*\/\s*(\d+)/);
      if (mm) {
        const n = parseInt(mm[2], 10);
        if (n > max) max = n;
      }
    }
    return max;
  }

  function isBlockedHTML(html) {
    return /validateCaptcha|Robot Check|Enter the characters you see|automated access to Amazon data|To discuss automated access/i.test(html);
  }

  function isNoResultsPage() {
    if (getCards().length > 0) return false;
    const t = document.body ? (document.body.innerText || '') : '';
    return /لا توجد نتائج|No results for|لم نعثر على نتائج|No results found|لم يتم العثور/i.test(t);
  }

  // ================= تحميل كل الصفحات =================

  let statusEl, loadBtn, sortBtn, scanBtn, stopBtn, favsBtn, watchListBtn;
  let progWrap, progBar, progText;

  function setStatus(msg, isError) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.style.color = isError ? '#b12704' : '#565959';
  }

  // أرقام بفواصل آلاف (7,000) عشان تتقري بسهولة
  function fmt(n) {
    try { return Number(n).toLocaleString('en-US'); } catch (e) { return String(n); }
  }

  // شريط تقدّم التحميل: نسبة مئوية + عدد المنتجات اللي اتبحثت واللي فاضلة
  // (pct أو remaining أو total ممكن يبقوا null لو عدد النتائج الكلي مش معروف)
  function setProgress(pct, searched, remaining, total) {
    if (!progWrap) return;
    progWrap.style.display = 'block';
    progBar.style.width = (pct === null || pct === undefined) ? '0%' : Math.max(0, Math.min(100, pct)) + '%';
    let t;
    if (total) {
      t = 'تم البحث في ' + fmt(searched) + ' من ~' + fmt(total) + ' منتج';
    } else {
      t = 'تم البحث في ' + fmt(searched) + ' منتج';
    }
    if (remaining !== null && remaining !== undefined) t += ' • فاضل ~' + fmt(remaining) + ' منتج';
    if (pct !== null && pct !== undefined) t += ' • ' + pct + '%';
    progText.textContent = t;
  }

  function setBusyUI(busy, kind) {
    if (loadBtn) {
      loadBtn.disabled = busy;
      loadBtn.style.opacity = busy ? '0.6' : '1';
      if (kind === 'load') loadBtn.textContent = busy ? 'جارٍ التحميل... ⏳' : '▶️ حمّل كل الصفحات';
    }
    if (scanBtn) {
      scanBtn.disabled = busy;
      scanBtn.style.opacity = busy ? '0.6' : '1';
      if (kind === 'scan') scanBtn.textContent = busy ? 'جارٍ المقارنة... ⏳' : '🏆 أقوى عروض السوق';
    }
    if (sortBtn) { sortBtn.disabled = busy; sortBtn.style.opacity = busy ? '0.6' : '1'; }
    if (stopBtn) {
      stopBtn.style.display = busy ? 'block' : 'none';
      if (busy) {
        stopBtn.disabled = false;
        stopBtn.textContent = '⏹️ إيقاف';
      }
    }
  }

  async function fetchPageCards(url) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Accept': 'text/html,application/xhtml+xml' }
    });
    if (!res.ok) return { status: res.status, cards: [] };
    const html = await res.text();
    if (SITE === 'amazon' && isBlockedHTML(html)) return { status: 0, blocked: true, cards: [] };
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const cards = getCardsFromDoc(doc, SITE, location.origin);
    return { status: res.status, cards: cards };
  }

  // بديل لنون لو الصفحة رجعت من غير كروت (صفحة تفاعلية): حمّلها في iframe مخفي
  // واستنى لحد ما الكروت تترسم، وبعدين اسحبها
  function fetchNoonCardsViaIframe(url) {
    return new Promise(resolve => {
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:420px;height:700px;visibility:hidden;';
      let settled = false;
      const finish = cards => {
        if (settled) return;
        settled = true;
        try { iframe.remove(); } catch (e) { /* تجاهل */ }
        resolve(cards || []);
      };
      const timer = setTimeout(() => finish([]), 15000);
      iframe.onload = () => {
        const started = Date.now();
        const poll = setInterval(() => {
          let cards = [];
          try {
            const idoc = iframe.contentDocument;
            if (idoc) cards = getCardsFromDoc(idoc, 'noon', location.origin);
          } catch (e) { /* تجاهل */ }
          if (cards.length) {
            clearInterval(poll);
            clearTimeout(timer);
            finish(cards.map(c => document.importNode(c, true)));
          } else if (Date.now() - started > 12000) {
            clearInterval(poll);
            finish([]);
          }
        }, 600);
      };
      iframe.onerror = () => finish([]);
      document.body.appendChild(iframe);
      iframe.src = url;
    });
  }

  // زر "اعرض المزيد من العروض" في صفحات العروض: بيتحمل بجافاسكربت وملوش
  // ترقيم صفحات — فالمحمّل بيلاقيه ويدوس عليه تلقائياً لحد ما كل العروض تتحمل.
  // البحث بالنص أولاً (أدق — الكلاسات بتتغير)، وبعدين بالكلاس كبديل.
  // ملحوظة: فيه زر تاني شبهه للكوبونات ("عرض المزيد من الكوبونات") — بنتجنبه.
  function findLoadMoreButton() {
    const all = document.querySelectorAll('button, a, [role="button"]');
    for (const el of all) {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (/اعرض المزيد من العروض|Show more deals/i.test(t)) {
        if (el.disabled) continue;
        if (el.offsetParent !== null || el.getClientRects().length) return el;
      }
    }
    const byClass = document.querySelectorAll('[class*="load-more"]');
    for (const el of byClass) {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (/كوبون|coupon/i.test(t)) continue;
      if (el.disabled) continue;
      if (el.offsetParent !== null || el.getClientRects().length) return el;
    }
    return null;
  }

  async function loadAllPages() {
    if (!scriptEnabled()) { setStatus('السكريبت متعطل — دوس ▶️ تشغيل عشان يشتغل.', true); return; }
    if (isLoading || isScanning) return;
    const container = getMainParent();
    mainContainer = container; // عشان إزالة الكروت متشيلش الحاوية نفسها
    const firstCards = getCards();
    if (!firstCards.length) {
      setStatus('مفيش منتجات في الصفحة دي. افتح قسم أو صفحة بحث الأول.', true);
      return;
    }

    decorateCards(firstCards);
    const existingKeys = new Set(firstCards.map(c => c.dataset.egKey).filter(Boolean));
    const detectedMax = getMaxPageFromPagination();
    const totalProducts = getTotalResults(); // إجمالي النتائج من نص الموقع ("من أكثر من 7,000 النتائج")
    const currentPage = getCurrentPage();

    isLoading = true;
    stopRequested = false;
    autoCmpStop = false; // المقارنة التلقائية بتفضل شغالة أثناء التحميل — لحظية على كل منتج أول ما يظهر
    setBusyUI(true, 'load');

    let added = 0;
    let skipped = 0; // منتجات اتشالت من غير ما تتضاف (من غير خصم أو خصم أقل من الحد الأدنى)
    let pagesDone = 0;
    let blocked = false;
    let consecutiveEmpty = 0;
    let noonUseIframe = false;
    let noonIframeTried = false;
    let lastLiveSort = 0;
    let loadMoreClicks = 0; // مرات الضغط على زر "اعرض المزيد من العروض"
    let loadMoreAdded = 0; // منتجات جديدة اتحمّلت من الزر ده

    // تقدير المنتجات الفاضلة — من عدد النتائج نفسه لو معروف، وإلا من روابط التنقل
    function estimateRemaining() {
      if (totalProducts) return Math.max(0, totalProducts - existingKeys.size);
      if (detectedMax <= 1) return null;
      const avg = existingKeys.size / (pagesDone + 1); // الصفحة الأولى + اللي خلصت
      return Math.max(0, Math.round(detectedMax * avg) - existingKeys.size);
    }

    // نسبة التقدّم من المنتجات (اتبحث كام من كام) — أدق من نسبة الصفحات
    function computePct() {
      if (totalProducts) return Math.min(99, Math.round((existingKeys.size / totalProducts) * 100));
      if (detectedMax > 1) return Math.min(99, Math.round((pagesDone / detectedMax) * 100));
      return null;
    }

    setStatus('ببدأ تحميل الصفحات من صفحة ' + (currentPage + 1) + '...');
    setProgress(0, existingKeys.size, estimateRemaining(), totalProducts);

    // صفحات العروض: مفيش ترقيم صفحات — العروض الزيادة بتتحمل بزر
    // "اعرض المزيد من العروض"، فدوس عليه تلقائياً لحد ما كل العروض تتحمل
    // (الزرار بيختفي لما تخلص). من غير ترتيب هنا — الترتيب النهائي بعد
    // التحميل بيجمع كل حاجة مرة واحدة.
    if (isDealsPage()) {
      let noGrowth = 0;
      while (!stopRequested && loadMoreClicks < 100) {
        const btn = findLoadMoreButton();
        if (!btn) break;
        const beforeLen = getCards().length;
        setStatus('بضغط «اعرض المزيد من العروض»... (' + beforeLen + ' منتج في الصفحة لحد دلوقتي)');
        setProgress(computePct(), existingKeys.size, estimateRemaining(), totalProducts);
        try { btn.scrollIntoView({ block: 'center' }); } catch (e) { /* تجاهل */ }
        try { btn.click(); } catch (e) { break; }
        loadMoreClicks++;
        // استنى لحد ما منتجات جديدة تظهر (لحد 8 ثواني لكل ضغطة)
        let grew = false;
        for (let w = 0; w < 16 && !stopRequested; w++) {
          await sleep(500);
          if (getCards().length > beforeLen) { grew = true; break; }
          // الزرار اختفى ومفيش جديد بعد 4 ثواني — غالباً دي آخر دفعة
          if (w >= 7 && !findLoadMoreButton()) break;
        }
        if (stopRequested) break;
        if (!grew) {
          noGrowth++;
          if (noGrowth >= 2) break;
          continue;
        }
        noGrowth = 0;
        // زخرف الكل (القديم متزخرف أصلاً فبيتخطى) وبعدين سجّل الجديد
        decorateCards(getCards());
        const fresh = [];
        getCards().forEach(c => {
          const k = c.dataset.egKey;
          if (k && !existingKeys.has(k)) { existingKeys.add(k); fresh.push(c); }
        });
        loadMoreAdded += fresh.length;
        enqueueForCompare(fresh); // قارن المنتجات الجديدة لحظياً أول ما تظهر
        applyAllFilters(fresh);
        setProgress(computePct(), existingKeys.size, estimateRemaining(), totalProducts);
      }
    }

    for (let p = currentPage + 1; p <= MAX_PAGES; p++) {
      if (stopRequested) break;
      // عدد الصفحات الكلي من عدد النتائج نفسه أدق من روابط التنقل
      const avgPerPage = existingKeys.size / (pagesDone + 1);
      const totalPagesEst = totalProducts ? Math.ceil(totalProducts / avgPerPage) : detectedMax;
      const totalLabel = totalPagesEst > 1 ? ' من ~' + totalPagesEst : '';
      setStatus('بحمّل صفحة ' + p + totalLabel + '... (' + getCards().length + ' منتج بخصم ' + MIN_DISCOUNT + '%+ في الصفحة لحد دلوقتي)');
      setProgress(computePct(), existingKeys.size, estimateRemaining(), totalProducts);

      try {
        let newCards = [];
        if (SITE === 'noon' && noonUseIframe) {
          newCards = await fetchNoonCardsViaIframe(buildPageUrl(p));
        } else {
          const r = await fetchPageCards(buildPageUrl(p));
          if (r.blocked) { blocked = true; break; }
          if (r.status === 429 || r.status === 503) { blocked = true; break; }
          if (!r.cards.length && r.status !== 200) {
            consecutiveEmpty++;
            if (consecutiveEmpty >= 2) break;
            continue;
          }
          newCards = r.cards;
          // نون: لو الـ fetch رجّع صفحة فاضية، جرّب الـ iframe مرة واحدة
          if (SITE === 'noon' && !newCards.length && !noonIframeTried) {
            noonIframeTried = true;
            setStatus('صفحة ' + p + ' محتاجة تحميل تفاعلي — بجرب طريقة تانية...');
            newCards = await fetchNoonCardsViaIframe(buildPageUrl(p));
            if (newCards.length) noonUseIframe = true;
          }
        }

        if (!newCards.length) {
          consecutiveEmpty++;
          if (consecutiveEmpty >= 2) break;
          continue;
        }

        const frag = document.createDocumentFragment();
        let pageAdded = 0;
        const appended = [];
        const keysBefore = existingKeys.size;
        newCards.forEach(card => {
          const info = getCardInfo(card, SITE, location.origin);
          if (!info.key || existingKeys.has(info.key)) return;
          existingKeys.add(info.key);
          // متضيفش للصفحة أصلاً أي منتج من غير خصم أو خصمه أقل من الحد الأدنى —
          // كده الـ DOM بيفضل خفيف والترتيب والفلترة أسرع بكتير
          if (!info.discount || info.discount < MIN_DISCOUNT) { skipped++; return; }
          card.querySelectorAll('img[data-src]').forEach(img => {
            if (!img.src && img.dataset.src) {
              // حمّل الصورة بس لما تقرّب من الشاشة — عشان آلاف الصور متتقلش الصفحة
              try { img.loading = 'lazy'; } catch (e) { /* تجاهل */ }
              img.src = img.dataset.src;
            }
          });
          frag.appendChild(card);
          appended.push(card);
          pageAdded++;
        });
        // لو الصفحة مفيهاش أي منتج جديد (نفس المنتجات بتتكرر — زي صفحة
        // العروض /deals اللي بتتجاهل رقم الصفحة وبترجّع نفس الـ HTML كل مرة)،
        // اعتبرها صفحة فاضية عشان التحميل يقف بدل ما يلف على مئات الصفحات
        // المكررة — ومتتحسبش كصفحة اتحمّلت
        if (existingKeys.size === keysBefore) {
          consecutiveEmpty++;
          if (consecutiveEmpty >= 2) break;
          continue;
        }
        consecutiveEmpty = 0;
        container.appendChild(frag);
        decorateCards(appended);
        enqueueForCompare(appended); // قارن المنتجات الجديدة لحظياً أول ما تظهر
        applyAllFilters(appended);
        // ترتيب حي (لو مفعّل): رتّب اللي اتحمّل لحد دلوقتي عشان أكبر خصم
        // يفضل فوق وانت بتحمّل — من غير ما توقف وتدوس "رتّب". الفاصل بيطول
        // كل ما عدد المنتجات يكبر، عشان الترتيب ميتقلش الصفحة مع الآلاف.
        // لو الترتيب التلقائي مطفي (الافتراضي)، بنعمل فلترة بس (شيل الضعيف)
        // من غير إعادة ترتيب — المنتجات بتتضاف على طول بترتيب المتجر (أسرع).
        const liveInterval = existingKeys.size > 3000 ? 10000 : existingKeys.size > 1000 ? 5000 : 2000;
        if (Date.now() - lastLiveSort > liveInterval) {
          lastLiveSort = Date.now();
          try { sortByDiscount(liveSortEnabled() ? undefined : { sort: false }); } catch (e) { /* تجاهل */ }
        }
        added += pageAdded;
        pagesDone++;
        await sleep(700 + Math.random() * 500);
      } catch (e) {
        consecutiveEmpty++;
        if (consecutiveEmpty >= 2) break;
      }
    }

    isLoading = false;
    setBusyUI(false, 'load');

    // رتّب كل اللي اتحمّل من أكبر خصم لأصغر خصم (لو الترتيب التلقائي مفعّل)،
    // أو فلتر بس من غير ترتيب — وشيل اللي من غير خصم أو خصمه أقل من الحد الأدنى
    const liveSort = liveSortEnabled();
    const sorted = sortByDiscount(liveSort ? undefined : { sort: false });

    let msg = 'تم ✅ — اتحمّلت ' + pagesDone + ' صفحة (' + added + ' منتج جديد بخصم ' + MIN_DISCOUNT + '%+)، وإجمالي المنتجات في الصفحة دلوقتي: ' + getCards().length + '.';
    if (sorted) {
      msg += liveSort
        ? ' اترتّبوا من أكبر خصم لأصغر خصم (' + sorted.sorted + ' منتج عليهم خصم)'
        : ' بترتيب المتجر من غير ترتيب (' + sorted.sorted + ' منتج عليهم خصم)';
      const removed = skipped + sorted.hidden;
      if (removed > 0) msg += '، واتخفى ' + removed + ' منتج من غير خصم أو خصم أقل من ' + MIN_DISCOUNT + '% (بيظهروا تاني لو قلّلت «أقل خصم» من الفلاتر).';
      else msg += '.';
    }
    if (blocked) msg += ' ⚠️ ' + SITE_LABEL + ' وقف الطلبات مؤقتاً — المنتجات اللي اتحمّلت موجودة، وجرّب تكمّل بعد شوية.';
    if (stopRequested) msg += ' ⏹️ وقفت التحميل يدوياً.';
    if (pagesDone === 0 && !blocked && !stopRequested) {
      msg = 'مفيش صفحات تانية — دي كل المنتجات في القسم ده.' + (sorted ? (liveSort ? ' واترتّبوا من أكبر خصم لأصغر خصم.' : ' بترتيب المتجر من غير ترتيب.') : '');
      if (isDealsPage() && liveSort) msg += ' (صفحة العروض مفيهاش ترقيم صفحات — كل عروضها اتجمعت فوق في شبكة مرتبة.)';
    }
    if (loadMoreClicks > 0) msg += ' ودست زر «اعرض المزيد من العروض» ' + loadMoreClicks + ' مرة، واتحمّل ' + loadMoreAdded + ' منتج زيادة.';
    setStatus(msg);
    // حدّث شريط التقدّم بالأرقام النهائية (100% لو التحميل كمّل للآخر)
    if (stopRequested || blocked) {
      setProgress(computePct(), existingKeys.size, estimateRemaining(), totalProducts);
    } else {
      setProgress(100, existingKeys.size, null, totalProducts);
    }
    // بعد التحميل: قارن المنتجات الجديدة تلقائياً وحط أختام "أرخص سعر" على الكروت
    setTimeout(() => { try { autoCompareCards(); } catch (e) {} }, 800);
  }

  // ================= المقارنة عبر المواقع + التحقق من الخصم الحقيقي =================

  const SEARCH_URL = {
    amazon: q => 'https://www.amazon.eg/s?k=' + encodeURIComponent(q),
    jumia: q => 'https://www.jumia.com.eg/catalog/?q=' + encodeURIComponent(q),
    noon: q => 'https://www.noon.com/egypt-en/search?q=' + encodeURIComponent(q),
    dream2000: q => 'https://dream2000.com/search?q=' + encodeURIComponent(q) + '&type=product'
  };

  // نون بتعتمد على جافاسكربت — لو صفحة البحث رجعت من غير كروت في الـ HTML،
  // دور على بيانات المنتجات في الـ JSON المضمّن (__NEXT_DATA__) أو بالـ regex
  function parseNoonJson(html) {
    const out = [];
    try {
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (m) {
        const data = JSON.parse(m[1]);
        const found = [];
        (function walk(o, depth) {
          if (!o || depth > 8 || found.length >= 20) return;
          if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
          if (typeof o === 'object') {
            const name = o.name || o.title || o.product_name;
            const price = (o.price !== undefined) ? o.price : (o.salePrice !== undefined ? o.salePrice : (o.sale_price !== undefined ? o.sale_price : o.currentPrice));
            if (typeof name === 'string' && name.length > 8 && typeof price === 'number' && price > 0) {
              found.push({ title: name, price: price, url: '' });
            }
            Object.values(o).forEach(x => walk(x, depth + 1));
          }
        })(data, 0);
        return found.slice(0, 5);
      }
    } catch (e) { /* تجاهل */ }
    try {
      const re = /"name"\s*:\s*"([^"]{10,150})"[^}]{0,500}?"price"\s*:\s*([\d.]+)/g;
      let mm;
      while ((mm = re.exec(html)) && out.length < 5) {
        const p = parseFloat(mm[2]);
        if (p > 0) out.push({ title: mm[1], price: p, url: '' });
      }
    } catch (e) { /* تجاهل */ }
    return out;
  }

  async function searchSite(site, query) {
    const html = await gmGet(SEARCH_URL[site](query));
    if (!html) return [];
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const cards = getCardsFromDoc(doc, site, SITE_ORIGIN[site]);
    const results = cards.slice(0, 5)
      .map(c => getCardInfo(c, site, SITE_ORIGIN[site]))
      .filter(r => r.price !== null && r.title);
    if (!results.length && site === 'noon') return parseNoonJson(html);
    return results;
  }

  const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'new', 'a', 'an', 'of', 'to', 'by', 'من', 'في', 'مع', 'على', 'إلى', 'و', 'أو']);
  function titleTokens(t) {
    return (t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1 && !STOPWORDS.has(w));
  }
  function titleSimilarity(a, b) {
    const ta = titleTokens(a), tb = titleTokens(b);
    if (!ta.length || !tb.length) return 0;
    const sa = new Set(ta), sb = new Set(tb);
    let inter = 0;
    sa.forEach(w => { if (sb.has(w)) inter++; });
    const union = new Set(ta.concat(tb)).size;
    let j = union ? inter / union : 0;
    const na = ta.join(' '), nb = tb.join(' ');
    if (na && nb && (na.includes(nb) || nb.includes(na))) j = Math.max(j, 0.85);
    return j;
  }
  function queryFromTitle(title) {
    return titleTokens(title).slice(0, 6).join(' ');
  }

  async function compareProduct(info) {
    const cache = getCmpCache();
    const ck = info.site + '|' + info.id;
    const hit = cache[ck];
    if (hit && Date.now() - hit.ts < 12 * 3600 * 1000) return hit.result;
    const query = queryFromTitle(info.title);
    const result = {};
    if (!query) return result;
    for (const site of OTHER_SITES) {
      try {
        const results = await searchSite(site, query);
        let best = null, bestSim = 0;
        results.forEach(r => {
          const s = titleSimilarity(info.title, r.title);
          if (s > bestSim) { bestSim = s; best = r; }
        });
        if (best && bestSim >= 0.45) {
          result[site] = { price: best.price, url: best.url, sim: Math.round(bestSim * 100) / 100, title: best.title };
        }
      } catch (e) { /* تجاهل */ }
      await sleep(400);
    }
    cache[ck] = { ts: Date.now(), result: result };
    storeJSONSet(CMP_KEY, cache);
    return result;
  }

  // الحكم على الخصم: حقيقي (أرخص من السوق) / مشكوك فيه (السعر قبل الخصم مبالغ فيه) / عادي
  // هل سعر المنتج هنا هو الأرخص (أو مساوي للأرخص) مقارنة بالمواقع التانية؟
  function isCheapestVsMarket(info, cmp) {
    const prices = Object.values(cmp).map(c => c.price).filter(p => typeof p === 'number' && p > 0);
    if (!prices.length || !info.price) return false;
    return info.price <= Math.min.apply(null, prices);
  }

  function verdictFor(info, cmp) {
    const prices = Object.values(cmp).map(c => c.price).filter(p => typeof p === 'number' && p > 0);
    if (!prices.length || !info.price) return { verdict: 'unknown', marketMin: null };
    const marketMin = Math.min.apply(null, prices);
    const inflated = info.oldPrice && info.oldPrice > marketMin * 1.10;
    const cheaper = info.price < marketMin * 0.98;
    if (inflated) return { verdict: 'fake', marketMin: marketMin };
    if (cheaper) return { verdict: 'verified', marketMin: marketMin };
    return { verdict: 'ok', marketMin: marketMin };
  }

  function applyVerdictToCard(card, info, cmp) {
    const v = verdictFor(info, cmp);
    card.dataset.egVerdict = v.verdict;
    card.dataset.egMarket = v.marketMin !== null ? String(v.marketMin) : '';
    const cmpPrices = {};
    Object.keys(cmp).forEach(s => { cmpPrices[s] = { price: cmp[s].price }; });
    card.dataset.egCmp = JSON.stringify(cmpPrices);
    const box = card.querySelector('.eg-controls');
    if (!box) return;
    const stamp = box.querySelector('.eg-stamp');
    const line = box.querySelector('.eg-cmp-line');
    const cheapest = isCheapestVsMarket(info, cmp);
    if (stamp) {
      if (v.verdict === 'fake') {
        stamp.textContent = '🚨 خصم مشكوك فيه';
        stamp.style.cssText = badgeCss('#b12704');
        stamp.style.display = '';
      } else if (cheapest) {
        stamp.textContent = '🏆 أرخص سعر في السوق';
        stamp.style.cssText = badgeCss('#067d62');
        stamp.style.display = '';
      } else if (v.verdict === 'ok') {
        stamp.textContent = 'سعر عادي';
        stamp.style.cssText = badgeCss('#565959');
        stamp.style.display = '';
      } else {
        stamp.style.display = 'none';
      }
    }
    if (line) {
      const parts = [];
      OTHER_SITES.forEach(site => {
        if (cmp[site]) parts.push(SITE_LABELS[site] + ': ' + formatPrice(cmp[site].price));
      });
      if (parts.length) {
        let text = parts.join(' • ');
        if (cheapest) {
          text += ' — 🏆 ده أرخص سعر في السوق';
        } else if (v.marketMin && info.price && v.marketMin < info.price) {
          let minSite = null;
          Object.keys(cmp).forEach(s => { if (cmp[s].price === v.marketMin) minSite = s; });
          text += ' — 💡 أرخص في ' + (minSite ? SITE_LABELS[minSite] : 'موقع تاني') + ' بـ ' + formatPrice(info.price - v.marketMin);
        } else if (v.marketMin) {
          text += ' — أرخص سعر في السوق: ' + formatPrice(v.marketMin);
        }
        line.textContent = text;
        line.style.display = 'block';
      } else {
        line.textContent = 'مفيش نتيجة مطابقة في الموقعين التانيين';
        line.style.display = 'block';
      }
    }
  }

  async function compareOneCard(card, btn) {
    if (!btn || btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    const oldText = btn.textContent;
    btn.textContent = '⏳...';
    try {
      const info = getInfo(card);
      const cmp = await compareProduct(info);
      applyVerdictToCard(card, info, cmp);
      if (!Object.keys(cmp).length) {
        setStatus('مفيش نتيجة مطابقة لـ «' + (info.title || '').slice(0, 40) + '...» في الموقعين التانيين — جرّب منتج تاني.');
      } else if (realOnly || marketOnly) {
        applyAllFilters();
      }
    } catch (e) {
      setStatus('المقارنة فشلت للمنتج ده — جرّب تاني.', true);
    }
    btn.textContent = oldText;
    btn.dataset.busy = '';
  }

  // ================= المقارنة التلقائية على الكروت =================
  // بعد فتح الصفحة أو بعد ما التحميل يخلص، بيقارن أقوى 100 عرض ظاهرين
  // في الخلفية ويحط على كل كارت ختم "🏆 أرخص سعر في السوق" لو هو الأرخص
  // فعلاً — من غير ما تدوس "قارن" على أي منتج. المنتجات اللي اتقارنت قبل
  // كده بتتخطى (نتيجتها محفوظة 12 ساعة).

  let autoCmpStop = false;

  function autoCmpEnabled() {
    return storeGet('autoCmpV1', '1') === '1';
  }

  // الترتيب الحي أثناء التحميل — مطفي افتراضياً: المنتجات بتتضاف على طول
  // بترتيب المتجر (أسرع بكتير من غير إعادة ترتيب آلاف الكروت)، والترتيب
  // حسب الخصم بيتعمل بزرار «رتّب حسب الخصم» أو بتفعيل الترتيب التلقائي
  function liveSortEnabled() {
    return storeGet('liveSortV1', '0') === '1';
  }

  // طابور المقارنة التلقائية اللحظية: كل ما منتجات جديدة تظهر (خصوصاً أثناء
  // التحميل)، بتتضاف للطابور، وعامل واحد بيقارنها بالترتيب — أكبر خصم الأول —
  // وبيحط الختم على الكارت نفسه أول ما المقارنة تخلص، من غير ما تستنى التحميل
  let cmpQueue = [];
  let cmpQueueKeys = new Set();
  let cmpWorkerRunning = false;
  const CMP_QUEUE_MAX = 200;

  function enqueueForCompare(cards) {
    if (!autoCmpEnabled()) return;
    let added = 0;
    cards.forEach(card => {
      const key = card.dataset.egKey;
      if (!key || card.dataset.egCmp || cmpQueueKeys.has(key)) return;
      const d = parseFloat(card.dataset.egDiscount || '0');
      if (!d || d < MIN_DISCOUNT) return;
      cmpQueueKeys.add(key);
      cmpQueue.push(card);
      added++;
    });
    if (!added) return;
    // أكبر خصم الأول — أهم المنتجات تتقارن الأول
    cmpQueue.sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
    // حدّ الطابور عشان ميتضخمش مع آلاف المنتجات — الزيادة (أقل خصم) بتتأجل للآخر
    if (cmpQueue.length > CMP_QUEUE_MAX) {
      const dropped = cmpQueue.splice(CMP_QUEUE_MAX);
      dropped.forEach(c => cmpQueueKeys.delete(c.dataset.egKey));
    }
    runCmpWorker();
  }

  async function runCmpWorker() {
    if (cmpWorkerRunning) return;
    cmpWorkerRunning = true;
    try {
      while (cmpQueue.length) {
        if (!autoCmpEnabled() || autoCmpStop || isScanning || compareListRunning) break;
        const card = cmpQueue.shift();
        cmpQueueKeys.delete(card.dataset.egKey);
        if (!card.isConnected || card.dataset.egCmp || card.style.display === 'none') continue;
        try {
          const info = getInfo(card);
          const cmp = await compareProduct(info);
          if (!autoCmpStop && card.isConnected) {
            applyVerdictToCard(card, info, cmp);
            // لو فلتر "خصومات حقيقية بس" أو "أرخص من السوق بس" شغال، أخفي الكارت ده لو مخالف
            if (realOnly && card.dataset.egVerdict === 'fake') card.style.display = 'none';
            if (marketOnly && card.dataset.egVerdict !== 'verified') card.style.display = 'none';
          }
        } catch (e) { /* تجاهل */ }
        // إيقاع أبطأ أثناء التحميل عشان المقارنة متزاحمش تحميل الصفحات
        await sleep(isLoading ? 800 : 350);
      }
    } finally {
      cmpWorkerRunning = false;
      // لو الطابور لسه فيه حاجة والوقفة كانت مؤقتة (مسح/قايمة)، كمّل بعد شوية
      if (cmpQueue.length && autoCmpEnabled() && !autoCmpStop) {
        setTimeout(() => { try { runCmpWorker(); } catch (e) {} }, 2000);
      }
    }
  }

  // نقطة الدخول: قارن أقوى المنتجات الظاهرة اللي لسه متقارنوش — لحظياً على الكارت
  function autoCompareCards() {
    if (!autoCmpEnabled()) return;
    if (isScanning || compareListRunning) return;
    autoCmpStop = false;
    decorateCards(getCards());
    const visible = getCards().filter(c => c.style.display !== 'none' && parseFloat(c.dataset.egDiscount || '0') > 0 && !c.dataset.egCmp);
    visible.sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
    enqueueForCompare(visible.slice(0, 100));
  }

  // أقوى عروض السوق: قارن أقوى 20 عرض مع الموقعين التانيين واعرض بس اللي أرخص من السوق كله
  async function scanMarket() {
    if (isScanning || isLoading) return;
    // المقارنة التلقائية بتوقف لوحدها أثناء المسح (بتشيك isScanning) وتكمل بعده
    decorateCards(getCards());
    const visible = getCards().filter(c => c.style.display !== 'none' && parseFloat(c.dataset.egDiscount || '0') > 0);
    visible.sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
    const top = visible.slice(0, 20);
    if (!top.length) {
      setStatus('مفيش منتجات عليها خصم ظاهرة دلوقتي — حمّل الصفحات أو رتّب الأول.', true);
      return;
    }
    isScanning = true;
    stopRequested = false;
    setBusyUI(true, 'scan');
    let verified = 0, checked = 0, fake = 0;
    let idx = 0;
    async function worker() {
      while (idx < top.length && !stopRequested) {
        const card = top[idx++];
        const info = getInfo(card);
        try {
          const cmp = await compareProduct(info);
          applyVerdictToCard(card, info, cmp);
          const v = card.dataset.egVerdict;
          if (v === 'verified') verified++;
          if (v === 'fake') fake++;
        } catch (e) { /* تجاهل */ }
        checked++;
        setStatus('بقارن أقوى العروض مع السوق... ' + checked + '/' + top.length + ' (✅ ' + verified + ' أرخص من السوق)');
        await sleep(300);
      }
    }
    await Promise.all([worker(), worker()]);
    isScanning = false;
    setBusyUI(false, 'scan');
    if (stopRequested) {
      setStatus('⏹️ وقفت المقارنة — اتفحص ' + checked + ' منتج، منهم ' + verified + ' أرخص من السوق.');
      return;
    }
    if (verified > 0) {
      marketOnly = true;
      applyAllFilters();
      setStatus('🏆 ' + verified + ' عرض أرخص من السوق كله (من ' + checked + ') — دي المعروضة دلوقتي.' + (fake > 0 ? ' واتكشف ' + fake + ' خصم مشكوك فيه.' : '') + ' دوس «رتّب حسب الخصم» عشان ترجع تشوف الكل.');
    } else {
      setStatus('اتفحص ' + checked + ' عرض — مفيش ولا واحد أرخص من السوق كله.' + (fake > 0 ? ' واتكشف ' + fake + ' خصم مشكوك فيه (علّمناهم 🚨).' : ''));
    }
  }

  // ================= المفضلة =================

  function updateFavCount() {
    if (favsBtn) favsBtn.textContent = '❤️ المفضلة (' + Object.keys(getFavs()).length + ')';
  }

  function closeFavs() {
    const o = document.querySelector('#eg-favs-overlay');
    if (o) o.remove();
  }

  function parsePdpPrice(site, html) {
    if (!html) return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (site === 'amazon') {
      const sels = ['#corePriceDisplay span.a-offscreen', '#priceblock_ourprice', 'span.a-price > span.a-offscreen'];
      for (const sel of sels) {
        const el = doc.querySelector(sel);
        if (el) { const v = parsePrice(el.textContent || ''); if (v) return v; }
      }
    } else if (site === 'jumia') {
      const el = doc.querySelector('.prc');
      if (el) { const v = parsePrice(el.textContent || ''); if (v) return v; }
    } else if (site === 'noon') {
      const found = parseNoonJson(html);
      if (found.length) return found[0].price;
      const m = html.match(/EGP\s*([\d,]+(?:\.\d+)?)/i);
      if (m) { const v = parsePrice(m[1]); if (v) return v; }
    } else if (site === 'dream2000') {
      // صفحة المنتج في دريم 2000 فيها <meta property="og:price:amount"> بالسعر الحالي
      const meta = doc.querySelector('meta[property="og:price:amount"]');
      if (meta) { const v = parsePrice(meta.getAttribute('content') || ''); if (v) return v; }
    }
    return null;
  }

  function openFavs() {
    closeFavs();
    const favs = getFavs();
    const items = Object.entries(favs).sort((a, b) => b[1].ts - a[1].ts);

    const overlay = document.createElement('div');
    overlay.id = 'eg-favs-overlay';
    overlay.dir = 'rtl';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.5);' +
      'display:flex;align-items:center;justify-content:center;padding:12px;font-family:system-ui,sans-serif;';
    overlay.addEventListener('click', e => { if (e.target === overlay) closeFavs(); });

    const card = document.createElement('div');
    card.style.cssText = 'background:#fff;border-radius:16px;width:min(92vw,430px);max-height:84vh;' +
      'display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35);direction:rtl;';

    const header = document.createElement('div');
    header.style.cssText = 'background:#131921;color:#fff;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;';
    const hTitle = document.createElement('div');
    hTitle.style.cssText = 'font-weight:800;font-size:15px;';
    hTitle.textContent = '❤️ المفضلة (' + items.length + ')';
    const hClose = document.createElement('button');
    hClose.type = 'button';
    hClose.textContent = '✕';
    hClose.style.cssText = 'background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:13px;';
    hClose.addEventListener('click', closeFavs);
    header.appendChild(hTitle);
    header.appendChild(hClose);
    card.appendChild(header);

    const actions = document.createElement('div');
    actions.style.cssText = 'padding:10px 14px;border-bottom:1px solid #eee;display:flex;gap:8px;align-items:center;';
    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.textContent = '🔄 افحص الأسعار';
    checkBtn.style.cssText = 'padding:8px 12px;border:none;border-radius:8px;background:#067d62;color:#fff;font-weight:800;font-size:13px;cursor:pointer;';
    const checkHint = document.createElement('span');
    checkHint.style.cssText = 'font-size:11px;color:#888;';
    checkHint.textContent = 'بيفحص أول 20 منتج ويقولك لو سعرهم نزل.';
    actions.appendChild(checkBtn);
    actions.appendChild(checkHint);
    card.appendChild(actions);

    const list = document.createElement('div');
    list.style.cssText = 'overflow-y:auto;padding:6px 14px 14px;';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:20px 0;text-align:center;color:#888;font-size:14px;';
      empty.textContent = 'لسه مفيش منتجات محفوظة — دوس 🤍 على أي منتج عشان تحفظه هنا.';
      list.appendChild(empty);
    }

    const rowRefs = new Map();
    items.forEach(([key, f]) => {
      const row = document.createElement('div');
      row.style.cssText = 'border-bottom:1px solid #eee;padding:10px 0;';
      const title = document.createElement('div');
      title.style.cssText = 'font-size:13px;font-weight:700;line-height:1.4;color:#131921;';
      title.textContent = f.title || 'منتج';
      const meta = document.createElement('div');
      meta.style.cssText = 'font-size:12px;color:#565959;margin-top:4px;';
      meta.textContent = (SITE_LABELS[f.site] || f.site) +
        ' • حفظته بـ ' + formatPrice(f.price) +
        (f.discount ? ' • خصم ' + formatPercent(f.discount) : '');
      const current = document.createElement('div');
      current.style.cssText = 'font-size:12px;color:#067d62;font-weight:700;margin-top:2px;min-height:16px;';
      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex;gap:8px;margin-top:6px;';
      const openLink = document.createElement('a');
      openLink.href = f.url || '#';
      openLink.target = '_blank';
      openLink.rel = 'noopener';
      openLink.textContent = 'فتح المنتج ↗';
      openLink.style.cssText = 'font-size:12px;font-weight:700;color:#067d62;text-decoration:none;';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.textContent = '✕ حذف';
      delBtn.style.cssText = 'background:none;border:none;color:#b12704;font-size:12px;font-weight:700;cursor:pointer;padding:0;';
      delBtn.addEventListener('click', () => {
        const all = getFavs();
        delete all[key];
        saveFavs(all);
        row.remove();
        hTitle.textContent = '❤️ المفضلة (' + Object.keys(all).length + ')';
        updateFavCount();
        // حدّث زر القلب على الكارت لو ظاهر في الصفحة
        getCards().forEach(c => {
          if (c.dataset.egKey === key) {
            const fb = c.querySelector('.eg-btn-fav');
            if (fb) fb.textContent = '🤍';
          }
        });
      });
      btns.appendChild(openLink);
      btns.appendChild(delBtn);
      row.appendChild(title);
      row.appendChild(meta);
      row.appendChild(current);
      row.appendChild(btns);
      list.appendChild(row);
      rowRefs.set(key, { current: current, fav: f });
    });

    checkBtn.addEventListener('click', async () => {
      checkBtn.disabled = true;
      checkBtn.textContent = 'جارٍ الفحص... ⏳';
      const toCheck = items.slice(0, 20);
      for (const [key, f] of toCheck) {
        const ref = rowRefs.get(key);
        if (!ref) continue;
        ref.current.textContent = 'جارٍ الفحص...';
        ref.current.style.color = '#888';
        try {
          const html = await gmGet(f.url, 15000);
          const now = parsePdpPrice(f.site, html);
          if (now === null) {
            ref.current.textContent = 'تعذر فحص السعر دلوقتي.';
            ref.current.style.color = '#888';
          } else if (now < f.price) {
            ref.current.textContent = '⬇️ نزل لـ ' + formatPrice(now) + ' (وفّرت ' + formatPrice(f.price - now) + ')';
            ref.current.style.color = '#1f7a1f';
          } else if (now > f.price) {
            ref.current.textContent = '⬆️ زاد لـ ' + formatPrice(now);
            ref.current.style.color = '#b12704';
          } else {
            ref.current.textContent = 'نفس السعر: ' + formatPrice(now);
            ref.current.style.color = '#565959';
          }
        } catch (e) {
          ref.current.textContent = 'تعذر فحص السعر دلوقتي.';
          ref.current.style.color = '#888';
        }
        await sleep(400);
      }
      checkBtn.disabled = false;
      checkBtn.textContent = '🔄 افحص الأسعار';
    });

    card.appendChild(list);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  // ================= قايمة المتابعة =================

  function closeWatch() {
    const o = document.querySelector('#eg-watch-overlay');
    if (o) o.remove();
  }

  function fmtDay(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function openWatch() {
    closeWatch();
    const watch = getWatch();
    const items = Object.entries(watch).sort((a, b) => b[1].ts - a[1].ts);

    const overlay = document.createElement('div');
    overlay.id = 'eg-watch-overlay';
    overlay.dir = 'rtl';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.5);' +
      'display:flex;align-items:center;justify-content:center;padding:12px;font-family:system-ui,sans-serif;';
    overlay.addEventListener('click', e => { if (e.target === overlay) closeWatch(); });

    const card = document.createElement('div');
    card.style.cssText = 'background:#fff;border-radius:16px;width:min(92vw,430px);max-height:84vh;' +
      'display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35);direction:rtl;';

    const header = document.createElement('div');
    header.style.cssText = 'background:#131921;color:#fff;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;';
    const hTitle = document.createElement('div');
    hTitle.style.cssText = 'font-weight:800;font-size:15px;';
    hTitle.textContent = '👁️ متابعة الأسعار (' + items.length + ')';
    const hClose = document.createElement('button');
    hClose.type = 'button';
    hClose.textContent = '✕';
    hClose.style.cssText = 'background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:13px;';
    hClose.addEventListener('click', closeWatch);
    header.appendChild(hTitle);
    header.appendChild(hClose);
    card.appendChild(header);

    const actions = document.createElement('div');
    actions.style.cssText = 'padding:10px 14px;border-bottom:1px solid #eee;display:flex;gap:8px;align-items:center;';
    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.textContent = '🔄 افحص الأسعار دلوقتي';
    checkBtn.style.cssText = 'padding:8px 12px;border:none;border-radius:8px;background:#067d62;color:#fff;font-weight:800;font-size:13px;cursor:pointer;';
    const checkHint = document.createElement('span');
    checkHint.style.cssText = 'font-size:11px;color:#888;';
    checkHint.textContent = 'بيفحص أول 20 منتج ولو سعرهم نزل هنقولك.';
    actions.appendChild(checkBtn);
    actions.appendChild(checkHint);
    card.appendChild(actions);

    const list = document.createElement('div');
    list.style.cssText = 'overflow-y:auto;padding:6px 14px 14px;';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:20px 0;text-align:center;color:#888;font-size:14px;';
      empty.textContent = 'لسه مفيش منتجات بتتابعها — دوس 👁️ على أي منتج عشان تتابعه، والسكريبت هيفحص سعره لوحده كل ساعتين، يسجل الأسعار عنده، وينبهك لو لقى عرض حلو.';
      list.appendChild(empty);
    }

    const rowRefs = new Map();
    items.forEach(([key, f]) => {
      const row = document.createElement('div');
      row.style.cssText = 'border-bottom:1px solid #eee;padding:10px 0;';
      const title = document.createElement('div');
      title.style.cssText = 'font-size:13px;font-weight:700;line-height:1.4;color:#131921;';
      title.textContent = f.title || 'منتج';
      const meta = document.createElement('div');
      meta.style.cssText = 'font-size:12px;color:#565959;margin-top:4px;';
      meta.textContent = (SITE_LABELS[f.site] || f.site) +
        ' • بتتابعه من ' + fmtDay(f.ts) +
        ' • السعر وقت الحفظ: ' + formatPrice(f.price);
      const current = document.createElement('div');
      current.style.cssText = 'font-size:12px;font-weight:700;margin-top:2px;min-height:16px;';
      if (f.lastPrice !== null && f.lastPrice !== undefined && f.lastCheck) {
        if (f.lastPrice < f.price) {
          current.textContent = '⬇️ آخر سعر شفناه (' + fmtDay(f.lastCheck) + '): ' + formatPrice(f.lastPrice) + ' — نزل ' + formatPrice(f.price - f.lastPrice);
          current.style.color = '#1f7a1f';
        } else if (f.lastPrice > f.price) {
          current.textContent = '⬆️ آخر سعر شفناه (' + fmtDay(f.lastCheck) + '): ' + formatPrice(f.lastPrice);
          current.style.color = '#b12704';
        } else {
          current.textContent = 'آخر سعر شفناه (' + fmtDay(f.lastCheck) + '): ' + formatPrice(f.lastPrice);
          current.style.color = '#565959';
        }
      }
      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex;gap:8px;margin-top:6px;';
      const openLink = document.createElement('a');
      openLink.href = f.url || '#';
      openLink.target = '_blank';
      openLink.rel = 'noopener';
      openLink.textContent = 'فتح المنتج ↗';
      openLink.style.cssText = 'font-size:12px;font-weight:700;color:#067d62;text-decoration:none;';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.textContent = '✕ إزالة من المتابعة';
      delBtn.style.cssText = 'background:none;border:none;color:#b12704;font-size:12px;font-weight:700;cursor:pointer;padding:0;';
      delBtn.addEventListener('click', () => {
        const all = getWatch();
        delete all[key];
        saveWatch(all);
        row.remove();
        hTitle.textContent = '👁️ متابعة الأسعار (' + Object.keys(all).length + ')';
        updateWatchCount();
        getCards().forEach(c => {
          if (c.dataset.egKey === key) {
            const wb = c.querySelector('.eg-btn-watch');
            if (wb) wb.textContent = '👁️';
          }
        });
      });
      btns.appendChild(openLink);
      btns.appendChild(delBtn);
      row.appendChild(title);
      row.appendChild(meta);
      row.appendChild(current);
      row.appendChild(btns);
      list.appendChild(row);
      rowRefs.set(key, { current: current, fav: f });
    });

    checkBtn.addEventListener('click', async () => {
      checkBtn.disabled = true;
      checkBtn.textContent = 'جارٍ الفحص... ⏳';
      const toCheck = items.slice(0, 20);
      for (const [key, f] of toCheck) {
        const ref = rowRefs.get(key);
        if (!ref) continue;
        ref.current.textContent = 'جارٍ الفحص...';
        ref.current.style.color = '#888';
        try {
          const html = await gmGet(f.url, 15000);
          const now = parsePdpPrice(f.site, html);
          if (now === null) {
            ref.current.textContent = 'تعذر فحص السعر دلوقتي.';
            ref.current.style.color = '#888';
          } else {
            const all = getWatch();
            if (all[key]) {
              recordWatchPrice(all, key, now);
              saveWatch(all);
            }
            if (now < f.price) {
              ref.current.textContent = '⬇️ نزل لـ ' + formatPrice(now) + ' (وفّرت ' + formatPrice(f.price - now) + ')';
              ref.current.style.color = '#1f7a1f';
            } else if (now > f.price) {
              ref.current.textContent = '⬆️ زاد لـ ' + formatPrice(now);
              ref.current.style.color = '#b12704';
            } else {
              ref.current.textContent = 'نفس السعر: ' + formatPrice(now);
              ref.current.style.color = '#565959';
            }
          }
        } catch (e) {
          ref.current.textContent = 'تعذر فحص السعر دلوقتي.';
          ref.current.style.color = '#888';
        }
        await sleep(400);
      }
      updateWatchCount();
      checkBtn.disabled = false;
      checkBtn.textContent = '🔄 افحص الأسعار دلوقتي';
    });

    card.appendChild(list);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  // فحص تلقائي: كل ساعتين، أقدم 10 منتجات بتتابعها — يسجل السعر في السجل
  // وينبهك لو لقى عرض حلو (نزول 5% أو أكتر أو أقل سعر اتسجل)
  async function maybeAutoCheckWatch() {
    if (!scriptEnabled()) return;
    try {
      const watch = getWatch();
      const keys = Object.keys(watch);
      if (!keys.length) return;
      const lastAuto = parseInt(storeGet('watchLastAuto', '0'), 10) || 0;
      if (Date.now() - lastAuto < 2 * 3600 * 1000) return;
      storeSet('watchLastAuto', String(Date.now()));
      const items = keys.map(k => ({ key: k, f: watch[k] }))
        .sort((a, b) => (a.f.lastCheck || 0) - (b.f.lastCheck || 0))
        .slice(0, 10);
      const deals = [];
      for (const { key, f } of items) {
        try {
          const html = await gmGet(f.url, 15000);
          const now = parsePdpPrice(f.site, html);
          if (now !== null) {
            const all = getWatch();
            if (all[key]) {
              const res = recordWatchPrice(all, key, now);
              saveWatch(all);
              if (res && res.goodDeal) {
                deals.push({ title: all[key].title, now: now, prev: res.prev, dropPct: res.dropPct });
              }
            }
          }
        } catch (e) { /* تجاهل */ }
        await sleep(400);
      }
      updateWatchCount();
      if (deals.length) {
        const first = deals[0];
        const msg = '🔥 عرض حلو: ' + (first.title || 'منتج بتتابعه') + ' نزل لـ ' + formatPrice(first.now) +
          ' (كان ' + formatPrice(first.prev) + '، نزول ' + Math.round(first.dropPct) + '%)' +
          (deals.length > 1 ? ' — وفيه ' + (deals.length - 1) + ' عروض تانية في «المتابعة».' : ' — افتح «المتابعة» عشان تشوفه.');
        setStatus(msg);
        showDealToast(msg);
      }
    } catch (e) { /* تجاهل */ }
  }

  // ================= قائمة مقارنة الأسعار المرئية التلقائية =================
  // بتقارن أقوى 1000 عرض ظاهرين مع الموقعين التانيين تلقائياً أول ما تفتح القايمة،
  // وتعرض لكل منتج سعره في التلات مواقع مع تظليل أرخص سعر — من غير ما تدوس
  // "قارن" على كل منتج لوحده

  let compareListRunning = false;
  let compareListStop = false;

  function closeCompareList() {
    compareListStop = true;
    const o = document.querySelector('#eg-compare-overlay');
    if (o) o.remove();
  }

  function makeCompareRow(info) {
    const row = document.createElement('div');
    row.style.cssText = 'border-bottom:1px solid #eee;padding:10px 0;';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:13px;font-weight:700;line-height:1.4;color:#131921;';
    title.textContent = info.title || 'منتج';
    const chips = document.createElement('div');
    chips.style.cssText = 'display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;';
    const chipEls = {};
    ['amazon', 'jumia', 'noon', 'dream2000'].forEach(site => {
      const chip = document.createElement('span');
      chip.style.cssText = 'font-size:12px;font-weight:700;padding:4px 8px;border-radius:8px;background:#f0f2f2;color:#131921;';
      if (site === SITE) {
        chip.textContent = SITE_LABELS[site] + ': ' + (info.price !== null ? formatPrice(info.price) : '—');
        chip.style.background = '#fff3cd';
        chip.style.border = '1px solid #ff9900';
      } else {
        chip.textContent = SITE_LABELS[site] + ': جارٍ...';
      }
      chips.appendChild(chip);
      chipEls[site] = chip;
    });
    const note = document.createElement('div');
    note.style.cssText = 'font-size:12px;color:#565959;margin-top:4px;min-height:16px;';
    row.appendChild(title);
    row.appendChild(chips);
    row.appendChild(note);
    return { row: row, chipEls: chipEls, note: note };
  }

  // بيرجع مبلغ التوفير (الفرق بين أغلى وأرخص سعر) عشان نرتّب القايمة بيه
  function updateCompareRow(refs, info, cmp) {
    const prices = {};
    prices[SITE] = info.price;
    OTHER_SITES.forEach(site => {
      if (cmp[site]) {
        prices[site] = cmp[site].price;
        refs.chipEls[site].textContent = SITE_LABELS[site] + ': ' + formatPrice(cmp[site].price);
        refs.chipEls[site].style.background = '#f0f2f2';
      } else {
        refs.chipEls[site].textContent = SITE_LABELS[site] + ': —';
        refs.chipEls[site].style.background = '#f0f2f2';
        refs.chipEls[site].style.color = '#888';
      }
    });
    const entries = Object.entries(prices).filter(entry => typeof entry[1] === 'number' && entry[1] > 0);
    if (!entries.length) {
      refs.note.textContent = 'مفيش نتيجة مطابقة في المواقع التانية.';
      refs.note.style.color = '#888';
      return 0;
    }
    let minSite = entries[0][0], minPrice = entries[0][1], maxPrice = entries[0][1];
    entries.forEach(entry => {
      if (entry[1] < minPrice) { minPrice = entry[1]; minSite = entry[0]; }
      if (entry[1] > maxPrice) maxPrice = entry[1];
    });
    const chip = refs.chipEls[minSite];
    chip.style.background = '#067d62';
    chip.style.color = '#fff';
    chip.textContent = SITE_LABELS[minSite] + ': ' + formatPrice(minPrice) + ' ✅ أرخص';
    const saving = maxPrice - minPrice;
    if (saving > 0) {
      if (minSite === SITE) {
        refs.note.textContent = '✅ أرخص سعر هنا — وفّرت ' + formatPrice(saving) + ' عن أغلى موقع.';
        refs.note.style.color = '#067d62';
      } else {
        refs.note.textContent = '💡 أرخص في ' + SITE_LABELS[minSite] + ' — وفّر ' + formatPrice(saving) + ' لو اشتريت من هناك.';
        refs.note.style.color = '#7b5ea7';
      }
    } else {
      refs.note.textContent = 'نفس السعر في كل المواقع.';
      refs.note.style.color = '#565959';
    }
    if (minSite !== SITE && cmp[minSite] && cmp[minSite].url) {
      const a = document.createElement('a');
      a.href = cmp[minSite].url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = ' — افتح أرخص سعر ↗';
      a.style.cssText = 'color:#067d62;font-weight:800;text-decoration:none;';
      refs.note.appendChild(a);
    }
    const v = verdictFor(info, cmp);
    if (v.verdict === 'fake') {
      const warn = document.createElement('div');
      warn.style.cssText = 'font-size:12px;color:#b12704;font-weight:700;margin-top:2px;';
      warn.textContent = '🚨 خصم مشكوك فيه — السعر قبل الخصم أعلى من سعر السوق.';
      refs.row.appendChild(warn);
    }
    return saving;
  }

  // لو مقارنة منتج فشلت (الموقع بطّأ الرد أو رفض الطلب)، علّم الصف عشان
  // المستخدم يعرف إن ده فشل مش "مفيش نتيجة" — و"قارن تاني" بيعيد المحاولة
  function markCompareRowFailed(refs) {
    OTHER_SITES.forEach(site => {
      refs.chipEls[site].textContent = SITE_LABELS[site] + ': —';
      refs.chipEls[site].style.background = '#f0f2f2';
      refs.chipEls[site].style.color = '#888';
    });
    refs.note.textContent = 'تعذّرت المقارنة — جرّب «قارن تاني» بعد ما تخلص.';
    refs.note.style.color = '#b12704';
  }

  async function openCompareList() {
    if (compareListRunning) {
      setStatus('المقارنة شغالة دلوقتي — استنى تخلص أو وقفها من القايمة.', true);
      return;
    }
    closeCompareList();
    // المقارنة التلقائية بتوقف لوحدها أثناء القايمة (بتشيك compareListRunning) وتكمل بعدها
    decorateCards(getCards());
    const visible = getCards().filter(c => c.style.display !== 'none' && parseFloat(c.dataset.egDiscount || '0') > 0);
    visible.sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
    const top = visible.slice(0, 1000);
    if (!top.length) {
      setStatus('مفيش منتجات عليها خصم ظاهرة دلوقتي — حمّل الصفحات أو رتّب الأول.', true);
      return;
    }

    const overlay = document.createElement('div');
    overlay.id = 'eg-compare-overlay';
    overlay.dir = 'rtl';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.5);' +
      'display:flex;align-items:center;justify-content:center;padding:12px;font-family:system-ui,sans-serif;';
    overlay.addEventListener('click', e => { if (e.target === overlay) closeCompareList(); });

    const card = document.createElement('div');
    card.style.cssText = 'background:#fff;border-radius:16px;width:min(92vw,430px);max-height:84vh;' +
      'display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35);direction:rtl;';

    const header = document.createElement('div');
    header.style.cssText = 'background:#131921;color:#fff;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;';
    const hTitle = document.createElement('div');
    hTitle.style.cssText = 'font-weight:800;font-size:15px;';
    hTitle.textContent = '📊 مقارنة الأسعار (' + top.length + ' منتج)';
    const hClose = document.createElement('button');
    hClose.type = 'button';
    hClose.textContent = '✕';
    hClose.style.cssText = 'background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:13px;';
    hClose.addEventListener('click', closeCompareList);
    header.appendChild(hTitle);
    header.appendChild(hClose);
    card.appendChild(header);

    const actions = document.createElement('div');
    actions.style.cssText = 'padding:10px 14px;border-bottom:1px solid #eee;display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
    const progress = document.createElement('span');
    progress.style.cssText = 'font-size:12px;color:#565959;flex:1;min-width:140px;';
    progress.textContent = 'جارٍ مقارنة الأسعار تلقائياً... 0/' + top.length;
    const stopBtn2 = document.createElement('button');
    stopBtn2.type = 'button';
    stopBtn2.textContent = '⏹️ إيقاف';
    stopBtn2.style.cssText = 'padding:6px 10px;border:none;border-radius:8px;background:#b12704;color:#fff;font-weight:800;font-size:12px;cursor:pointer;';
    stopBtn2.addEventListener('click', () => {
      compareListStop = true;
      stopBtn2.disabled = true;
      stopBtn2.textContent = 'جارٍ الإيقاف...';
    });
    const rerunBtn = document.createElement('button');
    rerunBtn.type = 'button';
    rerunBtn.textContent = '🔄 قارن تاني';
    rerunBtn.disabled = true;
    rerunBtn.style.cssText = 'padding:6px 10px;border:1px solid #d5d9d9;border-radius:8px;background:#fff;color:#131921;font-weight:800;font-size:12px;cursor:pointer;';
    rerunBtn.addEventListener('click', () => { openCompareList(); });
    actions.appendChild(progress);
    actions.appendChild(stopBtn2);
    actions.appendChild(rerunBtn);
    card.appendChild(actions);

    const list = document.createElement('div');
    list.style.cssText = 'overflow-y:auto;padding:6px 14px 14px;';
    const rowsData = top.map(cardEl => {
      const info = getInfo(cardEl);
      const refs = makeCompareRow(info);
      list.appendChild(refs.row);
      return { card: cardEl, info: info, refs: refs, saving: 0, done: false };
    });
    card.appendChild(list);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    compareListRunning = true;
    compareListStop = false;
    const startTime = Date.now();
    let checked = 0, cheapestHere = 0, cheapestElsewhere = 0;
    let idx = 0;
    async function worker() {
      while (idx < rowsData.length && !compareListStop) {
        const item = rowsData[idx++];
        try {
          const t0 = Date.now();
          const cmp = await compareProduct(item.info);
          const tookMs = Date.now() - t0;
          if (!compareListStop) {
            item.saving = updateCompareRow(item.refs, item.info, cmp) || 0;
            applyVerdictToCard(item.card, item.info, cmp);
            const prices = {};
            prices[SITE] = item.info.price;
            Object.keys(cmp).forEach(s => { prices[s] = cmp[s].price; });
            const vals = Object.values(prices).filter(p => typeof p === 'number' && p > 0);
            if (vals.length) {
              const min = Math.min.apply(null, vals);
              if (item.info.price === min) cheapestHere++;
              else cheapestElsewhere++;
            }
          }
          // لو النتيجة جت من الكاش (سريعة) منستناش — عشان إعادة المقارنة تبقى سريعة
          if (tookMs >= 500) await sleep(300);
        } catch (e) {
          if (!compareListStop) markCompareRowFailed(item.refs);
        }
        item.done = true;
        checked++;
        const elapsedSec = (Date.now() - startTime) / 1000;
        const rate = elapsedSec > 0 ? checked / elapsedSec : 0;
        const remainSec = rate > 0 ? (rowsData.length - checked) / rate : 0;
        let eta = '';
        if (checked >= 3 && remainSec > 0) {
          eta = remainSec < 60
            ? ' — متبقّي ≈ ' + Math.ceil(remainSec) + ' ث'
            : ' — متبقّي ≈ ' + Math.ceil(remainSec / 60) + ' د';
        }
        progress.textContent = 'جارٍ مقارنة الأسعار تلقائياً... ' + checked + '/' + rowsData.length + eta;
      }
    }
    await Promise.all([worker(), worker()]);
    compareListRunning = false;
    stopBtn2.disabled = true;
    stopBtn2.style.display = 'none';
    rerunBtn.disabled = false;
    // رتّب الصفوف حسب التوفير (الأكبر أولاً) — عشان أكبر فرصة توفير تظهر فوق
    rowsData.sort((a, b) => b.saving - a.saving);
    rowsData.forEach(r => list.appendChild(r.refs.row));
    if (compareListStop) {
      progress.textContent = '⏹️ وقفت المقارنة — اتقارن ' + checked + ' منتج، والنتايج اللي ظهرت محفوظة.';
    } else {
      progress.textContent = 'تم ✅ — اتقارن ' + checked + ' منتج: ' + cheapestHere + ' أرخص هنا، و' + cheapestElsewhere + ' أرخص في موقع تاني.';
      if (realOnly || marketOnly) applyAllFilters();
    }
  }

  // ================= مشاركة أقوى العروض =================

  function shareTop() {
    decorateCards(getCards());
    const cards = getCards().filter(c => c.style.display !== 'none' && parseFloat(c.dataset.egDiscount || '0') > 0);
    cards.sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
    const top = cards.slice(0, 20);
    if (!top.length) {
      setStatus('مفيش منتجات عليها خصم ظاهرة دلوقتي.', true);
      return;
    }
    const lines = ['🔥 أقوى عروض ' + SITE_LABEL + ' (أكبر خصم أولاً)'];
    top.forEach((c, i) => {
      const info = getInfo(c);
      const title = (info.title || '').slice(0, 70);
      const pricePart = info.price ? formatPrice(info.price) + (info.oldPrice ? ' بدل ' + formatPrice(info.oldPrice) : '') : '';
      lines.push((i + 1) + '. ' + title + ' — خصم ' + formatPercent(info.discount) + (pricePart ? ' — ' + pricePart : ''));
      if (info.url) lines.push('   ' + info.url);
    });
    const text = lines.join('\n');
    const fallbackCopy = () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => setStatus('تم النسخ ✅ — الصق القايمة في واتساب أو أي مكان.'),
          () => oldCopy()
        );
      } else oldCopy();
    };
    const oldCopy = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setStatus('تم النسخ ✅ — الصق القايمة في واتساب أو أي مكان.');
      } catch (e) {
        setStatus('مقدرتش أنسخ تلقائياً — جرّب تاني.', true);
      }
      ta.remove();
    };
    if (navigator.share) {
      navigator.share({ title: 'أقوى عروض ' + SITE_LABEL, text: text }).then(
        () => setStatus('اتفتحت نافذة المشاركة ✅'),
        () => fallbackCopy()
      );
    } else {
      fallbackCopy();
    }
  }

  // ================= تصدير Excel (CSV) =================

  function csvEscape(v) {
    const s = String(v === null || v === undefined ? '' : v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportToCSV() {
    decorateCards(getCards());
    const cards = getCards().filter(c => c.style.display !== 'none' && parseFloat(c.dataset.egDiscount || '0') > 0);
    cards.sort((a, b) => parseFloat(b.dataset.egDiscount || '0') - parseFloat(a.dataset.egDiscount || '0'));
    if (!cards.length) {
      setStatus('مفيش منتجات عليها خصم ظاهرة دلوقتي عشان أصدرها.', true);
      return;
    }
    const favs = getFavs(), watch = getWatch();
    const verdictLabel = { verified: 'خصم حقيقي ✅', fake: 'خصم مشكوك فيه 🚨', ok: 'سعر عادي', unknown: 'غير مفحوص' };
    const header = ['#', 'المنتج', 'الموقع', 'السعر الحالي (ج)', 'السعر قبل الخصم (ج)', 'نسبة الخصم %', 'التقييم', 'التحقق من الخصم', 'أرخص سعر في السوق (ج)', 'سعر أمازون (ج)', 'سعر جوميا (ج)', 'سعر نون (ج)', 'سعر دريم 2000 (ج)', 'الحالة', 'الرابط'];
    const rows = [header];
    cards.forEach((c, i) => {
      const info = getInfo(c);
      let cmp = {};
      try { cmp = JSON.parse(c.dataset.egCmp || '{}'); } catch (e) { /* تجاهل */ }
      const marketMin = c.dataset.egMarket || '';
      const states = [];
      if (favs[info.key]) states.push('مفضلة');
      if (watch[info.key]) states.push('متابعة');
      rows.push([
        i + 1,
        info.title || '',
        SITE_LABELS[info.site] || info.site,
        info.price !== null ? Math.round(info.price) : '',
        info.oldPrice !== null ? Math.round(info.oldPrice) : '',
        info.discount || 0,
        info.rating !== null ? info.rating : '',
        verdictLabel[c.dataset.egVerdict || ''] || 'غير مفحوص',
        marketMin ? Math.round(parseFloat(marketMin)) : '',
        cmp.amazon ? Math.round(cmp.amazon.price) : '',
        cmp.jumia ? Math.round(cmp.jumia.price) : '',
        cmp.noon ? Math.round(cmp.noon.price) : '',
        cmp.dream2000 ? Math.round(cmp.dream2000.price) : '',
        states.join(' + '),
        info.url || ''
      ]);
    });
    const csv = '\uFEFF' + rows.map(r => r.map(csvEscape).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const today = new Date();
    const ds = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    a.href = URL.createObjectURL(blob);
    a.download = 'عروض-' + SITE_LABEL.replace(/\s+/g, '-') + '-' + ds + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    setStatus('تم تصدير ' + cards.length + ' منتج مرتبين من أكبر خصم ✅ — الملف هيتفتح في Excel.');
  }

  // ================= اللوحة (شريط علوي ثابت أو عائمة قابلة للسحب) =================

  // وضع القائمة: 'circle' دايرة تتسحب لأي مكان (الافتراضي)، أو 'bar' شريط
  // مثبت أعلى الشاشة، أو 'float' لوحة عائمة قابلة للسحب.
  function panelMode() {
    const m = storeGet('panelModeV2', 'circle');
    return (m === 'bar' || m === 'float') ? m : 'circle';
  }

  function setPanelMode(mode) {
    storeSet('panelModeV2', (mode === 'bar' || mode === 'float') ? mode : 'circle');
  }

  // حدود الشاشة الظاهرة فعلاً — جوميا العربي بيستخدم عرض تخطيط أوسع من
  // الشاشة، فالحساب على innerWidth بيحط الدايرة بره الجزء الظاهر
  function viewBounds() {
    const vv = window.visualViewport;
    if (vv) return { left: vv.offsetLeft || 0, top: vv.offsetTop || 0, width: vv.width, height: vv.height };
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  function circlePinned() {
    return storeGet('circlePinnedV1', '0') === '1';
  }

  function setCirclePinned(pinned) {
    storeSet('circlePinnedV1', pinned ? '1' : '0');
  }

  // خلي الدايرة (والقائمة لو مفتوحة) كلها جوه الشاشة
  function clampCircle(root, panelOpen) {
    if (!root) return;
    const size = 56;
    const vb = viewBounds();
    const rect = root.getBoundingClientRect();
    let left = rect.left + vb.left;
    let top = rect.top + vb.top;
    if (panelOpen) {
      const pw = Math.min(370, vb.width * 0.92);
      left = Math.max(vb.left + pw - size + 12, Math.min(vb.left + vb.width - size - 12, left));
    } else {
      left = Math.max(vb.left + 12, Math.min(vb.left + vb.width - size - 12, left));
    }
    top = Math.max(vb.top + 12, Math.min(vb.top + vb.height - size - 12, top));
    root.style.left = left + 'px';
    root.style.top = top + 'px';
    root.style.transform = 'none';
    root.style.bottom = 'auto';
    root.style.right = 'auto';
  }

  function restoreCirclePosition(root) {
    const vb = viewBounds();
    let left = vb.left + vb.width - 68;
    let top = Math.max(vb.top + 80, vb.top + vb.height - 68);
    try {
      const raw = storeGet('circlePosV1', '');
      const pos = raw ? JSON.parse(raw) : null;
      if (pos && isFinite(parseFloat(pos.left)) && isFinite(parseFloat(pos.top))) {
        left = parseFloat(pos.left);
        top = parseFloat(pos.top);
      }
    } catch (e) { /* تجاهل */ }
    root.style.left = left + 'px';
    root.style.top = top + 'px';
    clampCircle(root, false);
  }

  // القائمة تفتح فوق الدايرة أو تحتها حسب مكانها عشان ما تخرجش بره الشاشة
  function positionCirclePanel(root, panel) {
    if (!root || !panel) return;
    const vb = viewBounds();
    const rect = root.getBoundingClientRect();
    panel.style.position = 'absolute';
    panel.style.right = '0';
    panel.style.left = 'auto';
    panel.style.width = Math.min(370, vb.width * 0.92) + 'px';
    if (rect.top > vb.top + vb.height / 2) {
      panel.style.bottom = '64px';
      panel.style.top = 'auto';
    } else {
      panel.style.top = '64px';
      panel.style.bottom = 'auto';
    }
  }

  // خلي اللوحة العائمة كلها جوه الشاشة (بهامش صغير) مهما اتسحبت
  function clampFloating(root) {
    if (!root) return;
    const vb = viewBounds();
    const w = root.offsetWidth || 370;
    const h = root.offsetHeight || 200;
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(vb.left + 4, vb.left + vb.width - w - 4);
    const maxTop = Math.max(vb.top + 4, vb.top + vb.height - h - 4);
    root.style.left = Math.max(vb.left + 4, Math.min(maxLeft, rect.left)) + 'px';
    root.style.top = Math.max(vb.top + 4, Math.min(maxTop, rect.top)) + 'px';
    root.style.transform = 'none';
    root.style.bottom = 'auto';
    root.style.right = 'auto';
  }

  function applyPanelMode(root, panel, fab, toggleBtn, bodyEl, minimizeBtn, circleBtn, pinBtn) {
    if (!root || !panel) return;
    const mode = panelMode();
    const handle = panel.querySelector('#eg-deals-handle');
    if (toggleBtn) toggleBtn.textContent = mode === 'circle' ? '⬆️ شريط علوي' : (mode === 'bar' ? '📌 عائمة' : '⭕ دايرة');
    if (pinBtn) {
      pinBtn.style.display = mode === 'circle' ? '' : 'none';
      pinBtn.textContent = circlePinned() ? '🔓 حرّك الدايرة' : '📌 ثبّت الدايرة';
    }
    if (mode === 'circle') {
      root.style.width = '56px';
      root.style.height = '56px';
      root.style.maxWidth = 'none';
      root.style.overflow = 'visible';
      panel.style.display = 'none';
      panel.style.borderRadius = '16px';
      panel.style.maxHeight = '88vh';
      panel.style.boxSizing = 'border-box';
      if (fab) fab.style.display = 'none';
      if (circleBtn) {
        circleBtn.style.display = 'flex';
        circleBtn.style.cursor = circlePinned() ? 'pointer' : 'grab';
      }
      if (handle) { handle.style.cursor = 'default'; handle.title = 'صفقات مصر'; }
      restoreCirclePosition(root);
      positionCirclePanel(root, panel);
      return;
    }
    if (circleBtn) circleBtn.style.display = 'none';
    root.style.height = 'auto';
    root.style.overflow = '';
    panel.style.position = '';
    panel.style.top = '';
    panel.style.bottom = '';
    panel.style.right = '';
    panel.style.left = '';
    if (mode === 'bar') {
      const vv = window.visualViewport;
      root.style.top = '0';
      root.style.left = (vv ? vv.offsetLeft : 0) + 'px';
      root.style.right = 'auto';
      root.style.bottom = 'auto';
      root.style.width = (vv ? vv.width : window.innerWidth) + 'px';
      root.style.maxWidth = 'none';
      root.style.transform = 'none';
      panel.style.width = '100%';
      panel.style.boxSizing = 'border-box';
      panel.style.display = 'block';
      panel.style.borderRadius = '0 0 16px 16px';
      panel.style.maxHeight = '100dvh';
      if (fab) fab.style.display = 'none';
      if (handle) { handle.style.cursor = 'default'; handle.title = 'صفقات مصر — شريط مثبت أعلى الشاشة'; }
    } else {
      root.style.width = Math.min(370, viewBounds().width * 0.92) + 'px';
      root.style.maxWidth = 'none';
      root.style.right = 'auto';
      panel.style.borderRadius = '16px';
      panel.style.maxHeight = '88vh';
      if (bodyEl) bodyEl.style.display = 'flex';
      if (minimizeBtn) minimizeBtn.textContent = '–';
      if (handle) { handle.style.cursor = 'grab'; handle.title = 'اسحب من هنا لتحريك اللوحة'; }
      restorePanelPosition();
      clampFloating(root);
    }
  }

  // حارس ظهور: لو اللوحة خرجت بره الشاشة لأي سبب، رجّعها فوراً
  function ensurePanelVisible() {
    const root = document.querySelector('#eg-deals-root');
    if (!root) return;
    if (panelMode() === 'circle') {
      const panel = root.querySelector('#eg-deals-panel');
      const open = panel && panel.style.display !== 'none';
      clampCircle(root, !!open);
      if (open) positionCirclePanel(root, panel);
      return;
    }
    if (panelMode() === 'bar') {
      const vv = window.visualViewport;
      root.style.top = '0';
      root.style.left = (vv ? vv.offsetLeft : 0) + 'px';
      root.style.right = 'auto';
      root.style.bottom = 'auto';
      root.style.transform = 'none';
      root.style.width = (vv ? vv.width : window.innerWidth) + 'px';
      root.style.maxWidth = 'none';
      return;
    }
    const vb = viewBounds();
    const rect = root.getBoundingClientRect();
    const offScreen = rect.right < vb.left + 40 || rect.left > vb.left + vb.width - 40 ||
      rect.bottom < vb.top + 40 || rect.top > vb.top + vb.height - 40 || rect.width === 0;
    if (offScreen) resetPanelPosition();
    else clampFloating(root);
  }

  function makeDraggable(root, headerEl, fabEl) {
    let dragging = false, moved = false;
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;

    function onDown(e, allowButton) {
      if (panelMode() !== 'float') return; // السحب في الوضع العائم بس
      if (!allowButton && e.target.closest && e.target.closest('button, input, label')) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      const rect = root.getBoundingClientRect();
      origLeft = rect.left;
      origTop = rect.top;
      root.style.left = origLeft + 'px';
      root.style.top = origTop + 'px';
      root.style.transform = 'none';
      root.style.bottom = 'auto';
      try {
        if (e.target.setPointerCapture) e.target.setPointerCapture(e.pointerId);
      } catch (err) { /* تجاهل */ }
      e.preventDefault();
    }

    function onMove(e) {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
      root.style.left = (origLeft + dx) + 'px';
      root.style.top = (origTop + dy) + 'px';
      // خلي اللوحة كلها جوه الشاشة عشان متتسحبش بره وتختفي
      clampFloating(root);
    }

    function onUp() {
      if (!dragging) return;
      dragging = false;
      if (moved) {
        storeSet('panelPos', JSON.stringify({ left: root.style.left, top: root.style.top }));
        const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
        root.addEventListener('click', swallow, true);
        setTimeout(() => root.removeEventListener('click', swallow, true), 300);
      }
    }

    [headerEl, fabEl].forEach((handle, idx) => {
      if (!handle) return;
      handle.style.touchAction = 'none';
      handle.style.cursor = 'grab';
      handle.addEventListener('pointerdown', (e) => onDown(e, idx === 1));
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });

    if (headerEl) {
      headerEl.addEventListener('dblclick', resetPanelPosition);
    }
  }

  function resetPanelPosition() {
    const root = document.querySelector('#eg-deals-root');
    if (!root) return;
    if (panelMode() === 'circle') {
      storeSet('circlePosV1', '');
      restoreCirclePosition(root);
      const panel = root.querySelector('#eg-deals-panel');
      if (panel && panel.style.display !== 'none') positionCirclePanel(root, panel);
      return;
    }
    if (panelMode() === 'bar') {
      root.style.top = '0';
      root.style.left = '0';
      root.style.right = '0';
      root.style.bottom = 'auto';
      root.style.transform = 'none';
      return;
    }
    root.style.left = '50%';
    root.style.top = 'auto';
    root.style.bottom = '14px';
    root.style.transform = 'translateX(-50%)';
    storeSet('panelPos', '');
  }

  function restorePanelPosition() {
    if (panelMode() !== 'float') return;
    try {
      const raw = storeGet('panelPos', '');
      const pos = raw ? JSON.parse(raw) : null;
      if (!pos || !pos.left) return;
      const root = document.querySelector('#eg-deals-root');
      if (!root) return;
      const left = parseFloat(pos.left);
      const top = parseFloat(pos.top);
      if (!isFinite(left) || !isFinite(top)) return;
      root.style.left = left + 'px';
      root.style.top = top + 'px';
      root.style.transform = 'none';
      root.style.bottom = 'auto';
      clampFloating(root);
    } catch (e) { /* تجاهل */ }
  }

  function filtersActive() {
    return amazonOnly || hideSponsored || priceMin !== null || priceMax !== null || rating4 || realOnly || marketOnly;
  }

  function createUI() {
    document.querySelector('#eg-deals-root')?.remove();
    document.querySelector('#amz-loader-root')?.remove();

    const root = document.createElement('div');
    root.id = 'eg-deals-root';
    root.dir = 'rtl';
    root.lang = 'ar';
    root.style.cssText =
      'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);' +
      'z-index:2147483647;width:min(92vw,370px);' +
      'font-family:system-ui,-apple-system,"Segoe UI",sans-serif;' +
      'direction:rtl;text-align:right;';

    const fab = document.createElement('button');
    fab.id = 'eg-deals-fab';
    fab.textContent = '🔥 عروض';
    fab.style.cssText =
      'display:none;width:100%;padding:12px 16px;border:none;border-radius:999px;' +
      'background:#131921;color:#fff;font-size:16px;font-weight:800;cursor:pointer;' +
      'box-shadow:0 6px 20px rgba(0,0,0,.35);';

    const circleBtn = document.createElement('button');
    circleBtn.id = 'eg-deals-circle';
    circleBtn.textContent = scriptEnabled() ? '🔥' : '⏸️';
    circleBtn.title = 'صفقات مصر — دوس للفتح، واسحب للتحريك';
    circleBtn.style.cssText =
      'display:none;width:56px;height:56px;border:none;border-radius:50%;' +
      'background:#131921;color:#fff;font-size:24px;cursor:grab;touch-action:none;' +
      'align-items:center;justify-content:center;padding:0;' +
      'box-shadow:0 6px 20px rgba(0,0,0,.35);';

    const panel = document.createElement('div');
    panel.id = 'eg-deals-panel';
    panel.style.cssText =
      'background:#fff;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.3);' +
      'border:1px solid #d5d9d9;overflow:hidden;max-height:88vh;overflow-y:auto;';

    panel.innerHTML = `
      <div id="eg-deals-handle" title="اسحب من هنا لتحريك اللوحة" style="background:#131921;color:#fff;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="font-weight:800;font-size:15px;line-height:1.3">⠿ 🔥 صفقات مصر <span style="background:#ff9900;color:#131921;font-size:11px;padding:2px 7px;border-radius:999px;margin-right:4px">${SITE_LABEL}</span></div>
        <div style="display:flex;gap:6px;align-items:center">
          <button id="eg-deals-power" title="تعطيل السكريبت كله أو تشغيله" style="background:#b12704;border:none;color:#fff;height:28px;padding:0 10px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:800;line-height:1">⏸️ تعطيل</button>
          <button id="eg-deals-pin-toggle" title="ثبّت الدايرة في مكانها أو فك تثبيتها" style="background:rgba(255,255,255,.15);border:none;color:#fff;height:28px;padding:0 10px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:700;line-height:1">📌 ثبّت الدايرة</button>
          <button id="eg-deals-mode-toggle" title="بدّل بين الدايرة والشريط العلوي والقائمة العائمة" style="background:rgba(255,255,255,.15);border:none;color:#fff;height:28px;padding:0 10px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:700;line-height:1">⬆️ شريط علوي</button>
          <button id="eg-deals-reset-pos" title="رجّع اللوحة لمكانها" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:13px;line-height:1">⤢</button>
          <button id="eg-deals-minimize" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:16px;line-height:1">–</button>
        </div>
      </div>
      <div id="eg-deals-body" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
        <button id="eg-deals-load" style="width:100%;padding:12px;border:none;border-radius:10px;background:#067d62;color:#fff;font-weight:800;font-size:15px;cursor:pointer">▶️ حمّل كل الصفحات</button>
        <button id="eg-deals-sort" style="width:100%;padding:11px;border:none;border-radius:10px;background:#ff9900;color:#131921;font-weight:800;font-size:14px;cursor:pointer">🔥 رتّب حسب الخصم (الأكبر الأول)</button>
        <button id="eg-deals-stop" style="display:none;width:100%;padding:10px;border:none;border-radius:10px;background:#b12704;color:#fff;font-weight:700;font-size:13px;cursor:pointer">⏹️ إيقاف</button>
        <button id="eg-deals-filters-toggle" style="width:100%;padding:8px;border:none;border-radius:8px;background:#f0f2f2;color:#131921;font-weight:700;font-size:13px;cursor:pointer">⚙️ فلاتر ▾</button>
        <div id="eg-deals-filters" style="display:none;flex-direction:column;gap:10px;background:#f7f7f7;border-radius:10px;padding:10px">
          <div id="eg-deals-seller-row" style="${SITE === 'amazon' ? '' : 'display:none'}">
            <label style="font-size:14px;font-weight:700;color:#131921;display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="checkbox" id="eg-deals-amazon-only" style="width:18px;height:18px"> البائع: Amazon.eg و Amazon Resale
            </label>
            <div style="font-size:11px;color:#888;line-height:1.4;margin-top:2px">بيقبل Amazon.eg و Amazon Resale، وبيعتمد على علامة برايم و«الشحن من أمازون» — أمازون مش بيكتب اسم البائع في نتائج البحث.</div>
          </div>
          <label style="font-size:13px;font-weight:700;color:#131921;display:flex;gap:8px;align-items:center;cursor:pointer">
            <input type="checkbox" id="eg-deals-hide-sponsored" style="width:18px;height:18px"> 🚫 إخفاء الممول
          </label>
          <label style="font-size:13px;font-weight:700;color:#131921;display:flex;gap:8px;align-items:center;cursor:pointer">
            <input type="checkbox" id="eg-deals-livesort" style="width:18px;height:18px"> 🔀 ترتيب تلقائي حسب الخصم
          </label>
          <div style="font-size:11px;color:#888;line-height:1.4">مطفي افتراضياً: المنتجات بتتضاف على طول بترتيب المتجر (أسرع). فعّله عشان تترتّب حي من أكبر خصم وانت بتحمّل — أو دوس «رتّب حسب الخصم» في أي وقت.</div>
          <div style="display:flex;gap:6px;align-items:center;font-size:13px;font-weight:700;color:#131921">
            السعر:
            <input type="number" id="eg-deals-price-min" placeholder="من" min="0" style="width:72px;padding:6px;border:1px solid #d5d9d9;border-radius:6px;font-size:13px">
            <span>—</span>
            <input type="number" id="eg-deals-price-max" placeholder="إلى" min="0" style="width:72px;padding:6px;border:1px solid #d5d9d9;border-radius:6px;font-size:13px">
            <span style="font-weight:400;color:#888">ج</span>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px;font-weight:700;color:#131921">
            أقل خصم:
            <button type="button" data-mindisc="20" style="padding:6px 11px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid #d5d9d9;background:#fff;color:#131921">20%</button>
            <button type="button" data-mindisc="25" style="padding:6px 11px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid #d5d9d9;background:#fff;color:#131921">25%</button>
            <button type="button" data-mindisc="35" style="padding:6px 11px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid #d5d9d9;background:#fff;color:#131921">35%</button>
            <button type="button" data-mindisc="50" style="padding:6px 11px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid #d5d9d9;background:#fff;color:#131921">50%</button>
            <button type="button" data-mindisc="70" style="padding:6px 11px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;border:1px solid #d5d9d9;background:#fff;color:#131921">70%</button>
          </div>
          <div style="font-size:11px;color:#888;line-height:1.4">المنتجات اللي خصمها أقل من كده بتتخفي من الصفحة — غيّر القيمة وهتتطبق فوراً من غير ريفرش، وبتتحفظ للمرات الجاية.</div>
          <label style="font-size:13px;font-weight:700;color:#131921;display:flex;gap:8px;align-items:center;cursor:pointer">
            <input type="checkbox" id="eg-deals-rating4" style="width:18px;height:18px"> ⭐ تقييم 4+ بس
          </label>
          <div style="display:flex;gap:8px">
            <button id="eg-deals-favs" style="flex:1;padding:10px;border:1px solid #d5d9d9;border-radius:10px;background:#fff;color:#131921;font-weight:800;font-size:13px;cursor:pointer">❤️ المفضلة (0)</button>
            <button id="eg-deals-watch" style="flex:1;padding:10px;border:1px solid #d5d9d9;border-radius:10px;background:#fff;color:#131921;font-weight:800;font-size:13px;cursor:pointer">👁️ المتابعة (0)</button>
          </div>
          <div style="display:flex;gap:8px">
            <button id="eg-deals-share" style="flex:1;padding:10px;border:1px solid #d5d9d9;border-radius:10px;background:#fff;color:#131921;font-weight:800;font-size:13px;cursor:pointer">📤 مشاركة أقوى 20</button>
            <button id="eg-deals-export" style="flex:1;padding:10px;border:1px solid #d5d9d9;border-radius:10px;background:#fff;color:#131921;font-weight:800;font-size:13px;cursor:pointer">📥 تصدير Excel</button>
          </div>
        </div>
        <div id="eg-deals-status" style="font-size:13px;line-height:1.5;color:#565959;min-height:20px">جاهز.</div>
        <div id="eg-deals-progress" style="display:none">
          <div style="height:10px;background:#e8e8e8;border-radius:5px;overflow:hidden">
            <div id="eg-deals-progress-bar" style="height:100%;width:0%;background:#067d62;border-radius:5px;transition:width .3s"></div>
          </div>
          <div id="eg-deals-progress-text" style="font-size:12px;line-height:1.5;color:#131921;font-weight:700;margin-top:4px"></div>
        </div>
      </div>
    `;

    root.appendChild(panel);
    root.appendChild(fab);
    root.appendChild(circleBtn);
    document.body.appendChild(root);

    makeDraggable(root, panel.querySelector('#eg-deals-handle'), fab);
    const modeToggleBtn = panel.querySelector('#eg-deals-mode-toggle');
    const pinToggleBtn = panel.querySelector('#eg-deals-pin-toggle');
    const bodyEl = panel.querySelector('#eg-deals-body');
    const minimizeBtnEl = panel.querySelector('#eg-deals-minimize');
    applyPanelMode(root, panel, fab, modeToggleBtn, bodyEl, minimizeBtnEl, circleBtn, pinToggleBtn);
    if (modeToggleBtn) {
      modeToggleBtn.addEventListener('click', () => {
        const cur = panelMode();
        setPanelMode(cur === 'circle' ? 'bar' : (cur === 'bar' ? 'float' : 'circle'));
        applyPanelMode(root, panel, fab, modeToggleBtn, bodyEl, minimizeBtnEl, circleBtn, pinToggleBtn);
        setStatus(panelMode() === 'circle'
          ? 'القائمة بقت دايرة ⭕ — اسحبها لأي مكان، ودوس «📌 ثبّت الدايرة» عشان تقفل حركتها.'
          : (panelMode() === 'bar'
            ? 'القائمة بقت شريط مثبت أعلى الشاشة ⬆️ — دوس «📌 عائمة» لو عايزها عائمة وتتحرك.'
            : 'القائمة بقت عائمة 📌 — اسحبها من الهيدر، ودوس «⭕ دايرة» عشان ترجع دايرة.'));
      });
    }
    if (pinToggleBtn) {
      pinToggleBtn.addEventListener('click', () => {
        setCirclePinned(!circlePinned());
        pinToggleBtn.textContent = circlePinned() ? '🔓 حرّك الدايرة' : '📌 ثبّت الدايرة';
        circleBtn.style.cursor = circlePinned() ? 'pointer' : 'grab';
        setStatus(circlePinned()
          ? 'الدايرة اتثبتت في مكانها 📌 — دوس «🔓 حرّك الدايرة» عشان تحركها تاني.'
          : 'الدايرة بقت حرة 🔓 — اسحبها لأي مكان تحبه.');
      });
    }
    const powerBtn = panel.querySelector('#eg-deals-power');
    function refreshPower() {
      const on = scriptEnabled();
      if (powerBtn) {
        powerBtn.textContent = on ? '⏸️ تعطيل' : '▶️ تشغيل';
        powerBtn.style.background = on ? '#b12704' : '#067d62';
      }
      circleBtn.textContent = on ? '🔥' : '⏸️';
      circleBtn.style.background = on ? '#131921' : '#565959';
      circleBtn.title = on ? 'صفقات مصر — دوس للفتح، واسحب للتحريك' : 'السكريبت متعطل — دوس عشان يشتغل';
      if (bodyEl) bodyEl.style.display = on ? 'flex' : 'none';
    }
    if (powerBtn) {
      powerBtn.addEventListener('click', () => {
        setScriptEnabled(!scriptEnabled());
        location.reload();
      });
    }
    refreshPower();

    // سحب الدايرة وفتح/قفل القائمة بالدوس عليها
    let cDragging = false, cMoved = false, cStartX = 0, cStartY = 0, cOrigLeft = 0, cOrigTop = 0;
    circleBtn.addEventListener('pointerdown', (e) => {
      cMoved = false;
      cStartX = e.clientX;
      cStartY = e.clientY;
      if (circlePinned()) return;
      cDragging = true;
      const rect = root.getBoundingClientRect();
      cOrigLeft = rect.left + viewBounds().left;
      cOrigTop = rect.top + viewBounds().top;
      try { circleBtn.setPointerCapture(e.pointerId); } catch (err) { /* تجاهل */ }
      e.preventDefault();
    });
    circleBtn.addEventListener('pointermove', (e) => {
      if (!cDragging) return;
      const dx = e.clientX - cStartX;
      const dy = e.clientY - cStartY;
      if (Math.abs(dx) + Math.abs(dy) > 5) cMoved = true;
      root.style.left = (cOrigLeft + dx) + 'px';
      root.style.top = (cOrigTop + dy) + 'px';
      clampCircle(root, panel.style.display !== 'none');
      if (panel.style.display !== 'none') positionCirclePanel(root, panel);
    });
    const circleUp = () => {
      if (cDragging && cMoved) {
        storeSet('circlePosV1', JSON.stringify({ left: root.style.left, top: root.style.top }));
      }
      cDragging = false;
    };
    circleBtn.addEventListener('pointerup', circleUp);
    circleBtn.addEventListener('pointercancel', circleUp);
    circleBtn.addEventListener('click', () => {
      if (cMoved) { cMoved = false; return; }
      if (!scriptEnabled()) { setScriptEnabled(true); location.reload(); return; }
      const open = panel.style.display !== 'none';
      if (open) {
        panel.style.display = 'none';
        clampCircle(root, false);
      } else {
        clampCircle(root, true);
        positionCirclePanel(root, panel);
        panel.style.display = 'block';
        if (bodyEl) bodyEl.style.display = 'flex';
      }
    });
    if (!window.__egDealsResizeBound) {
      window.__egDealsResizeBound = true;
      window.addEventListener('resize', ensurePanelVisible);
      window.addEventListener('orientationchange', ensurePanelVisible);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', ensurePanelVisible);
        window.visualViewport.addEventListener('scroll', ensurePanelVisible);
      }
    }

    statusEl = panel.querySelector('#eg-deals-status');
    progWrap = panel.querySelector('#eg-deals-progress');
    progBar = panel.querySelector('#eg-deals-progress-bar');
    progText = panel.querySelector('#eg-deals-progress-text');
    loadBtn = panel.querySelector('#eg-deals-load');
    sortBtn = panel.querySelector('#eg-deals-sort');
    scanBtn = panel.querySelector('#eg-deals-scan');
    stopBtn = panel.querySelector('#eg-deals-stop');
    favsBtn = panel.querySelector('#eg-deals-favs');
    watchListBtn = panel.querySelector('#eg-deals-watch');
    const shareBtn = panel.querySelector('#eg-deals-share');
    const exportBtn = panel.querySelector('#eg-deals-export');
    const compareListBtn = panel.querySelector('#eg-deals-compare');
    const amazonOnlyChk = panel.querySelector('#eg-deals-amazon-only');
    const minimizeBtn = panel.querySelector('#eg-deals-minimize');
    const resetPosBtn = panel.querySelector('#eg-deals-reset-pos');
    const filtersToggle = panel.querySelector('#eg-deals-filters-toggle');
    const filtersBox = panel.querySelector('#eg-deals-filters');
    const priceMinInput = panel.querySelector('#eg-deals-price-min');
    const priceMaxInput = panel.querySelector('#eg-deals-price-max');
    const rating4Chk = panel.querySelector('#eg-deals-rating4');
    const realOnlyChk = panel.querySelector('#eg-deals-real-only');

    updateFavCount();
    updateWatchCount();

    function reportFilters() {
      const r = applyAllFilters();
      if (filtersActive()) {
        setStatus('ظاهر ' + r.visible + ' منتج من ' + r.total + ' بعد الفلاتر.');
      } else {
        setStatus('الفلاتر اتشالت — ظاهر كل المنتجات (' + r.total + ').');
      }
    }

    amazonOnlyChk.checked = amazonOnly;
    amazonOnlyChk.addEventListener('change', () => {
      amazonOnly = amazonOnlyChk.checked;
      reportFilters();
    });

    const autoCmpChk = panel.querySelector('#eg-deals-autocmp');
    if (autoCmpChk) {
      autoCmpChk.checked = autoCmpEnabled();
      autoCmpChk.addEventListener('change', () => {
        storeSet('autoCmpV1', autoCmpChk.checked ? '1' : '0');
        if (!autoCmpChk.checked) {
          autoCmpStop = true;
        } else {
          autoCompareCards();
        }
      });
    }

    const liveSortChk = panel.querySelector('#eg-deals-livesort');
    if (liveSortChk) {
      liveSortChk.checked = liveSortEnabled();
      liveSortChk.addEventListener('change', () => {
        storeSet('liveSortV1', liveSortChk.checked ? '1' : '0');
        if (liveSortChk.checked) {
          // فعّله: رتّب اللي في الصفحة دلوقتي على طول عشان التأثير يبان فوراً
          try { sortByDiscount(); } catch (e) { /* تجاهل */ }
          setStatus('الترتيب التلقائي شغال 🔀 — المنتجات هتترتّب حي من أكبر خصم وانت بتحمّل.');
        } else {
          setStatus('الترتيب التلقائي مطفي — المنتجات بتتضاف بترتيب المتجر، ودوس «رتّب حسب الخصم» في أي وقت.');
        }
      });
    }

    let priceTimer = null;
    function onPriceInput() {
      if (priceTimer) clearTimeout(priceTimer);
      priceTimer = setTimeout(() => {
        const mn = parseInt(priceMinInput.value, 10);
        const mx = parseInt(priceMaxInput.value, 10);
        priceMin = !isNaN(mn) && mn > 0 ? mn : null;
        priceMax = !isNaN(mx) && mx > 0 ? mx : null;
        reportFilters();
      }, 400);
    }
    priceMinInput.addEventListener('input', onPriceInput);
    priceMaxInput.addEventListener('input', onPriceInput);

    rating4Chk.checked = rating4;
    rating4Chk.addEventListener('change', () => {
      rating4 = rating4Chk.checked;
      reportFilters();
    });

    if (realOnlyChk) {
      realOnlyChk.checked = realOnly;
      realOnlyChk.addEventListener('change', () => {
        realOnly = realOnlyChk.checked;
        reportFilters();
      });
    }

    const hideSponsoredChk = panel.querySelector('#eg-deals-hide-sponsored');
    if (hideSponsoredChk) {
      hideSponsored = storeGet('hideSponsoredV1', '1') === '1';
      hideSponsoredChk.checked = hideSponsored;
      hideSponsoredChk.addEventListener('change', () => {
        hideSponsored = hideSponsoredChk.checked;
        storeSet('hideSponsoredV1', hideSponsored ? '1' : '0');
        reportFilters();
      });
    }

    // أقل خصم (في قسم الفلاتر): أزرار سريعة 20/25/35/50% — محفوظة، وبتعيد
    // الفلترة فوراً من غير ريفرش (المنتجات المخفية بترجع لو قلّلت الحد)
    const minDiscBtns = Array.from(panel.querySelectorAll('[data-mindisc]'));
    function refreshMinDiscButtons() {
      minDiscBtns.forEach(b => {
        const active = parseInt(b.dataset.mindisc, 10) === MIN_DISCOUNT;
        b.style.background = active ? '#131921' : '#fff';
        b.style.color = active ? '#fff' : '#131921';
        b.style.borderColor = active ? '#131921' : '#d5d9d9';
      });
    }
    refreshMinDiscButtons();
    minDiscBtns.forEach(b => {
      b.addEventListener('click', () => {
        const v = parseInt(b.dataset.mindisc, 10);
        if (isNaN(v) || v === MIN_DISCOUNT) return;
        const lowered = v < MIN_DISCOUNT;
        setMinDiscount(v);
        refreshMinDiscButtons();
        try { decorateCards(getCards()); } catch (e) { /* تجاهل */ }
        const r = applyAllFilters();
        setStatus('أقل خصم بقى ' + v + '% — ظاهر ' + r.visible + ' منتج من ' + r.total + '.' +
          (lowered ? ' المنتجات اللي اتخطت أثناء تحميل الصفحات هتظهر لو عملت ريفرش وحمّلت تاني.' : ''));
      });
    });

    filtersToggle.addEventListener('click', () => {
      const open = filtersBox.style.display !== 'none';
      filtersBox.style.display = open ? 'none' : 'flex';
      filtersToggle.textContent = open ? '⚙️ فلاتر ▾' : '⚙️ فلاتر ▴';
    });

    loadBtn.addEventListener('click', loadAllPages);

    sortBtn.addEventListener('click', () => {
      let r = null;
      try {
        r = sortByDiscount();
      } catch (e) {
        console.warn('[Egypt Deals] sort button error', e);
        setStatus('حصلت مشكلة أثناء الترتيب — جرّب تعمل ريفرش للصفحة.', true);
        return;
      }
      if (!r) {
        setStatus('مفيش منتجات في الصفحة دي. افتح قسم أو صفحة بحث الأول.', true);
        return;
      }
      if (r.error) {
        setStatus('حصلت مشكلة أثناء الترتيب — جرّب تعمل ريفرش للصفحة.', true);
        return;
      }
      if (r.sorted === 0) {
        setStatus('مفيش منتجات بخصم ' + MIN_DISCOUNT + '% أو أكتر في الصفحة دي — كل المنتجات اتخفت لأن خصمها أقل من ' + MIN_DISCOUNT + '% أو مفيش عليها خصم. قلّل «أقل خصم» من الفلاتر عشان تشوفهم.');
        return;
      }
      setStatus('تم الترتيب ✅ — ' + r.sorted + ' منتج عليهم خصم، من الأكبر للأصغر' + (r.hidden > 0 ? '، واتخفى ' + r.hidden + ' منتج من غير خصم أو خصم أقل من ' + MIN_DISCOUNT + '%.' : '.'));
    });

    if (scanBtn) scanBtn.addEventListener('click', scanMarket);
    if (compareListBtn) compareListBtn.addEventListener('click', openCompareList);

    // pointerdown بيوصل أسرع من click لما الصفحة تقيلة — عشان زرار الإيقاف
    // يستجيب حتى لو المتصفح مشغول
    const onStopPress = () => {
      stopRequested = true;
      autoCmpStop = true;
      stopBtn.textContent = 'جارٍ الإيقاف... ⏳';
      stopBtn.disabled = true;
    };
    stopBtn.addEventListener('pointerdown', onStopPress);
    stopBtn.addEventListener('click', onStopPress);

    favsBtn.addEventListener('click', openFavs);
    watchListBtn.addEventListener('click', openWatch);
    shareBtn.addEventListener('click', shareTop);
    exportBtn.addEventListener('click', exportToCSV);
    resetPosBtn.addEventListener('click', resetPanelPosition);

    minimizeBtn.addEventListener('click', () => {
      if (panelMode() === 'circle') {
        panel.style.display = 'none';
        clampCircle(root, false);
        return;
      }
      if (panelMode() === 'bar') {
        // في وضع الشريط: صغّر جسم القائمة وسيب الشريط العلوي ظاهر
        const collapsed = bodyEl && bodyEl.style.display === 'none';
        if (bodyEl) bodyEl.style.display = collapsed ? 'flex' : 'none';
        minimizeBtn.textContent = collapsed ? '–' : '+';
        return;
      }
      panel.style.display = 'none';
      fab.style.display = 'block';
    });

    fab.addEventListener('click', () => {
      fab.style.display = 'none';
      panel.style.display = 'block';
    });

    if (!scriptEnabled()) setStatus('السكريبت متعطل ⏸️ — دوس ▶️ تشغيل أو دوس على الدايرة عشان يشتغل.');

    // بادجات الخصم على أول صفحة + رسالة البداية
    setTimeout(() => {
      try {
        const cards = getCards();
        decorateCards(cards);
        detectAndApplyThreeCol();
        if (isNoResultsPage()) {
          setStatus('مفيش منتجات في الصفحة دي. افتح قسم أو صفحة بحث الأول.', true);
        } else if (cards.length > 0) {
          const withDiscount = cards.filter(c => parseFloat(c.dataset.egDiscount || '0') > 0).length;
          setStatus('جاهز — في الصفحة دي ' + cards.length + ' منتج على ' + SITE_LABEL + '، منهم ' + withDiscount + ' عليهم خصم. دوس «حمّل كل الصفحات» عشان يجيب باقي الصفحات' + (liveSortEnabled() ? ' ويرتبهم.' : '.'));
        } else {
          setStatus('افتح أي قسم أو صفحة بحث في ' + SITE_LABEL + '، وبعدين دوس «حمّل كل الصفحات».');
        }
        // فحص تلقائي للمنتجات اللي بتتابعها (كل ساعتين) — يسجل الأسعار وينبهك لو لقى عرض حلو
        maybeAutoCheckWatch();
        // مقارنة تلقائية على أول صفحة بعد ثواني — عشان أختام "أرخص سعر" تظهر من غير ما تدوس حاجة
        setTimeout(() => { try { autoCompareCards(); } catch (e) {} }, 2500);
      } catch (e) {
        console.warn('[Egypt Deals] init error', e);
      }
    }, 1200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createUI);
  } else {
    createUI();
  }

  // إخفاء الأقسام المقترحة وتذييل أمازون — فحص أولي وفحص دوري عشان
  // الأقسام اللي بتظهر متأخر بعد تحميل الصفحة
  hideRelatedSections();
  setInterval(() => {
    hideRelatedSections();
    // بعض المواقع (جوميا خصوصاً) بتعيد رسم الصفحة وبتشيل أيقونة الاسكربت —
    // رجّعها لو اختفت
    if (document.body && !document.querySelector('#eg-deals-root')) {
      try { createUI(); } catch (e) { /* تجاهل */ }
    } else {
      try { ensurePanelVisible(); } catch (e) { /* تجاهل */ }
    }
  }, 2000);

  // المواقع دي بتغيّر المحتوى أحياناً من غير ريفرش (نون صفحة تفاعلية) — راقب تغيير الـ URL
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      marketOnly = false;
      threeColState = 'unknown'; // صفحة جديدة — أعد فحص الشبكة من الأول
      closeFavs();
      setTimeout(() => {
        if (!document.querySelector('#eg-deals-root')) createUI();
        else { decorateCards(getCards()); applyAllFilters(); }
      }, 1200);
      setTimeout(() => { decorateCards(getCards()); applyAllFilters(); detectAndApplyThreeCol(); }, 3500);
      setTimeout(() => { try { autoCompareCards(); } catch (e) {} }, 5000);
    }
  }, 1500);

  // راقب الكروت الجديدة اللي بتظهر من غير ريفرش (صفحات تفاعلية)
  let moTimer = null;
  const mo = new MutationObserver(() => {
    if (moTimer) return;
    moTimer = setTimeout(() => {
      moTimer = null;
      // أثناء تحميل الصفحات، المحمّل نفسه بيزخرف الكروت الجديدة — فتجاهل
      // المراقبة هنا عشان متزاحمش التحميل وتتقل الصفحة مع آلاف المنتجات
      if (isLoading) return;
      try {
        const cards = getCards();
        decorateCards(cards);
        // المنتجات اللي بتظهر متأخر (تحميل تلقائي مع السكرول): أخفي منها
        // اللي من غير خصم أو خصمه أقل من الحد الأدنى — زي الترتيب بالظبط،
        // عشان الصفحة متتمليش منتجات تحت الحد الأدنى (إخفاء مش إزالة،
        // عشان ترجع لو المستخدم قلّل الحد من الفلاتر)
        cards.forEach(card => {
          const d = parseFloat(card.dataset.egDiscount || '');
          if (!isNaN(d) && d < MIN_DISCOUNT) card.style.display = 'none';
        });
        detectAndApplyThreeCol();
      } catch (e) { /* تجاهل */ }
    }, 900);
  });
  try {
    if (document.body) mo.observe(document.body, { childList: true, subtree: true });
    else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));
  } catch (e) { /* تجاهل */ }

  // احفظ تاريخ الأسعار بشكل دوري
  setInterval(saveHistory, 10000);

  // فحص أسعار المتابعة كل ساعتين طول ما التطبيق مفتوح (الدالة نفسها
  // بتتأكد إن عدّى ساعتين على آخر فحص قبل ما تشتغل)
  setInterval(() => { maybeAutoCheckWatch(); }, 30 * 60 * 1000);

})();
