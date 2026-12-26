(() => {
  'use strict';

  if (window.__bsUpdaterLoaded) return;
  window.__bsUpdaterLoaded = true;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;

  const POLL_MS = 20000;
  const MIN_CHECK_GAP_MS = 2500;
  const MTIME_JITTER_SEC = 30;
  const APPLIED_KEY = 'bs_upd_applied_v2';
  const FRESH_TARGETS_KEY = 'bs_fresh_targets_v1';

  // Clean our cache-busting query param from the address bar right after reload
  const initUrl = new URL(location.href);
  const loadedViaUpdate = initUrl.searchParams.has('_bsupd');
  if (loadedViaUpdate) {
    initUrl.searchParams.delete('_bsupd');
    const cleanHref = initUrl.pathname
      + (initUrl.searchParams.toString() ? '?' + initUrl.searchParams.toString() : '')
      + initUrl.hash;
    try { history.replaceState(history.state, '', cleanHref); } catch (e) {}
  }

  function canonicalUrl(u) {
    const parsed = new URL(u, location.href);
    return parsed.origin + parsed.pathname;
  }

  const currentPathUrl = canonicalUrl(location.href);
  const isHub = /\/(index\.html|anti-timer\.html|discipline\.html)?$/.test(location.pathname);
  const updateScriptUrl = canonicalUrl('./app-update.js');
  const emojiScriptUrl = canonicalUrl('./apple-emoji.js');

  const watchedSet = new Set([currentPathUrl, updateScriptUrl, emojiScriptUrl]);
  if (isHub) {
    [
      './index.html',
      './anti-timer.html',
      './discipline.html',
      './brainstorm.css',
      './questions-data.js',
      './brainstorm-app.js',
      './patan-konspekt.html',
      './mikra-konspekt.html',
      './mikra-praktika.html',
      './pc.html',
      './tracker.html',
      './patan-bilety.html',
      './roadmap-v4.html',
      './patan-tree-50.html',
      './patan-test-v18.html'
    ].forEach(p => watchedSet.add(canonicalUrl(p)));
  } else {
    [
      './index.html',
      './anti-timer.html',
      './discipline.html',
      './brainstorm.css',
      './brainstorm-app.js'
    ].forEach(p => watchedSet.add(canonicalUrl(p)));
  }
  const watchedUrls = Array.from(watchedSet);

  function parseDocLastModified() {
    const raw = document.lastModified;
    if (!raw) return 0;
    const m = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/);
    if (m) return new Date(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]).getTime();
    const t = Date.parse(raw);
    return isNaN(t) ? 0 : t;
  }
  const docLastModMs = parseDocLastModified();

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  function readSessionJson(key) {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  const appliedInfo = readSessionJson(APPLIED_KEY);
  const recentlyApplied = Boolean(
    appliedInfo &&
    appliedInfo.path === location.pathname &&
    (Date.now() - appliedInfo.ts) < 20000
  );

  const freshTargets = readSessionJson(FRESH_TARGETS_KEY);
  if (loadedViaUpdate && freshTargets && Array.isArray(freshTargets.urls)) {
    const rest = freshTargets.urls.filter(u => u !== currentPathUrl);
    try {
      if (rest.length) sessionStorage.setItem(FRESH_TARGETS_KEY, JSON.stringify({ ts: freshTargets.ts, urls: rest }));
      else sessionStorage.removeItem(FRESH_TARGETS_KEY);
    } catch (e) {}
  }
  const autoApplyPending = Boolean(
    !loadedViaUpdate &&
    !recentlyApplied &&
    freshTargets &&
    (Date.now() - freshTargets.ts) < 300000 &&
    Array.isArray(freshTargets.urls) &&
    freshTargets.urls.includes(currentPathUrl)
  );

  const baselines = Object.create(null);
  const latest = Object.create(null);
  const changedUrls = new Set();

  let initialized = false;
  let updateAvailable = false;
  let applying = false;
  let minimized = false;
  let offlineFlash = false;
  let checking = false;
  let lastCheckAt = 0;

  let hostEl = null;
  let shadow = null;
  let dockObserver = null;

  async function probeUrl(url, cacheMode) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    try {
      const reqUrl = cacheMode === 'no-store'
        ? url + (url.includes('?') ? '&' : '?') + '_bschk=' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)
        : url;
      let res = await fetch(reqUrl, {
        method: 'HEAD',
        cache: cacheMode,
        credentials: 'same-origin',
        signal: ctrl ? ctrl.signal : undefined
      });
      if (res.status === 405 || res.status === 501) {
        res = await fetch(reqUrl, {
          method: 'GET',
          cache: cacheMode,
          credentials: 'same-origin',
          signal: ctrl ? ctrl.signal : undefined
        });
      }
      if (!res.ok) return null;

      const rawEtag = (res.headers.get('etag') || '').trim();
      const etag = rawEtag.replace(/^W\//i, '');
      const lastMod = (res.headers.get('last-modified') || '').trim();
      const len = (res.headers.get('content-length') || '').trim();
      const lastModMs = lastMod ? Date.parse(lastMod) : 0;

      // GitHub Pages / Nginx ETags have the form "<hex_mtime>-<hex_size>" where
      // different origin replicas can differ by 1-10s in mtime for the exact same deploy.
      const ghMatch = etag.match(/^"([0-9a-f]+)-([0-9a-f]+)"$/i);
      const mtimeSec = ghMatch
        ? parseInt(ghMatch[1], 16)
        : (lastModMs && !isNaN(lastModMs) ? Math.floor(lastModMs / 1000) : 0);
      const sizeHex = ghMatch ? ghMatch[2].toLowerCase() : '';

      let sig = '';
      if (ghMatch) {
        sig = 'gh:' + sizeHex;
      } else if (etag) {
        sig = 'e:' + etag;
      } else if (lastMod) {
        sig = 'm:' + lastMod + (len ? '|' + len : '');
      } else if (len) {
        sig = 'l:' + len;
      } else if (cacheMode === 'no-store') {
        const getRes = await fetch(reqUrl, {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: ctrl ? ctrl.signal : undefined
        });
        if (!getRes.ok) return null;
        const txt = await getRes.text();
        sig = 'h:' + fnv1a(txt) + ':' + txt.length;
      }

      if (!sig) return null;
      return {
        sig,
        etag,
        sizeHex,
        mtimeSec,
        len,
        lastMod,
        lastModMs: isNaN(lastModMs) ? 0 : lastModMs
      };
    } catch (e) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function isRealChange(prev, next) {
    if (!prev || !next) return false;
    // GitHub Pages / Nginx mtime-size ETag: real change if size changed OR mtime moved forward >= 30s
    if (prev.sizeHex && next.sizeHex) {
      if (prev.sizeHex !== next.sizeHex) return true;
      return (next.mtimeSec - prev.mtimeSec) >= MTIME_JITTER_SEC;
    }
    // Non-mtime ETag (e.g. Vercel / Cloudflare content hash)
    if (prev.etag && next.etag) {
      return prev.etag !== next.etag;
    }
    // Fallback: Last-Modified + Content-Length
    if (prev.len && next.len && prev.len !== next.len) return true;
    if (prev.lastModMs && next.lastModMs) {
      return (next.lastModMs - prev.lastModMs) >= (MTIME_JITTER_SEC * 1000);
    }
    return prev.sig !== next.sig;
  }

  function hasVisibleDock() {
    const dock = document.querySelector('.dock');
    if (!dock) return false;
    const r = dock.getBoundingClientRect();
    return r.height > 0 && r.bottom >= window.innerHeight - 24;
  }

  function ensureUI() {
    if (hostEl) return;
    hostEl = document.createElement('div');
    hostEl.id = 'bs-upd-host';
    hostEl.style.cssText = 'position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:2147483000;pointer-events:none;transition:bottom .2s ease;';
    shadow = hostEl.attachShadow ? hostEl.attachShadow({ mode: 'open' }) : hostEl;

    const style = document.createElement('style');
    style.textContent = `
      @keyframes bsPopIn {
        0% { opacity: 0; transform: translateY(16px) scale(.92); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes bsSpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes bsPulse {
        0% { box-shadow: 0 0 0 0 rgba(74, 222, 128, .75); }
        70% { box-shadow: 0 0 0 8px rgba(74, 222, 128, 0); }
        100% { box-shadow: 0 0 0 0 rgba(74, 222, 128, 0); }
      }
      .wrap {
        display: inline-flex;
        align-items: center;
        border-radius: 999px;
        background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
        color: #fff;
        border: 1px solid rgba(255, 255, 255, .22);
        box-shadow: 0 10px 28px rgba(29, 78, 216, .42), inset 0 1px 0 rgba(255, 255, 255, .24);
        pointer-events: auto;
        font: 600 14px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        animation: bsPopIn .28s cubic-bezier(.22, 1, .36, 1) both;
        overflow: hidden;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
      }
      .wrap.mini {
        width: 46px;
        height: 46px;
        border-radius: 50%;
        justify-content: center;
        overflow: visible;
        position: relative;
      }
      button {
        appearance: none;
        -webkit-appearance: none;
        border: 0;
        margin: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
      }
      .main-btn {
        height: 44px;
        padding: 0 14px 0 13px;
        gap: 8px;
        white-space: nowrap;
      }
      .mini .main-btn {
        width: 46px;
        height: 46px;
        padding: 0;
        border-radius: 50%;
      }
      .main-btn:active, .close-btn:active {
        background: rgba(255, 255, 255, .14);
      }
      .main-btn:disabled {
        cursor: default;
        opacity: .9;
      }
      .close-btn {
        width: 34px;
        height: 44px;
        padding: 0 2px 0 0;
        border-left: 1px solid rgba(255, 255, 255, .2);
        font-size: 16px;
        line-height: 1;
        opacity: .85;
      }
      .close-btn:hover { opacity: 1; }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #4ade80;
        flex: none;
        animation: bsPulse 1.8s infinite;
      }
      .mini .dot {
        position: absolute;
        top: 1px;
        right: 1px;
        width: 11px;
        height: 11px;
        border: 2px solid #1d4ed8;
        box-sizing: border-box;
      }
      .ico {
        width: 17px;
        height: 17px;
        flex: none;
        display: block;
      }
      .mini .ico {
        width: 20px;
        height: 20px;
      }
      .spin {
        animation: bsSpin .75s linear infinite;
      }
    `;

    const container = document.createElement('div');
    container.id = 'bs-upd-root';
    shadow.appendChild(style);
    shadow.appendChild(container);
    (document.body || document.documentElement).appendChild(hostEl);

    if (typeof MutationObserver !== 'undefined' && document.body) {
      dockObserver = new MutationObserver(syncPosition);
      dockObserver.observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener('resize', syncPosition, { passive: true });
    syncPosition();
  }

  function syncPosition() {
    if (!hostEl) return;
    hostEl.style.bottom = hasVisibleDock()
      ? 'calc(84px + env(safe-area-inset-bottom, 0px))'
      : 'calc(18px + env(safe-area-inset-bottom, 0px))';
  }

  function renderUI() {
    if (!updateAvailable) return;
    ensureUI();
    syncPosition();
    const root = shadow.querySelector('#bs-upd-root');
    if (!root) return;

    const svg = `<svg class="ico${applying ? ' spin' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`;

    if (minimized && !applying) {
      root.innerHTML = `<div class="wrap mini">
        <button class="main-btn" id="bs-go" type="button" title="Доступно обновление — нажмите, чтобы обновить" aria-label="Обновить приложение">${svg}<span class="dot"></span></button>
      </div>`;
    } else {
      const label = offlineFlash ? 'Нет сети' : (applying ? 'Обновляем…' : 'Обновить');
      root.innerHTML = `<div class="wrap">
        <button class="main-btn" id="bs-go" type="button" ${applying ? 'disabled' : ''} title="Появилось обновление сайта — нажмите, чтобы применить">
          ${applying ? '' : '<span class="dot"></span>'}
          ${svg}
          <span>${label}</span>
        </button>
        ${applying ? '' : '<button class="close-btn" id="bs-min" type="button" title="Свернуть значок" aria-label="Свернуть">×</button>'}
      </div>`;
    }

    const goBtn = shadow.querySelector('#bs-go');
    if (goBtn) goBtn.onclick = applyUpdate;
    const minBtn = shadow.querySelector('#bs-min');
    if (minBtn) {
      minBtn.onclick = e => {
        e.stopPropagation();
        minimized = true;
        renderUI();
      };
    }
  }

  function showUpdate() {
    if (!updateAvailable) {
      updateAvailable = true;
      minimized = false;
    }
    renderUI();
  }

  async function applyUpdate() {
    if (applying) return;
    if (navigator.onLine === false) {
      offlineFlash = true;
      minimized = false;
      renderUI();
      setTimeout(() => {
        offlineFlash = false;
        renderUI();
      }, 2200);
      return;
    }

    applying = true;
    minimized = false;
    renderUI();

    try {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    } catch (e) {}

    const toReload = new Set([currentPathUrl, updateScriptUrl]);
    changedUrls.forEach(u => toReload.add(u));
    const idxUrl = canonicalUrl('./index.html');
    const rootDirUrl = canonicalUrl('./');
    if (isHub || changedUrls.has(idxUrl) || changedUrls.has(rootDirUrl)) {
      toReload.add(rootDirUrl);
      toReload.add(idxUrl);
    }

    try {
      sessionStorage.setItem(APPLIED_KEY, JSON.stringify({
        path: location.pathname,
        sigs: latest,
        ts: Date.now()
      }));
      const prevFresh = readSessionJson(FRESH_TARGETS_KEY);
      const mergedTargets = new Set(
        prevFresh && (Date.now() - prevFresh.ts) < 300000 && Array.isArray(prevFresh.urls)
          ? prevFresh.urls
          : []
      );
      mergedTargets.delete(currentPathUrl);
      if (isHub) {
        mergedTargets.delete(rootDirUrl);
        mergedTargets.delete(idxUrl);
      }
      changedUrls.forEach(u => {
        if (u !== currentPathUrl && u !== updateScriptUrl) mergedTargets.add(u);
      });
      if (mergedTargets.has(idxUrl)) mergedTargets.add(rootDirUrl);
      if (mergedTargets.size) {
        sessionStorage.setItem(FRESH_TARGETS_KEY, JSON.stringify({
          ts: Date.now(),
          urls: Array.from(mergedTargets)
        }));
      } else {
        sessionStorage.removeItem(FRESH_TARGETS_KEY);
      }
    } catch (e) {}

    const prep = (async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(async r => {
            try { await r.update(); } catch (e) {}
            if (r.waiting) {
              try { r.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
            }
          }));
        }
      } catch (e) {}

      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k).catch(() => {})));
        }
      } catch (e) {}

      await Promise.all(Array.from(toReload).map(u =>
        fetch(u, { cache: 'reload', credentials: 'same-origin' }).catch(() => {})
      ));
    })();

    await Promise.race([prep, new Promise(r => setTimeout(r, 3500))]);

    const nextUrl = new URL(location.href);
    nextUrl.searchParams.set('_bsupd', String(Date.now()));
    location.replace(nextUrl.href);
  }

  async function checkForUpdates(force) {
    if (applying || checking) return false;
    if (navigator.onLine === false) return false;
    const now = Date.now();
    if (!force && (now - lastCheckAt) < MIN_CHECK_GAP_MS) return false;
    checking = true;
    lastCheckAt = now;

    try {
      const results = await Promise.all(watchedUrls.map(async u => [u, await probeUrl(u, 'no-store')]));
      let anyValid = false;

      if (!initialized) {
        let curProbe = null;
        for (const [u, p] of results) {
          if (!p) continue;
          anyValid = true;
          baselines[u] = p;
          latest[u] = p;
          if (u === currentPathUrl) curProbe = p;
        }
        if (!anyValid) return false;
        initialized = true;

        // Detect if iOS/browser loaded a stale cached copy of the current page on cold start
        if (!loadedViaUpdate && !recentlyApplied && curProbe) {
          let staleCurrent = false;
          if (curProbe.lastModMs && docLastModMs && (curProbe.lastModMs - docLastModMs) >= (MTIME_JITTER_SEC * 1000)) {
            staleCurrent = true;
          } else if (!curProbe.lastModMs && curProbe.etag && !curProbe.sizeHex) {
            const cachedProbe = await probeUrl(currentPathUrl, 'force-cache');
            if (cachedProbe && cachedProbe.etag && cachedProbe.etag !== curProbe.etag) {
              staleCurrent = true;
            }
          }
          if (staleCurrent) {
            changedUrls.add(currentPathUrl);
            if (autoApplyPending) {
              applyUpdate();
              return true;
            }
            showUpdate();
            return true;
          }
        }
        return false;
      }

      let foundChange = false;
      for (const [u, p] of results) {
        if (!p) continue;
        latest[u] = p;
        if (!baselines[u]) {
          baselines[u] = p;
        } else if (isRealChange(baselines[u], p)) {
          changedUrls.add(u);
          foundChange = true;
        } else if (p.mtimeSec > (baselines[u].mtimeSec || 0)) {
          // Absorb minor replica mtime jitter by keeping highest mtime seen for this deploy
          baselines[u] = p;
        }
      }

      if (foundChange) {
        const allAlreadyApplied = recentlyApplied && appliedInfo && appliedInfo.sigs &&
          Array.from(changedUrls).every(u => appliedInfo.sigs[u] && !isRealChange(appliedInfo.sigs[u], latest[u]));
        if (!allAlreadyApplied) {
          showUpdate();
          return true;
        }
      }
      return false;
    } finally {
      checking = false;
    }
  }

  // Expose helper for manual/debug checks if needed
  window.__bsCheckUpdate = () => checkForUpdates(true);

  function start() {
    setTimeout(() => checkForUpdates(true), 800);
    setInterval(() => {
      if (!document.hidden) checkForUpdates(false);
    }, POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkForUpdates(true);
    });
    window.addEventListener('pageshow', e => {
      if (e.persisted || !document.hidden) checkForUpdates(true);
    });
    window.addEventListener('focus', () => {
      if (!document.hidden) checkForUpdates(false);
    });
    window.addEventListener('online', () => {
      checkForUpdates(true);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
