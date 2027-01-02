/* 暗香疏影 · SDK 生命周期适配
   - 竖排两行：左列上句、右列下句（两句一组，偶数上句 / 奇数下句）
   - 逐字落定：按 KRC words 起始时间逐字由淡墨模糊落定；无 words 时按句时长均分
   - 字体消费 frame.fontFamily，不写死；场景用 scene.js（水墨 PNG + 程序化点缀）
   - 只消费 SDK frame 数据，不建第二套播放时钟、不自行拆句 */
(function () {
  'use strict';

  var stage, upEl, downEl, clock, scene;
  var disposed = false;
  var lastFont = '';
  var pairKey = '';
  var lastIdx = -999;
  var revealSpans = [];
  var revealFrame = 0;

  function lineIndex(lines, line) {
    if (!line) return -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i] === line) return i;
    }
    return -1;
  }

  function lineSig(ln) {
    if (!ln) return '-';
    return String(ln.start_ms) + ',' + String(ln.end_ms) + ',' +
      String((ln.words && ln.words.length) || 0) + ',' + (ln.text || '');
  }

  function applyFont(fam) {
    fam = String(fam || '').trim();
    if (!fam || fam === lastFont || !stage) return;
    lastFont = fam;
    // 去掉可能破坏 CSS 值的字符，其余原样使用控制台下发的字体名
    var clean = fam.replace(/["\\;{}<>]/g, '');
    stage.style.setProperty('--font', '"' + clean + '", "KaiTi", "楷体", serif');
  }

  /* 每个字的落墨时间：KRC words 优先（词内多字按字数均分），否则整句时长均分 */
  function charStarts(ln) {
    var text = (ln && ln.text) || '';
    var chars = Array.from(text);
    var n = chars.length;
    if (!n) return [];
    var st = Number(ln.start_ms), en = Number(ln.end_ms);
    var ws = (Array.isArray(ln.words) ? ln.words : []).filter(function (w) {
      return w && typeof w.text === 'string';
    });
    if (ws.length && ws.map(function (w) { return w.text; }).join('') === text) {
      var out = [];
      ws.forEach(function (w) {
        var len = Array.from(w.text).length;
        var a = Number(w.start_ms), b = Number(w.end_ms);
        if (!Number.isFinite(a)) a = Number.isFinite(st) ? st : 0;
        if (!Number.isFinite(b) || b < a) b = a;
        for (var k = 0; k < len; k++) {
          out.push(Math.round(a + (b - a) * (k / len)));
        }
      });
      if (out.length === n) return out;
    }
    if (!Number.isFinite(st)) st = 0;
    if (!Number.isFinite(en) || en <= st) en = st;
    var even = [];
    for (var i = 0; i < n; i++) {
      even.push(Math.round(st + (en - st) * (i / n)));
    }
    return even;
  }

  function buildColumn(el, ln, pos) {
    el.textContent = '';
    el.dataset.key = ln ? (ln.text || '') : '';
    if (!el.dataset.key) return;
    var chars = Array.from(el.dataset.key);
    var starts = charStarts(ln);
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var at = starts[i] == null ? 0 : starts[i];
      var settled = pos >= at;
      var sp = document.createElement('span');
      sp.className = 'ch' + (ch === ' ' ? ' space' : '') + (settled ? '' : ' pending');
      sp.dataset.at = at;
      sp._rv = settled ? 1 : 0;
      sp.textContent = ch === ' ' ? '\u00A0' : ch;
      el.appendChild(sp);
    }
  }

  function collectSpans() {
    revealSpans = [];
    if (upEl) revealSpans = revealSpans.concat(Array.prototype.slice.call(upEl.children));
    if (downEl) revealSpans = revealSpans.concat(Array.prototype.slice.call(downEl.children));
  }

  function updateReveal(pos) {
    for (var i = 0; i < revealSpans.length; i++) {
      var sp = revealSpans[i];
      var at = Number(sp.dataset.at);
      var settled = Number.isFinite(at) && pos >= at;
      if (sp._rv === (settled ? 1 : 0)) continue;
      sp._rv = settled ? 1 : 0;
      sp.classList.toggle('pending', !settled);
    }
  }

  function tickReveal() {
    revealFrame = 0;
    if (disposed || !clock) return;
    updateReveal(clock.position());
    revealFrame = requestAnimationFrame(tickReveal);
  }

  function startReveal() {
    if (revealFrame || disposed) return;
    updateReveal(clock ? clock.position() : 0);
    revealFrame = requestAnimationFrame(tickReveal);
  }

  function stopReveal() {
    if (revealFrame) cancelAnimationFrame(revealFrame);
    revealFrame = 0;
  }

  function clearColumns() {
    stopReveal();
    [upEl, downEl].forEach(function (el) {
      if (!el) return;
      el.textContent = '';
      el.dataset.key = '';
      el.classList.add('empty');
      el.classList.remove('current');
    });
    revealSpans = [];
    pairKey = '';
    lastIdx = -999;
  }

  /* ── 生命周期 ────────────────────────────────────────── */
  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      upEl = document.getElementById('up');
      downEl = document.getElementById('down');
      clock = ctx.clock;
      var canvas = document.getElementById('scene');
      var w = (ctx.env && ctx.env.width) || 288;
      var h = (ctx.env && ctx.env.height) || 608;
      if (window.PLUM_SCENE && canvas) {
        scene = window.PLUM_SCENE.create(canvas, w, h);
        window.__fx = scene;
        scene.start();
      }
      applyFont(ctx.env && ctx.env.fontFamily);
    },

    render(frame) {
      if (disposed || !stage || !upEl || !downEl) return;

      applyFont(frame.fontFamily);

      var lines = frame.lines || [];
      var idx = lineIndex(lines, frame.line);

      if (!lines.length || idx < 0 || frame.status === 'idle' || frame.status === 'no_lyric') {
        if (lastIdx !== -999 || pairKey !== '') clearColumns();
        return;
      }

      var pos = Number(frame.pos) || 0;

      /* 两句一组：偶数为上句（左列），奇数为下句（右列） */
      var group = idx - (idx % 2);
      var upLine = lines[group] || null;
      var downLine = lines[group + 1] || null;
      var pkey = group + '|' + lineSig(upLine) + '|' + lineSig(downLine);
      if (pkey !== pairKey) {
        pairKey = pkey;
        buildColumn(upEl, upLine, pos);
        buildColumn(downEl, downLine, pos);
        collectSpans();
      }

      var onDown = (idx % 2 === 1);
      upEl.classList.toggle('current', !onDown);
      downEl.classList.toggle('current', onDown);
      upEl.classList.remove('empty');
      downEl.classList.toggle('empty', !downLine);
      lastIdx = idx;

      /* 逐字落定：播放时 rAF 跟随统一时钟，暂停时按当前帧位置定格 */
      updateReveal(pos);
      if (frame.playing) startReveal();
      else stopReveal();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopReveal();
      if (scene) {
        scene.destroy();
        scene = null;
      }
      if (window.__fx) window.__fx = null;
      if (upEl) {
        upEl.textContent = '';
        upEl.dataset.key = '';
      }
      if (downEl) {
        downEl.textContent = '';
        downEl.dataset.key = '';
      }
      revealSpans = [];
      stage = null;
      upEl = null;
      downEl = null;
      clock = null;
      lastFont = '';
      pairKey = '';
      lastIdx = -999;
    },
  };
})();
