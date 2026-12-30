/* 雾光显影 · SDK 生命周期适配
   - 单句显示（lineFeed=current），不逐字：整句同色纯白字，不做逐字点亮
   - 歌词水平靠左：左边缘固定在设计坐标 90，不随句长居中
   - 换句时每个非空字随机延迟/时长/模糊半径/初始透明度/初始放大倍数，
     从略大+透明+大模糊收拢到原字号并清晰显影；随机参数只在新句构建时生成一次
   - 显影进度由 SDK clock.position() 驱动（暂停、拖动进度自动一致），不建第二套时钟
   - 字体跟随控制台设置；背景雾层与光晕点由 scene.js 绘制
   - 只消费 SDK frame / clock，不自行拆句 */
(function () {
  'use strict';

  var DESIGN_W = 1080, DESIGN_H = 300;
  var MAX_LINE_W = 960; // 留出 13 字 69px + 4px 字间距的满宽（约 945），满行不缩字

  var stage, lineEl, clock, scene;
  var disposed = false;
  var lastFont = '';
  var lineKey = '';
  var lastIdx = -999;
  var spans = [];
  var lineStart = 0;
  var rafId = 0;
  var buildSeq = 0;
  var reduce = false;
  try {
    reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduce = false; }

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rngFrom(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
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
    return String(ln.start_ms) + ',' + String(ln.end_ms) + ',' + (ln.text || '');
  }

  function applyFont(fam) {
    fam = String(fam || '').trim();
    if (!fam || !stage || fam === lastFont) return;
    lastFont = fam;
    // 去掉可能破坏 CSS 值的字符，其余原样使用控制台下发的字体名
    var clean = fam.replace(/["\\;{}<>]/g, '');
    stage.style.setProperty('--font', '"' + clean + '", "Songti SC", "STSong", "华文中宋", "STZhongsong", "SimSun", "宋体", serif');
    if (spans.length) fitLine();
  }

  /* 超过单行满宽时整行等比缩小（transform 不影响 offsetWidth，先清掉再量） */
  function fitLine() {
    if (!lineEl) return;
    lineEl.style.transform = '';
    var w = lineEl.offsetWidth;
    if (w > MAX_LINE_W) {
      lineEl.style.transform = 'scale(' + (MAX_LINE_W / w).toFixed(4) + ')';
    }
  }

  function buildLine(ln) {
    lineEl.textContent = '';
    spans = [];
    lineStart = Number(ln && ln.start_ms);
    if (!Number.isFinite(lineStart)) lineStart = 0;
    var text = String((ln && ln.text) || '');
    var chars = Array.from(text);
    if (!chars.length) {
      lineEl.classList.add('empty');
      return;
    }
    buildSeq++;
    var seed = (hashStr(text) ^
      Math.imul((lineStart | 0) + 1, 2654435761) ^
      Math.imul(buildSeq, 0x9e3779b1)) >>> 0;
    var rnd = rngFrom(seed);
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var sp = document.createElement('span');
      var isSpace = !ch.trim();
      sp.className = 'ch' + (isSpace ? ' space' : '');
      sp.textContent = ch;
      lineEl.appendChild(sp);
      if (isSpace || reduce) {
        // 空格、以及 prefers-reduced-motion 下非空字：不参与模糊显影，直接清晰
        spans.push({ el: sp, space: true, delay: 0, dur: 1, blur: 0, op0: 1, sc0: 1, lastB: -1, lastO: -1, lastS: -1 });
        continue;
      }
      var delay = 60 + rnd() * 420;
      if (rnd() < 0.16) delay += 300 + rnd() * 380; // 少量字晚一步起焦，显影中途仍停在大模糊
      var dur = 600 + rnd() * 540;
      var blur = 13 + rnd() * 11;
      var op0 = rnd() * 0.08;          // 起于近乎透明
      var sc0 = 1.28 + rnd() * 0.42;   // 由大到小：初始放大，随后收拢回原字号
      spans.push({ el: sp, space: false, delay: delay, dur: dur, blur: blur, op0: op0, sc0: sc0, lastB: -1, lastO: -1, lastS: -1 });
    }
    lineEl.classList.remove('empty');
    fitLine();
    applyLyric(clock ? clock.position() : lineStart, true);
  }

  /* 按句内已播放时长更新每字 blur / opacity / scale；返回是否还有字在显影 */
  function applyLyric(pos, force) {
    if (!spans.length) return false;
    var e = pos - lineStart;
    if (!Number.isFinite(e) || e < 0) e = 0;
    var pending = false;
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (s.space) continue;
      var p = clamp01((e - s.delay) / s.dur);
      if (p >= 1) {
        if (force || s.lastO !== 1 || s.lastS !== 1) {
          s.el.style.opacity = '1';
          s.el.style.filter = 'none';
          s.el.style.transform = 'none';
          s.lastO = 1;
          s.lastB = 0;
          s.lastS = 1;
        }
        continue;
      }
      pending = true;
      // 模糊先快速收、透明后跟上；字号由大到小收拢到原大小
      var blurP = 1 - Math.pow(1 - p, 1.8);
      var opP = 1 - Math.pow(1 - p, 3);
      var scP = 1 - Math.pow(1 - p, 2.2);
      var b = s.blur * (1 - blurP);
      var o = s.op0 + (1 - s.op0) * opP;
      var sc = 1 + (s.sc0 - 1) * (1 - scP);
      if (force || Math.abs(b - s.lastB) > 0.05 || Math.abs(o - s.lastO) > 0.004 || Math.abs(sc - s.lastS) > 0.002) {
        s.el.style.filter = 'blur(' + b.toFixed(2) + 'px)';
        s.el.style.opacity = o.toFixed(3);
        s.el.style.transform = 'scale(' + sc.toFixed(3) + ')';
        s.lastB = b;
        s.lastO = o;
        s.lastS = sc;
      }
    }
    return pending;
  }

  function clearLine() {
    if (lineEl) {
      lineEl.textContent = '';
      lineEl.style.transform = '';
      lineEl.classList.add('empty');
    }
    spans = [];
    lineKey = '';
    lastIdx = -999;
  }

  function tick() {
    rafId = 0;
    if (disposed) return;
    var pos = clock ? clock.position() : 0;
    if (applyLyric(pos, false)) rafId = requestAnimationFrame(tick);
  }

  function startTick() {
    if (!rafId && !disposed) rafId = requestAnimationFrame(tick);
  }

  /* ── 生命周期 ────────────────────────────────────────── */
  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      lineEl = document.getElementById('line');
      clock = ctx.clock;
      var canvas = document.getElementById('scene');
      var w = (ctx.env && ctx.env.width) || DESIGN_W;
      var h = (ctx.env && ctx.env.height) || DESIGN_H;
      if (stage) {
        // 歌词按 1080×300 设计坐标排版，随窗口实际尺寸等比缩放（与场景 canvas 同一 k 与居中偏移）
        var k = Math.min(w / DESIGN_W, h / DESIGN_H);
        stage.style.setProperty('--k', String(k));
        stage.style.setProperty('--ox', ((w - DESIGN_W * k) / 2) + 'px');
        stage.style.setProperty('--oy', ((h - DESIGN_H * k) / 2) + 'px');
      }
      if (window.HAZE_SCENE && canvas) {
        scene = window.HAZE_SCENE.create(canvas, w, h);
        window.__fx = scene;
        scene.start();
      }
      applyFont(ctx.env && ctx.env.fontFamily);
      if (lineEl) lineEl.classList.add('empty');
    },

    render(frame) {
      if (disposed || !stage || !lineEl) return;

      applyFont(frame.fontFamily);

      var lines = frame.lines || [];
      var idx = lineIndex(lines, frame.line);
      if (!lines.length || idx < 0 || frame.status === 'idle' || frame.status === 'no_lyric') {
        if (lastIdx !== -999 || lineKey !== '' || spans.length) clearLine();
        return;
      }

      var ln = frame.line;
      var key = idx + '|' + lineSig(ln);
      if (key !== lineKey) {
        lineKey = key;
        buildLine(ln);
      }
      lastIdx = idx;
      var pos = clock ? clock.position() : (Number(frame.pos) || 0);
      if (applyLyric(pos, false)) startTick();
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
      stage = null;
      lineEl = null;
      clock = null;
      lastFont = '';
    },
  };
})();
