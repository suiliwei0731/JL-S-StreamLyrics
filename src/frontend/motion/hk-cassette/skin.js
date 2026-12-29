/* 港式怀旧 · SDK 生命周期适配
   - 横版固定双行两句：上/下两句位置固定、同字号，上句左移下句右移错开三个字；
     轮到下句时不换到上句位置，只把下句点亮（逐字点亮 + 渐变外发光），上句保持点亮不变暗；
     两句都结束后才整体换下一对（上句=下一对第 1 句，下句=第 2 句）
   - lineFeed=pair：当前对直接从 SDK frame.lines 取，不自行拆句、不建第二套播放时钟
   - 逐字点亮：按 KRC words 起始时间逐字点亮；无 words 时按句时长均分
   - 播放/暂停同步驱动磁带卷轴；字体消费 frame.fontFamily，不写死
   - 只消费 SDK frame 数据 */
(function () {
  'use strict';

  var stage, lineEl, nextEl, clock, scene;
  var disposed = false;
  var lastFont = '';
  var lineKey = '';
  var nextKey = '';
  var lastIdx = -999;
  var activeSlot = 0;   // 0=无, 1=上句在唱, 2=下句在唱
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
    stage.style.setProperty('--font', '"' + clean + '", "Songti SC", "STSong", "SimSun", "宋体", serif');
  }

  /* 每个字的点亮时间：KRC words 优先（词内多字按字数均分），否则整句时长均分 */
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

  /* 两句都带每字时间 data-at，供轮到它时逐字点亮；active 时按 pos 标记未唱到的 pending */
  function buildChars(el, ln, pos, active) {
    el.textContent = '';
    el.dataset.key = ln ? (ln.text || '') : '';
    if (!el.dataset.key) return;
    var chars = Array.from(el.dataset.key);
    var starts = charStarts(ln);
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var sp = document.createElement('span');
      var at = starts[i] == null ? 0 : starts[i];
      var settled = !active || pos >= at;
      sp.className = 'ch' + (ch === ' ' ? ' space' : '') + (settled ? '' : ' pending');
      sp.dataset.at = at;
      sp._rv = settled ? 1 : 0;
      sp.textContent = ch === ' ' ? '\u00A0' : ch;
      el.appendChild(sp);
    }
  }

  /* 一句话不再点亮时清掉残留 pending（跳句/seek 时上句可能还留着未唱完的暗字） */
  function clearPending(el) {
    if (!el) return;
    for (var i = 0; i < el.children.length; i++) {
      var sp = el.children[i];
      sp._rv = 1;
      sp.classList.remove('pending');
    }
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

  function resetLineEl(el, outClass) {
    if (!el) return;
    el.textContent = '';
    el.dataset.key = '';
    el.classList.add('empty');
    el.classList.remove(outClass);
    el.classList.remove('active');
  }

  function clearLines() {
    stopReveal();
    resetLineEl(lineEl, 'line-in');
    resetLineEl(nextEl, 'next-in');
    revealSpans = [];
    lineKey = '';
    nextKey = '';
    lastIdx = -999;
    activeSlot = 0;
  }

  /* ── 生命周期 ────────────────────────────────────────── */
  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      lineEl = document.getElementById('line');
      nextEl = document.getElementById('next-line');
      clock = ctx.clock;
      var canvas = document.getElementById('scene');
      var w = (ctx.env && ctx.env.width) || 1024;
      var h = (ctx.env && ctx.env.height) || 352;
      if (stage) {
        // 歌词按 1024×352 设计坐标排版，随窗口实际尺寸等比缩放（与场景 canvas 同一 k 与居中偏移）
        var k = Math.min(w / 1024, h / 352);
        stage.style.setProperty('--k', String(k));
        stage.style.setProperty('--ox', ((w - 1024 * k) / 2) + 'px');
        stage.style.setProperty('--oy', ((h - 352 * k) / 2) + 'px');
      }
      if (window.HK_SCENE && canvas) {
        scene = window.HK_SCENE.create(canvas, w, h);
        window.__fx = scene;
        scene.start();
      }
      applyFont(ctx.env && ctx.env.fontFamily);
    },

    render(frame) {
      if (disposed || !stage || !lineEl || !nextEl) return;

      applyFont(frame.fontFamily);
      if (scene) scene.setPlaying(!!frame.playing);

      var lines = frame.lines || [];
      var idx = lineIndex(lines, frame.line);

      if (!lines.length || idx < 0 || frame.status === 'idle' || frame.status === 'no_lyric') {
        if (lastIdx !== -999 || lineKey !== '' || nextKey !== '') clearLines();
        return;
      }

      var pos = Number(frame.pos) || 0;
      // 两句固定为一对：pairStart 为偶数下标；idx 在本对上句还是下句只切换点亮，不换位
      var pairStart = idx - (idx % 2);
      var up = lines[pairStart] || null;
      var lo = lines[pairStart + 1] || null;
      var upKey = pairStart + '|' + lineSig(up);
      var loKey = lo ? (pairStart + 1) + '|' + lineSig(lo) : '';
      var rebuilt = false;

      if (upKey !== lineKey) {
        lineKey = upKey;
        rebuilt = true;
        buildChars(lineEl, up, pos, idx === pairStart);
        lineEl.classList.remove('empty');
        lineEl.classList.remove('line-in');
        void lineEl.offsetWidth;
        lineEl.classList.add('line-in');
      }

      if (loKey !== nextKey) {
        nextKey = loKey;
        rebuilt = true;
        if (lo) {
          buildChars(nextEl, lo, pos, idx !== pairStart);
          nextEl.classList.remove('empty');
          nextEl.classList.remove('next-in');
          void nextEl.offsetWidth;
          nextEl.classList.add('next-in');
        } else {
          resetLineEl(nextEl, 'next-in');
        }
      }

      var wantSlot = idx === pairStart ? 1 : 2;
      if (wantSlot !== activeSlot || rebuilt) {
        activeSlot = wantSlot;
        var actEl = wantSlot === 1 ? lineEl : nextEl;
        var dimEl = wantSlot === 1 ? nextEl : lineEl;
        actEl.classList.add('active');
        dimEl.classList.remove('active');
        clearPending(dimEl);
        revealSpans = Array.prototype.slice.call(actEl.children);
      }

      updateReveal(pos);
      if (frame.playing) startReveal();
      else stopReveal();
      lastIdx = idx;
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
      resetLineEl(lineEl, 'line-in');
      resetLineEl(nextEl, 'next-in');
      revealSpans = [];
      stage = null;
      lineEl = null;
      nextEl = null;
      clock = null;
      lastFont = '';
      lineKey = '';
      nextKey = '';
      lastIdx = -999;
      activeSlot = 0;
    },
  };
})();
