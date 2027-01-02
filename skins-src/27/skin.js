/* 旋转方框 · SDK 生命周期适配
   - 歌词单句显示：SDK 拆句后的句序奇偶交替对齐（偶数句左对齐、奇数句右对齐），垂直居中
   - 整句加载（不逐字）：句首前 LOAD_MS 在歌词位以白/灰色块闪烁加载，到句首整句直接出现
   - 色块由播放时钟驱动：暂停冻结、seek 直接按位置出图；只消费 SDK frame 与 ctx.clock，
     不拆句、不建第二套时钟 */
(function () {
  'use strict';

  var LOAD_MS = 460;   // 句首前的色块加载时长
  var SLOT_MS = 76;    // 色块每槽整体重排的间隔
  var CELL_W = 24;     // 色块格宽
  var CELL_H = 13;     // 色块格高
  var ROWS = 3;        // 色块带行数（3×13 = 39px，与 40px 歌词字号同高）
  var PAD_L = 54;      // 左对齐文字左缘 x
  var PAD_R = 54;      // 右对齐文字右缘到窗口右缘距离
  var CY = 189;        // 歌词垂直中心 y

  var stage, lineEl, blocksEl, measureEl, canvas, clock, scene;
  var disposed = false;
  var lastFont = '';
  var W = 672, H = 378;
  var lines = [];
  var dataReady = false;
  var raf = 0;

  // 当前已画到 DOM 的状态（只在变化时改 DOM）
  var shownKind = 'none';   // none | line | load
  var shownIdx = -1;
  var shownSlot = -1;
  var shownText = '';

  /* ── 字体 ──────────────────────────────────────────── */
  function applyFont(fam) {
    fam = String(fam || '').trim();
    if (!fam || fam === lastFont || !stage) return;
    lastFont = fam;
    var clean = fam.replace(/["\\;{}<>]/g, '');
    stage.style.setProperty('--font', '"' + clean + '", "Songti SC", "STSong", "SimSun", "宋体", serif');
  }

  /* ── 画面解析：pos 落在哪一句的「色块加载」还是「整句显示」 ──
     第 i 句：色块加载 [start_i - LOAD, start_i)，整句显示 [start_i, 下一句加载起点)；
     加载起点不早于上一句句首（超短句时不与上一句打架）。 */
  function resolveView(pos) {
    var n = lines.length;
    if (!n) return null;
    var idx = -1;
    for (var i = 0; i < n; i++) {
      if (pos >= Number(lines[i].start_ms)) idx = i;
    }
    var ni = idx + 1;
    if (ni < n) {
      var s = Number(lines[ni].start_ms);
      var floor = idx >= 0 ? Number(lines[idx].start_ms) : -Infinity;
      var from = Math.max(floor, s - LOAD_MS);
      if (pos >= from) {
        var span = Math.max(1, s - from);
        return { kind: 'load', idx: ni, span: span, from: from, slot: Math.floor((pos - from) / SLOT_MS) };
      }
    }
    if (idx >= 0) return { kind: 'line', idx: idx };
    return null;
  }

  /* ── 色块随机布局（按 句序+槽 固定种子：同一槽重绘结果一致） ── */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function genBlocks(cols, progress, seed) {
    var rnd = mulberry32(seed);
    var cells = cols * ROWS;
    var cover = 0.24 + 0.24 * progress;   // 目标覆盖：开头约两成 → 结尾近半
    var avgArea = 3.4 - 1.2 * progress;   // 开头块大（2×2）→ 结尾偏小块拼贴
    var count = Math.max(1, Math.round(cells * cover / avgArea));
    var alphas = [1, 1, 0.62, 0.36];
    var out = [];
    for (var k = 0; k < count; k++) {
      // 开头以 2×2 大块为主，后段混入 1–3 格宽、1–2 行高的碎块
      var big = rnd() < 0.55 - 0.35 * progress;
      var w = big ? 2 : Math.min(cols, 1 + Math.floor(rnd() * 3));
      var h = big ? 2 : 1 + (rnd() < 0.35 ? 1 : 0);
      var x = Math.floor(rnd() * (cols - w + 1));
      var y = Math.floor(rnd() * (ROWS - h + 1));
      var a = alphas[Math.floor(rnd() * alphas.length)];
      out.push({ x: x, y: y, w: w, h: h, a: a });
    }
    return out;
  }

  /* ── DOM 状态切换 ──────────────────────────────────── */
  function setNone() {
    if (shownKind === 'none') return;
    shownKind = 'none'; shownIdx = -1; shownSlot = -1; shownText = '';
    lineEl.className = 'line hidden';
    lineEl.textContent = '';
    blocksEl.className = 'blocks hidden';
    blocksEl.textContent = '';
  }

  function setLine(idx) {
    var text = String(lines[idx].text || '');
    if (shownKind === 'line' && shownIdx === idx && shownText === text) return;
    shownKind = 'line'; shownIdx = idx; shownSlot = -1; shownText = text;
    lineEl.textContent = text;
    lineEl.className = 'line ' + (idx % 2 ? 'right' : 'left');
    blocksEl.className = 'blocks hidden';
    blocksEl.textContent = '';
  }

  function setLoad(idx, slot, progress) {
    var text = String(lines[idx].text || '');
    if (shownKind === 'load' && shownIdx === idx && shownSlot === slot && shownText === text) return;
    shownKind = 'load'; shownIdx = idx; shownSlot = slot; shownText = text;

    measureEl.textContent = text;
    var tw = measureEl.offsetWidth;
    var cols = Math.max(1, Math.ceil(tw / CELL_W));
    var right = idx % 2 === 1;
    var x0 = right ? (W - PAD_R - cols * CELL_W) : PAD_L;
    var y0 = CY - (ROWS * CELL_H) / 2;
    var seed = ((idx + 1) * 7919 + (slot + 1) * 104729) | 0;
    var rects = genBlocks(cols, progress, seed);

    blocksEl.style.left = x0 + 'px';
    blocksEl.style.top = y0 + 'px';
    blocksEl.style.width = (cols * CELL_W) + 'px';
    blocksEl.style.height = (ROWS * CELL_H) + 'px';
    blocksEl.textContent = '';
    var frag = document.createDocumentFragment();
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      var d = document.createElement('i');
      d.style.left = (r.x * CELL_W) + 'px';
      d.style.top = (r.y * CELL_H) + 'px';
      d.style.width = (r.w * CELL_W) + 'px';
      d.style.height = (r.h * CELL_H) + 'px';
      d.style.opacity = String(r.a);
      frag.appendChild(d);
    }
    blocksEl.appendChild(frag);
    blocksEl.className = 'blocks';

    lineEl.className = 'line hidden';
    lineEl.textContent = '';
  }

  function paint(pos) {
    if (disposed || !dataReady) return;
    var v = resolveView(pos);
    if (!v) { setNone(); return; }
    if (v.kind === 'line') { setLine(v.idx); return; }
    var progress = Math.min(1, ((v.slot + 0.5) * SLOT_MS) / v.span);
    setLoad(v.idx, v.slot, progress);
  }

  /* ── rAF：帧间平滑由自己的 rAF 读 ctx.clock.position() 完成 ── */
  function tick() {
    raf = 0;
    if (disposed) return;
    if (clock && dataReady) paint(clock.position());
    raf = requestAnimationFrame(tick);
  }
  function startLoop() { if (!raf && !disposed) raf = requestAnimationFrame(tick); }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  /* ── 生命周期 ──────────────────────────────────────── */
  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      lineEl = document.getElementById('line');
      blocksEl = document.getElementById('blocks');
      measureEl = document.getElementById('measure');
      canvas = document.getElementById('scene');
      clock = ctx.clock;
      W = (ctx.env && ctx.env.width) || 672;
      H = (ctx.env && ctx.env.height) || 378;
      applyFont(ctx.env && ctx.env.fontFamily);
      if (window.SQ_SCENE && canvas) {
        scene = window.SQ_SCENE.create(canvas, W, H);
        window.__fx = scene;
        scene.start();
      }
      // 离屏/回归调试：停掉循环后按固定 (t, pos) 定帧
      window.__lyric = {
        draw: function (pos) { paint(Number(pos) || 0); },
        stop: stopLoop,
        start: startLoop,
        resolve: resolveView
      };
      startLoop();
    },

    render(frame) {
      if (disposed || !stage || !lineEl) return;
      applyFont(frame.fontFamily);
      var ls = frame.lines || [];
      lines = (!ls.length || frame.status === 'idle' || frame.status === 'no_lyric') ? [] : ls;
      dataReady = true;
      paint(Number(frame.pos) || 0);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      if (scene) { scene.destroy(); scene = null; }
      if (window.__fx) window.__fx = null;
      if (window.__lyric) window.__lyric = null;
      if (lineEl) { lineEl.className = 'line hidden'; lineEl.textContent = ''; }
      if (blocksEl) { blocksEl.className = 'blocks hidden'; blocksEl.textContent = ''; }
      if (measureEl) measureEl.textContent = '';
      stage = null; lineEl = null; blocksEl = null; measureEl = null; canvas = null;
      clock = null; lines = []; dataReady = false;
      shownKind = 'none'; shownIdx = -1; shownSlot = -1; shownText = '';
      lastFont = '';
    }
  };
})();
