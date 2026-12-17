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
        return !!el.closest('nav,aside,[role="navigation"]');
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
      try { input.focus(); } catch (e) { /* ignore */ }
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
  })();
