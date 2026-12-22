(() => {
  'use strict';

  if (window.__bsAppleEmojiLoaded) return;
  window.__bsAppleEmojiLoaded = true;

  // Apple devices already have native Apple Color Emoji built-in
  const ua = navigator.userAgent || '';
  const plat = navigator.platform || '';
  const isApple = /Mac|iPhone|iPad|iPod/i.test(plat || ua) ||
    (navigator.maxTouchPoints > 1 && /Mac/i.test(ua));
  if (isApple) return;

  const CDN_BASE = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/';

  // Match emoji sequences (flags, keycaps, ZWJ sequences, skin tones, variation selectors)
  let EMOJI_RE, EMOJI_PRES_RE;
  try {
    EMOJI_RE = new RegExp(
      '(?:\\p{Regional_Indicator}{2}|[0-9#*]\\uFE0F?\\u20E3|\\p{Extended_Pictographic}(?:\\uFE0F|\\uFE0E|\\p{Emoji_Modifier})?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|\\uFE0E|\\p{Emoji_Modifier})?)*)',
      'gu'
    );
    EMOJI_PRES_RE = new RegExp('^\\p{Emoji_Presentation}$', 'u');
  } catch (e) {
    return;
  }

  // Keep bare typographic UI symbols as native colored text unless explicitly suffixed with FE0F
  const SKIP_BARE = new Set([
    0x25b6, // ▶
    0x23f9, // ⏹
    0x2714, // ✔
    0x2716, // ✖
    0x2139, // ℹ
    0x00a9, // ©
    0x00ae, // ®
    0x2122, // ™
    0x2194, // ↔
    0x2195, // ↕
    0x21a9, // ↩
    0x21aa  // ↪
  ]);

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT',
    'SELECT', 'OPTION', 'CODE', 'PRE', 'SVG', 'MATH', 'TITLE', 'IMG'
  ]);

  function toAppleCode(str) {
    const cps = Array.from(str, c => c.codePointAt(0));
    if (!cps.length) return null;
    if (cps.includes(0xfe0e)) return null; // explicit text presentation
    if (cps.length === 1 && SKIP_BARE.has(cps[0])) return null;
    if (cps.length === 1 && !EMOJI_PRES_RE.test(str)) {
      return cps[0].toString(16).padStart(4, '0') + '-fe0f';
    }
    return cps.map(c => c.toString(16).padStart(4, '0')).join('-');
  }

  function injectStyle() {
    if (document.getElementById('bs-apple-emoji-style')) return;
    const st = document.createElement('style');
    st.id = 'bs-apple-emoji-style';
    st.textContent =
      'img.apple-em{' +
      'display:inline-block!important;' +
      'width:1.15em!important;' +
      'height:1.15em!important;' +
      'margin:0 .06em!important;' +
      'padding:0!important;' +
      'border:0!important;' +
      'border-radius:0!important;' +
      'background:none!important;' +
      'vertical-align:-0.2em!important;' +
      'object-fit:contain!important;' +
      'pointer-events:none!important;' +
      'user-select:none!important;' +
      'flex:none!important;' +
      '}';
    (document.head || document.documentElement).appendChild(st);
  }

  function isSkippedElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.hasAttribute && el.hasAttribute('data-no-apple-emoji')) return true;
    return false;
  }

  function hasSkippedAncestor(node) {
    let cur = node.parentNode;
    while (cur && cur.nodeType === 1) {
      if (isSkippedElement(cur)) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  function makeEmojiImg(emoji, code) {
    const img = document.createElement('img');
    img.className = 'apple-em';
    img.alt = emoji;
    img.draggable = false;
    img.decoding = 'async';
    img.src = CDN_BASE + code + '.png';
    img.onerror = function () {
      if (!img.dataset.r) {
        img.dataset.r = '1';
        const altCode = code.endsWith('-fe0f') ? code.slice(0, -5) : (code + '-fe0f');
        img.src = CDN_BASE + altCode + '.png';
        return;
      }
      if (img.parentNode) {
        img.parentNode.replaceChild(document.createTextNode(emoji), img);
      }
    };
    return img;
  }

  function processTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    const text = node.nodeValue;
    if (!text) return;
    EMOJI_RE.lastIndex = 0;
    if (!EMOJI_RE.test(text)) return;
    if (hasSkippedAncestor(node)) return;

    EMOJI_RE.lastIndex = 0;
    let frag = null;
    let lastIdx = 0;
    let match;

    while ((match = EMOJI_RE.exec(text)) !== null) {
      const emoji = match[0];
      const code = toAppleCode(emoji);
      if (!code) continue;
      if (!frag) frag = document.createDocumentFragment();
      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      frag.appendChild(makeEmojiImg(emoji, code));
      lastIdx = match.index + emoji.length;
    }

    if (!frag) return;
    if (lastIdx < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIdx)));
    }
    if (node.parentNode) {
      node.parentNode.replaceChild(frag, node);
    }
  }

  function walkAndReplace(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      processTextNode(root);
      return;
    }
    if (root.nodeType !== 1 || isSkippedElement(root)) return;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(n) {
          if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
          let p = n.parentNode;
          if (p && isSkippedElement(p)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );
    const list = [];
    let cur;
    while ((cur = walker.nextNode())) list.push(cur);
    for (let i = 0; i < list.length; i++) {
      processTextNode(list[i]);
    }
  }

  const pending = new Set();
  let rafId = 0;
  let observer = null;

  function flush() {
    rafId = 0;
    if (!pending.size) return;
    const nodes = Array.from(pending);
    pending.clear();
    if (observer) observer.disconnect();
    try {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n && n.isConnected) walkAndReplace(n);
      }
    } finally {
      startObserver();
    }
  }

  function schedule(node) {
    if (!node) return;
    pending.add(node);
    if (!rafId) rafId = requestAnimationFrame(flush);
  }

  function startObserver() {
    if (!document.body || typeof MutationObserver === 'undefined') return;
    if (!observer) {
      observer = new MutationObserver(mutations => {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type === 'characterData') {
            schedule(m.target);
          } else if (m.type === 'childList') {
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (n.nodeType === 1 && n.tagName === 'IMG' && n.classList.contains('apple-em')) continue;
              schedule(n);
            }
          }
        }
      });
    }
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function boot() {
    injectStyle();
    if (document.body) {
      walkAndReplace(document.body);
      startObserver();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
