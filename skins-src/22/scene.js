/* 港式怀旧 · 透明元素场景层（Canvas 2D + PNG 素材）
   只画元素+歌词，不铺整窗背景：中部偏上铺一层柔焦暖光晕（右下胶片下方再叠一层暖光池），
   左侧倾斜的复古磁带 PNG（双卷轴随播放转动），一条 35mm 胶片从磁带下方蜿蜒向右（画格是暖褐老照片小景），
   右端叠着几张老照片 PNG 与留声机 PNG（播放时轻微浮动）；
   前后关系按参考图：光晕 → 老照片 → 留声机 → 胶片（压住照片下沿与留声机底座）→ 浮尘/点光晕 → 磁带最前；
   其余区域保持透明，透出直播画面。 */
(function () {
  'use strict';

  var DW = 1024, DH = 352;

  function rgba(r, g, b, a) {
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (Math.round(a * 1000) / 1000) + ')';
  }

  function rr(g, x, y, w, h, r) {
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

  function seeded(seed) {
    return function () {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  /* ── 35mm 胶片层（从磁带下方蜿蜒向右） ──────────────────── */
  function catmull(P, step) {
    var out = [];
    for (var i = 0; i < P.length - 1; i++) {
      var p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      var segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      var n = Math.max(2, Math.ceil(segLen / step));
      for (var k = 0; k < n; k++) {
        var t = k / n, t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
        });
      }
    }
    out.push({ x: P[P.length - 1][0], y: P[P.length - 1][1] });
    return out;
  }

  /* 画格内 24×27 的暖褐老照片小景（5 种镜头循环） */
  function frameMiniScene(g, k) {
    var base = g.createLinearGradient(0, -13.5, 0, 13.5);
    base.addColorStop(0, '#ecdcbc');
    base.addColorStop(1, '#cfb489');
    g.fillStyle = base;
    g.fillRect(-12, -13.5, 24, 27);

    var m = k % 5, i, j, lg, gr;
    if (m === 0) {
      // 海港帆船
      g.fillStyle = 'rgba(250,236,206,.95)';
      g.beginPath(); g.arc(4.5, -6.5, 3.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(122,92,58,.55)';
      g.beginPath();
      g.moveTo(-12, -1); g.lineTo(-6, -4); g.lineTo(-1, -1.5); g.lineTo(5, -3.5);
      g.lineTo(12, -0.5); g.lineTo(12, 2); g.lineTo(-12, 2); g.closePath(); g.fill();
      gr = g.createLinearGradient(0, 1.5, 0, 13.5);
      gr.addColorStop(0, 'rgba(150,116,74,.9)');
      gr.addColorStop(1, 'rgba(92,66,38,.96)');
      g.fillStyle = gr; g.fillRect(-12, 1.5, 24, 12);
      g.fillStyle = '#33241a';
      g.beginPath(); g.moveTo(-8.5, 2.5); g.lineTo(1.5, 2.5); g.lineTo(3, 5.8); g.lineTo(-7, 5.8); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-5.5, 2); g.quadraticCurveTo(-6.5, -5, -3.5, -8.5); g.lineTo(-2.2, 2); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-0.5, 2); g.quadraticCurveTo(0.6, -4, 2.8, -6.5); g.lineTo(2.6, 2); g.closePath(); g.fill();
      g.fillStyle = 'rgba(40,28,18,.5)';
      g.fillRect(-7, 6.6, 8, 1.4); g.fillRect(-5.5, 8.8, 5, 1.2);
      g.fillStyle = 'rgba(246,232,204,.5)';
      g.fillRect(3.5, 4, 4, 0.9); g.fillRect(5, 8, 3.5, 0.8);
    } else if (m === 1) {
      // 骑楼街灯
      g.fillStyle = '#4a3523';
      g.fillRect(-12, -13.5, 7.5, 21);
      g.fillRect(2.5, -13.5, 9.5, 19);
      g.fillStyle = 'rgba(247,226,184,.8)';
      for (i = 0; i < 3; i++) {
        g.fillRect(-10.5, -10.5 + i * 5, 1.7, 2.4);
        g.fillRect(5, -11 + i * 5, 1.7, 2.4);
        g.fillRect(8.5, -11 + i * 5, 1.7, 2.4);
      }
      gr = g.createLinearGradient(0, 6, 0, 13.5);
      gr.addColorStop(0, '#a98a5e');
      gr.addColorStop(1, '#6e5434');
      g.fillStyle = gr; g.fillRect(-12, 6.5, 24, 7);
      g.strokeStyle = '#2c1f14';
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(-0.5, 13); g.lineTo(-0.5, -5.5); g.stroke();
      g.beginPath(); g.moveTo(-0.5, -5.5); g.quadraticCurveTo(-0.5, -8.2, 1.4, -8); g.stroke();
      lg = g.createRadialGradient(1.6, -8.2, 0.3, 1.6, -8.2, 4.6);
      lg.addColorStop(0, 'rgba(255,238,196,.95)');
      lg.addColorStop(0.35, 'rgba(255,214,150,.55)');
      lg.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = lg; g.beginPath(); g.arc(1.6, -8.2, 4.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff2cf'; g.beginPath(); g.arc(1.6, -8.2, 1.25, 0, Math.PI * 2); g.fill();
    } else if (m === 2) {
      // 蒸汽客轮
      g.fillStyle = 'rgba(210,184,144,.7)';
      g.fillRect(-12, -13.5, 24, 12);
      g.fillStyle = 'rgba(236,222,196,.8)';
      g.beginPath(); g.arc(-0.5, -11.5, 2.1, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(1.8, -12.8, 1.6, 0, Math.PI * 2); g.fill();
      gr = g.createLinearGradient(0, 0.5, 0, 13.5);
      gr.addColorStop(0, '#9d7c52');
      gr.addColorStop(1, '#5c432a');
      g.fillStyle = gr; g.fillRect(-12, 0.5, 24, 13);
      g.fillStyle = '#2e2117';
      g.beginPath(); g.moveTo(-10, 0.2); g.lineTo(9.5, 0.2); g.lineTo(8.2, 3.2); g.lineTo(-8.6, 3.2); g.closePath(); g.fill();
      g.fillStyle = '#c9ac80'; g.fillRect(-7.5, -1.8, 14.5, 2);
      g.fillStyle = '#3a2a1c'; g.fillRect(-7.5, -1.1, 14.5, 0.7);
      g.fillStyle = '#241a12'; g.fillRect(-2.6, -5.6, 2.2, 4.2); g.fillRect(1.4, -5.6, 2.2, 4.2);
      g.fillStyle = '#d9c19a'; g.fillRect(-2.6, -4.9, 2.2, 0.8); g.fillRect(1.4, -4.9, 2.2, 0.8);
      g.fillStyle = 'rgba(240,226,198,.45)';
      g.fillRect(-9.5, 4.2, 6, 0.9); g.fillRect(-6, 6.4, 9, 0.8);
    } else if (m === 3) {
      // 街市电车：两侧骑楼退开留边，电车居中、轨道收在路面内
      g.fillStyle = '#5a432c';
      g.fillRect(-10.2, -9.5, 4.6, 11.2);
      g.fillRect(5.2, -8.2, 5, 9.9);
      g.fillStyle = 'rgba(247,228,188,.8)';
      for (j = 0; j < 3; j++) {
        g.fillRect(-9.2, -8 + j * 3.4, 1.4, 1.9);
        g.fillRect(6.4, -7 + j * 3.1, 1.4, 1.9);
        g.fillRect(8.8, -7 + j * 3.1, 1.4, 1.9);
      }
      gr = g.createLinearGradient(0, 1.6, 0, 13.5);
      gr.addColorStop(0, '#b39468');
      gr.addColorStop(1, '#715636');
      g.fillStyle = gr; g.fillRect(-12, 1.6, 24, 11.9);
      // 轨道（收在路面内，不碰画格下边）
      g.strokeStyle = 'rgba(44,32,20,.65)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(-1.4, 5.4); g.lineTo(-3.4, 11);
      g.moveTo(1.4, 5.4); g.lineTo(3.4, 11);
      g.stroke();
      // 电车：车顶 + 三扇亮窗 + 腰线 + 底梁
      g.fillStyle = '#2f2216';
      g.fillRect(-4.6, -3.4, 9.2, 7.4);
      g.fillRect(-4.0, -4.2, 8, 0.9);
      g.fillStyle = '#f6e3ba';
      g.fillRect(-3.7, -2.4, 2.5, 2.5);
      g.fillRect(-1.0, -2.4, 2.5, 2.5);
      g.fillRect(1.7, -2.4, 2.3, 2.5);
      g.fillStyle = '#b9843f';
      g.fillRect(-4.0, 0.7, 8, 1.3);
      g.fillStyle = '#241a12';
      g.fillRect(-4.9, 3.7, 9.8, 1.2);
      g.fillStyle = 'rgba(30,20,12,.55)';
      g.beginPath(); g.ellipse(0, 5.4, 5.2, 0.9, 0, 0, Math.PI * 2); g.fill();
    } else {
      // 月夜海港
      gr = g.createLinearGradient(0, -13.5, 0, 2);
      gr.addColorStop(0, '#b69566');
      gr.addColorStop(1, '#8d6c45');
      g.fillStyle = gr; g.fillRect(-12, -13.5, 24, 16);
      g.fillStyle = 'rgba(250,238,210,.95)';
      g.beginPath(); g.arc(-3.5, -7.5, 2.9, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(70,50,30,.85)';
      g.beginPath();
      g.moveTo(-12, 2); g.lineTo(-7, -1.5); g.lineTo(-2, 0.5); g.lineTo(3, -2.5);
      g.lineTo(9, -0.5); g.lineTo(12, 1.5); g.lineTo(12, 3); g.lineTo(-12, 3); g.closePath(); g.fill();
      gr = g.createLinearGradient(0, 2, 0, 13.5);
      gr.addColorStop(0, '#6f5334');
      gr.addColorStop(1, '#3d2c1b');
      g.fillStyle = gr; g.fillRect(-12, 2.2, 24, 11.3);
      g.fillStyle = 'rgba(250,236,206,.65)';
      g.fillRect(-5.2, 3.6, 3.4, 0.9); g.fillRect(-4.6, 5.8, 2.4, 0.8); g.fillRect(-5, 8, 1.8, 0.8);
      g.fillStyle = '#221810';
      g.beginPath(); g.moveTo(3, 5.2); g.lineTo(9.5, 5.2); g.lineTo(8.6, 7); g.lineTo(3.8, 7); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(5.4, 5); g.lineTo(6.8, 0.6); g.lineTo(7.4, 5); g.closePath(); g.fill();
    }

    // 老照片暗角 + 细边
    var vg = g.createRadialGradient(0, 0, 4, 0, 0, 17);
    vg.addColorStop(0, 'rgba(40,26,14,0)');
    vg.addColorStop(0.72, 'rgba(40,26,14,.06)');
    vg.addColorStop(1, 'rgba(30,19,10,.42)');
    g.fillStyle = vg;
    g.fillRect(-12, -13.5, 24, 27);
    g.strokeStyle = 'rgba(58,38,20,.5)';
    g.lineWidth = 1;
    g.strokeRect(-11.5, -13, 23, 26);
  }

  function bakeFilm(dpr) {
    var c = document.createElement('canvas');
    c.width = Math.round(DW * dpr);
    c.height = Math.round(DH * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 中心线按参考图逐列采样（齿孔配对定中心）平滑拟合，误差 < 0.2px
    var pts = catmull([
      [124, 199.5], [150, 213.2], [180, 227.7], [205, 238.6], [236, 250.6], [270, 262.0],
      [305, 270.8], [345, 275.2], [390, 274.3], [440, 269.9], [495, 265.4], [545, 265.4],
      [590, 268.8], [630, 273.1], [670, 277.5], [710, 280.6], [745, 281.0], [780, 278.3],
      [815, 273.7], [850, 269.1], [885, 266.2], [920, 266.3], [955, 268.4], [990, 271.6],
      [1025, 274.9], [1052, 277.5],
    ], 4);
    var n = pts.length;
    var i;
    for (i = 0; i < n; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      var tx = b.x - a.x, ty = b.y - a.y;
      var tl = Math.hypot(tx, ty) || 1;
      pts[i].tx = tx / tl;
      pts[i].ty = ty / tl;
      pts[i].nx = -ty / tl;
      pts[i].ny = tx / tl;
    }
    var hw = 22;

    function edgeStrip(sign, dy) {
      g.beginPath();
      for (var j = 0; j < n; j++) {
        var p = pts[j];
        var x = p.x + p.nx * hw * sign;
        var y = p.y + p.ny * hw * sign + dy;
        if (j === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
    }
    function ribbon(dy) {
      var j;
      g.beginPath();
      for (j = 0; j < n; j++) {
        var p = pts[j];
        var x = p.x + p.nx * hw, y = p.y + p.ny * hw + dy;
        if (j === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      for (j = n - 1; j >= 0; j--) {
        var q = pts[j];
        g.lineTo(q.x - q.nx * hw, q.y - q.ny * hw + dy);
      }
      g.closePath();
    }

    // 投影
    g.save();
    g.fillStyle = 'rgba(0,0,0,.30)';
    ribbon(5);
    g.fill();
    g.restore();

    // 片基
    ribbon(0);
    var base = g.createLinearGradient(0, 234, 0, 314);
    base.addColorStop(0, '#261710');
    base.addColorStop(0.5, '#190f0b');
    base.addColorStop(1, '#21130d');
    g.fillStyle = base;
    g.fill();

    // 弧长表
    var acc = [0];
    for (i = 1; i < n; i++) {
      acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    var total = acc[n - 1];
    /* 按弧长取点：二分查找、无共享游标，画格与齿孔两轮都可从 s=0 起独立调用 */
    function at(s) {
      if (s < 0) s = 0;
      if (s > total) s = total;
      var lo = 0, hi = n - 1;
      while (hi - lo > 1) {
        var mid = (lo + hi) >> 1;
        if (acc[mid] <= s) lo = mid; else hi = mid;
      }
      var a0 = acc[lo], a1 = acc[hi];
      var t = a1 > a0 ? (s - a0) / (a1 - a0) : 0;
      var p0 = pts[lo], p1 = pts[hi];
      return {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
        nx: p0.nx + (p1.nx - p0.nx) * t,
        ny: p0.ny + (p1.ny - p0.ny) * t,
        tx: p0.tx + (p1.tx - p0.tx) * t,
        ty: p0.ty + (p1.ty - p0.ty) * t,
      };
    }

    // 画格：缩在上下齿孔排之间，四周留出片基（不压齿孔）；比例按参考图 26×24、节距 36
    var fw = 13, fh = 12;
    var s, p, k = 0;
    for (s = 30; s < total - 16; s += 36) {
      p = at(s);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.atan2(p.ty, p.tx));
      g.save();
      rr(g, -fw, -fh, fw * 2, fh * 2, 2);
      g.clip();
      g.scale(fw / 12, fh / 13.5);
      frameMiniScene(g, k);
      g.restore();
      rr(g, -fw, -fh, fw * 2, fh * 2, 2);
      g.lineWidth = 1.2;
      g.strokeStyle = 'rgba(16,9,6,.85)';
      g.stroke();
      g.lineWidth = 0.6;
      g.strokeStyle = 'rgba(255,220,170,.16)';
      g.stroke();
      g.restore();
      k++;
    }

    // 齿孔
    for (s = 7; s < total - 5; s += 8.4) {
      p = at(s);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.atan2(p.ty, p.tx));
      for (var side = -1; side <= 1; side += 2) {
        rr(g, -2.2, side * (hw - 4.8) - 2.6, 4.4, 5.2, 1.3);
        g.fillStyle = 'rgba(247,229,196,.70)';
        g.fill();
      }
      g.restore();
    }

    // 两侧片边高光
    g.lineWidth = 1.1;
    g.strokeStyle = 'rgba(233,176,106,.42)';
    for (var sg = -1; sg <= 1; sg += 2) {
      edgeStrip(sg, 0);
      g.stroke();
    }
    return c;
  }

  /* ── 暖调浮尘 + 胶片附近的柔焦光晕 ───────────────────────── */
  /* 浮尘也收在胶片附近（y 232..310，歌词区下方），不再飘到歌词后面 */
  var DUST = [];
  (function () {
    var rnd = seeded(20261230);
    for (var i = 0; i < 18; i++) {
      var dx = 28 + rnd() * 968;
      var dy = 232 + rnd() * 78;
      if (dx > 190 && dx < 830 && dy < 256) dy = 256 + rnd() * 52;
      DUST.push({
        x: dx,
        y: dy,
        sp: 2.5 + rnd() * 5,
        sway: 4 + rnd() * 7,
        r: 0.7 + rnd() * 1.5,
        ph: rnd() * Math.PI * 2,
        a: 0.08 + rnd() * 0.16,
      });
    }
  })();

  function drawDust(g, t) {
    for (var i = 0; i < DUST.length; i++) {
      var p = DUST[i];
      var y;
      if (p.x > 190 && p.x < 830) {
        // 歌词段下方的浮尘向上漂到 y=224 后回绕，不进入歌词区
        y = ((p.y - 256 - t * 0.001 * p.sp) % 54 + 54) % 54 + 256;
      } else {
        y = ((p.y - 232 - t * 0.001 * p.sp) % 78 + 78) % 78 + 232;
      }
      var x = p.x + Math.sin(t * 0.0006 + p.ph) * p.sway;
      var a = p.a * (0.65 + 0.35 * Math.sin(t * 0.0016 + p.ph));
      if (a <= 0.02) continue;
      g.beginPath();
      g.arc(x, y, p.r, 0, Math.PI * 2);
      g.fillStyle = rgba(255, 210, 150, a);
      g.fill();
    }
  }

  /* ── 背景光晕（主光晕 + 右下光池）与点光晕 ─────────────────── */
  /* 压扁的椭圆：主光晕罩住歌词行 (505,130)、500×118、峰值 0.46；右下光池 (800,278)、222×50、峰值 0.36；
     两个椭圆都完整落在 1024×352 画布内、外层渐隐到 0，窗口边缘不会出现截断线 */
  var HALO = [
    { x: 505, y: 130, rx: 500, ry: 118, stops: [[0, 0.46], [0.15, 0.423], [0.3, 0.331], [0.45, 0.221], [0.6, 0.123], [0.75, 0.059], [0.9, 0.024], [1, 0]] },
    { x: 800, y: 278, rx: 222, ry: 50, stops: [[0, 0.36], [0.15, 0.332], [0.3, 0.259], [0.45, 0.172], [0.6, 0.096], [0.75, 0.046], [0.9, 0.019], [1, 0]] },
  ];

  function drawHalo(g) {
    for (var i = 0; i < HALO.length; i++) {
      var h = HALO[i];
      g.save();
      g.translate(h.x, h.y);
      g.scale(h.rx, h.ry);
      var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (var j = 0; j < h.stops.length; j++) {
        gr.addColorStop(h.stops[j][0], rgba(255, 180, 115, h.stops[j][1]));
      }
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  /* 点光晕：坐标/大小/亮度按参考图分布——左上 4 点、顶中与右上 2 点、
     磁带右侧与胶片出口一簇、歌词下方 4 处、右侧照片/留声机周围一簇；均柔焦圆晕、无星芒 */
  var GLOWS = [
    [116, 57, 8, 0.40], [149, 57, 5, 0.80], [105, 77, 4, 0.30], [150.5, 76, 5.5, 0.70],
    [332, 62, 6, 0.25], [748, 44, 5, 0.55],
    [221, 195, 5, 0.42], [233, 192.5, 6, 0.70], [249, 214, 7.5, 0.72], [272, 224, 6.5, 0.95],
    [295, 239, 6, 0.72], [234, 221, 5, 0.35],
    [345, 232, 4.5, 0.28], [356, 229.5, 6, 0.70], [514, 222.5, 9, 0.46],
    [593, 198, 4.5, 0.26], [594, 230, 4.5, 0.30], [654, 218, 5.5, 0.42], [661, 246, 5, 0.38],
    [677, 235.5, 8.5, 0.88], [752, 179.5, 5.5, 0.60],
    [806, 70, 6, 0.62], [802, 97, 6, 0.30], [959, 112, 10, 0.34], [991, 93, 5, 0.32],
    [996.5, 112, 6, 0.65], [1000, 194.5, 6, 0.68], [1000, 234, 7, 0.36],
  ].map(function (d, i) {
    var rnd = seeded(20261232 + i * 97);
    return {
      x: d[0], y: d[1], r: d[2], a: d[3],
      sway: 1.2 + rnd() * 2.2,
      ph: rnd() * Math.PI * 2,
    };
  });

  function drawGlow(g, t) {
    for (var i = 0; i < GLOWS.length; i++) {
      var p = GLOWS[i];
      var x = p.x + Math.sin(t * 0.00045 + p.ph) * p.sway;
      var y = p.y + Math.sin(t * 0.0007 + p.ph * 1.7) * 1.6;
      var al = Math.min(0.98, p.a * 1.5) * (0.72 + 0.28 * Math.sin(t * 0.0011 + p.ph));
      if (al <= 0.02) continue;
      var R = p.r * 1.1;
      var gr = g.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, rgba(255, 228, 176, al));
      gr.addColorStop(0.18, rgba(255, 218, 160, al * 0.74));
      gr.addColorStop(0.42, rgba(255, 208, 140, al * 0.38));
      gr.addColorStop(0.72, rgba(255, 196, 124, al * 0.12));
      gr.addColorStop(1, rgba(255, 190, 115, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fill();
    }
  }

  /* ── 素材布局（设计坐标 1024×352） ───────────────────────── */
  // 磁带 PNG：560×368，卷轴圆心与补丁半径按素材宽高归一化，用于叠加转动（位置/大小按参考图）
  var CASSETTE = {
    src: 'assets/cassette.png',
    w: 175,
    cx: 117.5, cy: 190.5,
    rot: -7 * Math.PI / 180,
    reels: [
      { x: 0.30679, y: 0.49049, r: 0.07143 },
      { x: 0.68661, y: 0.49049, r: 0.07143 },
    ],
  };
  // 右端旧时光物件：老照片堆与留声机（素材已裁到内容外框，中心即锚点；位置/大小按参考图）
  var PROPS = {
    oldphotos: {
      src: 'assets/oldphotos.png',
      w: 102, cx: 850, cy: 222,
      ax: 0.5, ay: 0.5,
      bob: 0.8,
    },
    gramophone: {
      src: 'assets/gramophone.png',
      w: 146, cx: 925, cy: 160,
      ax: 0.5, ay: 0.5,
      sway: 0.006, bob: 1.0,
    },
  };

  function drawCassette(g, img, spin, tilt, bob) {
    var w = CASSETTE.w;
    var h = w * img.height / img.width;
    g.save();
    g.translate(CASSETTE.cx, CASSETTE.cy + bob);
    g.rotate(CASSETTE.rot + tilt);

    // 机身投影 + 素材本体
    g.save();
    g.shadowColor = 'rgba(0,0,0,.55)';
    g.shadowBlur = 16;
    g.shadowOffsetY = 7;
    g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();

    // 卷轴转动：在圆槽内旋转以卷轴盖为圆心的圆形补丁（播放时 spin 持续累加）
    for (var i = 0; i < CASSETTE.reels.length; i++) {
      var rl = CASSETTE.reels[i];
      var cx = -w / 2 + rl.x * w;
      var cy = -h / 2 + rl.y * h;
      g.save();
      g.beginPath();
      g.arc(cx, cy, rl.r * w, 0, Math.PI * 2);
      g.clip();
      g.translate(cx, cy);
      g.rotate(spin);
      g.drawImage(img, -rl.x * w, -rl.y * h, w, h);
      g.restore();
    }
    g.restore();
  }

  function drawOldPhotos(g, img, t) {
    var P = PROPS.oldphotos;
    var w = P.w, h = w * img.height / img.width;
    var bob = Math.sin(t * 0.0007 + 1.9) * P.bob;
    g.save();
    g.translate(P.cx, P.cy + bob);
    g.shadowColor = 'rgba(0,0,0,.5)';
    g.shadowBlur = 12;
    g.shadowOffsetY = 5;
    g.drawImage(img, -P.ax * w, -P.ay * h, w, h);
    g.restore();
  }

  function drawGramophone(g, img, t) {
    var P = PROPS.gramophone;
    var w = P.w, h = w * img.height / img.width;
    var rot = Math.sin(t * 0.00052 + 2.1) * P.sway;
    var bob = Math.sin(t * 0.0008 + 0.3) * P.bob;
    g.save();
    g.translate(P.cx, P.cy + bob);
    g.rotate(rot);
    g.shadowColor = 'rgba(0,0,0,.5)';
    g.shadowBlur = 12;
    g.shadowOffsetY = 5;
    g.drawImage(img, -P.ax * w, -P.ay * h, w, h);
    g.restore();
  }

  /* ── 场景工厂 ───────────────────────────────────────────── */
  function create(canvas, W, H) {
    W = W || DW;
    H = H || DH;
    var ctx = canvas.getContext('2d');
    var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    var scale = Math.min(W / DW, H / DH);
    var offX = (W - DW * scale) / 2;
    var offY = (H - DH * scale) / 2;
    var filmLayer = bakeFilm(dpr * scale);

    var raf = 0;
    var t0 = performance.now();
    var lastT = 0;
    var lastNow = 0;
    var frames = 0;
    var disposed = false;
    var paused = false;
    var reduce = false;
    var playing = false;
    var spin = 0;
    try {
      reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduce = false; }

    // 素材异步加载；全部落定（成功或失败）后 ready 为 true
    var imgs = { cassette: null, gramophone: null, oldphotos: null };
    var pending = 3;
    function loadImg(key, src) {
      var img = new Image();
      var done = false;
      function settle(ok) {
        if (done) return;
        done = true;
        if (!disposed && ok) imgs[key] = img;
        pending--;
        if (reduce && !disposed) draw(lastT);
      }
      img.onload = function () { settle(true); };
      img.onerror = function () { settle(false); };
      img.src = src;
    }
    loadImg('cassette', CASSETTE.src);
    loadImg('gramophone', PROPS.gramophone.src);
    loadImg('oldphotos', PROPS.oldphotos.src);

    function draw(t) {
      lastT = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.translate(offX, offY);
      ctx.scale(scale, scale);

      drawHalo(ctx);
      if (imgs.oldphotos) drawOldPhotos(ctx, imgs.oldphotos, t);
      if (imgs.gramophone) drawGramophone(ctx, imgs.gramophone, t);
      ctx.drawImage(filmLayer, 0, 0, DW, DH);
      drawDust(ctx, t);
      drawGlow(ctx, t);
      if (imgs.cassette) {
        var tilt = Math.sin(t * 0.00037 + 0.5) * 0.007;
        var bob = Math.sin(t * 0.0009 + 1.1) * 1.2;
        drawCassette(ctx, imgs.cassette, spin, tilt, bob);
      }
      frames++;
    }

    function loop(now) {
      raf = 0;
      if (disposed || paused) return;
      var dt = lastNow ? Math.min(48, Math.max(0, now - lastNow)) : 16;
      lastNow = now;
      if (playing) spin += dt * 0.0022;
      draw(now - t0);
      if (!reduce) raf = requestAnimationFrame(loop);
    }

    function start() {
      if (disposed) return;
      if (reduce) { draw(lastT); return; }
      if (!raf) raf = requestAnimationFrame(loop);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      lastNow = 0;
    }

    function setPlaying(v) {
      v = !!v;
      if (playing === v) return;
      playing = v;
      if (reduce) draw(lastT);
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
      filmLayer = null;
      imgs.cassette = imgs.gramophone = imgs.oldphotos = null;
      DUST.length = 0;
      GLOWS.length = 0;
    }

    return {
      W: W, H: H, canvas: canvas,
      start: start, stop: stop, destroy: destroy, draw: draw, setPlaying: setPlaying,
      get frames() { return frames; },
      get time() { return lastT; },
      get disposed() { return disposed; },
      get ready() { return pending === 0; },
    };
  }

  window.HK_SCENE = { create: create };
})();
