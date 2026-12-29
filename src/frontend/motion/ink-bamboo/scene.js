/* 茶烟墨韵 · 纯代码绘制的场景层（Canvas 2D）
   内容：右上角探入的茶枝与绿叶、缓慢飘落的叶片、几根长短不一的纤细金色光柱、
   小星芒、柔和 S 形虚线光迹、顶部与底部的朦胧云雾、底部的竹编茶篓与水纹、水面暖光与浮金微尘。
   全部用 Path/渐变程序化绘制，不依赖任何 PNG 素材。 */
(function () {
  'use strict';

  var DEG = Math.PI / 180;

  // 叶片两套配色：[受光面, 背光面, 叶脉]
  var LEAF_COLORS = [
    ['#a9cd7f', '#5f8d57', 'rgba(238,247,218,.6)'],
    ['#8cb86c', '#4a764c', 'rgba(220,236,200,.45)'],
  ];

  function rgba(r, g, b, a) {
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (Math.round(a * 1000) / 1000) + ')';
  }

  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h - r);
    g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h);
    g.arcTo(x, y + h, x, y + h - r, r);
    g.lineTo(x, y + r);
    g.arcTo(x, y, x + r, y, r);
    g.closePath();
  }

  function makeLayer(w, h, dpr, draw, oy) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (oy) g.translate(0, oy);
    draw(g);
    return c;
  }

  /* ── 通用部件 ───────────────────────────────────────────── */
  // 叶片：叶柄在 (x,y)，沿角度 deg 生长，len 长、wid 半宽
  function paintLeaf(g, x, y, deg, len, wid, shade, veinOn) {
    var c = LEAF_COLORS[shade ? 1 : 0];
    g.save();
    g.translate(x, y);
    g.rotate(deg * DEG);
    var lg = g.createLinearGradient(0, -wid, 0, wid);
    lg.addColorStop(0, c[0]);
    lg.addColorStop(1, c[1]);
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(len * 0.22, -wid, len * 0.72, -wid * 0.85, len, 0);
    g.bezierCurveTo(len * 0.72, wid * 0.85, len * 0.22, wid, 0, 0);
    g.closePath();
    g.fill();
    if (veinOn) {
      g.strokeStyle = c[2];
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(len * 0.04, 0);
      g.quadraticCurveTo(len * 0.5, -wid * 0.08, len * 0.94, 0);
      for (var i = 1; i <= 3; i++) {
        var px = len * (0.18 + i * 0.18);
        var vy = wid * (0.55 - i * 0.06);
        g.moveTo(px, 0);
        g.lineTo(px + len * 0.14, -vy);
        g.moveTo(px, 0);
        g.lineTo(px + len * 0.14, vy);
      }
      g.stroke();
    }
    g.restore();
  }

  // 渐细的枝干/茎：沿三次贝塞尔逐点叠圆
  function taperStroke(g, p0, p1, p2, p3, w0, w1, color) {
    g.save();
    g.fillStyle = color;
    var steps = 120;
    for (var i = 0; i <= steps; i++) {
      var t = i / steps;
      var v = 1 - t;
      var x = v * v * v * p0[0] + 3 * v * v * t * p1[0] + 3 * v * t * t * p2[0] + t * t * t * p3[0];
      var y = v * v * v * p0[1] + 3 * v * v * t * p1[1] + 3 * v * t * t * p2[1] + t * t * t * p3[1];
      var r = (w0 + (w1 - w0) * t) / 2;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /* ── 上方茶枝（右上角探入） ─────────────────────────────── */
  var BRANCH_LEAVES = [
    // [x, y, deg, len, wid, shade, vein]
    // 主枝叶片
    [214, 82, 172, 40, 11.5, 0, 1],
    [238, 66, 246, 34, 10, 1, 1],
    [252, 58, 108, 30, 9, 0, 0],
    [268, 46, 252, 36, 10.5, 0, 1],
    [286, 40, 112, 30, 9, 1, 0],
    [304, 34, 244, 34, 10, 0, 1],
    [322, 28, 102, 28, 8.5, 0, 0],
    [340, 22, 232, 30, 9, 1, 0],
    // 小枝叶片
    [262, 14, 196, 32, 9.5, 0, 1],
    [274, 16, 286, 28, 8.5, 1, 0],
    [286, 22, 248, 26, 8, 0, 0],
    [226, 60, 196, 30, 9, 0, 1],
    [238, 52, 128, 26, 8, 1, 0],
    [306, 50, 118, 30, 9, 0, 1],
    [318, 42, 64, 28, 8.5, 0, 0],
  ];

  function drawBranch(g) {
    // 主枝：暗边 + 主色 + 细高光
    taperStroke(g, [358, 18], [322, 24], [262, 40], [214, 82], 8.4, 3.2, 'rgba(34,28,18,.85)');
    taperStroke(g, [358, 18], [322, 24], [262, 40], [214, 82], 6.2, 2.0, '#7c6742');
    taperStroke(g, [350, 16], [318, 22], [262, 38], [218, 76], 1.4, 0.8, 'rgba(210,186,140,.5)');
    // 小枝
    taperStroke(g, [296, 32], [286, 22], [274, 16], [262, 14], 3.4, 1.2, 'rgba(34,28,18,.8)');
    taperStroke(g, [296, 32], [286, 22], [274, 16], [262, 14], 2.2, 0.8, '#7c6742');
    taperStroke(g, [262, 46], [250, 52], [238, 52], [226, 60], 2.8, 1, 'rgba(34,28,18,.75)');
    taperStroke(g, [262, 46], [250, 52], [238, 52], [226, 60], 1.8, 0.7, '#7c6742');
    taperStroke(g, [332, 22], [326, 34], [318, 42], [306, 50], 2.6, 1, 'rgba(34,28,18,.75)');
    taperStroke(g, [332, 22], [326, 34], [318, 42], [306, 50], 1.6, 0.7, '#7c6742');

    // 叶片
    for (var i = 0; i < BRANCH_LEAVES.length; i++) {
      var L = BRANCH_LEAVES[i];
      paintLeaf(g, L[0], L[1], L[2], L[3], L[4], L[5], L[6]);
    }
  }

  /* ── 下方茶篓与雾云 ─────────────────────────────────────── */
  // 篓中茶叶：[x, y, deg, len, wid, shade, vein]
  var BASKET_LEAVES_BACK = [
    [124, 601, -148, 24, 7, 1, 0],
    [134, 600, -118, 28, 8, 1, 0],
    [145, 600, -90, 29, 8, 1, 0],
    [156, 600, -62, 28, 8, 1, 0],
    [167, 601, -32, 23, 7, 1, 0],
  ];
  var BASKET_LEAVES_MID = [
    [118, 602, -158, 22, 6.5, 0, 0],
    [130, 601, -128, 26, 7.5, 0, 0],
    [141, 601, -100, 28, 8, 0, 1],
    [152, 601, -80, 28, 8, 0, 1],
    [163, 601, -52, 26, 7.5, 0, 0],
    [173, 602, -22, 21, 6.5, 0, 0],
  ];
  var BASKET_LEAVES_FRONT = [
    [113, 602, 170, 22, 6.5, 0, 0],
    [121, 604, -140, 22, 6.5, 0, 0],
    [134, 604, -112, 23, 7, 0, 0],
    [146, 604, -90, 23, 7, 0, 0],
    [158, 604, -68, 23, 7, 0, 0],
    [170, 604, -38, 22, 6.5, 0, 0],
    [180, 603, 8, 20, 6, 0, 0],
  ];
  // 篓边与云上的散叶：[x, y, deg, len, wid, shade, vein]
  var GROUND_LEAVES = [
    [104, 647, 168, 24, 7.5, 0, 1],
    [192, 648, 18, 22, 7, 1, 0],
    [58, 640, 204, 26, 8, 0, 1],
    [84, 654, 136, 20, 6.5, 0, 0],
  ];

  // 篓身与茶叶（茶烟与涟漪改为运行时绘制，这里只画静态主体）
  function drawBasket(g) {
    g.save();
    // 底部阴影
    g.fillStyle = 'rgba(18,24,18,.5)';
    g.beginPath();
    g.ellipse(146, 646, 34, 6.5, 0, 0, Math.PI * 2);
    g.fill();

    // 篓身轮廓
    function bodyPath() {
      g.beginPath();
      g.moveTo(111, 604);
      g.bezierCurveTo(113, 624, 118, 641, 124, 647);
      g.quadraticCurveTo(146, 653, 168, 647);
      g.bezierCurveTo(174, 641, 179, 624, 181, 604);
      g.closePath();
    }
    var bodyGrad = g.createLinearGradient(111, 0, 181, 0);
    bodyGrad.addColorStop(0, '#d7b680');
    bodyGrad.addColorStop(0.45, '#b89460');
    bodyGrad.addColorStop(1, '#8d6e44');
    bodyPath();
    g.fillStyle = bodyGrad;
    g.fill();

    // 编织纹（裁剪在篓身内）
    g.save();
    bodyPath();
    g.clip();
    for (var ry = 608; ry <= 648; ry += 4.6) {
      g.strokeStyle = 'rgba(92,68,36,.38)';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(108, ry);
      g.quadraticCurveTo(146, ry + 5 + (ry - 604) * 0.06, 184, ry);
      g.stroke();
      g.strokeStyle = 'rgba(255,236,198,.22)';
      g.beginPath();
      g.moveTo(108, ry + 1.6);
      g.quadraticCurveTo(146, ry + 6.6 + (ry - 604) * 0.06, 184, ry + 1.6);
      g.stroke();
    }
    for (var vx = 114, ci = 0; vx <= 180; vx += 5.5, ci++) {
      var xBot = 146 + (vx - 146) * 0.74;
      g.strokeStyle = 'rgba(104,78,42,.42)';
      g.lineWidth = 1.4;
      g.setLineDash([4, 3.4]);
      g.lineDashOffset = ci % 2 ? 0 : 3.7;
      g.beginPath();
      g.moveTo(vx, 604);
      g.lineTo(xBot, 648);
      g.stroke();
      g.strokeStyle = 'rgba(255,240,206,.2)';
      g.lineWidth = 1.1;
      g.setLineDash([3.6, 3.8]);
      g.lineDashOffset = ci % 2 ? 3.7 : 0;
      g.beginPath();
      g.moveTo(vx + 0.8, 604);
      g.lineTo(xBot + 0.6, 648);
      g.stroke();
    }
    g.setLineDash([]);
    g.restore();

    // 篓口
    g.fillStyle = '#9a7a4c';
    g.beginPath();
    g.ellipse(146, 602, 37, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#4d3b25';
    g.beginPath();
    g.ellipse(146, 602, 31.5, 7.4, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(244,220,172,.65)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(146, 602, 35, 8.8, 0, Math.PI * 0.15, Math.PI * 0.85);
    g.stroke();
    g.beginPath();
    g.ellipse(146, 602, 35, 8.8, 0, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    g.restore();

    // 4) 篓中茶叶（后深 → 中 → 前亮）
    for (var j = 0; j < BASKET_LEAVES_BACK.length; j++) {
      var bl = BASKET_LEAVES_BACK[j];
      paintLeaf(g, bl[0], bl[1], bl[2], bl[3], bl[4], bl[5], bl[6]);
    }
    for (var k = 0; k < BASKET_LEAVES_MID.length; k++) {
      var ml = BASKET_LEAVES_MID[k];
      paintLeaf(g, ml[0], ml[1], ml[2], ml[3], ml[4], ml[5], ml[6]);
    }
    for (var f = 0; f < BASKET_LEAVES_FRONT.length; f++) {
      var fl = BASKET_LEAVES_FRONT[f];
      paintLeaf(g, fl[0], fl[1], fl[2], fl[3], fl[4], fl[5], fl[6]);
    }

    // 篓边与云上的散叶
    for (var m = 0; m < GROUND_LEAVES.length; m++) {
      var gl = GROUND_LEAVES[m];
      paintLeaf(g, gl[0], gl[1], gl[2], gl[3], gl[4], gl[5], gl[6]);
    }
  }

  /* ── 飘落叶片（优先用素材单片贴图，缺失则回退程序化） ─────── */
  var FALLING = [
    { x: 300, y: 190, len: 28, wid: 8, rot: 116, spin: 0.9, fall: 8, sway: 12, ph: 0.4, dark: 0, sprite: 'leaf_3.png' },
    { x: 64, y: 380, len: 28, wid: 8.5, rot: 204, spin: -0.8, fall: 7, sway: 10, ph: 2.2, dark: 1, sprite: 'leaf_1.png' },
    { x: 270, y: 452, len: 25, wid: 7.5, rot: 62, spin: 0.85, fall: 9, sway: 9, ph: 4.0, dark: 0, sprite: 'leaf_5.png' },
    { x: 56, y: 556, len: 27, wid: 8, rot: 150, spin: -0.75, fall: 7.5, sway: 11, ph: 1.3, dark: 0, sprite: 'leaf_4.png' },
    { x: 302, y: 566, len: 24, wid: 7, rot: 238, spin: 0.8, fall: 8, sway: 8, ph: 5.1, dark: 1, sprite: 'leaf_6.png' },
  ];

  var leafSprites = {};
  function getLeafSprite(file) {
    if (Object.prototype.hasOwnProperty.call(leafSprites, file)) return leafSprites[file];
    leafSprites[file] = null;
    var im = new Image();
    im.onload = function () { leafSprites[file] = im; };
    im.src = 'assets/' + file;
    return null;
  }

  function drawFalling(ctx, t) {
    for (var i = 0; i < FALLING.length; i++) {
      var f = FALLING[i];
      var y = ((f.y + t * 0.001 * f.fall) % 760) - 80;
      var alpha = Math.min(1, (y + 80) / 44, (680 - y) / 44);
      if (alpha <= 0.01) continue;
      var x = f.x + Math.sin(t * 0.0007 + f.ph) * f.sway;
      var rot = f.rot + Math.sin(t * 0.001 * f.spin + f.ph) * 16;
      ctx.save();
      ctx.globalAlpha = alpha;
      var spr = f.sprite ? getLeafSprite(f.sprite) : null;
      if (spr && spr.naturalWidth) {
        var w = f.len * 1.15;
        var h = w * spr.naturalHeight / spr.naturalWidth;
        ctx.translate(x, y);
        ctx.rotate(rot * DEG);
        ctx.drawImage(spr, -w / 2, -h / 2, w, h);
      } else {
        paintLeaf(ctx, x, y, rot, f.len, f.wid, f.dark, 0);
      }
      ctx.restore();
    }
  }

  /* ── 动态光晕 ───────────────────────────────────────────── */
  /* 金色细光柱：逐行绘制梭形，横向为细亮芯 + 外圈柔晕；
     纵向亮度与宽度都向中点收拢，上下两端渐细渐暗收成尖 */
  var STRANDS = [
    { x: 174, y0: 88, y1: 212, ph: 0.0 },
    { x: 254, y0: 315, y1: 453, ph: 2.1 },
  ];

  var beamSprite = null;
  function getBeamSprite() {
    if (beamSprite) return beamSprite;
    var SW = 96, SH = 256, CX = SW / 2, HALF = 34;
    var c = document.createElement('canvas');
    c.width = SW;
    c.height = SH;
    var g = c.getContext('2d');
    for (var y = 0; y < SH; y++) {
      var v = (y + 0.5) / SH;
      var k = Math.pow(Math.sin(Math.PI * v), 1.4);
      if (k <= 0.004) continue;
      var hw = HALF * Math.pow(k, 0.55);
      var hg = g.createLinearGradient(CX - hw, 0, CX + hw, 0);
      hg.addColorStop(0, 'rgba(255,188,92,0)');
      hg.addColorStop(0.18, 'rgba(255,192,98,' + (0.022 * k).toFixed(3) + ')');
      hg.addColorStop(0.32, 'rgba(255,200,112,' + (0.06 * k).toFixed(3) + ')');
      hg.addColorStop(0.42, 'rgba(255,214,140,' + (0.16 * k).toFixed(3) + ')');
      hg.addColorStop(0.46, 'rgba(255,230,176,' + (0.32 * k).toFixed(3) + ')');
      hg.addColorStop(0.48, 'rgba(255,246,214,' + (0.62 * k).toFixed(3) + ')');
      hg.addColorStop(0.52, 'rgba(255,246,214,' + (0.62 * k).toFixed(3) + ')');
      hg.addColorStop(0.54, 'rgba(255,230,176,' + (0.32 * k).toFixed(3) + ')');
      hg.addColorStop(0.58, 'rgba(255,214,140,' + (0.16 * k).toFixed(3) + ')');
      hg.addColorStop(0.68, 'rgba(255,200,112,' + (0.06 * k).toFixed(3) + ')');
      hg.addColorStop(0.82, 'rgba(255,192,98,' + (0.022 * k).toFixed(3) + ')');
      hg.addColorStop(1, 'rgba(255,188,92,0)');
      g.fillStyle = hg;
      g.fillRect(0, y, SW, 1);
    }
    beamSprite = c;
    return c;
  }

  function drawStrand(ctx, sp, t) {
    var pulse = 0.8 + 0.2 * Math.sin(t * 0.0019 + sp.ph);
    var drift = Math.sin(t * 0.0011 + sp.ph * 1.6) * 3;
    var top = sp.y0 + drift;
    var h = sp.y1 - sp.y0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = pulse * 1.0;
    ctx.drawImage(getBeamSprite(), sp.x - 44, top, 88, h);
    ctx.restore();
  }

  /* ── 小星芒 ───────────────────────────────────────────── */
  function drawStar(ctx, cx, cy, t) {
    var tw = 0.58 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.0021 + 0.6), 2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(cx, cy);

    // 光晕
    var halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
    halo.addColorStop(0, rgba(255, 246, 214, 0.5 * tw));
    halo.addColorStop(0.4, rgba(255, 214, 130, 0.18 * tw));
    halo.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    // 竖长芒 + 横短芒（单次渐变的细菱形）
    var rays = [
      { len: 27, w: 2.2, rot: 0, a: 1 },
      { len: 15, w: 1.8, rot: Math.PI / 2, a: 0.85 },
    ];
    for (var i = 0; i < rays.length; i++) {
      var R = rays[i];
      ctx.save();
      ctx.rotate(R.rot);
      var lg = ctx.createLinearGradient(0, -R.len, 0, R.len);
      lg.addColorStop(0, 'rgba(255,222,150,0)');
      lg.addColorStop(0.35, 'rgba(255,232,182,' + (0.5 * tw * R.a).toFixed(3) + ')');
      lg.addColorStop(0.5, 'rgba(255,252,240,' + (0.95 * tw * R.a).toFixed(3) + ')');
      lg.addColorStop(0.65, 'rgba(255,232,182,' + (0.5 * tw * R.a).toFixed(3) + ')');
      lg.addColorStop(1, 'rgba(255,222,150,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(0, -R.len);
      ctx.quadraticCurveTo(R.w, 0, 0, R.len);
      ctx.quadraticCurveTo(-R.w, 0, 0, -R.len);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 中心亮点
    var core = ctx.createRadialGradient(0, 0, 0, 0, 0, 4.5);
    core.addColorStop(0, rgba(255, 255, 250, Math.min(1, 0.95 * tw)));
    core.addColorStop(0.5, rgba(255, 240, 200, 0.55 * tw));
    core.addColorStop(1, 'rgba(255,226,160,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ── 柔和 S 形虚线光迹（自星芒出发向左弯、再回右、收向茶筐左上） ── */
  var TRAIL_PTS = [
    [242, 46], [189, 109], [167, 188], [175, 270],
    [200, 348], [200, 431], [171, 508], [133, 582],
  ];
  var trail = (function () {
    var pts = TRAIL_PTS;
    var per = 36;
    var samples = [];
    function cr(p0, p1, p2, p3, u) {
      var u2 = u * u;
      var u3 = u2 * u;
      return 0.5 * (2 * p1 + (-p0 + p2) * u +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
    }
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (var k = 0; k < per; k++) {
        var u = k / per;
        samples.push([
          cr(p0[0], p1[0], p2[0], p3[0], u),
          cr(p0[1], p1[1], p2[1], p3[1], u),
        ]);
      }
    }
    samples.push(pts[pts.length - 1]);
    var lens = [0];
    for (var j = 1; j < samples.length; j++) {
      var dx = samples[j][0] - samples[j - 1][0];
      var dy = samples[j][1] - samples[j - 1][1];
      lens.push(lens[j - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    return { pts: samples, lens: lens, total: lens[lens.length - 1] };
  })();

  function trailAt(s) {
    var lens = trail.lens;
    if (s <= 0) s = 0;
    if (s >= trail.total) s = trail.total;
    var lo = 0;
    var hi = lens.length - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (lens[mid] <= s) lo = mid;
      else hi = mid;
    }
    var seg = lens[hi] - lens[lo] || 1;
    var f = (s - lens[lo]) / seg;
    var p = trail.pts[lo];
    var q = trail.pts[hi];
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
  }

  function drawDashes(ctx, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var gap = 12;
    var dash = 6;
    var offset = (t * 0.011) % gap;
    var total = trail.total;
    for (var s = offset; s < total; s += gap) {
      var p = trailAt(s);
      var q = trailAt(Math.min(total, s + dash));
      var dx = q[0] - p[0];
      var dy = q[1] - p[1];
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len < 0.5) continue;
      // 首尾渐隐，中段缓慢呼吸
      var taper = Math.min(1, s / 30, (total - s) / 44);
      var a = (0.26 + 0.14 * (0.5 + 0.5 * Math.sin(t * 0.002 + s * 0.05))) * taper;
      if (a <= 0.01) continue;
      ctx.save();
      ctx.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.fillStyle = 'rgba(255,218,140,' + a.toFixed(3) + ')';
      roundRect(ctx, -len / 2, -1.05, len, 2.1, 1.05);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBaseGlow(ctx, t, x, y, rx, ry, alpha) {
    var k = 0.75 + 0.25 * Math.sin(t * 0.0016 + 0.5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    g.addColorStop(0, rgba(255, 222, 150, alpha * k));
    g.addColorStop(0.42, rgba(255, 196, 105, alpha * 0.45 * k));
    g.addColorStop(1, 'rgba(255,178,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ── 云雾：几朵蓬松云团，圆团叠成整朵剪影后整体模糊，烘成底图后缓慢漂移 ── */
  // 颜色按参考图取样：暖青灰雾色，云身比背景亮 45~60 级
  var WISP_COL = [190, 190, 152];

  // 64×64 云团剪影：实心圆团，稍带柔边；整团残影后面统一模糊
  function makeBlob(color) {
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, rgba(color[0], color[1], color[2], 1));
    rg.addColorStop(0.55, rgba(color[0], color[1], color[2], 1));
    rg.addColorStop(0.72, rgba(color[0], color[1], color[2], 0.95));
    rg.addColorStop(0.86, rgba(color[0], color[1], color[2], 0.62));
    rg.addColorStop(0.95, rgba(color[0], color[1], color[2], 0.22));
    rg.addColorStop(1, rgba(color[0], color[1], color[2], 0));
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  var BLOB = makeBlob(WISP_COL);

  // 一朵云由若干圆团 [x, y, 半径, 权重] 叠成：云底横排大团、云顶鼓小团、两侧拖淡尾。
  // 先把圆团叠成一整片云形，再经两级「缩小→放大」整体模糊：近级成柔边云身，远级成外圈淡霾。
  function bakeCloud(spec, dpr) {
    var puffs = spec.puffs;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (var i = 0; i < puffs.length; i++) {
      var rr = puffs[i][2] * 1.05;
      minX = Math.min(minX, puffs[i][0] - rr);
      maxX = Math.max(maxX, puffs[i][0] + rr);
      minY = Math.min(minY, puffs[i][1] - rr);
      maxY = Math.max(maxY, puffs[i][1] + rr);
    }
    var pad = 20;
    var ox = minX - pad, oy = minY - pad;
    var bw = maxX - minX + pad * 2, bh = maxY - minY + pad * 2;
    var over = 2;
    var kd = dpr / over;
    var cw = Math.max(1, Math.ceil(bw * kd)), ch = Math.max(1, Math.ceil(bh * kd));
    // 1) 云形剪影：圆团叠成一整片
    var sc = document.createElement('canvas');
    sc.width = cw; sc.height = ch;
    var sg = sc.getContext('2d');
    sg.setTransform(kd, 0, 0, kd, -ox * kd, -oy * kd);
    for (var b = 0; b < puffs.length; b++) {
      var q = puffs[b];
      sg.globalAlpha = q[3] == null ? 1 : q[3];
      sg.drawImage(BLOB, q[0] - q[2], q[1] - q[2], q[2] * 2, q[2] * 2);
    }
    function shrink(src, factor) {
      var tc = document.createElement('canvas');
      tc.width = Math.max(1, Math.ceil(cw / factor));
      tc.height = Math.max(1, Math.ceil(ch / factor));
      var tg = tc.getContext('2d');
      tg.imageSmoothingEnabled = true;
      tg.imageSmoothingQuality = 'high';
      tg.drawImage(src, 0, 0, tc.width, tc.height);
      return tc;
    }
    // 2) 两级模糊残影：近级柔边、远级外圈淡霾
    var soft = shrink(sc, 4);
    var mist = shrink(sc, 9);
    // 3) 合成到底图
    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    var alpha = spec.alpha == null ? 1 : spec.alpha;
    g.globalAlpha = Math.min(1, alpha * 0.15);
    g.drawImage(mist, 0, 0, cw, ch);
    g.globalAlpha = Math.min(1, alpha * 0.31);
    g.drawImage(soft, 0, 0, cw, ch);
    return {
      canvas: c, ox: ox, oy: oy, w: bw, h: bh,
      ph: spec.ph || 0,
      drift: spec.drift == null ? 3.5 : spec.drift,
      bob: spec.bob == null ? 1.5 : spec.bob,
    };
  }

  function drawWisp(ctx, w, t) {
    var dx = Math.sin(t * 0.00042 + w.ph) * w.drift +
      Math.sin(t * 0.00083 + w.ph * 2.1) * w.drift * 0.3;
    var dy = Math.sin(t * 0.00068 + w.ph * 1.7) * w.bob;
    var breathe = 0.82 + 0.18 * Math.sin(t * 0.00085 + w.ph * 1.3);
    ctx.save();
    ctx.globalAlpha = breathe;
    ctx.drawImage(w.canvas, w.ox + dx, w.oy + dy, w.w, w.h);
    ctx.restore();
  }

  // 顶部两朵云：左列左侧一朵、竹枝下方一朵，都在歌词与茶枝后面
  var TOP_WISPS = [
    { puffs: [
        [48, 89, 12], [68, 86, 16], [91, 88, 13], [110, 91, 9, 0.7],
        [58, 77, 10], [80, 75, 12], [100, 80, 8],
        [32, 92, 7, 0.55], [20, 95, 5, 0.4],
      ], alpha: 0.95, ph: 0.3, drift: 3.5, bob: 1.4 },
    { puffs: [
        [262, 52, 12], [282, 49, 16], [306, 51, 13], [326, 55, 9, 0.7],
        [272, 39, 10], [294, 37, 12], [312, 42, 8],
        [242, 56, 7, 0.55], [230, 59, 5, 0.4],
      ], alpha: 0.95, ph: 2.1, drift: 3.5, bob: 1.4 },
  ];

  // 底部三朵云：茶篓左侧一朵、右侧一大一小两朵，都在茶篓后面
  var BACK_WISPS = [
    { puffs: [
        [44, 633, 11], [64, 629, 15], [88, 633, 12], [104, 638, 8, 0.65],
        [54, 619, 9], [76, 617, 11], [94, 622, 8],
        [26, 640, 7, 0.55], [14, 646, 5, 0.4],
      ], alpha: 0.95, ph: 0.8, drift: 3.5, bob: 1.6 },
    { puffs: [
        [238, 616, 14], [262, 611, 19], [290, 613, 17], [316, 618, 13], [338, 624, 8, 0.65],
        [250, 597, 11], [274, 590, 14], [298, 594, 12], [318, 602, 8],
      ], alpha: 1, ph: 1.7, drift: 4, bob: 1.6 },
    { puffs: [
        [262, 648, 9], [286, 646, 11], [310, 648, 8], [326, 651, 5.5, 0.6],
        [276, 638, 7], [300, 639, 7],
      ], alpha: 0.9, ph: 3.9, drift: 4, bob: 1.4 },
  ];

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
    // 顶部多出的空间留给茶枝，避免元素裁切到窗口外
    var DW = 360;
    var DH = 680;
    var padX = (BASE_W - DW) / 2;
    var padY = BASE_H - DH;
    // 烘焙层按实际显示像素比出图（随舞台缩放），缩小后仍清晰
    var layerDpr = dpr * scale;
    // 图层向上多留一段，允许茶枝放在设计坐标 y<0 处而不被图层裁切
    var TOP_EXT = 80;
    var LH = DH + TOP_EXT;

    // 先程序化生成兜底层；PNG 素材加载成功后替换（assets/ 下放图即可生效）
    var branchTop = makeLayer(DW, LH, layerDpr, drawBranch, TOP_EXT);
    var basketBottom = makeLayer(DW, LH, layerDpr, drawBasket, TOP_EXT);
    // 浮金微尘（固定种子，只生成一次）：活动范围限定在中部内容框内
    //（约设计坐标 x 81..279、y 2..626，对齐歌词、光柱与茶枝所在区域）
    var P_X0 = 81, P_X1 = 279, P_Y0 = 2, P_Y1 = 626;
    var particles = [];
    (function () {
      var seed = 20261228;
      function rnd() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      for (var i = 0; i < 40; i++) {
        var roll = rnd();
        particles.push({
          x: P_X0 + 14 + rnd() * (P_X1 - P_X0 - 28),
          y: rnd() * (P_Y1 - P_Y0),
          sp: 3 + rnd() * 9,
          r: 0.55 + roll * roll * 2.1,
          ph: rnd() * Math.PI * 2,
          a: 0.32 + rnd() * 0.46,
        });
      }
    })();

    // 云雾底图按当前像素比烘一次，运行时只做整体漂移与呼吸
    var topWisps = TOP_WISPS.map(function (sp) { return bakeCloud(sp, layerDpr); });
    var backWisps = BACK_WISPS.map(function (sp) { return bakeCloud(sp, layerDpr); });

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

    // PNG 素材构图：右上茶枝一张；底部由嫩枝、茶篓、茶叶堆与散叶拼成一层。
    // 某组素材全部加载成功才替换对应兜底层，缺失时保持程序化兜底
    var TOP_ITEMS = [
      { file: 'branch.png', anchor: 'tr', x: 346, y: -74, w: 152 },
    ];
    var BOTTOM_ITEMS = [
      { file: 'basket.png', anchor: 'bc', x: 140, y: 670, w: 112, h: 90 },
      { file: 'sprig.png', anchor: 'bc', x: 90, y: 677, w: 50 },
      { file: 'leaf_4.png', anchor: 'c', x: 206, y: 666, w: 20, rot: 24 },
    ];

    function composeLayer(items, imgs) {
      var c = document.createElement('canvas');
      c.width = Math.round(DW * layerDpr);
      c.height = Math.round(LH * layerDpr);
      var g = c.getContext('2d');
      g.setTransform(layerDpr, 0, 0, layerDpr, 0, 0);
      g.translate(0, TOP_EXT);
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var img = imgs[i];
        var w = it.w;
        var h = it.h || w * img.naturalHeight / img.naturalWidth;
        if (it.anchor === 'tr') {
          g.drawImage(img, it.x - w, it.y, w, h);
        } else if (it.anchor === 'c') {
          g.save();
          g.translate(it.x, it.y);
          g.rotate((it.rot || 0) * DEG);
          g.drawImage(img, -w / 2, -h / 2, w, h);
          g.restore();
        } else {
          g.drawImage(img, it.x - w / 2, it.y - h, w, h);
        }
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
    loadLayerGroup(TOP_ITEMS, function (c) { branchTop = c; });
    loadLayerGroup(BOTTOM_ITEMS, function (c) { basketBottom = c; });

    function drawRipples(t) {
      var k = 0.75 + 0.25 * Math.sin(t * 0.0014 + 0.3);
      ctx.save();
      ctx.strokeStyle = rgba(210, 232, 246, 0.36 * k);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(140, 670, 82, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(210, 232, 246, 0.2 * k);
      ctx.beginPath();
      ctx.ellipse(140, 674, 58, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function blitRotated(layer, px, py, angle, dx, dy) {
      ctx.save();
      ctx.translate(px + (dx || 0), py + (dy || 0));
      ctx.rotate(angle);
      ctx.translate(-px, -py);
      ctx.drawImage(layer, 0, -TOP_EXT, DW, LH);
      ctx.restore();
    }

    function drawParticles(t) {
      ctx.save();
      // 粒子和光晕都裁在活动范围内，不溢到两侧空白
      ctx.beginPath();
      ctx.rect(P_X0, P_Y0, P_X1 - P_X0, P_Y1 - P_Y0);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      var span = P_Y1 - P_Y0;
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        var y = ((p.y - t * 0.001 * p.sp) % span + span) % span + P_Y0;
        var x = p.x + Math.sin(t * 0.0008 + p.ph) * 5;
        var a = p.a * (0.62 + 0.38 * Math.sin(t * 0.002 + p.ph));
        if (a <= 0.02) continue;
        var R = p.r * 4.6;
        var g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, rgba(255, 246, 212, Math.min(1, a * 1.2)));
        g.addColorStop(0.32, rgba(255, 208, 122, a * 0.55));
        g.addColorStop(1, 'rgba(255,190,90,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fill();
        // 中心亮核，确保缩放下仍是一粒清晰金点
        ctx.fillStyle = rgba(255, 252, 236, Math.min(1, a * 1.05));
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.5, p.r * 0.62), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function draw(t) {
      lastT = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.translate(offX, offY);
      ctx.scale(scale, scale);
      ctx.translate(padX, padY);

      // 1) 背景层光效：金色细光柱 + 虚线光迹 + 水面暖光 + 顶部茶烟（在茶枝后方）
      for (var i = 0; i < STRANDS.length; i++) drawStrand(ctx, STRANDS[i], t);
      drawDashes(ctx, t);
      drawBaseGlow(ctx, t, 146, 666, 80, 26, 0.5);
      for (var tw = 0; tw < topWisps.length; tw++) drawWisp(ctx, topWisps[tw], t);
      drawParticles(t);

      // 2) 上方茶枝（右上角探入，随微风摇曳：慢摆叠加细碎颤动与轻微起伏）
      var swayTop = Math.sin(t * 0.00052 + 0.8) * 0.036 +
        Math.sin(t * 0.00145 + 2.3) * 0.012;
      var liftTop = Math.sin(t * 0.00095 + 1.1) * 1.6;
      blitRotated(branchTop, 346, -72, swayTop, 0, liftTop);

      // 3) 飘落的叶片
      drawFalling(ctx, t);

      // 4) 下方：茶烟云带 + 涟漪 + 茶篓 + 底部暖光
      for (var bw = 0; bw < backWisps.length; bw++) drawWisp(ctx, backWisps[bw], t);
      drawRipples(t);
      var swayBot = Math.sin(t * 0.00045 + 2) * 0.006;
      blitRotated(basketBottom, 140, 664, swayBot, 0, 0);
      drawBaseGlow(ctx, t, 142, 670, 62, 18, 0.32);

      // 5) 小星芒（茶枝下方蓝点位置）
      drawStar(ctx, 234, 46, t);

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
      branchTop = null;
      basketBottom = null;
    }

    return {
      W: W, H: H, canvas: canvas,
      start: start, stop: stop, destroy: destroy, draw: draw,
      get frames() { return frames; },
      get time() { return lastT; },
      get disposed() { return disposed; },
    };
  }

  // 沙盒工具：把程序化兜底层导出为单张透明底 PNG，供 assets/ 占位或参考
  function renderAsset(name, W, H, dpr) {
    W = W || 360;
    H = H || 680;
    dpr = dpr || 2;
    return makeLayer(W, H, dpr, name === 'basket' ? drawBasket : drawBranch);
  }

  window.INK_SCENE = { create: create, renderAsset: renderAsset };
})();
