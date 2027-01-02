/* 雾光显影 · 背景雾层与光晕点（Canvas 2D）
   整窗铺满白雾：静态灰白底面 + 细颗粒，雾体改为程序化云絮贴图（fBm 域扭曲烘焙）：
   - 锚定雾底片：左右对称的亮雾与暗云、中下薄亮雾，缓慢漂移摇摆并呼吸；
   - 漂移雾团：亮 / 暗两类云絮持续生成，缓缓上升并左右轻摆，彼此叠加出连续浓淡；
   - 雾层画在半分辨率离屏层再放大合成，既省开销也把颗粒揉成雾感；
   - 上下左右四边用渐隐蒙版 destination-in 淡出透明，窗口边缘没有硬截断感；
   雾中散布光晕点：细小星点 + 柔焦圆斑 + 少数大号淡光斑，缓慢漂移与呼吸闪烁。
   只画背景，不画歌词（歌词由 skin.js 的 DOM 层负责）。 */
(function () {
  'use strict';

  var DW = 1080, DH = 300;
  var TAU = Math.PI * 2;

  var SMOKE_SS = 0.5;      // 雾层离屏分辨率系数
  var CLOUD_TEX = 192;     // 云絮贴图边长（px）
  var CLOUD_VARIANTS = 5;  // 亮 / 暗各 5 张云絮贴图
  var PREWARM_MS = 26000;  // 启动前先空跑，让首帧就铺满雾
  var PREWARM_STEP = 100;
  var SMOKE_SPEED = 1.8;   // 雾团漂移速度系数（相对基础参数）
  var DECEL = 0.40;        // 上升减速比例（0 不减速，1 寿命末停住）
  var TRAVEL_K = 1 - DECEL * 2 / 3; // 实际位移 = 初速 × 寿命 × TRAVEL_K

  var LIGHT_FOG = [252, 253, 255];
  var DARK_FOG = [34, 37, 42];

  // 四边渐隐宽度（设计坐标 px）：在窗口边缘把雾压回 0；雾团本体由遮罩噪声决定，这里只负责收边
  var FADE_TOP = 64, FADE_BOTTOM = 56, FADE_LEFT = 120, FADE_RIGHT = 120;
  // 整体透明度（0–1）：雾层中心乘上该系数；要高到近实才能压住背后的直播画面、显出白雾感，
  // 边缘与絮片仍由遮罩的噪声孔洞透出透明
  var OVERALL_ALPHA = 0.96;
  // 云团遮罩的噪声频率：越大团块越碎小，越小团块越舒展
  var HAZE_NOISE_F = 4.4;
  // 整体左右翻转（镜像当前完整画面，不改变雾量对比）：true 时雾层/光晕点/遮罩全部水平镜像
  var FLIP_X = true;

  function rgba(r, g, b, a) {
    a = a < 0 ? 0 : (a > 1 ? 1 : a);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (Math.round(a * 1000) / 1000) + ')';
  }
  function gray(v) {
    v = Math.round(v < 0 ? 0 : (v > 255 ? 255 : v));
    return 'rgb(' + v + ',' + v + ',' + v + ')';
  }
  function seeded(seed) {
    return function () {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function mkRnd(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smooth01(p) { p = clamp01(p); return p * p * (3 - 2 * p); }
  function lerp(a, b, k) { return a + (b - a) * k; }

  function newCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /* ── 噪声：整数哈希 value noise + fbm ─────────────────────────── */
  function hash2(ix, iy, s) {
    var h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var fx = x - ix;
    var fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy, s);
    var b = hash2(ix + 1, iy, s);
    var c = hash2(ix, iy + 1, s);
    var d = hash2(ix + 1, iy + 1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y, s, oct) {
    var sum = 0;
    var amp = 0.5;
    var norm = 0;
    for (var o = 0; o < oct; o++) {
      sum += amp * vnoise(x, y, s + o * 31);
      norm += amp;
      x = x * 2.03 + 17.1;
      y = y * 2.03 - 9.3;
      amp *= 0.5;
    }
    return sum / norm;
  }

  /* ── 云絮贴图：域扭曲 fbm 阈值化出絮块，再乘径向柔化（四边必为 0） ──
     暗雾用更宽的过渡带，呈大块柔和暗云，不出现边界明显的黑团。 */
  function bakeCloud(seed, rgb, soft) {
    var c = newCanvas(CLOUD_TEX, CLOUD_TEX);
    var g = c.getContext('2d');
    var img = g.createImageData(CLOUD_TEX, CLOUD_TEX);
    var d = img.data;
    var f = 1.7;
    for (var y = 0; y < CLOUD_TEX; y++) {
      var v = ((y + 0.5) / CLOUD_TEX) * 2 - 1;
      for (var x = 0; x < CLOUD_TEX; x++) {
        var u = ((x + 0.5) / CLOUD_TEX) * 2 - 1;
        var wx = fbm(u * f + 11.3, v * f + 4.1, seed * 7 + 1, 3) - 0.5;
        var wy = fbm(u * f - 7.7, v * f + 13.9, seed * 7 + 2, 3) - 0.5;
        var n = fbm(u * f * 1.1 + wx * 0.95, v * f * 1.1 + wy * 0.95, seed * 7 + 3, 4);
        var r = Math.sqrt(u * u + v * v);
        var e = 1 - r;
        var fall = e <= 0 ? 0 : e * e * (3 - 2 * e);
        var body = soft ? clamp01((n - 0.14) / 0.70) : clamp01((n - 0.32) / 0.40);
        body = body * body * (3 - 2 * body);
        var a = body * fall;
        var i = (y * CLOUD_TEX + x) * 4;
        d[i] = rgb[0];
        d[i + 1] = rgb[1];
        d[i + 2] = rgb[2];
        d[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  var LIGHT_CLOUDS = [];
  var DARK_CLOUDS = [];
  for (var ci = 0; ci < CLOUD_VARIANTS; ci++) {
    LIGHT_CLOUDS.push(bakeCloud(11 + ci * 13, LIGHT_FOG, false));
    DARK_CLOUDS.push(bakeCloud(29 + ci * 17, DARK_FOG, true));
  }
  function pickCloud(dark) {
    var pool = dark ? DARK_CLOUDS : LIGHT_CLOUDS;
    return pool[Math.floor(rnd() * CLOUD_VARIANTS) % CLOUD_VARIANTS];
  }

  /* ── 锚定雾底片：[x, y, w, h, ax, ay, fx, fy, ph, dark, peak] ──
     左右成对：中轴 x=DW/2（540）对侧取镜像位置/尺寸/峰值，保持左右雾量与明暗均衡；
     但贴图、翻转、旋转、呼吸相位各自独立随机，形状与节奏不镜像，避免看出中轴对称感。 */
  var HAZE_SPEC = [
    // 中部亮雾
    [364, 149, 823, 494, 50, 26, 0.00120, 0.00102, 0.4, 0, 0.88],
    // 顶部暗云
    [405, 24, 864, 400, 42, 21, 0.00108, 0.00124, 1.9, 1, 0.12],
    // 左上亮雾
    [35, 90, 591, 358, 36, 18, 0.00105, 0.00115, 3.1, 0, 0.70],
    // 左下暗角
    [-11, 281, 591, 426, 28, 16, 0.00112, 0.00108, 4.2, 1, 0.05],
    // 中下薄亮雾（两片半峰值镜像叠加，居中左右摆动仍对称）
    [540, 213, 907, 443, 56, 26, 0.00105, 0.00100, 2.6, 0, 0.42],
  ];

  /* ── 两类漂移雾团：亮雾 / 暗雾 ──────────────────────────────────
     单位：速度 px/ms（vy 向上为负，vx 为横向漂移上限，sway 为左右摆动速度幅度），
     travel 为一片云絮的总上升距离（px），由它反推初速；stretch 为宽高比随机幅度。
     每个雾团都成对生成：对侧位置均衡（同寿命/同强度/尺寸），但贴图、翻转、旋转、漂移方向与相位独立随机，不镜像。 */
  var EMITTERS = [
    { dark: 0, rate: 4.2, size: [140, 280], life: [13000, 22000], travel: [170, 340], vx: 0.012, sway: [0.024, 0.050], peak: 0.40, stretch: 0.26 },
    { dark: 1, rate: 3.0, size: [150, 300], life: [14000, 24000], travel: [140, 280], vx: 0.010, sway: [0.021, 0.042], peak: 0.022, stretch: 0.28 },
  ];

  var rnd = mkRnd(20261230);
  var lists = [[], []];
  var acc = [0, 0];
  var hazes = [];

  function newHaze(spec) {
    function mk(x, dir) {
      return {
        tex: pickCloud(spec[9] === 1),
        flip: rnd() < 0.5,
        rot: (rnd() * 2 - 1) * 0.25,
        x: x, y: spec[1],
        w: spec[2], h: spec[3],
        ax: spec[4], ay: spec[5],
        fx: spec[6], fy: spec[7],
        ph: spec[8] + rnd() * TAU,
        peak: spec[10],
        dir: dir,
      };
    }
    // 左右两片同尺寸同峰值、位置对称，贴图/翻转/旋转/呼吸相位独立随机
    return [mk(spec[0], 1), mk(DW - spec[0], -1)];
  }

  function spawn(E) {
    var life = lerp(E.life[0], E.life[1], rnd());
    var travel = lerp(E.travel[0], E.travel[1], rnd()) * SMOKE_SPEED;
    var st = 1 + (rnd() * 2 - 1) * E.stretch;
    var p = {
      tex: pickCloud(E.dark === 1),
      flip: rnd() < 0.5,
      rot: rnd() * TAU,
      x: -0.15 * DW + rnd() * (DW * 1.3),
      y: -0.10 * DH + rnd() * (DH * 1.25),
      vx: (rnd() * 2 - 1) * E.vx,
      vy0: -travel / (life * TRAVEL_K),
      life: life,
      age: 0,
      size: lerp(E.size[0], E.size[1], rnd()),
      st: st,
      wf: 1 / st,
      peak: E.peak * (0.65 + 0.7 * rnd()),
      sway: lerp(E.sway[0], E.sway[1], rnd()),
      w: 0.0008 + rnd() * 0.0009,
      ph: rnd() * TAU,
      spin: 1,
      wph: 0, // 横向摆动相位（各片独立随机）
    };
    p.wph = p.ph;
    // 对侧雾团：位置均衡（中轴对称位置略抖动）、同寿命同尺寸同强度，其余全部独立随机，不镜像
    var twin = {
      tex: pickCloud(E.dark === 1),
      flip: rnd() < 0.5,
      rot: rnd() * TAU,
      x: DW - p.x + (rnd() * 2 - 1) * DW * 0.03,
      y: p.y + (rnd() * 2 - 1) * DH * 0.03,
      vx: (rnd() * 2 - 1) * E.vx,
      vy0: p.vy0,
      life: p.life, age: p.age,
      size: p.size, st: p.st, wf: p.wf,
      peak: p.peak, sway: p.sway, w: p.w,
      ph: rnd() * TAU,
      spin: 1,
      wph: rnd() * TAU,
    };
    return [p, twin];
  }

  /* 推进一步：生成新云絮、更新位置、稳定顺序剔除临终粒子 */
  function step(dt, t) {
    for (var e = 0; e < EMITTERS.length; e++) {
      var E = EMITTERS[e];
      var list = lists[e];
      acc[e] += E.rate * dt * 0.001;
      while (acc[e] >= 1) {
        acc[e] -= 1;
        var pair = spawn(E);
        list.push(pair[0], pair[1]);
      }
      var w = 0;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        p.y += p.vy0 * (1 - DECEL * Math.sqrt(p.age / p.life)) * dt; // 上升并轻微减速
        p.x += (p.vx + p.sway * Math.cos(t * p.w + p.wph)) * dt;    // 轻微左右摆动（各片独立相位）
        list[w++] = p;
      }
      list.length = w;
    }
  }

  function drawHaze(g, t) {
    for (var i = 0; i < hazes.length; i++) {
      var hz = hazes[i];
      var x = hz.x + hz.dir * Math.sin(t * hz.fx + hz.ph) * hz.ax;
      var y = hz.y + Math.cos(t * hz.fy + hz.ph * 1.6) * hz.ay;
      var a = hz.peak * (0.72 + 0.28 * Math.sin(t * 0.00080 + hz.ph * 2.1));
      if (a <= 0.003) continue;
      var rot = hz.rot + hz.dir * Math.sin(t * 0.00045 + hz.ph) * 0.06;
      var flip = hz.flip;
      if (FLIP_X) { x = DW - x; rot = -rot; flip = !flip; }
      g.globalAlpha = a > 1 ? 1 : a;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      if (flip) g.scale(-1, 1);
      g.drawImage(hz.tex, -hz.w * 0.5, -hz.h * 0.5, hz.w, hz.h);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function drawPuffs(g, t) {
    for (var e = 0; e < lists.length; e++) {
      var list = lists[e];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        var k = p.age / p.life;
        var s = p.size * (0.72 + 0.28 * Math.sqrt(k));               // 体积缓慢舒展，不出现「小球放大」
        var a = p.peak * smooth01(k / 0.22) * smooth01((1 - k) / 0.6); // 缓慢淡入、缓慢淡出
        a *= 0.83 + 0.17 * Math.sin(t * 0.00095 + p.ph * 3.1);       // 轻微呼吸
        if (a <= 0.003) continue;
        if (a > 1) a = 1;
        var dw = s * p.wf;
        var dh = s * p.st;
        var px = FLIP_X ? DW - p.x : p.x;
        var prot = p.rot + p.spin * Math.sin(t * 0.00048 + p.ph) * 0.08;
        var pflip = p.flip;
        if (FLIP_X) { prot = -prot; pflip = !pflip; }
        g.globalAlpha = a;
        g.save();
        g.translate(px, p.y);
        g.rotate(prot);
        if (pflip) g.scale(-1, 1);
        g.drawImage(p.tex, -dw * 0.5, -dh * 0.5, dw, dh);
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  /* 底色：横向灰阶（左右对称，中间略亮、两端同暗）——整体提亮到浅灰白，叠上亮雾后呈白雾感 */
  var BASE_STOPS = [
    [0.00, 184], [0.10, 198], [0.22, 207], [0.35, 213], [0.50, 217],
    [0.65, 213], [0.78, 207], [0.90, 198], [1.00, 184],
  ];

  /* 光晕点：[x, y, r, alpha, kind]，kind 0=细小星点，1=柔焦圆斑（含大号淡光斑） */
  var DOT_SPEC = [
    [38, 40, 1.5, 0.85, 0],
    [226, 46, 1.8, 1.00, 0],
    [264, 118, 1.7, 0.85, 0],
    [524, 208, 1.3, 0.65, 0],
    [732, 95, 1.6, 0.58, 0],
    [920, 80, 1.5, 0.65, 0],
    [812, 153, 1.3, 0.52, 0],
    [160, 240, 1.4, 0.55, 0],
    [651, 236, 1.3, 0.50, 0],
    [1004, 202, 1.5, 0.58, 0],
    [230, 64, 10, 0.85, 1],
    [440, 264, 11, 0.78, 1],
    [738, 179, 10, 0.75, 1],
    [955, 126, 12, 0.70, 1],
    [102, 161, 10, 0.65, 1],
    [582, 66, 10, 0.62, 1],
    [516, 42, 17, 0.42, 1],
    [675, 201, 17, 0.38, 1],
    [93, 112, 18, 0.38, 1],
  ];

  var DOTS = DOT_SPEC.map(function (d, i) {
    var r = seeded(20261241 + i * 137);
    return {
      x: d[0], y: d[1], r: d[2], a: d[3], kind: d[4],
      ax: 8 + r() * 12, ay: 5 + r() * 9,
      fx: 0.00050 + r() * 0.00050, fy: 0.00055 + r() * 0.00055,
      ph: r() * TAU, ph2: r() * TAU,
      tw: 0.0018 + r() * 0.0016, twPh: r() * TAU,
      deep: 0.78 + r() * 0.22,
    };
  });

  function paintBase(g) {
    var lg = g.createLinearGradient(0, 0, DW, 0);
    for (var i = 0; i < BASE_STOPS.length; i++) {
      lg.addColorStop(BASE_STOPS[i][0], gray(BASE_STOPS[i][1]));
    }
    g.fillStyle = lg;
    g.fillRect(0, 0, DW, DH);
  }

  /* 细颗粒：避免平滑灰阶出现色带，同时贴近参考图的胶片颗粒感 */
  function addGrain(canvas, seed) {
    var g = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    var im = g.getImageData(0, 0, w, h);
    var d = im.data;
    var r = seeded(seed);
    for (var p = 0; p < d.length; p += 4) {
      var n = (r() - 0.5) * 8.4;
      d[p] = clamp(d[p] + n, 0, 255);
      d[p + 1] = clamp(d[p + 1] + n, 0, 255);
      d[p + 2] = clamp(d[p + 2] + n, 0, 255);
    }
    g.putImageData(im, 0, 0);
  }

  function drawDots(g, t) {
    for (var i = 0; i < DOTS.length; i++) {
      var d = DOTS[i];
      var x = d.x + Math.sin(t * d.fx + d.ph) * d.ax;
      var y = d.y + Math.cos(t * d.fy + d.ph2) * d.ay;
      if (FLIP_X) x = DW - x;
      var tw = 0.5 + 0.5 * Math.sin(t * d.tw + d.twPh);
      var al = d.a * (d.deep + (1 - d.deep) * tw);
      if (al <= 0.008) continue;
      var R = d.kind === 0 ? d.r * 3.4 : d.r * 3.8;
      var gr = g.createRadialGradient(x, y, 0, x, y, R);
      if (d.kind === 0) {
        gr.addColorStop(0, rgba(255, 255, 255, Math.min(1, al * 1.45)));
        gr.addColorStop(0.28, rgba(255, 255, 255, Math.min(1, al * 0.9)));
        gr.addColorStop(0.6, rgba(255, 255, 255, al * 0.32));
        gr.addColorStop(1, rgba(255, 255, 255, 0));
      } else {
        gr.addColorStop(0, rgba(255, 255, 255, Math.min(1, al * 1.4)));
        gr.addColorStop(0.36, rgba(255, 255, 255, Math.min(1, al * 1.0)));
        gr.addColorStop(0.7, rgba(255, 255, 255, al * 0.5));
        gr.addColorStop(1, rgba(255, 255, 255, 0));
      }
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, R, 0, TAU);
      g.fill();
    }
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

    // 云团遮罩组：预烘焙 MASK_COUNT 张不同噪声种子的形状遮罩（低分辨率），每张已乘四边收边与整体透明度；
    // 运行时在相邻两张间平滑交叉（pingpong 往返），雾团形状与中部浓淡随时间流动变化
    var MASK_W = 256, MASK_H = 64, MASK_SEG_MS = 3600;
    var maskLows = [];
    (function buildMasks() {
      var NF = HAZE_NOISE_F;        // 低频：外围离散团块
      var NF2 = NF * 1.75;          // 中频：内部虚实 + 絮片边缘细节
      // 四组噪声种子（低/中频各一）：扫描实测每组左右半区雾量差很小（≤0.003），
      // 中部浓淡模式彼此不同 → 交叉过渡时中间一块接一块地变浓/变薄
      var SEEDS = [[662, 1132], [915, 695], [1122, 1040], [1536, 1477]];
      var tR = Math.min(0.45, FADE_TOP / DH);
      var bR = 1 - Math.min(0.45, FADE_BOTTOM / DH);
      var lR = Math.min(0.45, FADE_LEFT / DW);
      var rR = 1 - Math.min(0.45, FADE_RIGHT / DW);
      for (var k = 0; k < SEEDS.length; k++) {
        var mc = newCanvas(MASK_W, MASK_H);
        var g = mc.getContext('2d');
        var img = g.createImageData(MASK_W, MASK_H);
        var d = img.data;
        var s1 = SEEDS[k][0], s2 = SEEDS[k][1];
        for (var my = 0; my < MASK_H; my++) {
          var py = ((my + 0.5) / MASK_H - 0.5) * 2;
          for (var mx = 0; mx < MASK_W; mx++) {
            var px = ((mx + 0.5) / MASK_W - 0.5) * 2;
            // 噪声用带符号的 px 采样：左右团块形状自然不同，不出现中轴镜像
            var nx = FLIP_X ? -px : px;
            var n1 = (fbm(nx * NF + 3.7, (py * 0.5 + 0.5) * NF * 0.5 + 9.2, s1, 4) - 0.5) * 2.4;
            var n2 = (fbm(nx * NF2 + 1.9, (py * 0.5 + 0.5) * NF2 * 0.5 + 5.4, s2, 3) - 0.5) * 2.4;
            // 软包络：高斯钟形（无平台平顶），边界用低频噪声扰动出起伏 → 不出现方形/条带边界
            var epy = Math.abs(py + n1 * 0.16);
            var epx = Math.abs(px + n2 * 0.05);
            var envV = Math.exp(-Math.pow(epy / 0.72, 2.6));
            var envH = Math.exp(-Math.pow(epx / 1.58, 3));
            var env = envV * envH;
            // 内部虚实：低+中频噪声，中心也浓淡不匀（0.60–1），整体抬亮保证白雾密度
            var inn = clamp01(0.5 + n1 * 0.55 + n2 * 0.85);
            var body = env * (0.60 + 0.40 * inn);
            // 外围絮片：噪声高过阈值的局部才冒出独立团块，其余留空 → 离散消散
            var mix = n1 * 0.6 + n2 * 0.4;
            var rim = (1 - env) * smooth01((mix - 0.12) * 2.8) * 0.9;
            var m = body + rim * (1 - body * 0.5);
            m = m < 0 ? 0 : (m > 1 ? 1 : m);
            m = m * m * (3 - 2 * m);
            var mi = (my * MASK_W + mx) * 4;
            d[mi] = 0; d[mi + 1] = 0; d[mi + 2] = 0;
            d[mi + 3] = Math.round(m * 255);
          }
        }
        g.putImageData(img, 0, 0);
        // 四边收边 + 整体通透度（乘在遮罩上，保证窗口边缘恒为 0）
        g.globalCompositeOperation = 'destination-in';
        var gv = g.createLinearGradient(0, 0, 0, MASK_H);
        if (tR > 0) {
          gv.addColorStop(0, 'rgba(0,0,0,0)');
          gv.addColorStop(tR * 0.18, 'rgba(0,0,0,0.12)');
          gv.addColorStop(tR * 0.40, 'rgba(0,0,0,0.40)');
          gv.addColorStop(tR * 0.66, 'rgba(0,0,0,0.76)');
          gv.addColorStop(tR, 'rgba(0,0,0,1)');
        } else {
          gv.addColorStop(0, 'rgba(0,0,0,1)');
        }
        if (bR < 1) {
          gv.addColorStop(bR, 'rgba(0,0,0,1)');
          gv.addColorStop(bR + (1 - bR) * 0.34, 'rgba(0,0,0,0.76)');
          gv.addColorStop(bR + (1 - bR) * 0.60, 'rgba(0,0,0,0.40)');
          gv.addColorStop(bR + (1 - bR) * 0.82, 'rgba(0,0,0,0.12)');
          gv.addColorStop(1, 'rgba(0,0,0,0)');
        } else {
          gv.addColorStop(1, 'rgba(0,0,0,1)');
        }
        g.fillStyle = gv;
        g.fillRect(0, 0, MASK_W, MASK_H);
        var gh = g.createLinearGradient(0, 0, MASK_W, 0);
        if (lR > 0) {
          gh.addColorStop(0, 'rgba(0,0,0,0)');
          gh.addColorStop(lR * 0.18, 'rgba(0,0,0,0.12)');
          gh.addColorStop(lR * 0.40, 'rgba(0,0,0,0.40)');
          gh.addColorStop(lR * 0.66, 'rgba(0,0,0,0.76)');
          gh.addColorStop(lR, 'rgba(0,0,0,1)');
        } else {
          gh.addColorStop(0, 'rgba(0,0,0,1)');
        }
        if (rR < 1) {
          gh.addColorStop(rR, 'rgba(0,0,0,1)');
          gh.addColorStop(rR + (1 - rR) * 0.34, 'rgba(0,0,0,0.76)');
          gh.addColorStop(rR + (1 - rR) * 0.60, 'rgba(0,0,0,0.40)');
          gh.addColorStop(rR + (1 - rR) * 0.82, 'rgba(0,0,0,0.12)');
          gh.addColorStop(1, 'rgba(0,0,0,0)');
        } else {
          gh.addColorStop(1, 'rgba(0,0,0,1)');
        }
        g.fillStyle = gh;
        g.fillRect(0, 0, MASK_W, MASK_H);
        g.fillStyle = 'rgba(0,0,0,' + OVERALL_ALPHA + ')';
        g.fillRect(0, 0, MASK_W, MASK_H);
        g.globalCompositeOperation = 'source-over';
        maskLows.push(mc);
      }
    })();

    // 当前时刻的雾形遮罩：pingpong 序列在预烘焙遮罩间平滑交叉 → 形状与中部分浓淡持续流动
    var mixCanvas = newCanvas(MASK_W, MASK_H);
    var mixCtx = mixCanvas.getContext('2d');
    var MASK_N = maskLows.length, MASK_SEQ = 2 * (MASK_N - 1);
    function maskAt(t) {
      var u = ((t / MASK_SEG_MS) % MASK_SEQ + MASK_SEQ) % MASK_SEQ;
      var q = u <= MASK_N - 1 ? u : MASK_SEQ - u;
      var i = Math.floor(q);
      if (i > MASK_N - 2) i = MASK_N - 2;
      var f = q - i;
      f = f * f * (3 - 2 * f);
      mixCtx.globalCompositeOperation = 'source-over';
      mixCtx.globalAlpha = 1;
      mixCtx.clearRect(0, 0, MASK_W, MASK_H);
      mixCtx.globalAlpha = 1 - f;
      mixCtx.drawImage(maskLows[i], 0, 0);
      mixCtx.globalCompositeOperation = 'lighter';
      mixCtx.globalAlpha = f;
      mixCtx.drawImage(maskLows[i + 1], 0, 0);
      mixCtx.globalCompositeOperation = 'source-over';
      mixCtx.globalAlpha = 1;
      return mixCanvas;
    }

    // 静态底面按输出像素烘焙（含细颗粒）
    var base = newCanvas(canvas.width, canvas.height);
    var bctx = base.getContext('2d');
    bctx.fillStyle = '#4a4a4a';
    bctx.fillRect(0, 0, base.width, base.height);
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.translate(offX, offY);
    bctx.scale(scale, scale);
    paintBase(bctx);
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    addGrain(base, 20261229);

    // 雾层离屏画布：半分辨率绘制后放大合成
    var smokeCanvas = newCanvas(
      Math.max(2, Math.round(canvas.width * SMOKE_SS)),
      Math.max(2, Math.round(canvas.height * SMOKE_SS))
    );
    var sctx = smokeCanvas.getContext('2d');
    var sk = dpr * SMOKE_SS;

    // 固定种子重置 + 预热：每次创建都是同一片雾，首帧即铺满
    rnd = mkRnd(20261230);
    lists = [[], []];
    acc = [0, 0];
    hazes = [];
    for (var hi = 0; hi < HAZE_SPEC.length; hi++) {
      var hp = newHaze(HAZE_SPEC[hi]);
      hazes.push(hp[0], hp[1]);
    }
    var simT = 0;
    for (var warm = 0; warm < PREWARM_MS; warm += PREWARM_STEP) {
      simT += PREWARM_STEP;
      step(PREWARM_STEP, simT);
    }

    var raf = 0;
    var lastT = simT;
    var frames = 0;
    var disposed = false;
    var paused = false;
    var reduce = false;
    try {
      reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduce = false; }

    function renderSmoke() {
      sctx.setTransform(sk, 0, 0, sk, 0, 0);
      sctx.clearRect(0, 0, smokeCanvas.width / sk + 1, smokeCanvas.height / sk + 1);
      sctx.save();
      sctx.translate(offX, offY);
      sctx.scale(scale, scale);
      drawHaze(sctx, simT);
      drawPuffs(sctx, simT);
      sctx.restore();
    }

    function draw(t) {
      lastT = t;
      renderSmoke();

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(smokeCanvas, 0, 0, W, H);

      ctx.save();
      ctx.translate(offX, offY);
      ctx.scale(scale, scale);
      drawDots(ctx, t);
      ctx.restore();

      // 雾形遮罩：整块雾层（含颗粒与光晕点）乘当前时刻的动态云团遮罩，四边收边也在遮罩内
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(maskAt(t), 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';

      frames++;
    }

    var lastNow = 0;
    function loop(now) {
      raf = 0;
      if (disposed || paused) return;
      var dt = lastNow ? Math.min(50, now - lastNow) : 16;
      lastNow = now;
      simT += dt;
      step(dt, simT);
      draw(simT);
      if (!reduce) raf = requestAnimationFrame(loop);
    }

    function start() {
      if (disposed) return;
      if (reduce) { draw(simT); return; }
      if (!raf) { lastNow = 0; raf = requestAnimationFrame(loop); }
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
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, smokeCanvas.width, smokeCanvas.height);
      base = null;
      maskLows = [];
      lists = [[], []];
      hazes = [];
    }

    return {
      W: W, H: H, canvas: canvas,
      start: start, stop: stop, destroy: destroy, draw: draw,
      // 调试：推进雾时间若干毫秒并重绘一帧（逐帧复核脚本用）
      advance: function (ms) {
        ms = Number(ms) || 0;
        var n = Math.max(1, Math.round(ms / 50));
        var stepMs = ms / n;
        for (var i = 0; i < n; i++) {
          simT += stepMs;
          step(stepMs, simT);
        }
        draw(simT);
      },
      get frames() { return frames; },
      get time() { return lastT; },
      get disposed() { return disposed; },
      get ready() { return true; },
      get particles() { return lists[0].length + lists[1].length; },
    };
  }

  window.HAZE_SCENE = { create: create };
})();
