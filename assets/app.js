/*!
 * KitSpark — 10 free browser-only developer & productivity tools.
 * Everything runs locally in the visitor's browser. No network requests, no cookies, no uploads.
 * (c) BH Studio — MIT-style free use.
 */
(function () {
  'use strict';

  /* =====================================================================
   * Helpers
   * ===================================================================== */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  }
  function escAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  function setStatus(el, msg, kind) {
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }
  function toast(msg) {
    var t = document.getElementById('ksToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'ksToast';
      t.className = 'toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        var ok = document.execCommand('copy');
        ta.remove();
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) {
        ta.remove();
        reject(e);
      }
    });
  }
  function flashCopied(btn) {
    if (!btn.dataset.orig) btn.dataset.orig = btn.textContent;
    btn.classList.add('copied');
    btn.textContent = 'Copied';
    clearTimeout(btn._timer);
    btn._timer = setTimeout(function () {
      btn.classList.remove('copied');
      btn.textContent = btn.dataset.orig;
    }, 1500);
  }
  function formatNumber(n) {
    return Number(n).toLocaleString('en-US');
  }

  /* =====================================================================
   * Theme toggle + copy delegation (all pages)
   * ===================================================================== */
  function initChrome() {
    var btn = document.getElementById('themeToggle');
    if (btn) {
      var sync = function () {
        var dark = document.documentElement.getAttribute('data-theme') === 'dark';
        btn.textContent = dark ? '☀️' : '🌙';
        var label = dark ? 'Switch to light mode' : 'Switch to dark mode';
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
      };
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('ks-theme', next); } catch (e) { /* private mode */ }
        sync();
      });
      sync();
    }

    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-copy]') : null;
      if (!el) return;
      var target = document.querySelector(el.getAttribute('data-copy'));
      if (!target) return;
      var text = ('value' in target && target.tagName !== 'DIV') ? target.value : target.textContent;
      e.preventDefault();
      copyText(text).then(function () {
        flashCopied(el);
        toast('Copied to clipboard');
      }).catch(function () {
        toast('Copy failed — select the text and copy manually.');
      });
    });
  }

  /* =====================================================================
   * 1. JSON Formatter / Validator / Minifier
   * ===================================================================== */
  function deepSort(v) {
    if (Array.isArray(v)) return v.map(deepSort);
    if (v && typeof v === 'object') {
      var o = {};
      Object.keys(v).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }).forEach(function (k) { o[k] = deepSort(v[k]); });
      return o;
    }
    return v;
  }
  function jsonStats(v) {
    var keys = 0, depth = 0, nodes = 0;
    (function walk(x, d) {
      nodes++;
      if (Array.isArray(x)) {
        if (d > depth) depth = d;
        x.forEach(function (i) { walk(i, d + 1); });
      } else if (x && typeof x === 'object') {
        if (d > depth) depth = d;
        var ks = Object.keys(x);
        keys += ks.length;
        ks.forEach(function (k) { walk(x[k], d + 1); });
      }
    })(v, 1);
    return { keys: keys, depth: depth, nodes: nodes };
  }
  function bytesOf(s) {
    if (window.TextEncoder) return new TextEncoder().encode(s).length;
    return unescape(encodeURIComponent(s)).length;
  }
  function initJson() {
    var input = $('#jsonInput'), output = $('#jsonOutput'), status = $('#jsonStatus'), stats = $('#jsonStats');
    var indentSel = $('#jsonIndent'), sortChk = $('#jsonSort');
    if (!input) return;
    var SAMPLE = JSON.stringify({
      name: 'KitSpark', version: 1.0, free: true, privacy: '100% local',
      tools: [
        { id: 'json', title: 'JSON Formatter', tags: ['dev', 'data'] },
        { id: 'regex', title: 'Regex Tester', tags: ['dev'] }
      ],
      meta: { author: 'BH Studio', pricing: { monthly: 0, currency: 'USD' }, ratings: [4.9, 4.8] }
    });

    // Lightweight JSON scanner used only to pinpoint the first syntax error (line + column).
    function findJsonError(s) {
      var i = 0;
      function ws() { while (i < s.length && ' \t\n\r'.indexOf(s.charAt(i)) !== -1) i++; }
      function fail(msg) { throw { jsonErr: true, index: i, msg: msg }; }
      function value() {
        ws();
        if (i >= s.length) fail('Unexpected end of input');
        var c = s.charAt(i);
        if (c === '{') return object();
        if (c === '[') return array();
        if (c === '"') return string();
        if (c === '-' || (c >= '0' && c <= '9')) return number();
        if (s.substr(i, 4) === 'true') { i += 4; return; }
        if (s.substr(i, 5) === 'false') { i += 5; return; }
        if (s.substr(i, 4) === 'null') { i += 4; return; }
        fail("Unexpected token '" + c + "'");
      }
      function object() {
        i++; ws();
        if (s.charAt(i) === '}') { i++; return; }
        for (;;) {
          ws();
          if (i >= s.length) fail('Unexpected end of input');
          if (s.charAt(i) !== '"') fail(s.charAt(i) === '}' ? 'Trailing comma is not allowed' : 'Expected a property name in double quotes');
          string(); ws();
          if (s.charAt(i) !== ':') fail("Expected ':' after property name");
          i++; value(); ws();
          if (s.charAt(i) === ',') { i++; ws(); if (s.charAt(i) === '}') fail('Trailing comma is not allowed'); continue; }
          if (s.charAt(i) === '}') { i++; return; }
          if (i >= s.length) fail('Unexpected end of input');
          fail("Expected ',' or '}' after property value");
        }
      }
      function array() {
        i++; ws();
        if (s.charAt(i) === ']') { i++; return; }
        for (;;) {
          value(); ws();
          if (s.charAt(i) === ',') { i++; ws(); if (s.charAt(i) === ']') fail('Trailing comma is not allowed'); continue; }
          if (s.charAt(i) === ']') { i++; return; }
          if (i >= s.length) fail('Unexpected end of input');
          fail("Expected ',' or ']' after array element");
        }
      }
      function string() {
        i++;
        while (i < s.length) {
          var c = s.charAt(i);
          if (c === '"') { i++; return; }
          if (c === '\\') { i += 2; continue; }
          if (c === '\n' || c === '\r') fail('Unterminated string (line break inside quotes)');
          i++;
        }
        fail('Unterminated string');
      }
      function number() {
        var start = i;
        if (s.charAt(i) === '-') i++;
        while (i < s.length && s.charAt(i) >= '0' && s.charAt(i) <= '9') i++;
        if (s.charAt(i) === '.') { i++; while (i < s.length && s.charAt(i) >= '0' && s.charAt(i) <= '9') i++; }
        if (s.charAt(i) === 'e' || s.charAt(i) === 'E') { i++; if (s.charAt(i) === '+' || s.charAt(i) === '-') i++; while (i < s.length && s.charAt(i) >= '0' && s.charAt(i) <= '9') i++; }
        if (i === start) fail('Invalid number');
      }
      try {
        value(); ws();
        if (i < s.length) fail('Unexpected extra data after the JSON value');
        return null;
      } catch (e) {
        if (e && e.jsonErr) return { index: Math.min(e.index, s.length), msg: e.msg };
        return null;
      }
    }

    function parse() {
      var raw = input.value;
      if (!raw.trim()) {
        setStatus(status, 'Paste some JSON first, or click “Load sample”.', 'warn');
        return null;
      }
      try {
        return { value: JSON.parse(raw), raw: raw };
      } catch (err) {
        var msg = (err && err.message) ? err.message : String(err);
        var fe = findJsonError(raw);
        var pos = null, reason = msg;
        if (fe) { pos = fe.index; reason = fe.msg; }
        else {
          var m = msg.match(/position (\d+)/);
          if (m) pos = Math.min(parseInt(m[1], 10), raw.length);
        }
        var loc = '';
        if (pos !== null) {
          var before = raw.slice(0, pos);
          var line = before.split('\n').length;
          var col = pos - before.lastIndexOf('\n');
          loc = ' (line ' + line + ', column ' + col + ')';
        }
        setStatus(status, '✗ Invalid JSON' + loc + ' — ' + reason, 'error');
        if (stats) stats.textContent = '';
        return null;
      }
    }
    function run(mode) {
      var res = parse();
      if (!res) return;
      var val = res.value;
      if (sortChk && sortChk.checked) val = deepSort(val);
      var indent = indentSel && indentSel.value === 'tab' ? '\t' : parseInt((indentSel || {}).value || '2', 10);
      // JSON.stringify(undefined) returns undefined for bare "undefined" — JSON.parse never yields undefined, so safe.
      var out = mode === 'minify' ? JSON.stringify(val) : JSON.stringify(val, null, indent);
      output.value = out;
      var st = jsonStats(val);
      var inB = bytesOf(res.raw.trim()), outB = bytesOf(out);
      var diff = inB > 0 ? Math.round((1 - outB / inB) * 100) : 0;
      var label = mode === 'minify' ? 'Minified' : 'Formatted';
      setStatus(status, '✓ Valid JSON · ' + label + ' · ' + formatNumber(st.keys) + ' keys · depth ' + st.depth + ' · ' + formatNumber(inB) + ' B → ' + formatNumber(outB) + ' B (' + (diff >= 0 ? '−' : '+') + Math.abs(diff) + '%)', 'ok');
      if (stats) stats.textContent = 'Keys: ' + formatNumber(st.keys) + ' · Depth: ' + st.depth + ' · Values: ' + formatNumber(st.nodes);
    }
    var fmtBtn = $('#jsonFormat'), minBtn = $('#jsonMinify'), valBtn = $('#jsonValidate'), sampleBtn = $('#jsonSample'), clearBtn = $('#jsonClear');
    if (fmtBtn) fmtBtn.addEventListener('click', function () { run('format'); });
    if (minBtn) minBtn.addEventListener('click', function () { run('minify'); });
    if (valBtn) valBtn.addEventListener('click', function () { run('format'); });
    if (sampleBtn) sampleBtn.addEventListener('click', function () { input.value = SAMPLE; run('format'); });
    if (clearBtn) clearBtn.addEventListener('click', function () { input.value = ''; output.value = ''; setStatus(status, ''); if (stats) stats.textContent = ''; input.focus(); });
    input.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run('format'); }
    });
    if (indentSel) indentSel.addEventListener('change', function () { if (output.value) run('format'); });
    if (sortChk) sortChk.addEventListener('change', function () { if (output.value) run('format'); });
  }

  /* =====================================================================
   * 2. Word / Character / Reading Time Counter
   * ===================================================================== */
  var WC_STOP = new Set(('the,a,an,and,or,but,if,of,to,in,on,for,with,as,at,by,from,is,are,was,were,be,been,being,it,its,this,that,these,those,you,your,we,our,they,their,he,she,his,her,him,them,not,no,so,than,then,too,very,can,will,just,do,does,did,have,has,had,about,into,over,under,more,most,some,any,all,each,other,such,only,own,same,up,out,off,how,what,when,where,which,who,whom,why').split(','));
  function initWordCounter() {
    var ta = $('#wcInput');
    if (!ta) return;
    function update() {
      var text = ta.value;
      var trimmed = text.trim();
      var tokens = trimmed ? trimmed.match(/[\p{L}\p{N}'’-]+/gu) || [] : [];
      var wordCount = tokens.length;
      var chars = Array.from(text).length;
      var charsNoSpace = Array.from(text.replace(/\s/g, '')).length;
      var sentences = 0;
      if (trimmed) {
        var m = trimmed.match(/[^.!?…\n]+[.!?…]+/g);
        sentences = (m ? m.length : 0) + (trimmed.replace(/[^.!?…\n]+[.!?…]+/g, '').trim() ? 1 : 0);
      }
      var paragraphs = text.split(/\n\s*\n/).filter(function (p) { return p.trim().length > 0; }).length;
      var lines = text ? text.split('\n').length : 0;
      var unique = new Set(tokens.map(function (w) { return w.toLowerCase(); })).size;
      var readSec = Math.round(wordCount / 200 * 60);
      var speakSec = Math.round(wordCount / 130 * 60);
      function dur(sec) {
        if (sec < 60) return sec + ' sec';
        var m2 = Math.floor(sec / 60), s2 = sec % 60;
        return m2 + ' min' + (s2 ? ' ' + s2 + ' sec' : '');
      }
      var set = function (id, val) { var el = document.getElementById(id); if (el) el.textContent = val; };
      set('wcWords', formatNumber(wordCount));
      set('wcChars', formatNumber(chars));
      set('wcCharsNoSpace', formatNumber(charsNoSpace));
      set('wcSentences', formatNumber(sentences));
      set('wcParagraphs', formatNumber(paragraphs));
      set('wcLines', formatNumber(lines));
      set('wcUnique', formatNumber(unique));
      set('wcRead', wordCount ? dur(readSec) : '0 sec');
      set('wcSpeak', wordCount ? dur(speakSec) : '0 sec');
      set('wcAvgSentence', sentences ? (wordCount / sentences).toFixed(1) + ' words' : '—');
      // top keywords
      var freq = new Map();
      tokens.forEach(function (t) {
        var k = t.toLowerCase();
        if (k.length < 3 || WC_STOP.has(k)) return;
        freq.set(k, (freq.get(k) || 0) + 1);
      });
      var top = Array.from(freq.entries()).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }).slice(0, 8);
      var kw = document.getElementById('wcKeywords');
      if (kw) {
        kw.innerHTML = '';
        if (!top.length) {
          var s = document.createElement('span');
          s.className = 'chip neutral';
          s.textContent = 'Start typing to see keywords';
          kw.appendChild(s);
        } else {
          top.forEach(function (p) {
            var c = document.createElement('span');
            c.className = 'chip';
            c.textContent = p[0] + ' ';
            var sm = document.createElement('small');
            sm.textContent = '×' + p[1];
            c.appendChild(sm);
            kw.appendChild(c);
          });
        }
      }
    }
    ta.addEventListener('input', update);
    var sample = $('#wcSample'), clear = $('#wcClear');
    if (sample) sample.addEventListener('click', function () {
      ta.value = 'KitSpark is a collection of free browser tools that respect your privacy. ' +
        'Every calculation happens locally on your device, so your text never leaves the browser.\n\n' +
        'Paste an email draft, a blog post, or a school essay to see word count, character count, reading time, and the most frequent keywords in real time. ' +
        'No sign-up, no uploads, no tracking.';
      update();
    });
    if (clear) clear.addEventListener('click', function () { ta.value = ''; update(); ta.focus(); });
    update();
  }

  /* =====================================================================
   * 3. Strong Password & Passphrase Generator
   * ===================================================================== */
  var PW_WORDS = ('acorn,amber,anchor,apple,apricot,arrow,atlas,autumn,badger,bamboo,banjo,beacon,berry,bison,blossom,boulder,breeze,brook,cactus,canyon,cedar,cipher,clover,cobalt,coral,cotton,crane,crater,crystal,dawn,delta,desert,dingo,dolphin,donkey,dragon,dune,eagle,ember,emerald,falcon,fable,fern,field,finch,flame,flint,forest,fossil,galaxy,garnet,gecko,ginger,glacier,glade,goblin,granite,grape,grove,harbor,hazel,heron,hickory,honey,horizon,iguana,indigo,island,jade,jaguar,jasmine,juniper,kayak,kettle,koala,lagoon,larch,lava,lemon,lilac,lime,linen,lobster,lotus,lunar,mango,maple,marble,meadow,melon,meteor,mint,mirror,monsoon,moss,mountain,nectar,nebula,nickel,noble,north,oasis,ocean,olive,onyx,opal,orbit,orchid,otter,oyster,palm,panda,paper,peach,pearl,pebble,pelican,pepper,petal,pine,pixel,planet,plum,polar,pond,poppy,prairie,prism,puffin,python,quartz,quill,rabbit,raven,reef,ridge,river,robin,rocket,rose,ruby,saffron,sage,sail,sand,sapphire,seal,shadow,sierra,silver,slate,smoke,snow,sparrow,spruce,star,stone,storm,stream,summit,sunset,swan,tango,teal,temple,thunder,tiger,topaz,torch,toucan,tulip,tundra,turtle,umber,valley,velvet,violet,vortex,walnut,water,whale,willow,winter,wolf,wren,zebra,zenith,zephyr').split(',');
  function cryptoRandomInt(max) {
    // Rejection sampling with crypto.getRandomValues → uniform, no modulo bias.
    var a = new Uint32Array(1);
    var limit = Math.floor(0x100000000 / max) * max;
    var x;
    do { crypto.getRandomValues(a); x = a[0]; } while (x >= limit);
    return x % max;
  }
  function crackTime(bits) {
    // Offline attack estimate: 100 billion guesses/second.
    var sec = Math.pow(2, Math.max(bits - 1, 1)) / 1e11;
    if (sec < 1) return 'instantly';
    if (sec < 60) return Math.round(sec) + ' seconds';
    if (sec < 3600) return Math.round(sec / 60) + ' minutes';
    if (sec < 86400) return Math.round(sec / 3600) + ' hours';
    if (sec < 31557600) return Math.round(sec / 86400) + ' days';
    var y = sec / 31557600;
    if (y < 1000) return Math.round(y) + ' years';
    if (y < 1e6) return Math.round(y / 1000) + ' thousand years';
    if (y < 1e9) return (y / 1e6).toFixed(1) + ' million years';
    if (y < 1e12) return (y / 1e9).toFixed(1) + ' billion years';
    return (y).toExponential(1).replace('e+', ' × 10^') + ' years';
  }
  function initPassword() {
    var out = $('#pgOutput');
    if (!out) return;
    var modeRadios = $$('input[name="pgMode"]');
    var lengthInput = $('#pgLength'), lengthVal = $('#pgLengthVal');
    var upper = $('#pgUpper'), lower = $('#pgLower'), digits = $('#pgDigits'), symbols = $('#pgSymbols'), noAmb = $('#pgNoAmbiguous');
    var wordCount = $('#pgWords'), wordCountVal = $('#pgWordsVal'), sepSel = $('#pgSeparator'), capChk = $('#pgCapitalize'), numChk = $('#pgAddNumber');
    var pwPane = $('#pgPasswordPane'), ppPane = $('#pgPassphrasePane');
    var meter = $('#pgMeter'), meterLabel = $('#pgStrength'), bitsLabel = $('#pgBits'), crackLabel = $('#pgCrack');
    var history = $('#pgHistory');
    var hist = [];

    var SETS = {
      lower: 'abcdefghijklmnopqrstuvwxyz',
      upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      digits: '0123456789',
      symbols: '!@#$%^&*()-_=+[]{};:,.?/~'
    };
    var AMBIG = /[Il1O0o|`'"]/g;
    function mode() {
      for (var i = 0; i < modeRadios.length; i++) if (modeRadios[i].checked) return modeRadios[i].value;
      return 'password';
    }
    function syncPanes() {
      var m = mode();
      if (pwPane) pwPane.hidden = m !== 'password';
      if (ppPane) ppPane.hidden = m !== 'passphrase';
      if (lengthVal) lengthVal.textContent = lengthInput.value;
      if (wordCountVal) wordCountVal.textContent = wordCount.value;
    }
    function shuffle(arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = cryptoRandomInt(i + 1);
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
    function pick(str) { return str.charAt(cryptoRandomInt(str.length)); }

    function generate() {
      var bits = 0, value = '', label = '', level = 1;
      if (mode() === 'password') {
        var active = [];
        var poolParts = [];
        [['upper', upper], ['lower', lower], ['digits', digits], ['symbols', symbols]].forEach(function (pair) {
          var chk = pair[1];
          if (!chk || !chk.checked) return;
          var chars = SETS[pair[0]];
          if (noAmb && noAmb.checked) chars = chars.replace(AMBIG, '');
          if (chars.length) { active.push(chars); poolParts.push(chars); }
        });
        if (!active.length) {
          out.value = '';
          setStatus($('#pgStatus'), 'Select at least one character type to generate a password.', 'error');
          return;
        }
        var pool = poolParts.join('');
        var len = parseInt(lengthInput.value, 10);
        var chars2 = [];
        // guarantee one character from each selected set
        if (len >= active.length) {
          active.forEach(function (set) { chars2.push(pick(set)); });
        }
        while (chars2.length < len) chars2.push(pick(pool));
        shuffle(chars2);
        value = chars2.join('');
        bits = len * Math.log2(pool.length);
      } else {
        var n = parseInt(wordCount.value, 10);
        var sep = sepSel.value === 'space' ? ' ' : sepSel.value;
        var picks = [];
        var used = new Set();
        while (picks.length < n) {
          var w = PW_WORDS[cryptoRandomInt(PW_WORDS.length)];
          if (used.has(w) && used.size < PW_WORDS.length - 1) continue;
          used.add(w);
          picks.push(capChk && capChk.checked ? w.charAt(0).toUpperCase() + w.slice(1) : w);
        }
        if (numChk && numChk.checked) {
          picks.push(String(cryptoRandomInt(100)));
        }
        value = picks.join(sep);
        bits = n * Math.log2(PW_WORDS.length) + (numChk && numChk.checked ? Math.log2(100) : 0);
      }
      out.value = value;
      if (bits < 28) { label = 'Very weak'; level = 1; }
      else if (bits < 40) { label = 'Weak'; level = 2; }
      else if (bits < 60) { label = 'Fair'; level = 3; }
      else if (bits < 80) { label = 'Strong'; level = 4; }
      else { label = 'Very strong'; level = 5; }
      if (meter) {
        meter.dataset.level = String(level);
        var pct = Math.min(100, Math.round(bits / 128 * 100));
        meter.querySelector('i').style.width = Math.max(6, pct) + '%';
      }
      if (meterLabel) meterLabel.textContent = label;
      if (bitsLabel) bitsLabel.textContent = Math.round(bits) + ' bits of entropy';
      if (crackLabel) crackLabel.textContent = 'Est. offline crack time: ' + crackTime(bits);
      setStatus($('#pgStatus'), '', '');
      addHistory(value);
    }
    function addHistory(v) {
      hist.unshift(v);
      hist = hist.slice(0, 5);
      if (!history) return;
      history.innerHTML = '';
      hist.forEach(function (item) {
        var li = document.createElement('li');
        var code = document.createElement('span');
        code.textContent = item;
        li.appendChild(code);
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn small ghost';
        b.textContent = 'Copy';
        b.addEventListener('click', function () {
          copyText(item).then(function () { flashCopied(b); toast('Copied to clipboard'); });
        });
        li.appendChild(b);
        history.appendChild(li);
      });
    }
    modeRadios.forEach(function (r) { r.addEventListener('change', function () { syncPanes(); generate(); }); });
    if (lengthInput) lengthInput.addEventListener('input', function () { if (lengthVal) lengthVal.textContent = lengthInput.value; generate(); });
    [upper, lower, digits, symbols, noAmb].forEach(function (c) { if (c) c.addEventListener('change', generate); });
    if (wordCount) wordCount.addEventListener('input', function () { if (wordCountVal) wordCountVal.textContent = wordCount.value; generate(); });
    if (sepSel) sepSel.addEventListener('change', generate);
    if (capChk) capChk.addEventListener('change', generate);
    if (numChk) numChk.addEventListener('change', generate);
    var regen = $('#pgGenerate');
    if (regen) regen.addEventListener('click', generate);
    syncPanes();
    generate();
  }

  /* =====================================================================
   * 4. URL / Base64 Encoder & Decoder
   * ===================================================================== */
  function b64Encode(str, urlSafe) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var out = btoa(bin);
    if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    return out;
  }
  function b64Decode(str) {
    var s = str.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!s) return '';
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('Contains characters that are not valid Base64.');
    s += '='.repeat((4 - (s.length % 4)) % 4);
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  function initUrlBase64() {
    var urlIn = $('#ueUrlInput');
    if (!urlIn) return;
    var urlOut = $('#ueUrlOutput'), urlStatus = $('#ueUrlStatus');
    var bIn = $('#b64Input'), bOut = $('#b64Output'), bStatus = $('#b64Status'), bUrlSafe = $('#b64UrlSafe');
    function urlRun(mode) {
      var s = urlIn.value;
      if (!s) { urlOut.value = ''; setStatus(urlStatus, '', ''); return; }
      try {
        if (mode === 'encode') {
          urlOut.value = encodeURIComponent(s);
          setStatus(urlStatus, '✓ Encoded ' + s.length + ' → ' + urlOut.value.length + ' characters (UTF-8 percent-encoding).', 'ok');
        } else {
          var dec = decodeURIComponent(s.replace(/\+/g, ' '));
          urlOut.value = dec;
          setStatus(urlStatus, '✓ Decoded ' + dec.length + ' characters.', 'ok');
        }
      } catch (e) {
        urlOut.value = '';
        setStatus(urlStatus, '✗ Invalid percent-encoding — check for a stray “%” sequence.', 'error');
      }
    }
    function b64Run(mode) {
      var s = bIn.value;
      if (!s) { bOut.value = ''; setStatus(bStatus, '', ''); return; }
      try {
        if (mode === 'encode') {
          bOut.value = b64Encode(s, bUrlSafe && bUrlSafe.checked);
          var bytes = new TextEncoder().encode(s).length;
          setStatus(bStatus, '✓ Base64-encoded ' + bytes + ' bytes → ' + bOut.value.length + ' characters' + (bUrlSafe && bUrlSafe.checked ? ' (URL-safe, unpadded).' : '.'), 'ok');
        } else {
          bOut.value = b64Decode(s);
          setStatus(bStatus, '✓ Decoded to ' + Array.from(bOut.value).length + ' characters (UTF-8).', 'ok');
        }
      } catch (e) {
        bOut.value = '';
        setStatus(bStatus, '✗ ' + (e && e.message ? e.message : 'Invalid Base64 input.'), 'error');
      }
    }
    $$('#ueUrlButtons [data-mode]').forEach(function (b) { b.addEventListener('click', function () { urlRun(b.getAttribute('data-mode')); }); });
    $$('#b64Buttons [data-mode]').forEach(function (b) { b.addEventListener('click', function () { b64Run(b.getAttribute('data-mode')); }); });
    var swapUrl = $('#ueUrlSwap'), swapB64 = $('#b64Swap');
    if (swapUrl) swapUrl.addEventListener('click', function () { var t = urlIn.value; urlIn.value = urlOut.value; urlOut.value = t; });
    if (swapB64) swapB64.addEventListener('click', function () { var t = bIn.value; bIn.value = bOut.value; bOut.value = t; });
    var s1 = $('#ueSample'), s2 = $('#b64Sample');
    if (s1) s1.addEventListener('click', function () { urlIn.value = 'https://example.com/search?q=free tools & p=2'; urlRun('encode'); });
    if (s2) s2.addEventListener('click', function () { bIn.value = 'Hello, world! 🚀 — KitSpark runs 100% locally.'; b64Run('encode'); });
    if (bUrlSafe) bUrlSafe.addEventListener('change', function () { if (bOut.value) b64Run('encode'); });
  }

  /* =====================================================================
   * 5. Regex Tester (live highlight)
   * ===================================================================== */
  function initRegex() {
    var pat = $('#rgPattern');
    if (!pat) return;
    var flagsEls = { g: $('#rgG'), i: $('#rgI'), m: $('#rgM'), s: $('#rgS'), u: $('#rgU') };
    var textEl = $('#rgText'), status = $('#rgStatus'), preview = $('#rgPreview'), table = $('#rgMatches'), countEl = $('#rgCount');
    var replEl = $('#rgReplace'), replOut = $('#rgReplaceOut');

    function run() {
      var pattern = pat.value;
      var flags = Object.keys(flagsEls).filter(function (f) { return flagsEls[f] && flagsEls[f].checked; }).join('');
      var text = textEl.value;
      if (!pattern) {
        setStatus(status, 'Type a regular expression pattern to start testing.', 'warn');
        preview.textContent = text || 'Matches will be highlighted here as you type.';
        if (table) table.innerHTML = '';
        if (countEl) countEl.textContent = '0 matches';
        if (replOut) replOut.value = '';
        return;
      }
      var re, gre;
      try {
        re = new RegExp(pattern, flags);
      } catch (err) {
        setStatus(status, '✗ Invalid regex: ' + err.message, 'error');
        preview.textContent = text;
        if (table) table.innerHTML = '';
        if (countEl) countEl.textContent = '0 matches';
        if (replOut) replOut.value = '';
        return;
      }
      var globalFlags = flags.indexOf('g') === -1 ? flags + 'g' : flags;
      try { gre = new RegExp(pattern, globalFlags); } catch (e) { gre = null; }
      var all = [];
      if (gre) {
        var m, guard = 0;
        while ((m = gre.exec(text)) !== null && guard++ < 20000) {
          all.push({ index: m.index, text: m[0], groups: m.slice(1) });
          if (m[0] === '') gre.lastIndex++;
          if (flags.indexOf('g') === -1) break; // non-global: only the first match counts
        }
      }
      // highlight
      var html = '', pos = 0;
      all.forEach(function (mm) {
        html += escHtml(text.slice(pos, mm.index));
        if (mm.text === '') html += '<mark class="zero" title="Zero-length match"></mark>';
        else html += '<mark>' + escHtml(mm.text) + '</mark>';
        pos = mm.index + mm.text.length;
      });
      html += escHtml(text.slice(pos));
      preview.innerHTML = html || '<span class="muted">(empty test string)</span>';

      // table
      if (table) {
        var rows = all.slice(0, 200).map(function (mm, idx) {
          var groups = mm.groups.map(function (g, gi) { return '$' + (gi + 1) + ': ' + (g === undefined ? '—' : g); }).join(', ');
          return '<tr><td>' + (idx + 1) + '</td><td class="mono">' + mm.index + '</td><td class="mono">' + (mm.text === '' ? '∅ (zero-length)' : escHtml(mm.text)) + '</td><td class="mono">' + (groups ? escHtml(groups) : '—') + '</td></tr>';
        }).join('');
        table.innerHTML = rows || '<tr><td colspan="4" class="muted">No matches — try a different pattern or flags.</td></tr>';
      }
      if (countEl) countEl.textContent = all.length + (all.length === 1 ? ' match' : ' matches') + (all.length > 200 ? ' (showing first 200)' : '');
      if (all.length) setStatus(status, '✓ ' + all.length + (all.length === 1 ? ' match' : ' matches') + ' found · flags: ' + (flags || 'none') + ' · pattern length: ' + pattern.length, 'ok');
      else setStatus(status, 'No matches found · flags: ' + (flags || 'none'), 'warn');

      if (replOut) {
        if (replEl && replEl.value !== '') {
          try { replOut.value = text.replace(re, replEl.value); } catch (e2) { replOut.value = ''; }
        } else {
          replOut.value = '';
        }
      }
    }
    pat.addEventListener('input', run);
    textEl.addEventListener('input', run);
    Object.keys(flagsEls).forEach(function (f) { if (flagsEls[f]) flagsEls[f].addEventListener('change', run); });
    if (replEl) replEl.addEventListener('input', run);
    var sample = $('#rgSample');
    if (sample) sample.addEventListener('click', function () {
      pat.value = '\\b[\\w.+-]+@[\\w-]+\\.[\\w.-]+\\b';
      if (flagsEls.g) flagsEls.g.checked = true;
      if (flagsEls.i) flagsEls.i.checked = true;
      textEl.value = 'Questions? Email support@kitspark.dev or press hello@example.org.\nInvalid: not-an-email@ or @nope.com';
      run();
    });
    var clear = $('#rgClear');
    if (clear) clear.addEventListener('click', function () { pat.value = ''; textEl.value = ''; if (replEl) replEl.value = ''; run(); pat.focus(); });
    run();
  }

  /* =====================================================================
   * 6. Resume ATS Keyword Matcher
   * ===================================================================== */
  var ATS_STOP = new Set(('a,an,the,and,or,but,if,then,than,so,as,at,by,for,from,in,into,of,on,onto,to,with,within,without,over,under,about,above,across,after,against,along,among,around,before,behind,below,beneath,beside,between,beyond,down,during,except,inside,near,off,out,outside,past,per,since,through,throughout,till,toward,towards,until,up,upon,via,is,are,was,were,be,been,being,am,do,does,did,doing,have,has,had,having,will,would,shall,should,can,could,may,might,must,not,no,nor,never,very,too,also,just,only,own,same,such,that,this,these,those,there,here,who,whom,whose,which,what,when,where,why,how,all,any,both,each,few,more,most,other,some,you,your,yours,yourself,we,our,ours,they,them,their,theirs,he,him,his,she,her,hers,it,its,i,me,my,mine,us,ll,re,ve,don,doesn,didn,won,wouldn,can,cannot,know,looking,seeking,seek,want,wants,wanted,need,needs,needed,require,requires,required,requirement,requirements,plus,etc,eg,ie,including,include,includes,included,ability,able,strong,excellent,good,great,work,working,works,worked,experience,experienced,years,year,team,teams,role,position,job,candidate,candidates,ideal,preferred,minimum,daily,help,helps,ensuring,ensure,new,well,using,use,used,uses,knowledge,skills,skill,understanding,proven,track,record,demonstrated,highly,related,relevant,similar,responsibilities,responsibility,duties,summary,description,company,opportunity,benefits,salary,apply,application,join,etc,like,including,across,within,etc').split(','));
  function atsTokens(text) {
    var m = text.toLowerCase().match(/[a-z0-9][a-z0-9+#.\/-]*/g) || [];
    return m.map(function (t) { return t.replace(/[.\/-]+$/g, ''); }).filter(function (t) { return t.length > 0; });
  }
  function atsKey(t) { return t.length > 1 && !ATS_STOP.has(t) && !/^\d+$/.test(t); }
  function initAts() {
    var resumeEl = $('#atsResume');
    if (!resumeEl) return;
    var jdEl = $('#atsJd'), status = $('#atsStatus'), result = $('#atsResults');
    var scoreEl = $('#atsScore'), ring = $('#atsRing'), verdictEl = $('#atsVerdict');
    var matchedEl = $('#atsMatched'), missingEl = $('#atsMissing'), statsEl = $('#atsStats');
    var SAMPLE_RESUME = 'Alex Morgan — Full-Stack Developer\n\nExperience\n- Built REST APIs with Python (FastAPI, Flask) and PostgreSQL for a fintech startup.\n- Deployed containerized services with Docker on AWS (EC2, S3, Lambda).\n- Wrote automated tests with pytest and set up CI/CD pipelines in GitHub Actions.\n- Collaborated with designers in an Agile team using Jira and Git.\n\nSkills: Python, SQL, JavaScript, React, Docker, AWS, Git, Linux, REST API, problem solving, communication';
    var SAMPLE_JD = 'We are looking for a Python developer with strong SQL and AWS experience. You will design REST APIs, build data pipelines, and deploy services with Docker and Kubernetes. Experience with Terraform, PostgreSQL, CI/CD, and unit testing is required. Familiarity with machine learning and Spark is a plus. Strong communication skills and Agile teamwork required.';
    function analyze() {
      var resume = resumeEl.value, jd = jdEl.value;
      if (!resume.trim() || !jd.trim()) {
        setStatus(status, 'Paste both your resume and the job description to see your match score.', 'warn');
        if (result) result.hidden = true;
        return;
      }
      var jt = atsTokens(jd), rt = atsTokens(resume);
      var uni = new Map(), bi = new Map();
      jt.forEach(function (t, i) {
        if (atsKey(t)) uni.set(t, (uni.get(t) || 0) + 1);
        if (i < jt.length - 1 && atsKey(t) && atsKey(jt[i + 1])) {
          var b = t + ' ' + jt[i + 1];
          bi.set(b, (bi.get(b) || 0) + 1);
        }
      });
      var terms = [];
      uni.forEach(function (c, t) { terms.push({ term: t, count: c, weight: c }); });
      bi.forEach(function (c, t) {
        var parts = t.split(' ');
        var cu = uni.get(parts[0]) || 0, cv = uni.get(parts[1]) || 0;
        if (c === 1 && cu <= 1 && cv <= 1) return; // one-off bigram noise
        terms.push({ term: t, count: c, weight: c * 1.8 });
      });
      terms.sort(function (a, b) { return b.weight - a.weight || (a.term < b.term ? -1 : 1); });
      terms = terms.slice(0, 24);

      var rSet = new Set(rt);
      var rBi = new Set();
      for (var i = 0; i < rt.length - 1; i++) rBi.add(rt[i] + ' ' + rt[i + 1]);
      var rFlat = ' ' + rt.join(' ').replace(/[-\/]/g, ' ') + ' ';
      function has(term) {
        if (term.indexOf(' ') !== -1) {
          if (rBi.has(term)) return true;
          return rFlat.indexOf(' ' + term + ' ') !== -1;
        }
        if (rSet.has(term)) return true;
        return rFlat.indexOf(' ' + term + ' ') !== -1;
      }
      var matched = [], missing = [];
      var totalW = 0, matchW = 0;
      terms.forEach(function (t) {
        totalW += t.weight;
        if (has(t.term)) { matched.push(t); matchW += t.weight; }
        else missing.push(t);
      });
      var score = totalW > 0 ? Math.round(matchW / totalW * 100) : 0;
      if (result) result.hidden = false;
      if (scoreEl) scoreEl.textContent = score + '%';
      if (ring) {
        ring.style.setProperty('--p', String(score));
        ring.style.setProperty('--ring', score >= 80 ? 'var(--ok)' : score >= 60 ? '#eab308' : 'var(--err)');
      }
      var verdict;
      if (score >= 85) verdict = 'Excellent match — your resume lines up closely with this job description.';
      else if (score >= 70) verdict = 'Good match — add a few of the missing keywords to get past ATS filters.';
      else if (score >= 50) verdict = 'Fair match — several important keywords from the job description are missing.';
      else verdict = 'Low match — tailor your resume to this job description and re-check.';
      if (verdictEl) verdictEl.textContent = verdict;
      function chip(t, cls) {
        var c = document.createElement('span');
        c.className = 'chip ' + cls;
        c.textContent = t.term + ' ';
        var sm = document.createElement('small');
        sm.textContent = '×' + t.count;
        c.appendChild(sm);
        return c;
      }
      if (matchedEl) {
        matchedEl.innerHTML = '';
        if (!matched.length) { var e1 = document.createElement('span'); e1.className = 'chip neutral'; e1.textContent = 'No keywords matched yet'; matchedEl.appendChild(e1); }
        else matched.forEach(function (t) { matchedEl.appendChild(chip(t, 'ok')); });
      }
      if (missingEl) {
        missingEl.innerHTML = '';
        if (!missing.length) { var e2 = document.createElement('span'); e2.className = 'chip ok'; e2.textContent = 'Nothing missing — great coverage!'; missingEl.appendChild(e2); }
        else missing.forEach(function (t) { missingEl.appendChild(chip(t, 'miss')); });
      }
      if (statsEl) {
        var rw = rt.filter(function (t) { return atsKey(t); }).length;
        var jw = jt.filter(function (t) { return atsKey(t); }).length;
        statsEl.textContent = 'Keywords matched: ' + matched.length + ' / ' + terms.length + ' · Resume words: ' + rw + ' · Job description words: ' + jw;
      }
      setStatus(status, '✓ Analysis complete — ' + matched.length + ' of ' + terms.length + ' key terms from the job description appear in your resume (' + score + '%).', score >= 70 ? 'ok' : 'warn');
    }
    var btn = $('#atsAnalyze'), sample = $('#atsSample'), clear = $('#atsClear');
    if (btn) btn.addEventListener('click', analyze);
    if (sample) sample.addEventListener('click', function () { resumeEl.value = SAMPLE_RESUME; jdEl.value = SAMPLE_JD; analyze(); });
    if (clear) clear.addEventListener('click', function () { resumeEl.value = ''; jdEl.value = ''; if (result) result.hidden = true; setStatus(status, '', ''); });
    resumeEl.addEventListener('input', debounce(analyze, 300));
    jdEl.addEventListener('input', debounce(analyze, 300));
  }

  /* =====================================================================
   * 7. Timestamp / Epoch ↔ Date Converter
   * ===================================================================== */
  function initTimestamp() {
    var epoch = $('#tsEpoch');
    if (!epoch) return;
    var unit = $('#tsUnit'), nowBtn = $('#tsNow');
    var fields = { utc: $('#tsUtc'), kst: $('#tsKst'), local: $('#tsLocal'), iso: $('#tsIso'), rel: $('#tsRel'), weekday: $('#tsWeekday') };
    var dateInput = $('#tsDate'), outS = $('#tsEpochS'), outMs = $('#tsEpochMs'), revStatus = $('#tsRevStatus'), revNow = $('#tsRevNow');
    var status = $('#tsStatus');
    var rtf = (typeof Intl !== 'undefined' && Intl.RelativeTimeFormat) ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }) : null;
    function fmtTZ(ms, tz) {
      try {
        return new Intl.DateTimeFormat('sv-SE', {
          timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }).format(new Date(ms));
      } catch (e) { return '—'; }
    }
    function rel(ms) {
      if (!rtf) return '—';
      var d = ms - Date.now(), abs = Math.abs(d);
      if (abs < 60000) return rtf.format(Math.round(d / 1000), 'second');
      if (abs < 3600000) return rtf.format(Math.round(d / 60000), 'minute');
      if (abs < 86400000) return rtf.format(Math.round(d / 3600000), 'hour');
      if (abs < 2592000000) return rtf.format(Math.round(d / 86400000), 'day');
      if (abs < 31536000000) return rtf.format(Math.round(d / 2592000000), 'month');
      return rtf.format(Math.round(d / 31536000000), 'year');
    }
    function setAll(id, v) { var el = fields[id]; if (el) el.textContent = v; }
    function convertEpoch() {
      var raw = epoch.value.trim();
      if (!raw) { Object.keys(fields).forEach(function (k) { setAll(k, '—'); }); setStatus(status, '', ''); return; }
      if (!/^-?\d+(\.\d+)?$/.test(raw)) { Object.keys(fields).forEach(function (k) { setAll(k, '—'); }); setStatus(status, '✗ Enter a numeric Unix timestamp (e.g. 1800000000).', 'error'); return; }
      var n = parseFloat(raw);
      var u = unit ? unit.value : 'auto';
      var ms;
      if (u === 'ms') ms = n;
      else if (u === 's') ms = n * 1000;
      else ms = Math.abs(n) >= 1e11 ? n : n * 1000;
      if (!isFinite(ms) || Math.abs(ms) > 8.64e15) { Object.keys(fields).forEach(function (k) { setAll(k, '—'); }); setStatus(status, '✗ Timestamp is out of the valid range (year 1 – 9999).', 'error'); return; }
      var d = new Date(ms);
      if (isNaN(d.getTime())) { Object.keys(fields).forEach(function (k) { setAll(k, '—'); }); setStatus(status, '✗ Invalid date.', 'error'); return; }
      setAll('utc', fmtTZ(ms, 'UTC') + ' UTC');
      setAll('kst', fmtTZ(ms, 'Asia/Seoul') + ' KST (UTC+9)');
      var localTZ = '';
      try { localTZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local'; } catch (e) { localTZ = 'local'; }
      setAll('local', fmtTZ(ms, localTZ) + ' (' + localTZ + ')');
      setAll('iso', d.toISOString());
      setAll('rel', rel(ms));
      try {
        setAll('weekday', new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(d) + ' (UTC)');
      } catch (e2) { setAll('weekday', '—'); }
      var mode = u === 'auto' ? (Math.abs(n) >= 1e11 ? 'milliseconds' : 'seconds') + ' (auto-detected)' : (u === 'ms' ? 'milliseconds' : 'seconds');
      setStatus(status, '✓ ' + formatNumber(n) + ' ' + mode + ' → ' + d.toISOString(), 'ok');
    }
    function convertDate() {
      if (!dateInput) return;
      var v = dateInput.value;
      if (!v) { if (outS) outS.value = ''; if (outMs) outMs.value = ''; setStatus(revStatus, '', ''); return; }
      var d = new Date(v);
      if (isNaN(d.getTime())) { if (outS) outS.value = ''; if (outMs) outMs.value = ''; setStatus(revStatus, '✗ Could not parse that date.', 'error'); return; }
      var ms = d.getTime();
      if (outS) outS.value = String(Math.floor(ms / 1000));
      if (outMs) outMs.value = String(ms);
      setStatus(revStatus, '✓ ' + v.replace('T', ' ') + ' (your local time) → ' + Math.floor(ms / 1000) + ' seconds', 'ok');
    }
    epoch.addEventListener('input', convertEpoch);
    if (unit) unit.addEventListener('change', convertEpoch);
    if (nowBtn) nowBtn.addEventListener('click', function () {
      epoch.value = String(Math.floor(Date.now() / 1000));
      if (unit) unit.value = 's';
      convertEpoch();
    });
    if (dateInput) dateInput.addEventListener('input', convertDate);
    if (revNow) revNow.addEventListener('click', function () {
      var d = new Date();
      var pad = function (x) { return String(x).padStart(2, '0'); };
      dateInput.value = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
      convertDate();
    });
    // initial state: current time
    if (!epoch.value) epoch.value = String(Math.floor(Date.now() / 1000));
    convertEpoch();
    if (revNow) revNow.click();
  }

  /* =====================================================================
   * 8. Case Converter
   * ===================================================================== */
  function initCase() {
    var input = $('#ccInput');
    if (!input) return;
    var CONVERTERS = {
      camel: { fn: function (w) { return w.map(function (x, i) { return i === 0 ? x.toLowerCase() : cap(x.toLowerCase()); }).join(''); }, sep: '' },
      pascal: { fn: function (w) { return w.map(function (x) { return cap(x.toLowerCase()); }).join(''); }, sep: '' },
      snake: { fn: function (w) { return w.map(function (x) { return x.toLowerCase(); }).join('_'); }, sep: '_' },
      kebab: { fn: function (w) { return w.map(function (x) { return x.toLowerCase(); }).join('-'); }, sep: '-' },
      constant: { fn: function (w) { return w.map(function (x) { return x.toUpperCase(); }).join('_'); }, sep: '_' },
      dot: { fn: function (w) { return w.map(function (x) { return x.toLowerCase(); }).join('.'); }, sep: '.' },
      title: { fn: function (w) { return w.map(function (x) { return cap(x.toLowerCase()); }).join(' '); }, sep: ' ' },
      sentence: { fn: function (w) { return w.map(function (x, i) { return i === 0 ? cap(x.toLowerCase()) : x.toLowerCase(); }).join(' '); }, sep: ' ' },
      lower: { fn: function (w) { return w.map(function (x) { return x.toLowerCase(); }).join(' '); }, sep: ' ' },
      upper: { fn: function (w) { return w.map(function (x) { return x.toUpperCase(); }).join(' '); }, sep: ' ' },
      alternating: { fn: function (w) { return w.map(function (x) { return x.split('').map(function (c, i) { return i % 2 ? c.toUpperCase() : c.toLowerCase(); }).join(''); }).join(' '); }, sep: ' ' },
      inverse: { fn: function (w) { return w.map(function (x) { return x.split('').map(function (c) { return c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase(); }).join(''); }).join(' '); }, sep: ' ' }
    };
    function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
    function splitWords(line) {
      return line
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/[_\-.]+/g, ' ')
        .replace(/[^A-Za-z0-9\u00C0-\u024F\uAC00-\uD7A3]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    }
    function convertAll() {
      var lines = input.value.split('\n');
      Object.keys(CONVERTERS).forEach(function (name) {
        var el = document.getElementById('case-' + name);
        if (!el) return;
        el.value = lines.map(function (line) {
          var w = splitWords(line);
          if (!w.length) return '';
          return CONVERTERS[name].fn(w);
        }).join('\n');
      });
    }
    input.addEventListener('input', convertAll);
    var sample = $('#ccSample'), clear = $('#ccClear');
    if (sample) sample.addEventListener('click', function () { input.value = 'hello world example\nuserProfileSettings\nparse-HTML_response 2'; convertAll(); });
    if (clear) clear.addEventListener('click', function () { input.value = ''; convertAll(); input.focus(); });
    convertAll();
  }

  /* =====================================================================
   * 9. Color Contrast Checker (WCAG AA / AAA)
   * ===================================================================== */
  function parseHex(v) {
    v = String(v || '').trim();
    if (!/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(v)) return null;
    if (v.charAt(0) !== '#') v = '#' + v;
    if (v.length === 4) v = '#' + v.charAt(1) + v.charAt(1) + v.charAt(2) + v.charAt(2) + v.charAt(3) + v.charAt(3);
    return { r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16), hex: v.toLowerCase() };
  }
  function relLum(c) {
    function f(x) { x = x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrastRatio(a, b) {
    var l1 = relLum(a), l2 = relLum(b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }
  function toHex(c) {
    function h(x) { var s = Math.max(0, Math.min(255, Math.round(x))).toString(16); return s.length < 2 ? '0' + s : s; }
    return '#' + h(c.r) + h(c.g) + h(c.b);
  }
  function initContrast() {
    var fg = $('#ccFg');
    if (!fg) return;
    var bg = $('#ccBg'), fgPicker = $('#ccFgPicker'), bgPicker = $('#ccBgPicker');
    var ratioEl = $('#ccRatio'), status = $('#ccStatus');
    var preview = $('#ccPreview'), previewLarge = $('#ccPreviewLarge'), previewNormal = $('#ccPreviewNormal');
    var checks = [
      { id: 'ccAAN', need: 4.5, key: 'aan' }, { id: 'ccAAL', need: 3, key: 'aal' },
      { id: 'ccAAAN', need: 7, key: 'aaan' }, { id: 'ccAAAL', need: 4.5, key: 'aaal' }
    ];
    function paint(c) {
      if (preview) { preview.style.color = c.fg.hex; preview.style.background = c.bg.hex; }
      if (previewLarge) { previewLarge.style.color = c.fg.hex; previewLarge.style.background = c.bg.hex; }
      if (previewNormal) { previewNormal.style.color = c.fg.hex; previewNormal.style.background = c.bg.hex; }
    }
    function update() {
      var f = parseHex(fg.value), b = parseHex(bg.value);
      if (!f || !b) {
        setStatus(status, '✗ Enter valid hex colors like #1f2937 or #fff.', 'error');
        if (ratioEl) ratioEl.innerHTML = '— <small>: 1</small>';
        return;
      }
      setStatus(status, '', '');
      fg.value = f.hex; bg.value = b.hex;
      if (fgPicker) fgPicker.value = f.hex;
      if (bgPicker) bgPicker.value = b.hex;
      var r = contrastRatio(f, b);
      if (ratioEl) ratioEl.innerHTML = r.toFixed(2) + ' <small>: 1</small>';
      checks.forEach(function (c) {
        var el = document.getElementById(c.id);
        if (!el) return;
        var pass = r >= c.need;
        el.classList.toggle('pass', pass);
        el.classList.toggle('fail', !pass);
        var v = el.querySelector('.verdict');
        if (v) v.textContent = pass ? 'PASS' : 'FAIL';
      });
      paint({ fg: f, bg: b });
    }
    fg.addEventListener('input', update);
    bg.addEventListener('input', update);
    if (fgPicker) fgPicker.addEventListener('input', function () { fg.value = fgPicker.value; update(); });
    if (bgPicker) bgPicker.addEventListener('input', function () { bg.value = bgPicker.value; update(); });
    var swap = $('#ccSwap'), sample = $('#ccSample');
    if (swap) swap.addEventListener('click', function () { var t = fg.value; fg.value = bg.value; bg.value = t; update(); });
    if (sample) sample.addEventListener('click', function () { fg.value = '#6b7280'; bg.value = '#ffffff'; update(); });
    var fix = $('#ccFix');
    if (fix) fix.addEventListener('click', function () {
      var f = parseHex(fg.value), b = parseHex(bg.value);
      if (!f || !b) return;
      if (contrastRatio(f, b) >= 4.5) { setStatus(status, '✓ This text color already passes WCAG AA (4.5:1) on that background.', 'ok'); return; }
      var best = null, bestDist = Infinity;
      var targets = [{ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }];
      for (var t = 0; t <= 1.0001; t += 0.01) {
        for (var k = 0; k < targets.length; k++) {
          var tg = targets[k];
          var cand = { r: f.r + (tg.r - f.r) * t, g: f.g + (tg.g - f.g) * t, b: f.b + (tg.b - f.b) * t };
          if (contrastRatio(cand, b) >= 4.5) {
            var dist = Math.abs(cand.r - f.r) + Math.abs(cand.g - f.g) + Math.abs(cand.b - f.b);
            if (dist < bestDist) { bestDist = dist; best = cand; }
            break;
          }
        }
        if (best) break;
      }
      if (!best) { setStatus(status, 'No text color can reach 4.5:1 against this background — try a darker or lighter background.', 'warn'); return; }
      fg.value = toHex(best);
      update();
      setStatus(status, '✓ Adjusted text color to ' + fg.value + ' — now ' + contrastRatio(parseHex(fg.value), b).toFixed(2) + ':1 (WCAG AA pass).', 'ok');
    });
    update();
  }

  /* =====================================================================
   * 10. Markdown → Clean HTML / Preview
   * ===================================================================== */
  function mdToHtml(rawSrc) {
    var src = String(rawSrc).replace(/\r\n?/g, '\n')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    return mdBlocks(src);
  }
  function mdBlocks(src) {
    var lines = src.split('\n');
    var i = 0, out = '';
    function slugify(s) {
      return String(s).toLowerCase()
        .replace(/&lt;[^&]*&gt;/g, '')
        .replace(/<[^>]+>/g, '')
        .replace(/[*_`~\[\]()#]/g, '')
        .replace(/[^a-z0-9\uAC00-\uD7A3\s-]/g, '')
        .trim().replace(/\s+/g, '-') || 'section';
    }
    function inline(s) {
      var codes = [];
      s = s.replace(/`([^`\n]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
      s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (m, alt, url) {
        if (!/^(https?:|data:image\/)/i.test(url)) return m;
        return '<img src="' + escAttr(url) + '" alt="' + alt + '" loading="lazy">';
      });
      s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, text, url) {
        if (!/^(https?:|mailto:|#|\/)/i.test(url)) return m;
        var ext = /^https?:/i.test(url);
        return '<a href="' + escAttr(url) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + text + '</a>';
      });
      s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      s = s.replace(/(^|[^_])_([^_\n]+)_(?=[^_]|$)/g, '$1<em>$2</em>');
      s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
      s = s.replace(/\u0000(\d+)\u0000/g, function (m, n) { return '<code>' + codes[+n] + '</code>'; });
      return s;
    }
    function splitRow(l) {
      return l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
    }
    var fenceRe = /^\s*```/;
    while (i < lines.length) {
      var line = lines[i];
      // fenced code block
      if (fenceRe.test(line)) {
        var lang = line.trim().slice(3).trim().replace(/[^a-z0-9+#\-_.]/gi, '');
        i++;
        var buf = [];
        while (i < lines.length && !fenceRe.test(lines[i])) { buf.push(lines[i]); i++; }
        i++; // closing fence
        out += '<pre><code' + (lang ? ' class="language-' + escAttr(lang) + '"' : '') + '>' + buf.join('\n') + '</code></pre>\n';
        continue;
      }
      if (!line.trim()) { i++; continue; }
      var m;
      // heading
      if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        var lvl = m[1].length;
        out += '<h' + lvl + ' id="' + escAttr(slugify(m[2])) + '">' + inline(m[2].trim()) + '</h' + lvl + '>\n';
        i++; continue;
      }
      // horizontal rule
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out += '<hr>\n'; i++; continue; }
      // blockquote (recursive; content is already HTML-escaped)
      if (/^\s*>/.test(line)) {
        var q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        out += '<blockquote>' + mdBlocks(q.join('\n')) + '</blockquote>\n';
        continue;
      }
      // table
      if (line.indexOf('|') !== -1 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        var head = splitRow(line);
        var aligns = splitRow(lines[i + 1]).map(function (c) {
          if (/^:?-{2,}:$/.test(c)) return 'center';
          if (/^-{2,}:$/.test(c)) return 'right';
          if (/^:-{2,}$/.test(c)) return 'left';
          return '';
        });
        i += 2;
        var t = '<table><thead><tr>' + head.map(function (h, k) { return '<th' + (aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '') + '>' + inline(h) + '</th>'; }).join('') + '</tr></thead><tbody>\n';
        while (i < lines.length && lines[i].trim() && lines[i].indexOf('|') !== -1) {
          var row = splitRow(lines[i]);
          t += '<tr>' + head.map(function (_, k) { return '<td' + (aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '') + '>' + inline(row[k] || '') + '</td>'; }).join('') + '</tr>\n';
          i++;
        }
        out += t + '</tbody></table>\n';
        continue;
      }
      // list
      if ((m = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/))) {
        var ordered = /\d/.test(m[2]);
        var tag = ordered ? 'ol' : 'ul';
        var listHtml = '<' + tag + '>\n';
        while (i < lines.length) {
          var mm = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
          if (!mm || /\d/.test(mm[2]) !== ordered) break;
          var content = mm[3];
          i++;
          while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
            content += ' ' + lines[i].trim();
            i++;
          }
          var task = '';
          var tm = content.match(/^\[([ xX])\]\s+(.*)$/);
          if (tm) {
            task = '<input type="checkbox" disabled' + (tm[1].toLowerCase() === 'x' ? ' checked' : '') + '> ';
            content = tm[2];
          }
          listHtml += '<li>' + task + inline(content.trim()) + '</li>\n';
        }
        out += listHtml + '</' + tag + '>\n';
        continue;
      }
      // paragraph
      var pbuf = [line];
      i++;
      while (i < lines.length && lines[i].trim() &&
        !/^(#{1,6})\s|^\s*```|^\s*>|^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) &&
        !/^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[i]) &&
        !(lines[i].indexOf('|') !== -1 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1]))) {
        pbuf.push(lines[i]);
        i++;
      }
      out += '<p>' + inline(pbuf.join('\n')) + '</p>\n';
    }
    return out;
  }
  function initMarkdown() {
    var input = $('#mdInput');
    if (!input) return;
    var preview = $('#mdPreview'), htmlOut = $('#mdOutput'), status = $('#mdStatus');
    var tabBtns = $$('.tabs .tab');
    var SAMPLE = '# KitSpark Markdown Demo\n\nWrite **Markdown** on the left and get clean, *safe* HTML on the right.\n\n## Features\n\n- Live preview as you type\n- **Bold**, *italic*, ~~strikethrough~~ and `inline code`\n- [Safe links](https://example.com) open in a new tab\n\n1. Paste or type Markdown\n2. Copy the generated HTML\n3. Use it in your blog or email\n\n> Tip: raw HTML tags like `<script>` are shown as text, never executed.\n\n```js\nconst greet = (name) => `Hello, ${name}!`;\nconsole.log(greet("KitSpark"));\n```\n\n| Feature | Free | Local |\n| --- | :---: | :---: |\n| Markdown preview | Yes | Yes |\n| Uploads | No | Never |\n\n---\n\nHappy writing!';
    function demandHeadings(html) {
      // Keep exactly one <h1> on the page (the tool title): demote preview headings by one level.
      return html.replace(/<(\/?)h([1-5])(?=[\s>])/g, function (m, slash, n) { return '<' + slash + 'h' + (parseInt(n, 10) + 1); });
    }
    function neutralizeImages(html) {
      // Never fetch remote images while previewing (keeps the "no network requests" promise); the HTML output keeps <img>.
      return html.replace(/<img\s+src="([^"]*)"\s+alt="([^"]*)"[^>]*>/g, function (m, src, alt) {
        return '<span class="img-placeholder">🖼️ Image: ' + (alt || '(no alt text)') + ' <code>' + src + '</code></span>';
      });
    }
    function render() {
      var src = input.value;
      var html = src.trim() ? mdToHtml(src) : '<p class="muted">Your rendered Markdown will appear here.</p>';
      preview.innerHTML = demandHeadings(neutralizeImages(html));
      if (htmlOut) htmlOut.value = src.trim() ? mdToHtml(src).trim() : '';
      if (status) {
        var words = src.trim() ? src.trim().split(/\s+/).length : 0;
        var lines2 = src ? src.split('\n').length : 0;
        status.textContent = '✓ Rendered locally · ' + words + ' words · ' + lines2 + ' lines · ' + html.length + ' characters of HTML';
        status.className = 'status ok';
      }
    }
    var dRender = debounce(render, 120);
    input.addEventListener('input', dRender);
    tabBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        tabBtns.forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        var target = b.getAttribute('data-tab');
        $$('.tab-panel').forEach(function (p) { p.hidden = p.id !== target; });
      });
    });
    var sample = $('#mdSample'), clear = $('#mdClear'), download = $('#mdDownload');
    if (sample) sample.addEventListener('click', function () { input.value = SAMPLE; render(); });
    if (clear) clear.addEventListener('click', function () { input.value = ''; render(); input.focus(); });
    if (download) download.addEventListener('click', function () {
      var body = mdToHtml(input.value).trim();
      var doc = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>KitSpark Markdown Export</title>\n<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;max-width:760px;margin:40px auto;padding:0 20px;color:#111827}pre{background:#f3f4f6;padding:12px 14px;border-radius:8px;overflow:auto}code{font-family:ui-monospace,Menlo,Consolas,monospace}blockquote{border-left:4px solid #6d28d9;margin:0;padding:4px 14px;color:#4b5563}table{border-collapse:collapse}th,td{border:1px solid #d1d5db;padding:6px 10px}</style>\n</head>\n<body>\n' + body + '\n</body>\n</html>\n';
      var blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'kitspark-markdown.html';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
    });
    render();
  }

  /* =====================================================================
   * Home page: tool search filter
   * ===================================================================== */
  function initHomeSearch() {
    var box = $('#toolSearch');
    if (!box) return;
    var cards = $$('.tool-card');
    var empty = $('#noResults');
    function filter() {
      var q = box.value.trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (c) {
        var hay = (c.getAttribute('data-search') || '').toLowerCase();
        var ok = !q || hay.indexOf(q) !== -1;
        c.classList.toggle('hidden', !ok);
        if (ok) shown++;
      });
      if (empty) empty.classList.toggle('show', shown === 0);
    }
    box.addEventListener('input', filter);
  }

  /* =====================================================================
   * Registry + boot
   * ===================================================================== */
  var TOOLS = {
    'json-formatter': initJson,
    'word-counter': initWordCounter,
    'password-generator': initPassword,
    'url-base64-encoder': initUrlBase64,
    'regex-tester': initRegex,
    'resume-ats-matcher': initAts,
    'timestamp-converter': initTimestamp,
    'case-converter': initCase,
    'color-contrast-checker': initContrast,
    'markdown-to-html': initMarkdown
  };

  function boot() {
    initChrome();
    var tool = document.body.getAttribute('data-tool');
    if (tool && TOOLS[tool]) {
      try { TOOLS[tool](); } catch (e) {
        if (window.console && console.error) console.error('KitSpark tool failed to initialise:', e);
      }
    }
    initHomeSearch();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Expose pure helpers for debugging / tests only (no network access involved).
  window.KitSpark = { mdToHtml: mdToHtml, b64Encode: b64Encode, b64Decode: b64Decode, contrastRatio: function (a, b) { var x = parseHex(a), y = parseHex(b); return x && y ? contrastRatio(x, y) : NaN; } };
})();
