// content-ai.js — AI loop bridge for EXT OS (runs inside the AI pane only).
//   AI pane  ──{aiReply, aiCode}──►  index.js  ──►  tool pane (CMP)
//   AI pane  ◄──{sendToAI}─────────  index.js  ◄──  tool pane (CMP)
// If a site changes its HTML, fix the selector lists in SITES below. Nothing else needs to change.
(function () {
  'use strict';

    // Only run when this frame is a DIRECT child of the extension page (same check as content-swipe.js)
    if (window === window.top) return;
    var extOrigin = '';
    try { extOrigin = chrome.runtime.getURL('').replace(/\/$/, ''); } catch (e) { return; }
    var anc = location.ancestorOrigins;
    if (!anc || (anc.length !== 1 && anc.length !== 2) || anc[anc.length - 1] !== extOrigin) return;

    var CUR_HOST = String(location.hostname || '').toLowerCase();
    var EXCLUDED_HOSTS = [
      '888znq.github.io', 'olymptrade.com', 'po.trade', 'pocketoption.com', 'po.market',
      'qxbroker.com', 'quotex.com', 'quotex.io', 'market-qx.pro', 'aggr.trade',
      'tradingview.com', 'images.google.com', 'mail.google.com', 'accounts.google.com',
      'youtube.com', 'youtu.be', 'github.com', 'onrender.com', 'firebaseio.com'
    ];

    function hostIn(h, list) {
      for (var i = 0; i < list.length; i++) {
        var d = list[i];
        if (h === d || (h.length > d.length && h.slice(-(d.length + 1)) === '.' + d)) return d;
      }
      return '';
    }
    if (!CUR_HOST || hostIn(CUR_HOST, EXCLUDED_HOSTS)) return;

    // ── Optional site-specific selector hints (merged ahead of universal heuristics) ──
    var SITE_HINTS = {
      'gemini.google.com': {
        input: [
          'rich-textarea div.ql-editor[contenteditable="true"]',
          'rich-textarea [contenteditable="true"][role="textbox"]',
          'rich-textarea [contenteditable="true"]',
          'div.ql-editor[contenteditable="true"]'
        ],
        send: ['button.send-button:not(.stop)', 'button[aria-label="Send message"]'],
        stop: ['button[aria-label="Stop response"]', 'button.send-button.stop'],
        reply: ['message-content', '.model-response-text', 'model-response']
      },
      'aistudio.google.com': {
        input: ['ms-autosize-textarea textarea', 'textarea[aria-label*="prompt" i]'],
        send: ['button[aria-label="Run"]', 'button.run-button'],
        stop: ['button[aria-label*="Stop" i]', 'button.stop-button'],
        reply: ['ms-chat-turn[data-turn-role="Model"]', '.model-prompt-container', 'ms-text-chunk']
      },
      'claude.ai': {
        input: ['div.ProseMirror[contenteditable="true"]', 'fieldset [contenteditable="true"]'],
        send: ['button[aria-label="Send message"]', 'button[aria-label="Send Message"]'],
        stop: ['button[aria-label="Stop response"]', 'button[aria-label="Stop Response"]'],
        reply: ['.font-claude-response', '.font-claude-message', '[data-testid="chat-message-text"]', '[data-is-streaming]']
      },
      'chatgpt.com': {
        input: ['#prompt-textarea', 'div.ProseMirror[contenteditable="true"]', 'textarea[name="prompt-textarea"]'],
        send: ['button#composer-submit-button:not([data-testid="stop-button"])', 'button[data-testid="send-button"]', 'button[aria-label="Send prompt"]', 'button[aria-label*="Send" i]:not([aria-label*="Stop" i])'],
        stop: ['button[data-testid="stop-button"]', 'button#composer-submit-button[aria-label*="Stop" i]', 'button[aria-label="Stop streaming"]'],
        reply: ['[data-message-author-role="assistant"]', 'article[data-turn="assistant"]']
      },
      'chat.openai.com': {
        input: ['#prompt-textarea', 'div.ProseMirror[contenteditable="true"]', 'textarea[name="prompt-textarea"]'],
        send: ['button#composer-submit-button:not([data-testid="stop-button"])', 'button[data-testid="send-button"]', 'button[aria-label="Send prompt"]', 'button[aria-label*="Send" i]:not([aria-label*="Stop" i])'],
        stop: ['button[data-testid="stop-button"]', 'button#composer-submit-button[aria-label*="Stop" i]', 'button[aria-label="Stop streaming"]'],
        reply: ['[data-message-author-role="assistant"]', 'article[data-turn="assistant"]']
      },
      'chat.mistral.ai': {
        input: ['div.ProseMirror[contenteditable="true"]', 'textarea[name="message"]', 'textarea[placeholder*="Ask" i]'],
        send: ['button[type="submit"][aria-label*="Send" i]', 'form button[type="submit"]'],
        stop: ['button[aria-label*="Stop" i]', 'button[data-testid*="stop" i]'],
        reply: ['[data-message-author-role="assistant"]', '[data-testid*="assistant" i]', '[class*="prose"]', '.markdown']
      },
      'kimi.moonshot.cn': {
        input: ['div.chat-input-editor[contenteditable="true"]', '[data-lexical-editor="true"]', 'div[contenteditable="true"][role="textbox"]'],
        send: ['.send-button-container button', '[class*="send-button"]', '[class*="sendBtn"]'],
        stop: ['[class*="stop-button"]', '[class*="stopBtn"]', '[aria-label*="停止"]'],
        reply: ['.segment-assistant', '[class*="segment-assistant"]', '[class*="assistant-message"]', '.markdown-container', '.markdown']
      },
      'kimi.ai': {
        input: ['div.chat-input-editor[contenteditable="true"]', '[data-lexical-editor="true"]', 'div[contenteditable="true"][role="textbox"]'],
        send: ['.send-button-container button', '[class*="send-button"]', '[class*="sendBtn"]'],
        stop: ['[class*="stop-button"]', '[class*="stopBtn"]', '[aria-label*="停止"]'],
        reply: ['.segment-assistant', '[class*="segment-assistant"]', '[class*="assistant-message"]', '.markdown-container', '.markdown']
      },
      'kimi.com': {
        input: ['div.chat-input-editor[contenteditable="true"]', '[data-lexical-editor="true"]', 'div[contenteditable="true"][role="textbox"]'],
        send: ['.send-button-container button', '[class*="send-button"]', '[class*="sendBtn"]'],
        stop: ['[class*="stop-button"]', '[class*="stopBtn"]', '[aria-label*="停止"]'],
        reply: ['.segment-assistant', '[class*="segment-assistant"]', '[class*="assistant-message"]', '.markdown-container', '.markdown']
      },
      'chat.qwen.ai': {
        input: ['#chat-input', 'textarea[id*="chat" i]', 'textarea[placeholder*="Ask" i]', 'div[contenteditable="true"][role="textbox"]', 'textarea'],
        send: ['#send-message-button', 'button[id*="send" i]', 'button[class*="send" i]', 'button[type="submit"]'],
        stop: ['button[id*="stop" i]', '[class*="stop-btn" i]', '[aria-label*="停止"]'],
        reply: ['.response-message-content', '.qwen-markdown', '[data-role="assistant"]', '.markdown-prose', '.markdown-body']
      },
      'chat.qwenlm.ai': {
        input: ['#chat-input', 'textarea[id*="chat" i]', 'textarea[placeholder*="Ask" i]', 'div[contenteditable="true"][role="textbox"]', 'textarea'],
        send: ['#send-message-button', 'button[id*="send" i]', 'button[class*="send" i]', 'button[type="submit"]'],
        stop: ['button[id*="stop" i]', '[class*="stop-btn" i]', '[aria-label*="停止"]'],
        reply: ['.response-message-content', '.qwen-markdown', '[data-role="assistant"]', '.markdown-prose', '.markdown-body']
      },
      'tongyi.aliyun.com': {
        input: ['textarea[placeholder*="千问"]', 'textarea', 'div[contenteditable="true"]'],
        send: ['[class*="operateBtn"]', 'button[type="submit"]'],
        stop: ['[class*="stop" i]', '[aria-label*="停止"]'],
        reply: ['[class*="answerItem" i]', '.markdown-body', '[class*="markdown" i]']
      },
      'chat.deepseek.com': {
        input: ['#chat-input', 'textarea.ds-scroll-area', 'textarea'],
        send: ['button[aria-label*="Send" i]', 'div.ds-icon-button[role="button"][aria-disabled="false"]', '[role="button"][aria-disabled="false"]'],
        stop: ['button[aria-label*="Stop" i]', '[class*="stop" i]'],
        reply: ['.ds-markdown', '[class*="ds-markdown"]']
      },
      'grok.com': {
        input: ['textarea', 'div.ProseMirror[contenteditable="true"]'],
        send: ['button[aria-label="Submit"]', 'button[type="submit"]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['.response-content-markdown', '[class*="message-bubble"]', '.markdown']
      },
      'perplexity.ai': {
        input: ['textarea', 'div[contenteditable="true"][role="textbox"]'],
        send: ['button[aria-label="Submit"]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['.prose', '[class*="markdown" i]']
      },
      'poe.com': {
        input: ['textarea[class*="GrowingTextArea" i]', 'textarea'],
        send: ['button[class*="sendButton" i]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]', 'button[class*="stop" i]'],
        reply: ['[class*="Message_botMessageBubble" i]', '[class*="Markdown" i]']
      },
      'copilot.microsoft.com': {
        input: ['#userInput', 'textarea'],
        send: ['button[aria-label*="Submit" i]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['[data-content="ai-message"]', '[class*="markdown" i]']
      },
      'meta.ai': {
        input: ['div[contenteditable="true"][role="textbox"]', 'textarea'],
        send: ['button[aria-label*="Send" i]', 'div[role="button"][aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]', 'div[role="button"][aria-label*="Stop" i]'],
        reply: ['[class*="markdown" i]', '[role="article"]']
      },
      'openrouter.ai': {
        input: ['textarea', 'div[contenteditable="true"][role="textbox"]'],
        send: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['.prose', '[class*="markdown" i]']
      },
      'chat.z.ai': {
        input: ['#chat-input', 'textarea', 'div[contenteditable="true"]'],
        send: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['.markdown-prose', '.markdown-body', '[class*="markdown" i]']
      },
      'z.ai': {
        input: ['#chat-input', 'textarea', 'div[contenteditable="true"]'],
        send: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['.markdown-prose', '.markdown-body', '[class*="markdown" i]']
      },
      'duck.ai': {
        input: ['textarea', 'div[contenteditable="true"]'],
        send: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
        stop: ['button[aria-label*="Stop" i]'],
        reply: ['[data-testid*="assistant" i]', '.prose', '[class*="markdown" i]']
      }
    };

    var UNIVERSAL = {
      input: [
        'div.ProseMirror[contenteditable="true"]',
        '[data-lexical-editor="true"][contenteditable="true"]',
        'div.ql-editor[contenteditable="true"]',
        '[contenteditable="true"][role="textbox"]',
        'textarea[placeholder*="ask" i]',
        'textarea[placeholder*="message" i]',
        'textarea[placeholder*="prompt" i]',
        'textarea[placeholder*="chat" i]',
        'textarea[placeholder*="send" i]',
        'textarea[placeholder*="type" i]',
        'form textarea',
        'main textarea',
        'footer textarea',
        'div[contenteditable="true"]',
        'textarea'
      ],
      send: [
        'button[data-testid*="send" i]:not([data-testid*="stop" i])',
        'button[aria-label*="send" i]:not([aria-label*="stop" i])',
        'button[aria-label*="submit" i]',
        'button[title*="send" i]',
        'button[aria-label*="发送"]',
        '[role="button"][aria-label*="send" i]:not([aria-label*="stop" i])',
        'button[type="submit"]'
      ],
      stop: [
        'button[data-testid*="stop" i]',
        'button[aria-label*="stop" i]',
        'button[title*="stop" i]',
        'button[aria-label*="abort" i]',
        'button[aria-label*="停止"]',
        '[role="button"][aria-label*="stop" i]',
        '[role="button"][aria-label*="停止"]',
        'button.send-button.stop'
      ],
      streamingAttr: [
        '[data-is-streaming="true"]',
        '[data-streaming="true"]',
        '[data-status="streaming"]',
        '[aria-busy="true"][class*="message" i]',
        '[aria-busy="true"][class*="response" i]',
        '[aria-busy="true"][class*="chat" i]'
      ],
      reply: [
        '[data-message-author-role="assistant"]',
        '[data-author="assistant"]',
        '[data-role="assistant"]',
        '[data-sender="assistant"]',
        'article[data-turn="assistant"]',
        '[data-testid*="assistant" i]',
        '[data-testid*="model-response" i]',
        '[data-testid*="bot-message" i]',
        '.markdown-body',
        '.markdown-prose',
        '.markdown-container',
        '.markdown',
        '[class*="assistant" i][class*="message" i]',
        '[class*="model-response" i]',
        '[class*="bot-message" i]',
        '[class*="ai-message" i]',
        '[class*="markdown" i]',
        '[class*="prose" i]'
      ]
    };

    var knownHost = hostIn(CUR_HOST, Object.keys(SITE_HINTS));
    var siteId = knownHost || CUR_HOST;
    var hint = knownHost ? SITE_HINTS[knownHost] : null;
    var T0 = Date.now();
    var aiActivated = !!knownHost;
    var announced = false;
    var lastUrl = location.href;

    function mergeLists(a, b) {
      var out = [];
      var seen = {};
      var i;
      if (a) {
        for (i = 0; i < a.length; i++) {
          if (!seen[a[i]]) { seen[a[i]] = true; out.push(a[i]); }
        }
      }
      if (b) {
        for (i = 0; i < b.length; i++) {
          if (!seen[b[i]]) { seen[b[i]] = true; out.push(b[i]); }
        }
      }
      return out;
    }

    var CFG = {
      input: mergeLists(hint && hint.input, UNIVERSAL.input),
      send: mergeLists(hint && hint.send, UNIVERSAL.send),
      stop: mergeLists(hint && hint.stop, UNIVERSAL.stop),
      streamingAttr: UNIVERSAL.streamingAttr,
      reply: mergeLists(hint && hint.reply, UNIVERSAL.reply)
    };

    function up(msg) { try { window.parent.postMessage(msg, '*'); } catch (e) { /* ignore */ } }

    function visible(el) {
      if (!el || !el.isConnected) return false;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      var cs = window.getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
    }

    function isUserTurn(el) {
      if (!el || !el.closest) return false;
      try {
        return !!el.closest(
          '[data-message-author-role="user"],[data-role="user"],[data-author="user"],[data-sender="user"],' +
          'article[data-turn="user"],user-query,[data-testid*="user-message" i],[data-testid*="human" i],' +
          '[class*="user-message" i],[class*="human-message" i],[class*="segment-user" i]'
        );
      } catch (e) {
        return false;
      }
    }

    function isChromeArea(el) {
      if (!el || !el.closest) return false;
      try {
        return !!el.closest('nav,aside,[role="navigation"],#extos-ai-topbar');
      } catch (e) {
        return false;
      }
    }

    function isPromptEcho(text) {
      if (!text) return false;
      return text.indexOf('DIRECT MODULAR FILE MODE (NO INDEXING') >= 0 ||
        text.indexOf('The 11 Surgery Scenarios You Must Handle:') >= 0 ||
        text.indexOf('DIRECT MODULAR CODE (') >= 0 ||
        text.indexOf('PATCHING SESSION INIT (MAP->SLICE->PATCH') >= 0 ||
        text.indexOf('[EXTOS INTERNAL SLICE') >= 0;
    }

    function isButtonEnabled(b) {
      if (!b || !visible(b)) return false;
      if (b.disabled) return false;
      var ad = b.getAttribute('aria-disabled');
      if (ad === 'true') return false;
      return true;
    }

    function findInput() {
      var i, j, els, el, r, score, best = null, bestScore = -1;
      var vh = window.innerHeight || 800;
      for (i = 0; i < CFG.input.length; i++) {
        try { els = document.querySelectorAll(CFG.input[i]); } catch (e) { continue; }
        for (j = 0; j < els.length; j++) {
          el = els[j];
          if (!visible(el) || isChromeArea(el)) continue;
          if (el.disabled || el.readOnly) continue;
          if (el.getAttribute('aria-hidden') === 'true') continue;
          r = el.getBoundingClientRect();
          if (r.width < 80 || r.height < 18) continue;
          // Prefer site-specific hint matches immediately
          if (hint && hint.input && i < hint.input.length) return el;
          score = 100 - i;
          if (r.top > vh * 0.4) score += 30;
          if (el.closest && el.closest('form,main,footer')) score += 15;
          var ph = String(el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.getAttribute('data-placeholder') || '');
          if (/ask|message|prompt|chat|send|type|question|anything|gemini|claude|mistral|kimi|qwen/i.test(ph)) score += 25;
          if (score > bestScore) { bestScore = score; best = el; }
        }
      }
      return best;
    }

    function findSendButton(input) {
      var i, j, els, el;
      var ignoreRe = /attach|upload|file|image|photo|mic|voice|audio|record|search|web|menu|more|plus|add|new|close|stop|cancel|copy|edit|delete|thumbs|like|dislike|share/i;
      for (i = 0; i < CFG.send.length; i++) {
        try { els = document.querySelectorAll(CFG.send[i]); } catch (e) { continue; }
        for (j = 0; j < els.length; j++) {
          el = els[j];
          if (!isButtonEnabled(el) || isChromeArea(el)) continue;
          var lbl = String(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '');
          if (/stop|cancel|abort|停止/i.test(lbl)) continue;
          if (hint && hint.send && i < hint.send.length) return el;
          if (input && input.closest) {
            var f = input.closest('form');
            if (f && !f.contains(el) && els.length > 1) continue;
          }
          return el;
        }
      }
      if (input) {
        var box = input.closest ? (input.closest('form') || input.parentElement) : null;
        var steps = 0;
        while (box && steps < 4) {
          var btns = box.querySelectorAll('button,[role="button"]');
          var ir = input.getBoundingClientRect();
          var cand = null, bestX = -1;
          for (j = 0; j < btns.length; j++) {
            el = btns[j];
            if (!isButtonEnabled(el) || el === input || el.contains(input)) continue;
            var bl = String(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
            if (ignoreRe.test(bl)) continue;
            var br = el.getBoundingClientRect();
            if (br.width > 120 || br.height > 80) continue;
            if (br.right >= ir.left && Math.abs(br.top - ir.bottom) < 120 && (el.querySelector('svg') || /send|submit|run|go|发送/i.test(bl))) {
              if (br.right > bestX) { bestX = br.right; cand = el; }
            }
          }
          if (cand) return cand;
          box = box.parentElement;
          steps++;
        }
      }
      return null;
    }

    function findStopSignal() {
      var i, j, els;
      for (i = 0; i < CFG.streamingAttr.length; i++) {
        try { els = document.querySelectorAll(CFG.streamingAttr[i]); } catch (e) { continue; }
        for (j = 0; j < els.length; j++) {
          if (visible(els[j])) return els[j];
        }
      }
      for (i = 0; i < CFG.stop.length; i++) {
        try { els = document.querySelectorAll(CFG.stop[i]); } catch (e) { continue; }
        for (j = 0; j < els.length; j++) {
          if (visible(els[j]) && !isChromeArea(els[j])) return els[j];
        }
      }
      return null;
    }

    function collectReplyNodes(input) {
      var i, j, els, el, out;
      for (i = 0; i < CFG.reply.length; i++) {
        try { els = document.querySelectorAll(CFG.reply[i]); } catch (e) { continue; }
        if (!els.length) continue;
        out = [];
        for (j = 0; j < els.length; j++) {
          el = els[j];
          if (!el.isConnected || isChromeArea(el) || isUserTurn(el)) continue;
          if (input && (el === input || el.contains(input) || input.contains(el))) continue;
          var t = (el.textContent || '').trim();
          if (!t || isPromptEcho(t)) continue;
          out.push(el);
        }
        if (out.length) return out;
      }
      return [];
    }

    function extractCodeText(node) {
      if (!node) return '';
      var txt = '';
      if (node.classList && node.classList.contains('cm-content')) {
        var lines = node.querySelectorAll('.cm-line');
        if (lines.length) {
          var arr = [];
          for (var i = 0; i < lines.length; i++) arr.push(lines[i].textContent || '');
          return arr.join('\n');
        }
        return node.innerText || node.textContent || '';
      }
      if (node.tagName === 'CODE') {
        txt = node.textContent || '';
        if (txt.indexOf('\n') < 0 && node.querySelector('br')) txt = node.innerText || txt;
        return txt;
      }
      if (node.tagName === 'PRE') {
        var innerCode = node.querySelector('code');
        if (innerCode) return extractCodeText(innerCode);
        var clone = node.cloneNode(true);
        var btns = clone.querySelectorAll('button,[role="button"]');
        for (var k = 0; k < btns.length; k++) {
          if (btns[k].parentNode) btns[k].parentNode.removeChild(btns[k]);
        }
        txt = clone.textContent || '';
        if (txt.indexOf('\n') < 0 && clone.querySelector('br')) txt = node.innerText || txt;
        return txt;
      }
      return node.innerText || node.textContent || '';
    }

    function collectCodesFromRoot(root, input) {
      var codes = [];
      var seen = [];
      if (!root) return codes;
      var pushNode = function (n) {
        if (!n || !n.isConnected || isChromeArea(n) || isUserTurn(n)) return;
        if (input && (n === input || n.contains(input) || input.contains(n))) return;
        for (var s = 0; s < seen.length; s++) {
          if (seen[s] === n || seen[s].contains(n)) return;
        }
        var txt = extractCodeText(n);
        if (!txt || !txt.trim() || isPromptEcho(txt)) return;
        seen.push(n);
        codes.push(txt);
      };
      var nodes = root.querySelectorAll('pre code');
      var i;
      for (i = 0; i < nodes.length; i++) pushNode(nodes[i]);
      if (!codes.length) {
        nodes = root.querySelectorAll('pre');
        for (i = 0; i < nodes.length; i++) pushNode(nodes[i]);
      }
      if (!codes.length) {
        nodes = root.querySelectorAll('.cm-content');
        for (i = 0; i < nodes.length; i++) pushNode(nodes[i]);
      }
      return codes;
    }

    function hasPatchMarkers(s) {
      return !!s && (s.indexOf('===SPLIT===') >= 0 || s.indexOf('==== FILE:') >= 0);
    }

    function hasPullMarkers(s) {
      return !!s && (s.indexOf('===PULL===') >= 0 || s.indexOf('===END_PULL===') >= 0);
    }

    function buildSnapshot() {
      var input = findInput();
      var els = collectReplyNodes(input);
      var el = els.length ? els[els.length - 1] : null;
      var text = el ? (el.innerText || el.textContent || '') : '';
      var codes = el ? collectCodesFromRoot(el, input) : [];
      // Artifact / side-panel / non-standard chat fallback: scan document code blocks if reply has no patch code
      var hasPatchCode = false;
      var hasPullCode = false;
      var i;
      for (i = 0; i < codes.length; i++) {
        if (hasPatchMarkers(codes[i])) hasPatchCode = true;
        if (hasPullMarkers(codes[i])) hasPullCode = true;
      }
      var hasPull = hasPullCode || hasPullMarkers(text);
      /* NO_STALE_PREV_TURN_FALLBACK */
      var replyHasFileReq = /(?:(?:^|[^A-Za-z0-9_])@[A-Za-z0-9_./-]{2,}|\bpart[ _-]?\d+\b|\b(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.(?:js|mjs|cjs|ts|tsx|jsx|css|html|htm|json|xml|kt|java|gradle|kts|py|yml|yaml|md|txt|sh|ps1|bat|properties)\b|\b[A-Za-z0-9_.-]+\.(?:js|mjs|cjs|ts|tsx|jsx|css|html|json|xml|kt|java|gradle|kts|py)\b)/i.test(text || '');
      if (!hasPatchCode && !replyHasFileReq && !hasPull) {
        if (!el || !text.trim()) {
          var docCodes = collectCodesFromRoot(document.body || document.documentElement, input);
          if (docCodes.length) {
            var lastDoc = docCodes[docCodes.length - 1];
            if (hasPatchMarkers(lastDoc)) {
              codes = [lastDoc];
              text = lastDoc;
              hasPatchCode = true;
            } else if (!codes.length) {
              codes = [lastDoc];
              text = lastDoc;
            }
          }
        } else {
          var sideNodes = (document.body || document.documentElement).querySelectorAll('pre code, .cm-content');
          var lastSide = '';
          for (i = 0; i < sideNodes.length; i++) {
            var sn = sideNodes[i];
            if (!sn || !sn.isConnected || isChromeArea(sn) || isUserTurn(sn)) continue;
            if (input && (sn === input || sn.contains(input) || input.contains(sn))) continue;
            var inAnyTurn = false;
            for (var r = 0; r < els.length; r++) {
              if (els[r] && (els[r] === sn || els[r].contains(sn))) { inAnyTurn = true; break; }
            }
            if (inAnyTurn) continue;
            var stxt = extractCodeText(sn);
            if (stxt && hasPatchMarkers(stxt) && !isPromptEcho(stxt)) lastSide = stxt;
          }
          if (lastSide) {
            codes = [lastSide];
            if (text.indexOf('===SPLIT===') < 0) text = lastSide;
            hasPatchCode = true;
          }
        }
      }
      var lastCode = codes.length ? codes[codes.length - 1] : '';
      var codeSig = codes.length + '|' + lastCode.length + '|' + lastCode.slice(0, 48) + '|' + lastCode.slice(-96);
      var sig = els.length + '|' + text.length + '|' + text.slice(-140) + '|' + codeSig;
      return {
        input: input,
        replyEl: el,
        replyCount: els.length,
        text: text,
        codes: codes,
        sig: sig,
        hasPatch: hasPatchCode || hasPatchMarkers(text),
        hasPull: hasPull
      };
    }

    function detectAiInterface() {
      if (aiActivated) return true;
      var input = findInput();
      if (!input) return false;
      var hasSend = !!findSendButton(input);
      var hasStop = !!findStopSignal();
      var replies = collectReplyNodes(input);
      var ph = String(input.getAttribute('placeholder') || input.getAttribute('aria-label') || input.getAttribute('data-placeholder') || '');
      var chatHint = /ask|message|prompt|chat|assistant|ai|model|code|question/i.test(ph);
      if (hasStop || (hasSend && (replies.length > 0 || chatHint)) || (replies.length > 0 && document.querySelector('pre code, pre'))) {
        aiActivated = true;
        return true;
      }
      return false;
    }

    function announceReady() {
      if (!aiActivated) return;
      announced = true;
      up({ aiPaneReady: true, aiSite: siteId, aiUniversal: true });
    }

    if (aiActivated) announceReady();
    window.addEventListener('load', function () {
      if (detectAiInterface()) announceReady();
    });

    // ── Universal DOM observer + streaming state machine ──
    var NUTS_IDLE_MS = 1200;
    var NORMAL_IDLE_MS = 1200;
    var nutsOn = false;
    var wasGen = false;
    /* FAST_STREAM_DONE_BYPASS */
    var FAST_DONE_IDLE_MS = 250;
    var FAST_SETTLE_MS = 150;
    var sawStop = false;
    var turnSawStop = false;
    var lastSig = '';
    var idleSig = '';
    var idleSince = 0;
    var lastChangeAt = 0;
    var lastKey = '';
    var lastPatchKey = '';
    var lastStreamPing = 0;
    var lastScrollAt = 0;
    var changes = [];
    var settleTimer = 0;
    var cachedScroller = null;

    function nutsScroller(el) {
      if (cachedScroller && cachedScroller.isConnected && cachedScroller.scrollHeight > cachedScroller.clientHeight + 4) {
        return cachedScroller;
      }
      var n = el;
      var cs = null;
      while (n && n !== document.body && n !== document.documentElement) {
        cs = window.getComputedStyle(n);
        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 4) {
          cachedScroller = n;
          return n;
        }
        n = n.parentElement;
      }
      return document.scrollingElement || document.documentElement;
    }

    function forceScroll() {
      var now = Date.now();
      if (now - lastScrollAt < 650) return;
      lastScrollAt = now;
      var snap = buildSnapshot();
      var sc = nutsScroller(snap.replyEl || document.body);
      try {
        if (sc.scrollHeight - sc.scrollTop - sc.clientHeight > 40) sc.scrollTop = sc.scrollHeight;
      } catch (e) { /* ignore */ }
    }

    function report(isFinal, snapOpt) {
      var snap = snapOpt || buildSnapshot();
      var text = snap.text || '';
      if (!text.trim() && !snap.codes.length) return;
      if (!text.trim() && snap.codes.length) text = snap.codes.join('\n');
      if (isPromptEcho(text)) return;
      var key = isFinal === true ? snap.sig : (snap.sig + '|P');
      if (key === lastKey) return;
      lastKey = key;
      var ended = [text].concat(snap.codes).join('\n').indexOf('===END_PATCH===') >= 0;
      /* STRIP_END_PATCH_TOKEN */
      var cleanText = text.replace(/\r?\n?===END_PATCH===/g, '');
      var cleanCodes = snap.codes.map(function (c) { return String(c || '').replace(/\r?\n?===END_PATCH===/g, ''); });
      var patchCodes = cleanCodes.filter(function (c) { return c.indexOf('===SPLIT===') >= 0; });
      var patchBody = patchCodes.length ? patchCodes.join('\n===BLOCK===\n') : (cleanText.indexOf('===SPLIT===') >= 0 ? cleanText : '');
      if (patchBody) {
        var pNorm = patchBody.replace(/\r\n/g, '\n').trim();
        var pKey = ended + ':' + pNorm.length + ':' + pNorm.slice(0, 80) + ':' + pNorm.slice(-80);
        if (pKey === lastPatchKey) return;
        lastPatchKey = pKey;
      }
      up({
        aiReply: cleanText,
        aiCode: cleanCodes,
        aiSite: siteId,
        aiFinal: isFinal === true,
        aiEnd: ended
      });
    }

    function pingStreaming() {
      var now = Date.now();
      if (now - lastStreamPing < 900) return;
      lastStreamPing = now;
      up({ aiStreaming: true, aiSite: siteId });
    }

    function resetForNavigation() {
      T0 = Date.now();
      wasGen = false;
      sawStop = false;
      turnSawStop = false;
      idleSince = 0;
      idleSig = '';
      lastChangeAt = 0;
      changes = [];
      cachedScroller = null;
      clearTimeout(settleTimer);
      settleTimer = 0;
      setTimeout(function () {
        var snap = buildSnapshot();
        lastSig = snap.sig;
        lastKey = snap.sig;
        lastPatchKey = '';
        if (detectAiInterface()) announceReady();
      }, 1500);
    }

    function evaluateState(fromMutation) {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        resetForNavigation();
        return;
      }
      if (!aiActivated) {
        if (detectAiInterface()) announceReady();
        else return;
      } else if (!announced) {
        announceReady();
      }

      var now = Date.now();
      var stopEl = findStopSignal();
      if (stopEl) { sawStop = true; turnSawStop = true; }

      var snap = buildSnapshot();
      var warmingUp = (now - T0 < 4000) && !wasGen;
      var sigChanged = snap.sig !== lastSig;
      /* FILE_TAG_REPLY_WATCH */
      var hasFileTags = /(?:(?:^|[^A-Za-z0-9_])@[A-Za-z0-9_./-]{2,}|\bpart[ _-]?\d+\b|\b(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.(?:js|mjs|cjs|ts|tsx|jsx|css|html|htm|json|xml|kt|java|gradle|kts|py|yml|yaml|md|txt|sh|ps1|bat|properties)\b|\b[A-Za-z0-9_.-]+\.(?:js|mjs|cjs|ts|tsx|jsx|css|html|json|xml|kt|java|gradle|kts|py)\b)/i.test(snap.text || '');

      if (warmingUp) {
        lastSig = snap.sig;
        lastKey = snap.sig;
        changes = [];
        return;
      }

      if (sigChanged) {
        lastSig = snap.sig;
        lastChangeAt = now;
        idleSince = 0;
        idleSig = '';
        changes.push(now);
        changes = changes.filter(function (t) { return now - t < 2500; });
        if (snap.hasPatch || snap.hasPull || hasFileTags || snap.codes.length > 0 || changes.length >= 2 || !!stopEl) {
          wasGen = true;
        }
      } else {
        changes = changes.filter(function (t) { return now - t < 2500; });
      }

      var _rt = snap.text || '';
      var hasPatchEnd = snap.hasPatch && _rt.lastIndexOf('===END_PATCH===') > _rt.lastIndexOf('===SPLIT===');
      var hasPullEnd = snap.hasPull && _rt.lastIndexOf('===END_PULL===') > _rt.lastIndexOf('===PULL===');
      var hasEndToken = hasPatchEnd || hasPullEnd;
      var hasFooterActions = !stopEl && (snap.hasPatch || snap.hasPull || hasFileTags) && !!(snap.replyEl && snap.replyEl.querySelector(
        'button[aria-label*="Good" i], button[aria-label*="Bad" i], button[aria-label*="Share" i], [class*="response-footer"] button, [class*="action-bar"] button'
      ));
      var activeStream = !hasEndToken && (!!stopEl || (!sawStop && changes.length >= 3) || (fromMutation && sigChanged && wasGen));
      if (activeStream) {
        wasGen = true;
        idleSince = 0;
        idleSig = '';
        clearTimeout(settleTimer);
        settleTimer = 0;
        pingStreaming();
        if (!document.hidden && nutsOn) forceScroll();
        return;
      }

      if (!wasGen) return;

      if (!idleSince) {
        idleSince = lastChangeAt || now;
        idleSig = lastSig;
      }
      if (lastSig !== idleSig) {
        idleSince = now;
        idleSig = lastSig;
        return;
      }

      var hasBody = snap.hasPatch || snap.hasPull || hasFileTags || snap.codes.length > 0 || (snap.text || '').trim().length > 20;
      var fastDone = hasEndToken || (hasBody && ((turnSawStop && !stopEl) || hasFooterActions));
      var waitMs = hasEndToken ? 120 : (fastDone ? FAST_DONE_IDLE_MS : (nutsOn ? NUTS_IDLE_MS : NORMAL_IDLE_MS));
      if (now - idleSince < waitMs) return;

      wasGen = false;
      idleSince = 0;
      idleSig = '';

      if (nutsOn) {
        if (!document.hidden) forceScroll();
        var expectedSig = lastSig;
        clearTimeout(settleTimer);
        settleTimer = setTimeout(function () {
          settleTimer = 0;
          var verify = buildSnapshot();
          var _vt = verify.text || '';
          var vEnd = (verify.hasPatch && _vt.lastIndexOf('===END_PATCH===') > _vt.lastIndexOf('===SPLIT===')) ||
            (verify.hasPull && _vt.lastIndexOf('===END_PULL===') > _vt.lastIndexOf('===PULL==='));
          if (!vEnd && (findStopSignal() || verify.sig !== expectedSig)) {
            lastSig = verify.sig;
            lastChangeAt = Date.now();
            wasGen = true;
            idleSince = 0;
            idleSig = '';
            pingStreaming();
            return;
          }
          turnSawStop = false;
          report(true, verify);
        }, fastDone ? FAST_SETTLE_MS : 600);
    } else {
      turnSawStop = false;
      report(hubWatchOn || snap.hasPatch || snap.hasPull, snap);
    }
    }

    var mutTimer = 0;
    function scheduleEval() {
      if (mutTimer) return;
      mutTimer = setTimeout(function () {
        mutTimer = 0;
        evaluateState(true);
      }, 180);
    }

    function startObserver() {
      var target = document.body || document.documentElement;
      if (!target || typeof MutationObserver !== 'function') return;
      var mo = new MutationObserver(function () {
        scheduleEval();
      });
      mo.observe(target, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['data-is-streaming', 'data-streaming', 'data-status', 'aria-busy', 'disabled', 'aria-disabled', 'class']
      });
    }

    if (document.body) startObserver();
    else document.addEventListener('DOMContentLoaded', startObserver);

    // Baseline initial chat state so old messages on open do not trigger nuts mode
    setTimeout(function () {
      var initSnap = buildSnapshot();
      lastSig = initSnap.sig;
      lastKey = initSnap.sig;
      if (detectAiInterface()) announceReady();
    }, 1200);

    // Periodic heartbeat handles quiet-time settling and SPA route changes
    setInterval(function () {
      evaluateState(false);
    }, 750);

    // ── Insert text into any chat box (textarea, Quill, ProseMirror, Lexical) and press Send ──
    function hasText(input, text) {
      var raw = input.tagName === 'TEXTAREA' || input.tagName === 'INPUT' ? (input.value || '') : (input.textContent || '');
      var a = raw.slice(0, 400).replace(/\s+/g, '');
      var needle = text.slice(0, 120).replace(/\s+/g, '').slice(0, 32);
      return needle.length > 0 && a.indexOf(needle) >= 0;
    }

    function canSendNow(input) {
      return !!findSendButton(input);
    }

    function focusEditor(input) {
      try {
        input.focus({ preventScroll: true });
      } catch (e) {
        try { input.focus(); } catch (e2) { /* ignore */ }
      }
    }

    function setNativeInputValue(input, text) {
      var proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, 'value');
      if (setter && setter.set) setter.set.call(input, text);
      else input.value = text;
      try {
        if (input._valueTracker && typeof input._valueTracker.setValue === 'function') {
          input._valueTracker.setValue('');
        }
      } catch (e) { /* ignore */ }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function fillAsync(input, text, done) {
      focusEditor(input);
      if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
        setNativeInputValue(input, text);
        done(true);
        return;
      }
      if (text.length <= 3000) {
        try {
          document.execCommand('selectAll', false, null);
          document.execCommand('insertText', false, text);
        } catch (e) { /* ignore */ }
        if (hasText(input, text) || canSendNow(input)) { done(true); return; }
      }
      try {
        var dt = new DataTransfer();
        dt.setData('text/plain', text);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      } catch (e2) { /* ignore */ }
      setTimeout(function () {
        if (hasText(input, text) || canSendNow(input)) { done(true); return; }
        try {
          var p = document.createElement('p');
          p.textContent = text;
          input.replaceChildren(p);
          input.classList.remove('ql-blank');
          try {
            input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
          } catch (e4) {
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        } catch (e3) { /* ignore */ }
        setTimeout(function () {
          done(hasText(input, text) || canSendNow(input));
        }, 120);
      }, 180);
    }

    var sending = false;
    var sendStartedAt = 0;

    function clickSend(input, n) {
      var b = findSendButton(input);
      if (b) {
        b.click();
        sending = false;
        return;
      }
      if (n >= 16) {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        sending = false;
        return;
      }
      setTimeout(function () { clickSend(input, n + 1); }, 250);
    }

    function send(text, tries) {
      if (tries > 40) {
        sending = false;
        up({ aiError: 'Timed out waiting for AI input box on ' + siteId });
        return;
      }
      var input = findInput();
      if (findStopSignal() || !input) {
        setTimeout(function () { send(text, tries + 1); }, 500);
        return;
      }
      aiActivated = true;
      announceReady();
      fillAsync(input, text, function (ok) {
        if (!ok) {
          sending = false;
          up({ aiError: 'Could not insert payload into ' + siteId + ' editor' });
          return;
        }
        wasGen = true;
        lastPatchKey = '';
        idleSince = 0;
        idleSig = '';
        lastChangeAt = Date.now();
        clearTimeout(settleTimer);
        settleTimer = 0;
        setTimeout(function () { clickSend(input, 0); }, 350);
      });
    }

/* EXTOS_CMD_CENTER_V1 - Focus->Voice hook, live draft injection, and 800ms stability mode */
var ignoreFocusUntil = 0;
var lastFocusEmit = 0;
var hubWatchOn = false;

/* EXTOS_CMD_CENTER_V2_PING - Reliable Gemini input box focus detection */
function emitPromptFocus(ev) {
  var now = Date.now();
  if (now < ignoreFocusUntil || now - lastFocusEmit < 650) return;
  var inp = findInput();
  var t = ev && ev.target;
  var hitBox = false;
  if (t) {
    if (inp && (t === inp || inp.contains(t))) hitBox = true;
    else if (t.closest && t.closest('rich-textarea, .text-input-field, .input-area-container, [contenteditable="true"][role="textbox"]')) hitBox = true;
  }
  if (hitBox) {
    lastFocusEmit = now;
    /* v3: voice toggled via pencil/mic button */
  }
}
document.addEventListener('focusin', emitPromptFocus, true);
document.addEventListener('pointerdown', emitPromptFocus, true);

function attachImageIntoEditor(dataUrl, filename) {
  var inp = findInput();
  if (!inp || !dataUrl) return;
  try {
    var parts = dataUrl.split(',');
    var mimeMatch = parts[0].match(/:(.*?);/);
    var mime = mimeMatch ? mimeMatch[1] : 'image/png';
    var bin = atob(parts[1] || '');
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    var file = new File([arr], filename || 'screenshot.png', { type: mime });
    var dt = new DataTransfer();
    dt.items.add(file);
    ignoreFocusUntil = Date.now() + 1000;
    focusEditor(inp);
    var pasteEv = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    inp.dispatchEvent(pasteEv);
  } catch (eImg) {}
}

function draftIntoEditor(text) {
  var inp = findInput();
  if (!inp) return;
  ignoreFocusUntil = Date.now() + 900;
  if (inp.tagName === 'TEXTAREA' || inp.tagName === 'INPUT') {
    setNativeInputValue(inp, text);
    return;
  }
  try {
    inp.focus();
    var range = document.createRange();
    range.selectNodeContents(inp);
    var sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    inp.textContent = text;
    inp.classList.remove('ql-blank');
    inp.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  } catch (eDraft) {
    fillAsync(inp, text, function () {});
  }
}

window.addEventListener('message', function (e) {
  if (e.source !== window.parent) return;
  var d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.aiPing === true) {
    if (detectAiInterface() || findInput()) { aiActivated = true; announceReady(); }
    return;
  }
  if (typeof d.nutsMode === 'boolean') {
    nutsOn = d.nutsMode;
    if (nutsOn && detectAiInterface()) announceReady();
  }
    if (typeof d.draftToAI === 'string') {
    draftIntoEditor(d.draftToAI);
    return;
  }
  if (typeof d.attachImageToAI === 'string' && d.attachImageToAI.indexOf('data:image/') === 0) {
    attachImageIntoEditor(d.attachImageToAI, d.filename || 'screenshot.png');
    return;
  }
  if (typeof d.sendToAI === 'string' && d.sendToAI) {
    if (sending && Date.now() - sendStartedAt < 25000) return;
    sending = true;
    sendStartedAt = Date.now();
    ignoreFocusUntil = Date.now() + 1400;
    if (d.nuts === true) nutsOn = false;
    hubWatchOn = d.hubWatch === true;
    if (hubWatchOn) {
      FAST_DONE_IDLE_MS = 800;
    }
    var outMsg = d.sendToAI;
    if (d.preserveEditorPrompt === true) {
      var curInp = findInput();
      if (curInp) {
        var existingTxt = (curInp.tagName === 'TEXTAREA' || curInp.tagName === 'INPUT' ? (curInp.value || '') : (curInp.innerText || curInp.textContent || '')).trim();
        if (existingTxt && existingTxt.indexOf('DIRECT MODULAR FILE MODE') < 0 && existingTxt.indexOf('==== FILE:') < 0) {
          outMsg = outMsg.replace(/^REQUEST:.*$/m, 'REQUEST: ' + existingTxt);
        }
      }
    }
    send(outMsg, 0);
  }
});

/* EXTOS_UNIVERSAL_AI_UI_V1 - Unified Obsidian Slate theme + Clean 2-button HUD (Sidebar + Model Selector) */
(function initUniversalAiUi() {
  var STYLE_ID = 'extos-universal-ai-style';
  var BAR_ID = 'extos-ai-topbar';
  var BACKDROP_ID = 'extos-ai-sidebar-backdrop';
  var cleanSuspended = false;
  var sidebarOpen = false;
  var sidebarToggledAt = 0;
  var uiScanTimer = 0;

  var SITE_CHROME_HINTS = {
    'gemini.google.com': {
      model: [
        'button[data-test-id="bard-mode-menu-button"]',
        'bard-mode-switcher button',
        '[data-test-id="bard-mode-switcher"] button',
        'button.input-area-switch',
        'button[aria-label*="mode picker" i]',
        'button[aria-label*="model" i]'
      ],
      sidebar: [
        'button[data-test-id="side-nav-menu-button"]',
        'side-nav-menu-button button',
        'button[aria-label*="Main menu" i]'
      ],
      sidebarEl: [
        'bard-sidenav',
        'side-navigation-content',
        'mat-sidenav'
      ],
      composer: [
        'input-container',
        'input-area-v2',
        '.input-area-container',
        '.bottom-container',
        'fieldset'
      ],
      clutter: [
        'hallucination-disclaimer',
        '.disclaimer-container',
        'upsell-button',
        'g1-dynamic-upsell-button',
        'top-bar-actions',
        'header'
      ]
    },
    'aistudio.google.com': {
      model: ['ms-model-selector button', '.model-selector-card button', 'button[aria-label*="model" i]'],
      sidebar: ['button[aria-label*="navigation" i]', 'button[aria-label*="menu" i]'],
      sidebarEl: ['ms-navbar', 'aside', 'nav'],
      composer: ['ms-prompt-box', '.prompt-box-container'],
      clutter: ['ms-header', 'header']
    },
    'claude.ai': {
      model: ['button[data-testid="model-selector-dropdown"]', 'button[aria-label*="Select model" i]', 'button[aria-label*="model" i]'],
      sidebar: ['button[data-testid="sidebar-toggle"]', 'button[aria-label*="sidebar" i]'],
      sidebarEl: ['nav[aria-label*="Sidebar" i]', 'nav', 'aside'],
      composer: ['fieldset'],
      clutter: ['header']
    },
    'chatgpt.com': {
      model: ['button[data-testid="model-switcher-dropdown-button"]', 'button[aria-label*="Model selector" i]'],
      sidebar: ['button[data-testid="open-sidebar-button"]', 'button[data-testid="close-sidebar-button"]', 'button[aria-label*="sidebar" i]'],
      sidebarEl: ['nav[aria-label*="Chat history" i]', '[data-testid="left-sidebar"]', 'nav', 'aside'],
      composer: ['form[data-type="unified-composer"]', '#composer-background'],
      clutter: ['header', '#page-header', '[data-testid="profile-button"]']
    },
    'chat.openai.com': {
      model: ['button[data-testid="model-switcher-dropdown-button"]', 'button[aria-label*="Model selector" i]'],
      sidebar: ['button[data-testid="open-sidebar-button"]', 'button[data-testid="close-sidebar-button"]', 'button[aria-label*="sidebar" i]'],
      sidebarEl: ['nav[aria-label*="Chat history" i]', '[data-testid="left-sidebar"]', 'nav', 'aside'],
      composer: ['form[data-type="unified-composer"]', '#composer-background'],
      clutter: ['header', '#page-header']
    },
    'chat.deepseek.com': {
      model: ['button[class*="model" i]', '[role="button"][aria-label*="DeepThink" i]', 'button[aria-label*="model" i]'],
      sidebar: ['button[aria-label*="sidebar" i]', '[class*="sidebar-toggle" i]'],
      sidebarEl: ['[class*="sider" i]', '[class*="sidebar" i]', 'aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'chat.qwen.ai': {
      model: ['button[id*="model-selector" i]', '[class*="model-selector" i] button', '[class*="model-select" i]'],
      sidebar: ['button[aria-label*="sidebar" i]', '[class*="sidebar-toggle" i]', 'button[id*="sidebar" i]'],
      sidebarEl: ['#sidebar', '[class*="sidebar" i]', 'aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'chat.qwenlm.ai': {
      model: ['button[id*="model-selector" i]', '[class*="model-selector" i] button', '[class*="model-select" i]'],
      sidebar: ['button[aria-label*="sidebar" i]', '[class*="sidebar-toggle" i]', 'button[id*="sidebar" i]'],
      sidebarEl: ['#sidebar', '[class*="sidebar" i]', 'aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'kimi.com': {
      model: ['[class*="model-switch" i]', '[class*="model-select" i]', '[class*="current-model" i]'],
      sidebar: ['[class*="sidebar-toggle" i]', '[class*="expand" i]', '[class*="collapse" i]'],
      sidebarEl: ['[class*="sidebar" i]', 'aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'kimi.ai': {
      model: ['[class*="model-switch" i]', '[class*="model-select" i]', '[class*="current-model" i]'],
      sidebar: ['[class*="sidebar-toggle" i]', '[class*="expand" i]', '[class*="collapse" i]'],
      sidebarEl: ['[class*="sidebar" i]', 'aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'kimi.moonshot.cn': {
      model: ['[class*="model-switch" i]', '[class*="model-select" i]', '[class*="current-model" i]'],
      sidebar: ['[class*="sidebar-toggle" i]', '[class*="expand" i]', '[class*="collapse" i]'],
      sidebarEl: ['[class*="sidebar" i]', 'aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'chat.mistral.ai': {
      model: ['button[aria-label*="model" i]', '[data-testid*="model" i]'],
      sidebar: ['button[aria-label*="sidebar" i]', 'button[aria-label*="menu" i]'],
      sidebarEl: ['aside', 'nav'],
      composer: [],
      clutter: ['header']
    },
    'grok.com': {
      model: ['button[aria-label*="model" i]', '[data-testid*="model" i]'],
      sidebar: ['button[aria-label*="sidebar" i]', 'button[aria-label*="history" i]', 'button[aria-label*="menu" i]'],
      sidebarEl: ['aside', 'nav'],
      composer: [],
      clutter: ['header']
    }
  };

  var siteChrome = SITE_CHROME_HINTS[knownHost] || { model: [], sidebar: [], sidebarEl: ['aside', 'nav'], composer: [], clutter: ['header'] };

  var UNIVERSAL_CSS = [
    ':root, html[data-extos-theme="obsidian"], html[data-extos-theme="obsidian"] body, html[data-extos-theme="obsidian"] body.light-theme, html[data-extos-theme="obsidian"] .light-theme, html[data-extos-theme="obsidian"] [data-theme="light"] {',
    '  color-scheme: dark !important;',
    '  --extos-bg: #0D1117;',
    '  --extos-surface: #161B22;',
    '  --extos-surface-2: #1F2937;',
    '  --extos-code-bg: #090D12;',
    '  --extos-text: #E6EDF3;',
    '  --extos-muted: #8B949E;',
    '  --extos-border: rgba(255, 255, 255, 0.09);',
    '  --extos-accent: #38BDF8;',
    /* Gemini / Angular Material 3 tokens */
    '  --gem-sys-color--surface: #0D1117 !important;',
    '  --gem-sys-color--surface-container: #161B22 !important;',
    '  --gem-sys-color--surface-container-low: #121720 !important;',
    '  --gem-sys-color--surface-container-high: #1C2330 !important;',
    '  --gem-sys-color--surface-container-highest: #222B3A !important;',
    '  --gem-sys-color--on-surface: #E6EDF3 !important;',
    '  --gem-sys-color--on-surface-variant: #8B949E !important;',
    '  --gem-sys-color--outline: rgba(255,255,255,0.14) !important;',
    '  --gem-sys-color--outline-variant: rgba(255,255,255,0.08) !important;',
    '  --gm3-sys-color-surface: #0D1117 !important;',
    '  --gm3-sys-color-surface-container: #161B22 !important;',
    '  --gm3-sys-color-on-surface: #E6EDF3 !important;',
    '  --mat-app-background-color: #0D1117 !important;',
    '  --mat-app-text-color: #E6EDF3 !important;',
    '  --bard-color-surface: #0D1117 !important;',
    '  --bard-color-surface-container: #161B22 !important;',
    '  --bard-color-on-surface: #E6EDF3 !important;',
    '  --bard-color-user-query-bubble-background: #161B22 !important;',
    /* ChatGPT / OpenAI tokens */
    '  --main-surface-primary: #0D1117 !important;',
    '  --main-surface-secondary: #161B22 !important;',
    '  --main-surface-tertiary: #1F2937 !important;',
    '  --sidebar-surface-primary: #161B22 !important;',
    '  --sidebar-surface-secondary: #1F2937 !important;',
    '  --message-surface: #161B22 !important;',
    '  --text-primary: #E6EDF3 !important;',
    '  --text-secondary: #8B949E !important;',
    '  --border-light: rgba(255,255,255,0.09) !important;',
    '  --border-medium: rgba(255,255,255,0.14) !important;',
    /* Claude / Anthropic tokens */
    '  --bg-000: #0D1117 !important;',
    '  --bg-100: #0D1117 !important;',
    '  --bg-200: #161B22 !important;',
    '  --bg-300: #1C2330 !important;',
    '  --bg-400: #222B3A !important;',
    '  --text-000: #E6EDF3 !important;',
    '  --text-100: #E6EDF3 !important;',
    '  --text-200: #C9D1D9 !important;',
    '  --text-300: #8B949E !important;',
    '  --text-400: #8B949E !important;',
    /* DeepSeek / Qwen / Kimi / Tailwind / Shadcn tokens */
    '  --dsr-bg: #0D1117 !important;',
    '  --dsr-main: #0D1117 !important;',
    '  --dsr-side-bg: #161B22 !important;',
    '  --background: 215 28% 7% !important;',
    '  --foreground: 210 29% 93% !important;',
    '  --card: 215 22% 11% !important;',
    '  --card-foreground: 210 29% 93% !important;',
    '  --popover: 215 22% 11% !important;',
    '  --popover-foreground: 210 29% 93% !important;',
    '  --secondary: 215 19% 16% !important;',
    '  --muted: 215 19% 16% !important;',
    '  --muted-foreground: 212 10% 58% !important;',
    '  --border: 215 15% 20% !important;',
    '}',

    /* Unified Obsidian Slate canvas */
    'html[data-extos-theme="obsidian"],',
    'html[data-extos-theme="obsidian"] body,',
    'html[data-extos-theme="obsidian"] app-root,',
    'html[data-extos-theme="obsidian"] main,',
    'html[data-extos-theme="obsidian"] [role="main"],',
    'html[data-extos-theme="obsidian"] chat-app,',
    'html[data-extos-theme="obsidian"] bard-sidenav-container,',
    'html[data-extos-theme="obsidian"] bard-sidenav-content,',
    'html[data-extos-theme="obsidian"] chat-window,',
    'html[data-extos-theme="obsidian"] chat-window-content,',
    'html[data-extos-theme="obsidian"] infinite-scroller,',
    'html[data-extos-theme="obsidian"] zero-state,',
    'html[data-extos-theme="obsidian"] modular-zero-state,',
    'html[data-extos-theme="obsidian"] .conversation-container,',
    'html[data-extos-theme="obsidian"] .content-container,',
    'html[data-extos-theme="obsidian"] .chat-history,',
    'html[data-extos-theme="obsidian"] .mat-drawer-container,',
    'html[data-extos-theme="obsidian"] .mat-drawer-content {',
    '  background: #0D1117 !important;',
    '  background-color: #0D1117 !important;',
    '  background-image: none !important;',
    '  color: #E6EDF3 !important;',
    '}',

    /* Typography consistency across light/dark AI sites */
    'html[data-extos-theme="obsidian"] main p,',
    'html[data-extos-theme="obsidian"] main li,',
    'html[data-extos-theme="obsidian"] main h1,',
    'html[data-extos-theme="obsidian"] main h2,',
    'html[data-extos-theme="obsidian"] main h3,',
    'html[data-extos-theme="obsidian"] main h4,',
    'html[data-extos-theme="obsidian"] main td,',
    'html[data-extos-theme="obsidian"] main th,',
    'html[data-extos-theme="obsidian"] main strong,',
    'html[data-extos-theme="obsidian"] main blockquote,',
    'html[data-extos-theme="obsidian"] message-content,',
    'html[data-extos-theme="obsidian"] model-response,',
    'html[data-extos-theme="obsidian"] .markdown,',
    'html[data-extos-theme="obsidian"] .markdown-body,',
    'html[data-extos-theme="obsidian"] .markdown-prose,',
    'html[data-extos-theme="obsidian"] .ds-markdown,',
    'html[data-extos-theme="obsidian"] .prose {',
    '  color: #E6EDF3 !important;',
    '}',
    'html[data-extos-theme="obsidian"] main a { color: #58A6FF !important; }',

    /* User message bubbles */
    'html[data-extos-theme="obsidian"] user-query .user-query-bubble-with-background,',
    'html[data-extos-theme="obsidian"] user-query .query-text,',
    'html[data-extos-theme="obsidian"] [data-message-author-role="user"] > div,',
    'html[data-extos-theme="obsidian"] [data-testid*="user-message" i],',
    'html[data-extos-theme="obsidian"] [class*="user-message" i] {',
    '  background-color: #161B22 !important;',
    '  color: #E6EDF3 !important;',
    '  border-color: rgba(255, 255, 255, 0.09) !important;',
    '}',

    /* Code blocks & inline code */
    'html[data-extos-theme="obsidian"] pre,',
    'html[data-extos-theme="obsidian"] code-block,',
    'html[data-extos-theme="obsidian"] .code-block,',
    'html[data-extos-theme="obsidian"] .code-block-decoration,',
    'html[data-extos-theme="obsidian"] .cm-editor {',
    '  background-color: #090D12 !important;',
    '  border-color: rgba(255, 255, 255, 0.09) !important;',
    '  color: #E6EDF3 !important;',
    '}',
    'html[data-extos-theme="obsidian"] :not(pre) > code {',
    '  background-color: #161B22 !important;',
    '  color: #79C0FF !important;',
    '  border: 1px solid rgba(255, 255, 255, 0.08) !important;',
    '  border-radius: 4px !important;',
    '}',

    /* Menus, popovers, dialogs, and sidebars in Obsidian Slate */
    'html[data-extos-theme="obsidian"] [role="menu"],',
    'html[data-extos-theme="obsidian"] [role="listbox"],',
    'html[data-extos-theme="obsidian"] [role="dialog"],',
    'html[data-extos-theme="obsidian"] .mat-mdc-menu-panel,',
    'html[data-extos-theme="obsidian"] .mat-mdc-dialog-surface,',
    'html[data-extos-theme="obsidian"] [data-radix-popper-content-wrapper] > *,',
    'html[data-extos-theme="obsidian"] [data-extos-sidebar-el="1"] {',
    '  background-color: #161B22 !important;',
    '  color: #E6EDF3 !important;',
    '  border-color: rgba(255, 255, 255, 0.12) !important;',
    '}',
    'html[data-extos-theme="obsidian"] [role="menu"] *,',
    'html[data-extos-theme="obsidian"] [role="listbox"] *,',
    'html[data-extos-theme="obsidian"] .mat-mdc-menu-panel *,',
    'html[data-extos-theme="obsidian"] [data-extos-sidebar-el="1"] * {',
    '  color: #E6EDF3 !important;',
    '}',
    'html[data-extos-theme="obsidian"] [role="menuitem"]:hover,',
    'html[data-extos-theme="obsidian"] [role="option"]:hover,',
    'html[data-extos-theme="obsidian"] .mat-mdc-menu-item:hover {',
    '  background-color: rgba(56, 189, 248, 0.14) !important;',
    '}',

    /* Slim Obsidian Scrollbars */
    'html[data-extos-theme="obsidian"] ::-webkit-scrollbar { width: 6px; height: 6px; }',
    'html[data-extos-theme="obsidian"] ::-webkit-scrollbar-track { background: #0D1117; }',
    'html[data-extos-theme="obsidian"] ::-webkit-scrollbar-thumb { background: #30363D; border-radius: 3px; }',
    'html[data-extos-theme="obsidian"] ::-webkit-scrollbar-thumb:hover { background: #484F58; }',

    /* Clean Mode: Hide bottom composer & send button while keeping DOM mounted & focusable for EXTOS */
    'html[data-extos-clean="1"] [data-extos-composer="1"] {',
    '  position: fixed !important;',
    '  top: 8px !important;',
    '  left: 10px !important;',
    '  width: 620px !important;',
    '  max-width: 90vw !important;',
    '  max-height: 44px !important;',
    '  overflow: hidden !important;',
    '  opacity: 0.001 !important;',
    '  pointer-events: none !important;',
    '  z-index: -1 !important;',
    '  margin: 0 !important;',
    '  padding: 0 !important;',
    '}',
    'html[data-extos-clean="1"] [data-extos-composer="1"][data-extos-composer-popup="1"] {',
    '  overflow: visible !important;',
    '  opacity: 1 !important;',
    '  z-index: 2147483001 !important;',
    '}',
    'html[data-extos-clean="1"] [data-extos-model-anchor="1"] {',
    '  position: fixed !important;',
    '  top: 8px !important;',
    '  left: 44px !important;',
    '  min-width: 120px !important;',
    '  height: 28px !important;',
    '  opacity: 0.001 !important;',
    '  pointer-events: none !important;',
    '}',

    /* Clean Mode: Hide cluttered top headers & disclaimers */
    'html[data-extos-clean="1"] [data-extos-top-chrome="1"] {',
    '  position: fixed !important;',
    '  top: 0 !important;',
    '  left: 0 !important;',
    '  width: 100% !important;',
    '  max-height: 40px !important;',
    '  overflow: hidden !important;',
    '  opacity: 0.001 !important;',
    '  pointer-events: none !important;',
    '  z-index: -1 !important;',
    '}',
    'html[data-extos-clean="1"] [data-extos-clutter="1"] {',
    '  display: none !important;',
    '}',

    /* Clean Mode: Collapse persistent left rail/sidebar until toggled via EXTOS sidebar button */
    'html[data-extos-clean="1"]:not([data-extos-sidebar="open"]) [data-extos-sidebar-el="1"] {',
    '  position: fixed !important;',
    '  top: 0 !important;',
    '  left: -420px !important;',
    '  opacity: 0.001 !important;',
    '  pointer-events: none !important;',
    '  width: 0 !important;',
    '  min-width: 0 !important;',
    '  max-width: 0 !important;',
    '  overflow: hidden !important;',
    '}',
    'html[data-extos-clean="1"]:not([data-extos-sidebar="open"]) .mat-drawer-content,',
    'html[data-extos-clean="1"]:not([data-extos-sidebar="open"]) bard-sidenav-content {',
    '  margin-left: 0 !important;',
    '  padding-left: 0 !important;',
    '  transform: none !important;',
    '}',
    'html[data-extos-clean="1"][data-extos-sidebar="open"] [data-extos-sidebar-el="1"] {',
    '  position: fixed !important;',
    '  top: 0 !important;',
    '  left: 0 !important;',
    '  bottom: 0 !important;',
    '  width: 276px !important;',
    '  min-width: 240px !important;',
    '  max-width: 82vw !important;',
    '  height: 100vh !important;',
    '  padding-top: 44px !important;',
    '  opacity: 1 !important;',
    '  pointer-events: auto !important;',
    '  visibility: visible !important;',
    '  transform: none !important;',
    '  z-index: 2147483003 !important;',
    '  box-shadow: 12px 0 36px rgba(0, 0, 0, 0.72) !important;',
    '  border-right: 1px solid rgba(255, 255, 255, 0.10) !important;',
    '  overflow-y: auto !important;',
    '}',

    /* Give chat messages clean breathing room below the 2-button pill and down to the bottom edge */
    'html[data-extos-clean="1"] main,',
    'html[data-extos-clean="1"] chat-window-content,',
    'html[data-extos-clean="1"] .chat-history {',
    '  padding-top: 44px !important;',
    '  padding-bottom: 14px !important;',
    '}',

    /* Backdrop when sidebar drawer is open */
    '#' + BACKDROP_ID + ' {',
    '  position: fixed !important;',
    '  inset: 0 !important;',
    '  background: rgba(0, 0, 0, 0.45) !important;',
    '  z-index: 2147483002 !important;',
    '  display: none !important;',
    '}',
    'html[data-extos-clean="1"][data-extos-sidebar="open"] #' + BACKDROP_ID + ' {',
    '  display: block !important;',
    '}',

    /* Minimal 2-Button EXTOS AI Topbar: [Sidebar] [Model Selector] */
    '#' + BAR_ID + ' {',
    '  position: fixed !important;',
    '  top: 8px !important;',
    '  left: 10px !important;',
    '  z-index: 2147483006 !important;',
    '  display: none !important;',
    '  align-items: center !important;',
    '  gap: 6px !important;',
    '  pointer-events: auto !important;',
    '  font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;',
    '}',
    'html[data-extos-clean="1"] #' + BAR_ID + ' {',
    '  display: inline-flex !important;',
    '}',
    '#' + BAR_ID + ' button {',
    '  display: inline-flex !important;',
    '  align-items: center !important;',
    '  justify-content: center !important;',
    '  gap: 6px !important;',
    '  height: 28px !important;',
    '  padding: 0 9px !important;',
    '  border-radius: 7px !important;',
    '  border: 1px solid rgba(255, 255, 255, 0.12) !important;',
    '  background: rgba(22, 27, 34, 0.92) !important;',
    '  backdrop-filter: blur(8px) !important;',
    '  color: #E6EDF3 !important;',
    '  font-size: 11px !important;',
    '  font-weight: 600 !important;',
    '  letter-spacing: 0.2px !important;',
    '  line-height: 1 !important;',
    '  cursor: pointer !important;',
    '  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.42) !important;',
    '  transition: background 0.14s ease, border-color 0.14s ease !important;',
    '}',
    '#' + BAR_ID + ' button:hover {',
    '  background: #1F2937 !important;',
    '  border-color: rgba(56, 189, 248, 0.45) !important;',
    '}',
    '#' + BAR_ID + ' #extos-ai-sidebar-btn {',
    '  width: 28px !important;',
    '  padding: 0 !important;',
    '}',
    'html[data-extos-sidebar="open"] #' + BAR_ID + ' #extos-ai-sidebar-btn {',
    '  background: rgba(56, 189, 248, 0.18) !important;',
    '  border-color: #38BDF8 !important;',
    '  color: #38BDF8 !important;',
    '}',
    '#' + BAR_ID + ' #extos-ai-model-btn {',
    '  max-width: 190px !important;',
    '}',
    '#' + BAR_ID + ' .extos-model-name {',
    '  overflow: hidden !important;',
    '  text-overflow: ellipsis !important;',
    '  white-space: nowrap !important;',
    '}',
    '#' + BAR_ID + ' svg {',
    '  width: 14px !important;',
    '  height: 14px !important;',
    '  flex: 0 0 auto !important;',
    '  pointer-events: none !important;',
    '}'
  ].join('\n');

  function ensureStyle() {
    if (!document.head && !document.documentElement) return;
    if (!document.getElementById(STYLE_ID)) {
      var st = document.createElement('style');
      st.id = STYLE_ID;
      st.textContent = UNIVERSAL_CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    if (aiActivated) {
      document.documentElement.setAttribute('data-extos-theme', 'obsidian');
    }
  }

  function triggerNativeClick(el) {
    if (!el || !el.isConnected) return false;
    try {
      var r = el.getBoundingClientRect();
      var cx = r.left + Math.min(Math.max(r.width / 2, 4), 24);
      var cy = r.top + Math.min(Math.max(r.height / 2, 4), 14);
      var opts = { bubbles: true, cancelable: true, view: window, button: 0, buttons: 1, clientX: cx, clientY: cy };
      if (typeof PointerEvent === 'function') {
        el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, opts)));
      }
      el.dispatchEvent(new MouseEvent('mousedown', opts));
      if (typeof PointerEvent === 'function') {
        el.dispatchEvent(new PointerEvent('pointerup', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, opts)));
      }
      el.dispatchEvent(new MouseEvent('mouseup', opts));
      el.click();
      return true;
    } catch (e) {
      try { el.click(); return true; } catch (e2) { return false; }
    }
  }

  function isOwnUi(el) {
    return !!(el && el.closest && el.closest('#' + BAR_ID + ', #' + BACKDROP_ID));
  }

  function findNativeModelBtn() {
    var i, j, els, el;
    var sels = (siteChrome.model || []).concat([
      'button[data-testid*="model" i]',
      'button[aria-label*="model" i]',
      'button[aria-label*="mode picker" i]',
      '[class*="model-selector" i] button',
      '[class*="model-switch" i]'
    ]);
    for (i = 0; i < sels.length; i++) {
      try { els = document.querySelectorAll(sels[i]); } catch (e) { continue; }
      for (j = 0; j < els.length; j++) {
        el = els[j];
        if (!el.isConnected || isOwnUi(el)) continue;
        if (el.closest && el.closest('[data-extos-sidebar-el="1"]')) continue;
        var cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        return el;
      }
    }
    var modelWordRe = /\b(?:gemini|flash|pro|ultra|thinking|fast|neon|claude|sonnet|opus|haiku|gpt|o1|o3|o4|chatgpt|deepseek|r1|v3|qwen|kimi|k1\.5|k2|grok|mistral|le\s*chat|sonar|glm|auto)\b/i;
    var btns = document.querySelectorAll('button, [role="button"]');
    for (i = 0; i < btns.length; i++) {
      el = btns[i];
      if (!el.isConnected || isOwnUi(el)) continue;
      if (el.closest && el.closest('[data-extos-sidebar-el="1"], message-content, model-response, [data-message-author-role="assistant"], .ds-markdown, .font-claude-response')) continue;
      var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt.length < 2 || txt.length > 36) continue;
      if (!modelWordRe.test(txt)) continue;
      if (/upgrade|subscribe|plus|try\s+|get\s+|sign\s*in|log\s*in|new\s*chat|share|download/i.test(txt)) continue;
      return el;
    }
    return null;
  }

  function findNativeSidebarBtn() {
    var i, j, els, el;
    var sels = (siteChrome.sidebar || []).concat([
      'button[data-testid*="sidebar" i]',
      'button[aria-label*="sidebar" i]',
      'button[aria-label*="main menu" i]',
      'button[aria-label*="navigation" i]',
      'button[aria-label*="chat history" i]',
      'button[title*="sidebar" i]',
      'button[title*="history" i]'
    ]);
    for (i = 0; i < sels.length; i++) {
      try { els = document.querySelectorAll(sels[i]); } catch (e) { continue; }
      for (j = 0; j < els.length; j++) {
        el = els[j];
        if (!el.isConnected || isOwnUi(el)) continue;
        var cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        return el;
      }
    }
    return null;
  }

  function findComposerRoot(input) {
    if (!input) return null;
    var i, el;
    var hints = siteChrome.composer || [];
    for (i = 0; i < hints.length; i++) {
      try {
        el = input.closest ? input.closest(hints[i]) : null;
        if (el && el !== document.body && el.tagName !== 'MAIN') return el;
      } catch (e) {}
    }
    var cur = input.parentElement;
    var best = input.closest ? (input.closest('form') || input.parentElement) : input.parentElement;
    var steps = 0;
    var vh = window.innerHeight || 800;
    var replySel = 'message-content, model-response, [data-message-author-role="assistant"], .ds-markdown, .font-claude-response, .response-message-content';
    while (cur && steps < 7 && cur !== document.body && cur !== document.documentElement && cur.tagName !== 'MAIN') {
      if (cur.querySelector && cur.querySelector(replySel)) break;
      var r = cur.getBoundingClientRect();
      if (r.height > vh * 0.45) break;
      var cls = (typeof cur.className === 'string' ? cur.className : '') + ' ' + (cur.tagName || '');
      if (cur.tagName === 'FORM' || cur.tagName === 'FIELDSET' || /composer|input-area|input-container|chat-input|bottom-container|prompt-box|editor-wrap|chat-footer/i.test(cls)) {
        best = cur;
      }
      cur = cur.parentElement;
      steps++;
    }
    return best;
  }

  function defaultModelLabel() {
    if (knownHost === 'gemini.google.com') return 'Gemini';
    if (knownHost === 'claude.ai') return 'Claude';
    if (knownHost === 'chatgpt.com' || knownHost === 'chat.openai.com') return 'ChatGPT';
    if (knownHost === 'chat.deepseek.com') return 'DeepSeek';
    if (knownHost === 'chat.qwen.ai' || knownHost === 'chat.qwenlm.ai') return 'Qwen';
    if (knownHost === 'kimi.com' || knownHost === 'kimi.ai' || knownHost === 'kimi.moonshot.cn') return 'Kimi';
    if (knownHost === 'aistudio.google.com') return 'AI Studio';
    if (knownHost === 'chat.mistral.ai') return 'Mistral';
    if (knownHost === 'grok.com') return 'Grok';
    if (knownHost === 'perplexity.ai') return 'Perplexity';
    if (knownHost === 'openrouter.ai') return 'OpenRouter';
    if (knownHost === 'chat.z.ai' || knownHost === 'z.ai') return 'Z.ai';
    return 'Model';
  }

  function setSidebarOpen(open, clickNative) {
    sidebarOpen = !!open;
    sidebarToggledAt = Date.now();
    if (sidebarOpen) {
      document.documentElement.setAttribute('data-extos-sidebar', 'open');
    } else {
      document.documentElement.removeAttribute('data-extos-sidebar');
    }
    if (clickNative) {
      var sbBtn = findNativeSidebarBtn();
      var sbEl = document.querySelector('[data-extos-sidebar-el="1"]');
      if (sbBtn) {
        var expanded = sbBtn.getAttribute('aria-expanded');
        var sbTextLen = sbEl ? (sbEl.textContent || '').trim().length : 0;
        if (sidebarOpen && (expanded === 'false' || !sbEl || sbTextLen < 20)) {
          triggerNativeClick(sbBtn);
        } else if (!sidebarOpen && expanded === 'true') {
          triggerNativeClick(sbBtn);
        }
      }
    }
  }

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      var ks = Object.keys(attrs);
      for (var i = 0; i < ks.length; i++) el.setAttribute(ks[i], attrs[ks[i]]);
    }
    return el;
  }

  function makeSidebarIconSvg() {
    var svg = createSvgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    svg.appendChild(createSvgEl('rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }));
    svg.appendChild(createSvgEl('line', { x1: '9', y1: '4', x2: '9', y2: '20' }));
    return svg;
  }

  function makeChevronIconSvg() {
    var svg = createSvgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    svg.appendChild(createSvgEl('polyline', { points: '6,9 12,15 18,9' }));
    return svg;
  }

  function ensureTopbar() {
    if (!document.body) return;
    if (!document.getElementById(BACKDROP_ID)) {
      var bd = document.createElement('div');
      bd.id = BACKDROP_ID;
      bd.addEventListener('click', function () { setSidebarOpen(false, true); });
      document.body.appendChild(bd);
    }
    var bar = document.getElementById(BAR_ID);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = BAR_ID;

      var sbBtn = document.createElement('button');
      sbBtn.id = 'extos-ai-sidebar-btn';
      sbBtn.type = 'button';
      sbBtn.title = 'Chats History & Settings';
      sbBtn.setAttribute('aria-label', 'Toggle chat history and settings sidebar');
      sbBtn.appendChild(makeSidebarIconSvg());
      sbBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        setSidebarOpen(!sidebarOpen, true);
      });

      var mdlBtn = document.createElement('button');
      mdlBtn.id = 'extos-ai-model-btn';
      mdlBtn.type = 'button';
      mdlBtn.title = 'Select AI Model';
      mdlBtn.setAttribute('aria-label', 'Select AI Model');
      var mdlSpan = document.createElement('span');
      mdlSpan.className = 'extos-model-name';
      mdlBtn.appendChild(mdlSpan);
      mdlBtn.appendChild(makeChevronIconSvg());
      mdlBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (sidebarOpen) setSidebarOpen(false, false);
        var nativeMdl = findNativeModelBtn();
        if (!nativeMdl) return;
        var comp = nativeMdl.closest && nativeMdl.closest('[data-extos-composer="1"]');
        nativeMdl.setAttribute('data-extos-model-anchor', '1');
        triggerNativeClick(nativeMdl);
        if (comp) {
          setTimeout(function () {
            if (comp.querySelector('[role="menu"], [role="listbox"], [aria-modal="true"]')) {
              comp.setAttribute('data-extos-composer-popup', '1');
            }
          }, 60);
        }
      });

      bar.appendChild(sbBtn);
      bar.appendChild(mdlBtn);
      document.body.appendChild(bar);
    }

    var nameEl = bar.querySelector('.extos-model-name');
    var nativeMdl = findNativeModelBtn();
    if (nameEl) {
      var lbl = '';
      if (nativeMdl) {
        lbl = (nativeMdl.textContent || nativeMdl.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        lbl = lbl.replace(/^(?:open\s+mode\s+picker|select\s+model|model\s+selector|choose\s+model)[:\s-]*/i, '').trim();
      }
      nameEl.textContent = (lbl && lbl.length <= 28) ? lbl : defaultModelLabel();
    }
    var mdlBtnEl = document.getElementById('extos-ai-model-btn');
    if (mdlBtnEl) mdlBtnEl.style.display = nativeMdl ? '' : 'none';
  }

  function tagUniversalCleanDom() {
    if (!aiActivated) return;
    try {
      ensureStyle();
      if (document.body && document.body.classList && document.body.classList.contains('light-theme')) {
        document.body.classList.remove('light-theme');
        document.body.classList.add('dark-theme');
      }
      if (cleanSuspended) {
        document.documentElement.removeAttribute('data-extos-clean');
        return;
      }
      var input = findInput();
      if (!input) return;

      document.documentElement.setAttribute('data-extos-clean', '1');

    /* Tag composer root */
    var comp = findComposerRoot(input);
    if (comp && comp.getAttribute('data-extos-composer') !== '1') {
      var prevComps = document.querySelectorAll('[data-extos-composer="1"]');
      for (var pc = 0; pc < prevComps.length; pc++) {
        if (prevComps[pc] !== comp) prevComps[pc].removeAttribute('data-extos-composer');
      }
      comp.setAttribute('data-extos-composer', '1');
    }
    if (comp && comp.getAttribute('data-extos-composer-popup') === '1') {
      if (!comp.querySelector('[role="menu"], [role="listbox"]')) {
        comp.removeAttribute('data-extos-composer-popup');
      }
    }

    /* Tag native model anchor for accurate dropdown placement */
    var nativeMdl = findNativeModelBtn();
    if (nativeMdl && nativeMdl.getAttribute('data-extos-model-anchor') !== '1') {
      var prevAnchors = document.querySelectorAll('[data-extos-model-anchor="1"]');
      for (var pa = 0; pa < prevAnchors.length; pa++) prevAnchors[pa].removeAttribute('data-extos-model-anchor');
      nativeMdl.setAttribute('data-extos-model-anchor', '1');
    }

    /* Tag sidebar elements */
    var sbSels = siteChrome.sidebarEl || ['aside', 'nav'];
    for (var si = 0; si < sbSels.length; si++) {
      var sNodes;
      try { sNodes = document.querySelectorAll(sbSels[si]); } catch (eS) { continue; }
      for (var sj = 0; sj < sNodes.length; sj++) {
        var sn = sNodes[sj];
        if (!sn.isConnected || isOwnUi(sn) || sn.contains(input)) continue;
        if (sn.tagName === 'MAIN' || sn === document.body) continue;
        sn.setAttribute('data-extos-sidebar-el', '1');
      }
    }

    /* Tag clutter & top chrome */
    var clSels = siteChrome.clutter || ['header'];
    for (var ci = 0; ci < clSels.length; ci++) {
      var cNodes;
      try { cNodes = document.querySelectorAll(clSels[ci]); } catch (eC) { continue; }
      for (var cj = 0; cj < cNodes.length; cj++) {
        var cn = cNodes[cj];
        if (!cn.isConnected || isOwnUi(cn) || cn.contains(input)) continue;
        if (cn.closest && cn.closest('[data-extos-sidebar-el="1"]')) continue;
        if (cn.tagName === 'HEADER' || cn.id === 'page-header' || cn.tagName === 'TOP-BAR-ACTIONS') {
          cn.setAttribute('data-extos-top-chrome', '1');
        } else {
          cn.setAttribute('data-extos-clutter', '1');
        }
      }
    }

      ensureTopbar();
    } catch (eUi) {}
  }

  function scheduleUiScan() {
    if (uiScanTimer) return;
    uiScanTimer = setTimeout(function () {
      uiScanTimer = 0;
      tagUniversalCleanDom();
    }, 220);
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && sidebarOpen) {
      setSidebarOpen(false, true);
    } else if (ev.altKey && ev.shiftKey && (ev.key === 'U' || ev.key === 'u')) {
      cleanSuspended = !cleanSuspended;
      tagUniversalCleanDom();
    }
  }, true);

  document.addEventListener('click', function (ev) {
    if (!sidebarOpen || (Date.now() - sidebarToggledAt < 250)) return;
    var t = ev.target;
    if (!t || isOwnUi(t)) return;
    if (t.closest && t.closest('[data-extos-sidebar-el="1"]')) {
      if (t.closest('a[href], [role="listitem"], [data-test-id="conversation"]')) {
        setTimeout(function () { setSidebarOpen(false, false); }, 120);
      }
      return;
    }
    if (t.closest && t.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
    setSidebarOpen(false, true);
  }, true);

  ensureStyle();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      ensureStyle();
      tagUniversalCleanDom();
    });
  } else {
    tagUniversalCleanDom();
  }

  if (typeof MutationObserver === 'function') {
    var uiObs = new MutationObserver(scheduleUiScan);
    var startUiObs = function () {
      var target = document.body || document.documentElement;
      if (target) uiObs.observe(target, { childList: true, subtree: true });
    };
    if (document.body) startUiObs();
    else document.addEventListener('DOMContentLoaded', startUiObs);
  }

  setInterval(tagUniversalCleanDom, 1200);
})();
  })();
