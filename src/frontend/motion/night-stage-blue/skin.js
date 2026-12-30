/* 夜幕光场 · 深蓝 · SDK 生命周期适配
   - 单句显示（lineFeed=current）；超过 9 字自动折成上下两行（均分，每行 ≤ 9 字）
   - 新句从透明+模糊状态沿蓝线标注的初始动线（上行 S 波、下行拱波）淡入波浪到位，到位后逐渐清晰
   - 定稿后单字小幅上下浮动、整行形成行进波浪；全字冰蓝白，不透明度 89%
   - 只消费 SDK frame / clock，不建第二套播放时钟、不二次拆句 */
(function () {
  'use strict';

  var DESIGN_W = 907;      // 原 672 的 135%
  var DESIGN_H = 378;
  var CURVE_SHIFT = (DESIGN_W - 672) / 2; // 初始动线在 672 宽下实测，加宽后歌词行居中，整体平移
  var PER_ROW = 9;
  var TEXT_OPACITY = 0.89;  // 字 89% 不透明度
  var BASE_FONT = 62;       // 基准字号（px）：单行 9 字恰好放下，不再过大
  var MAX_ROW_W = 600;      // 单行最大宽度（9 字长句自动缩字号以放下）
  var LETTER_SPACING = 2;
  var BLUR_PX = 4.5;        // 初始模糊半径（明显发虚但仍能辨认每字）
  var ENTER_OPACITY = 0.60; // 入场淡入到位的透明度（再在清晰化阶段升到定稿）
  var ENTER_FADE_MS = 474;  // 从完全透明淡入的时长（缓入缓出，避免刚出现就发亮；整体显影节奏比原版快 35%）
  var WAVE_MS = 740;        // 初始动线波浪收拢到位的时长
  var CLEAR_START = 489;    // 开始转清晰的时间点
  var CLEAR_MS = 563;       // 清晰化时长（约 1.05s 完全到位清晰）
  var BOB_AMP = 3.2;        // 单字上下浮动幅度（px，浮动不大）
  var BOB_SPEED = 0.00155;  // 浮动/波浪行进速度
  var BOB_PHASE = 0.62;     // 相邻字相位差，整行呈波浪

  /* 初始动线：设计坐标 (x, 相对最终行中线的 dy)，按参考图蓝线逐列采样换算
     上行：左端抬升 → 中部下沉回落 → 右端再次回升；下行：左侧平缓 → 中部拱起 → 右端下落 */
  var UPPER_CURVE = [
    [51, -25], [71, -33], [92, -33], [132, -30], [173, -19], [214, -7],
    [254, 4], [295, 10], [336, 15], [377, 19], [418, 23], [458, 24],
    [499, 23], [540, 15], [560, 7], [580, -3], [600, -17],
  ];
  var LOWER_CURVE = [
    [82, 17], [123, 18], [163, 18], [204, 17], [245, 10], [286, -2],
    [326, -13], [367, -18], [408, -19], [449, -17], [489, -9], [530, 0],
    [550, 10], [571, 23], [591, 35], [604, 44],
  ];

  var stage, wrap, rows, clock, scene;
  var disposed = false;
  var lastFont = '';
  var lineKey = '';
  var lastIdx = -999;
  var spans = [];
  var lineStart = null;
  var builtAt = 0;
  var rafId = 0;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function easeOutCubic(p) {
    var q = 1 - clamp01(p);
    return 1 - q * q * q;
  }
  function easeInOut(p) {
    p = clamp01(p);
    return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  }

  function sampleCurve(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    var last = pts[pts.length - 1];
    if (x >= last[0]) return last[1];
    for (var i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i];
        var t = (x - a[0]) / ((b[0] - a[0]) || 1);
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return last[1];
  }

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
    stage.style.setProperty('--font', '"' + clean + '", "Microsoft YaHei", "PingFang SC", sans-serif');
    if (spans.length) measureSpans();
  }

  /* 读取每个字的真实横坐标，绑定到对应初始动线 */
  function measureSpans() {
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      var x = s.el.offsetLeft + s.el.offsetWidth / 2;
      s.x = x;
      s.dy0 = sampleCurve(s.row === 0 ? UPPER_CURVE : LOWER_CURVE, x - CURVE_SHIFT);
    }
  }

  function buildLine(ln) {
    var text = (ln && ln.text) || '';
    var chars = Array.from(text);
    spans = [];
    rows[0].textContent = '';
    rows[1].textContent = '';
    if (!chars.length) {
      wrap.style.display = 'none';
      lineKey = '';
      lastIdx = -999;
      return;
    }
    wrap.style.display = '';
    var two = chars.length > PER_ROW;
    wrap.classList.toggle('two', two);
    rows[1].style.display = two ? 'flex' : 'none';

    // 超过 9 字折成上下两行：单句最多 18 字，按 9+9 均分（每行不超过 9 字）
    var cut = Math.min(PER_ROW, Math.ceil(chars.length / 2));
    var groups = two ? [chars.slice(0, cut), chars.slice(cut)] : [chars];
    // 字号按最长一行自动适配：基准 62px，9 字长句缩小到恰好放下
    var nMax = groups[0].length;
    var fontSize = Math.min(BASE_FONT, Math.floor((MAX_ROW_W - nMax * LETTER_SPACING) / nMax));
    for (var fsr = 0; fsr < groups.length; fsr++) {
      rows[fsr].style.fontSize = fontSize + 'px';
    }

    var st = Number(ln.start_ms);
    lineStart = Number.isFinite(st) ? st : null;
    builtAt = performance.now();

    for (var r = 0; r < groups.length; r++) {
      var el = rows[r];
      var list = groups[r];
      for (var i = 0; i < list.length; i++) {
        var sp = document.createElement('span');
        sp.className = 'ch';
        sp.textContent = list[i] === ' ' ? '\u00A0' : list[i];
        el.appendChild(sp);
      }
    }
    for (var rr = 0; rr < groups.length; rr++) {
      var kids = rows[rr].children;
      for (var j = 0; j < kids.length; j++) {
        spans.push({
          el: kids[j],
          row: rr,
          i: j,
          x: 0,
          dy0: 0,
          ph: j * BOB_PHASE + rr * 1.35,
        });
      }
    }
    measureSpans();
  }

  function clearLine() {
    if (rows) {
      rows[0].textContent = '';
      rows[1].textContent = '';
    }
    if (wrap) {
      wrap.style.display = 'none';
      wrap.classList.remove('two');
    }
    spans = [];
    lineKey = '';
    lastIdx = -999;
    lineStart = null;
  }

  function applyLyric(now, pos) {
    if (!spans.length) return;
    var elapsed = lineStart != null ? (pos - lineStart) : (now - builtAt);
    if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;

    var wave = 1 - easeOutCubic(elapsed / WAVE_MS);
    var fadeIn = easeInOut(elapsed / ENTER_FADE_MS);
    var clearE = easeInOut((elapsed - CLEAR_START) / CLEAR_MS);
    var blur = BLUR_PX * (1 - clearE);
    var op = ENTER_OPACITY * fadeIn + (TEXT_OPACITY - ENTER_OPACITY) * clearE;
    var filter = blur > 0.06 ? 'blur(' + blur.toFixed(2) + 'px)' : 'none';
    var opStr = op.toFixed(3);

    for (var r = 0; r < rows.length; r++) {
      var rowEl = rows[r];
      if (!rowEl || !rowEl.children.length) continue;
      rowEl.style.opacity = opStr;
      rowEl.style.filter = filter;
    }

    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      var dy = s.dy0 * wave + BOB_AMP * clearE * Math.sin(now * BOB_SPEED + s.ph);
      s.el.style.transform = 'translate3d(0,' + dy.toFixed(2) + 'px,0)';
    }
  }

  function tick() {
    rafId = 0;
    if (disposed) return;
    var pos = clock ? clock.position() : 0;
    applyLyric(performance.now(), pos);
    rafId = requestAnimationFrame(tick);
  }

  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      wrap = document.getElementById('lyric');
      rows = [document.getElementById('row0'), document.getElementById('row1')];
      clock = ctx.clock;
      var canvas = document.getElementById('scene');
      var w = (ctx.env && ctx.env.width) || DESIGN_W;
      var h = (ctx.env && ctx.env.height) || DESIGN_H;
      if (window.SMOKE_SCENE && canvas) {
        scene = window.SMOKE_SCENE.create(canvas, w, h, null);
        window.__fx = scene;
        scene.start();
      }
      applyFont(ctx.env && ctx.env.fontFamily);
      if (!rafId) rafId = requestAnimationFrame(tick);
    },

    render(frame) {
      if (disposed || !stage || !wrap) return;
      applyFont(frame.fontFamily);

      var lines = frame.lines || [];
      var idx = lineIndex(lines, frame.line);
      if (!lines.length || idx < 0 || frame.status === 'idle' || frame.status === 'no_lyric') {
        if (lastIdx !== -999 || lineKey !== '') clearLine();
        return;
      }

      var ln = frame.line;
      var key = idx + '|' + lineSig(ln);
      if (key !== lineKey) {
        lineKey = key;
        buildLine(ln);
      }
      lastIdx = idx;
      applyLyric(performance.now(), clock ? clock.position() : (Number(frame.pos) || 0));
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (scene) {
        scene.destroy();
        scene = null;
      }
      if (window.__fx) window.__fx = null;
      clearLine();
      wrap = null;
      rows = null;
      stage = null;
      clock = null;
      lastFont = '';
    },
  };
})();
