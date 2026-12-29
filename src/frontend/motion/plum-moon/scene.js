/* 暗香疏影 · 纯代码绘制的场景层（Canvas 2D）
   内容：左上角探入的水墨梅枝（朱红花朵）、右上淡墨月轮、底部水墨兰石与墨晕水面、
   缓慢飘落的梅瓣、疏朗的冷白微尘。
   静态水墨主体来自 assets/ 下透明底 PNG，动态效果运行时绘制。 */
(function () {
  'use strict';

  var DEG = Math.PI / 180;

  function rgba(r, g, b, a) {
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (Math.round(a * 1000) / 1000) + ')';
  }

  /* ── 月轮（烘焙一次，运行时呼吸 + 微漂） ─────────────────── */
  var MOON_COL = [250, 236, 186];
  function bakeMoon() {
    var S = 160, C = S / 2, R = 24;
    var c = document.createElement('canvas');
    c.width = S; c.height = S;
    var g = c.getContext('2d');
    // 外圈月晕
    var halo = g.createRadialGradient(C, C, R * 0.6, C, C, R * 2.3);
    halo.addColorStop(0, rgba(252, 240, 204, 0.36));
    halo.addColorStop(0.45, rgba(246, 230, 178, 0.16));
    halo.addColorStop(1, 'rgba(244,224,168,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(C, C, R * 2.3, 0, Math.PI * 2);
    g.fill();
    // 月盘
    var disc = g.createRadialGradient(C - R * 0.25, C - R * 0.25, R * 0.1, C, C, R);
    disc.addColorStop(0, rgba(MOON_COL[0], MOON_COL[1], MOON_COL[2], 0.96));
    disc.addColorStop(0.72, rgba(244, 224, 170, 0.84));
    disc.addColorStop(0.93, rgba(228, 204, 150, 0.58));
    disc.addColorStop(1, 'rgba(218,190,132,0)');
    g.fillStyle = disc;
    g.beginPath();
    g.arc(C, C, R, 0, Math.PI * 2);
    g.fill();
    // 月面淡墨斑纹（裁剪在月盘内）
    g.save();
    g.beginPath();
    g.arc(C, C, R * 0.94, 0, Math.PI * 2);
    g.clip();
    var spots = [
      [C - 7, C - 5, 9, 0.16], [C + 6, C + 7, 8, 0.13], [C + 1, C - 9, 5, 0.1],
    ];
    for (var i = 0; i < spots.length; i++) {
      var sp = spots[i];
      var rg = g.createRadialGradient(sp[0], sp[1], 0, sp[0], sp[1], sp[2]);
      rg.addColorStop(0, rgba(152, 130, 92, sp[3]));
      rg.addColorStop(1, 'rgba(152,130,92,0)');
      g.fillStyle = rg;
      g.fillRect(sp[0] - sp[2], sp[1] - sp[2], sp[2] * 2, sp[2] * 2);
    }
    g.restore();
    return c;
  }
  var MOON = bakeMoon();

  function drawMoon(ctx, t, x, y) {
    var k = 0.95 + 0.05 * Math.sin(t * 0.0011 + 0.7);
    var dx = Math.sin(t * 0.0004 + 1.2) * 1.6;
    var dy = Math.sin(t * 0.0006 + 0.4) * 1.2;
    ctx.save();
    ctx.globalAlpha = k;
    ctx.drawImage(MOON, x - 80 + dx, y - 80 + dy, 160, 160);
    ctx.restore();
  }

  /* ── 梅瓣（程序化飘落，朱砂红与淡粉两种，带翻飞） ───────── */
  var PETAL_RED = ['rgba(242,116,96,.98)', 'rgba(178,42,34,.96)'];
  var PETAL_PINK = ['rgba(250,208,204,.96)', 'rgba(228,144,140,.92)'];
  var PETALS = [
    { x: 78, y: 40, size: 9.4, rot: 32, spin: 0.9, fall: 12.5, sway: 15, ph: 0.4, col: PETAL_RED },
    { x: 218, y: 96, size: 8.2, rot: 118, spin: -0.8, fall: 10.5, sway: 13, ph: 2.3, col: PETAL_PINK },
    { x: 310, y: 168, size: 9.0, rot: 204, spin: 0.75, fall: 13, sway: 14, ph: 4.1, col: PETAL_RED },
    { x: 44, y: 236, size: 7.8, rot: 74, spin: -0.85, fall: 11, sway: 12, ph: 1.2, col: PETAL_PINK },
    { x: 152, y: 300, size: 10.0, rot: 156, spin: 0.8, fall: 14, sway: 16, ph: 5.0, col: PETAL_RED },
    { x: 286, y: 356, size: 8.4, rot: 248, spin: -0.7, fall: 10, sway: 12, ph: 3.2, col: PETAL_RED },
    { x: 62, y: 420, size: 9.2, rot: 296, spin: 0.95, fall: 12, sway: 15, ph: 2.7, col: PETAL_RED },
    { x: 196, y: 470, size: 8.0, rot: 12, spin: -0.9, fall: 11.5, sway: 13, ph: 0.9, col: PETAL_PINK },
    { x: 320, y: 516, size: 8.6, rot: 188, spin: 0.72, fall: 13.5, sway: 11, ph: 4.6, col: PETAL_RED },
    { x: 112, y: 566, size: 8.8, rot: 96, spin: -0.78, fall: 12, sway: 14, ph: 3.8, col: PETAL_RED },
    { x: 246, y: 612, size: 7.6, rot: 232, spin: 0.88, fall: 10.5, sway: 12, ph: 1.7, col: PETAL_PINK },
  ];

  function paintPetal(ctx, x, y, rot, size, col, squash) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot * DEG);
    ctx.scale(1, squash);
    var lg = ctx.createLinearGradient(-size, 0, size, 0);
    lg.addColorStop(0, col[0]);
    lg.addColorStop(1, col[1]);
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.bezierCurveTo(-size * 0.42, -size * 0.66, size * 0.52, -size * 0.6, size, 0);
    ctx.bezierCurveTo(size * 0.52, size * 0.6, -size * 0.42, size * 0.66, -size, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPetals(ctx, t) {
    for (var i = 0; i < PETALS.length; i++) {
      var f = PETALS[i];
      var y = ((f.y + t * 0.001 * f.fall) % 760) - 80;
      var alpha = Math.min(1, (y + 70) / 40, (680 - y) / 40);
      if (alpha <= 0.01) continue;
      var x = f.x + Math.sin(t * 0.0007 + f.ph) * f.sway;
      var rot = f.rot + Math.sin(t * 0.001 * f.spin + f.ph) * 26;
      // 翻飞：绕长轴微缩放模拟翻转的明暗变化
      var squash = 0.46 + 0.54 * Math.abs(Math.cos(t * 0.0009 * f.spin + f.ph * 1.7));
      ctx.save();
      ctx.globalAlpha = alpha;
      paintPetal(ctx, x, y, rot, f.size, f.col, squash);
      ctx.restore();
    }
  }

  /* ── 场景工厂 ───────────────────────────────────────────── */
  function create(canvas, W, H) {
    // 基准舞台 360×760；窗口按 effect.json.size 整体等比缩放（288×608 即 80%），版式不变
    var BASE_W = 360;
    var BASE_H = 760;
    W = W || BASE_W;
    H = H || BASE_H;
    var ctx = canvas.getContext('2d');
    var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    var scale = Math.min(W / BASE_W, H / BASE_H);
    var offX = (W - BASE_W * scale) / 2;
    var offY = (H - BASE_H * scale) / 2;
    // 场景内部按 360×680 设计坐标绘制；基准舞台内底部对齐，
    // 顶部多出的空间留给梅枝与月轮，避免元素裁切到窗口外
    var DW = 360;
    var DH = 680;
    var padX = (BASE_W - DW) / 2;
    var padY = BASE_H - DH;
    var layerDpr = dpr * scale;
    var TOP_EXT = 80;
    var LH = DH + TOP_EXT;

    // 冷白微尘（固定种子，只生成一次）：在画面四周与中部稀疏漂浮
    var P_X0 = 36, P_X1 = 324, P_Y0 = 4, P_Y1 = 640;
    var particles = [];
    (function () {
      var seed = 20261229;
      function rnd() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      for (var i = 0; i < 26; i++) {
        var roll = rnd();
        particles.push({
          x: P_X0 + 12 + rnd() * (P_X1 - P_X0 - 24),
          y: rnd() * (P_Y1 - P_Y0),
          sp: 3 + rnd() * 7,
          r: 0.5 + roll * roll * 1.8,
          ph: rnd() * Math.PI * 2,
          a: 0.34 + rnd() * 0.34,
        });
      }
    })();

    var raf = 0;
    var t0 = performance.now();
    var lastT = 0;
    var disposed = false;
    var paused = false;
    var frames = 0;
    var reduce = false;
    try {
      reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduce = false; }

    /* ── 水墨 PNG 图层：左上墨梅、底部兰石（右下角，与墨梅成对角呼应） ── */
    var TOP_ITEMS = [
      { file: 'plum_branch.png', anchor: 'tl', x: -6, y: -88, w: 206 },
    ];
    var BOTTOM_ITEMS = [
      { file: 'rock_orchid.png', anchor: 'br', x: 346, y: 668, w: 248 },
    ];

    var topLayer = null;
    var bottomLayer = null;

    function makeLayer() {
      var c = document.createElement('canvas');
      c.width = Math.round(DW * layerDpr);
      c.height = Math.round(LH * layerDpr);
      return c;
    }

    function composeLayer(items, imgs) {
      var c = makeLayer();
      var g = c.getContext('2d');
      g.setTransform(layerDpr, 0, 0, layerDpr, 0, 0);
      g.translate(0, TOP_EXT);
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var img = imgs[i];
        var w = it.w;
        var h = it.h || w * img.naturalHeight / img.naturalWidth;
        if (it.anchor === 'tl') g.drawImage(img, it.x, it.y, w, h);
        else g.drawImage(img, it.x - w, it.y - h, w, h);
      }
      return c;
    }

    function loadLayerGroup(items, apply) {
      var imgs = new Array(items.length);
      var pending = items.length;
      var failed = false;
      for (var gi = 0; gi < items.length; gi++) {
        (function (idx) {
          var im = new Image();
          im.onload = function () {
            imgs[idx] = im;
            if (--pending === 0 && !failed && !disposed) apply(composeLayer(items, imgs));
          };
          im.onerror = function () { failed = true; };
          im.src = 'assets/' + items[idx].file;
        })(gi);
      }
    }
    loadLayerGroup(TOP_ITEMS, function (c) { topLayer = c; });
    loadLayerGroup(BOTTOM_ITEMS, function (c) { bottomLayer = c; });

    function blitRotated(layer, px, py, angle, dx, dy) {
      if (!layer) return;
      ctx.save();
      ctx.translate(px + (dx || 0), py + (dy || 0));
      ctx.rotate(angle);
      ctx.translate(-px, -py);
      ctx.drawImage(layer, 0, -TOP_EXT, DW, LH);
      ctx.restore();
    }

    function drawDust(t) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(P_X0, P_Y0, P_X1 - P_X0, P_Y1 - P_Y0);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      var span = P_Y1 - P_Y0;
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        var y = ((p.y - t * 0.001 * p.sp) % span + span) % span + P_Y0;
        var x = p.x + Math.sin(t * 0.0008 + p.ph) * 5;
        var a = p.a * (0.6 + 0.4 * Math.sin(t * 0.0019 + p.ph));
        if (a <= 0.02) continue;
        var R = p.r * 4.4;
        var g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, rgba(238, 244, 240, Math.min(1, a * 1.1)));
        g.addColorStop(0.34, rgba(204, 220, 222, a * 0.48));
        g.addColorStop(1, 'rgba(190,210,214,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(248, 251, 248, Math.min(1, a));
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.45, p.r * 0.58), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawBaseWash(t, x, y, rx, ry, alpha) {
      var k = 0.78 + 0.22 * Math.sin(t * 0.0015 + 0.6);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      var g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
      g.addColorStop(0, rgba(240, 228, 192, alpha * k));
      g.addColorStop(0.45, rgba(232, 216, 172, alpha * 0.42 * k));
      g.addColorStop(1, 'rgba(226,208,160,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function draw(t) {
      lastT = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.translate(offX, offY);
      ctx.scale(scale, scale);
      ctx.translate(padX, padY);

      // 1) 冷白微尘 + 右上淡墨月轮
      drawDust(t);
      drawMoon(ctx, t, 298, 44);

      // 2) 左上墨梅枝（绕左上角随风轻摇：慢摆叠细颤与微升降）
      var swayTop = Math.sin(t * 0.00052 + 0.6) * 0.03 + Math.sin(t * 0.0014 + 2.0) * 0.01;
      var liftTop = Math.sin(t * 0.00092 + 1.0) * 1.4;
      blitRotated(topLayer, 0, -70, swayTop, 0, liftTop);

      // 3) 底部水墨兰石：月白底晕 + 兰石（极缓呼吸）
      drawBaseWash(t, 222, 658, 92, 24, 0.2);
      var swayBot = Math.sin(t * 0.00042 + 2.2) * 0.005;
      blitRotated(bottomLayer, 356, 684, swayBot, 0, 0);

      // 4) 飘落梅瓣
      drawPetals(ctx, t);

      frames++;
    }

    function loop(now) {
      raf = 0;
      if (disposed || paused) return;
      draw(now - t0);
      if (!reduce) raf = requestAnimationFrame(loop);
    }

    function start() {
      if (disposed) return;
      if (reduce) { draw(0); return; }
      if (!raf) raf = requestAnimationFrame(loop);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function onVisibility() {
      if (disposed) return;
      if (document.hidden) {
        paused = true;
        stop();
      } else {
        paused = false;
        if (!reduce) start();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);

    function destroy() {
      if (disposed) return;
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.length = 0;
      topLayer = null;
      bottomLayer = null;
    }

    return {
      W: W, H: H, canvas: canvas,
      start: start, stop: stop, destroy: destroy, draw: draw,
      get frames() { return frames; },
      get time() { return lastT; },
      get disposed() { return disposed; },
      get ready() { return !!(topLayer && bottomLayer); },
    };
  }

  window.PLUM_SCENE = { create: create };
})();
