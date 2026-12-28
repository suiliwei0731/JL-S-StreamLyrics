/* engine.js 复古电玩 · 渲染引擎（纯 Canvas 2D，像素霓虹风）
 * 图层（自下而上）：像素装饰元素 → 逐字加载歌词（像素格拼出 → 模糊到清晰 → 浮雕字）。
 * 时间基准：装饰动画用本地 rAF 时钟（暂停时仍微动）；
 *          歌词加载进度只读 SDK 时钟 clock.position()，不建第二套播放时钟。
 * 歌词拆句由 SDK 按 effect.json.splitPer 完成，本引擎只做两行排布与逐字渲染。 */
(function () {
  'use strict';

  // 逻辑画布基准（装饰摆位、字号按 1280×900 设计，实际画布按比例缩放）
  const BASE_W = 1280, BASE_H = 900;
  const CX = BASE_W / 2, CY = BASE_H / 2 - 20;
  const SIZE = 150;
  const FONT_DEFAULT = '"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';

  // 排版参数（与 motion-lab 原型定稿一致）
  const CFG = {
    tiltDeg: -6,       // 负值：整块逆时针转，右端抬高
    skew: -0.18,       // 斜切：x' = x + skew*y，负值让字顶右倾
    lineGapPx: 9,      // 上下行墨迹间隙
    inkHeight: 0.99,   // 汉字墨迹高度约占字号比例
    tracking: 0.06,    // 字距（相对字号）
    topScale: 0.82,    // 上排字号缩小比例
    rowStaggerX: 0.45, // 上下行水平错位（相对下排字号）
    bevel: 0.02,       // 阳面粉边宽度（相对字号）
    pinkShiftX: 0.008,
    pinkShiftY: 0.008,
    sideShiftX: 0.015,
    sideShiftY: 0.05,
    shadowDilate: 0.055,
    shadowOffsetX: 0.008,
    shadowOffsetY: 0.018,
    purpleSoft: 0.02,
    soft: 0.35,
  };

  // 逐字加载时间轴（秒）
  const CHAR_STEP = 0.14;   // 每个字开始加载的间隔
  const LOAD_DUR = 0.45;    // 单字像素格逐格拼出的时长
  const EXIT_DUR = 0.28;    // 换句退场淡出时长

  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const nowSec = () => performance.now() / 1000;

  // 字面贴图：黄底 + 极细红网点（错位密排，低对比）
  const facePatternCanvas = (() => {
    const t = document.createElement('canvas');
    t.width = 8; t.height = 8;
    const p = t.getContext('2d');
    p.fillStyle = '#ffe91d';
    p.fillRect(0, 0, 8, 8);
    p.fillStyle = 'rgba(230,90,40,0.85)';
    for (const [x, y] of [[2, 2], [6, 6]]) {
      p.beginPath(); p.arc(x, y, 0.95, 0, Math.PI * 2); p.fill();
    }
    return t;
  })();

  function fontStr(family, px) {
    // 保留所选字体的原始笔画，不对粗体字形再请求加粗；不用斜体，只靠整体 skewX 斜切
    return 'normal ' + px + 'px ' + family;
  }

  // 上多下少拆分：上排 = ceil(N/2)，下排 = floor(N/2)
  function splitRows(text) {
    const chars = Array.from(text.trim());
    const topN = Math.ceil(chars.length / 2);
    return {
      n: chars.length,
      topN,
      bottomN: chars.length - topN,
      top: chars.slice(0, topN).join(''),
      bottom: chars.slice(topN).join(''),
    };
  }

  // 逐字 sprite：把单个字的多层描边/浮雕/字面合成到一张离屏小图
  function makeCharSprite(ch, fs, size, family) {
    const S = Math.ceil(size * 2.4);
    const off = S / 2;
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      return [c, c.getContext('2d')];
    };
    const setup = c => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.translate(off, off);
      c.transform(1, 0, CFG.skew, 1, 0, 0);
      c.font = fontStr(family, fs);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
    };
    const rimW = size * CFG.bevel * 2;
    const px = size * CFG.pinkShiftX;
    const py = size * CFG.pinkShiftY;
    const sx = size * CFG.sideShiftX;
    const sy = size * CFG.sideShiftY;
    const sox = size * CFG.shadowOffsetX;
    const soy = size * CFG.shadowOffsetY;

    // 1) 紫色外层轮廓（外虚化）
    const [cPurple, pctx] = mk();
    setup(pctx);
    pctx.filter = 'blur(' + (size * CFG.purpleSoft) + 'px)';
    const sg = pctx.createLinearGradient(0, -size * 0.6 + soy, 0, size * 0.6 + soy);
    sg.addColorStop(0, '#8a2ff2');
    sg.addColorStop(0.6, '#6a24e4');
    sg.addColorStop(1, '#4519c4');
    pctx.fillStyle = sg;
    pctx.strokeStyle = sg;
    pctx.lineWidth = size * CFG.shadowDilate * 2;
    pctx.strokeText(ch, sox, soy);
    pctx.fillText(ch, sox, soy);

    // 2) 阴面蓝紫侧壁 = 字形右下偏移 − 原字形
    const [cShade, sctx] = mk();
    setup(sctx);
    sctx.filter = 'blur(' + CFG.soft + 'px)';
    const hg = sctx.createLinearGradient(0, -size * 0.6 + sy, 0, size * 0.6 + sy);
    hg.addColorStop(0, '#5f52ff');
    hg.addColorStop(1, '#2e2bd2');
    sctx.fillStyle = hg;
    sctx.strokeStyle = hg;
    sctx.lineWidth = size * 0.008;
    sctx.strokeText(ch, sx, sy);
    sctx.fillText(ch, sx, sy);
    sctx.filter = 'none';
    sctx.globalCompositeOperation = 'destination-out';
    sctx.fillStyle = '#000';
    sctx.fillText(ch, 0, 0);

    // 3) 阳面粉环 = 外扩轮廓 − 原字形（左上偏移）
    const [cPink, kctx] = mk();
    setup(kctx);
    kctx.filter = 'blur(' + CFG.soft + 'px)';
    kctx.fillStyle = '#ff3fb0';
    kctx.strokeStyle = '#ff3fb0';
    kctx.lineWidth = rimW;
    kctx.strokeText(ch, -px, -py);
    kctx.fillText(ch, -px, -py);
    kctx.filter = 'none';
    kctx.globalCompositeOperation = 'destination-out';
    kctx.fillStyle = '#000';
    kctx.fillText(ch, 0, 0);

    // 4) 字面：黄底细红点 + 浮雕斜向渐变
    const [cFace, fctx] = mk();
    setup(fctx);
    fctx.filter = 'blur(' + CFG.soft + 'px)';
    fctx.fillStyle = fctx.createPattern(facePatternCanvas, 'repeat');
    fctx.fillText(ch, 0, 0);
    fctx.filter = 'none';
    fctx.globalCompositeOperation = 'source-atop';
    const g = fctx.createLinearGradient(-size * 0.8, -size * 0.9, size * 0.8, size * 0.9);
    g.addColorStop(0, 'rgba(255,255,205,0.3)');
    g.addColorStop(0.4, 'rgba(255,255,255,0)');
    g.addColorStop(0.6, 'rgba(150,80,0,0)');
    g.addColorStop(1, 'rgba(150,78,0,0.35)');
    fctx.fillStyle = g;
    fctx.fillRect(0, 0, S, S);

    const out = document.createElement('canvas');
    out.width = S; out.height = S;
    const octx = out.getContext('2d');
    octx.drawImage(cPurple, 0, 0);
    octx.drawImage(cShade, 0, 0);
    octx.drawImage(cPink, 0, 0);
    octx.drawImage(cFace, 0, 0);
    return { canvas: out, S, off };
  }

  // 像素风加载：把字 sprite 采样成 14×14 像素格，每格带一个随机出现时间 r∈[0,1)
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function buildCells(sprite, fs, seed) {
    const N = 14;
    const G = fs * 1.3;
    const t = document.createElement('canvas');
    t.width = N; t.height = N;
    const x = t.getContext('2d');
    x.drawImage(sprite.canvas, sprite.off - G / 2, sprite.off - G / 2, G, G, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data;
    const rnd = mulberry32(seed * 2654435761 + 12345);
    const cs = G / N;
    const x0 = -G / 2, y0 = -G / 2;
    const cells = [];
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const idx = (row * N + col) * 4;
        const a = d[idx + 3];
        if (a < 60) continue;
        cells.push({
          x: x0 + col * cs,
          y: y0 + row * cs,
          cs,
          r: rnd(),
          col: 'rgb(' + d[idx] + ',' + d[idx + 1] + ',' + d[idx + 2] + ')',
        });
      }
    }
    cells.sort((p, q) => p.r - q.r);
    return cells;
  }

  // 把一个加载块（≤splitPer 字，拆成上/下两行）预处理成逐字 sprite 列表
  function buildChunk(text, size, family) {
    const sp = splitRows(text);
    const rows = sp.bottom ? [sp.top, sp.bottom] : [sp.top];
    const topRs = rows.length > 1 ? size * CFG.topScale : size;
    const lh = rows.length > 1 ? (topRs + size) / 2 * CFG.inkHeight + CFG.lineGapPx : 0;
    const y0 = -(rows.length - 1) * lh / 2;
    const items = [];
    let seed = 1;
    rows.forEach((row, ri) => {
      const rs = rows.length > 1 && ri === 0 ? topRs : size;
      const adv = rs * (1 + CFG.tracking);
      const chars = Array.from(row);
      const offX = rows.length > 1 ? (ri === 0 ? -1 : 1) * size * CFG.rowStaggerX / 2 : 0;
      const x0 = -(chars.length - 1) * adv / 2 + offX;
      const y = y0 + ri * lh;
      chars.forEach((ch, i) => {
        const lx = x0 + i * adv;
        // 斜切对位置的影响并进坐标，sprite 内只保留字形 skew
        const sprite = makeCharSprite(ch, rs, size, family);
        const cells = buildCells(sprite, rs, seed++);
        items.push({ ch, sprite, cells, bx: lx + CFG.skew * y, by: y });
      });
    });
    return { text, rows, sp, items };
  }

  // ================== 像素装饰元素（Canvas 程序绘制，无图片） ==================
  function pixelArt(c, x, y, u, halfX, halfY, inside, color, outline) {
    const px = Math.round(x - (halfX + 1) * u);
    const py = Math.round(y - (halfY + 1) * u);
    const cs = Math.max(1, Math.round(u));
    if (outline) {
      c.fillStyle = outline;
      for (let gy = -halfY - 1; gy <= halfY + 1; gy++) {
        for (let gx = -halfX - 1; gx <= halfX + 1; gx++) {
          if (inside(gx, gy)) continue;
          if (inside(gx + 1, gy) || inside(gx - 1, gy) || inside(gx, gy + 1) || inside(gx, gy - 1)) {
            c.fillRect(px + (gx + halfX + 1) * cs, py + (gy + halfY + 1) * cs, cs, cs);
          }
        }
      }
    }
    for (let gy = -halfY; gy <= halfY; gy++) {
      for (let gx = -halfX; gx <= halfX; gx++) {
        if (!inside(gx, gy)) continue;
        const col = color(gx, gy);
        if (!col) continue;
        c.fillStyle = col;
        c.fillRect(px + (gx + halfX + 1) * cs, py + (gy + halfY + 1) * cs, cs, cs);
      }
    }
  }

  function drawBurst(c, x, y, r, scale = 1) {
    const half = 10;
    const u = (r * 2 * scale) / (half * 2 + 1);
    const R = (gx, gy) => {
      const d = Math.hypot(gx, gy);
      const a = Math.atan2(gy, gx) + Math.PI / 2;
      const t = ((a % (Math.PI * 2 / 10)) + Math.PI * 2 / 10) % (Math.PI * 2 / 10) / (Math.PI * 2 / 10);
      const tri = 1 - Math.abs(t * 2 - 1);
      return 3.6 + 5.6 * Math.pow(tri, 0.9);
    };
    pixelArt(c, x, y, u, half, half, (gx, gy) => {
      const d = Math.hypot(gx, gy);
      return d <= R(gx, gy) && d <= 9.4;
    }, (gx, gy) => {
      const d = Math.hypot(gx, gy);
      if (d <= 2.4) return '#fff89a';
      if (d <= 5.2) return '#ffe91d';
      return '#ffb400';
    }, '#ff2fb0');
  }

  function drawPixelStar(c, x, y, r, scale = 1) {
    const half = 5;
    const u = (r * 2 * scale) / (half * 2 + 1);
    pixelArt(c, x, y, u, half, half, (gx, gy) => {
      const ax = Math.abs(gx), ay = Math.abs(gy);
      if (ax <= 1 && ay <= 5) return true;
      if (ay <= 1 && ax <= 5) return true;
      return ax + ay <= 2;
    }, (gx, gy) => {
      const s = Math.abs(gx) + Math.abs(gy);
      if (s <= 1) return '#fff89a';
      if (s >= 5) return '#ffb400';
      return '#ffe91d';
    }, '#ff2fb0');
  }

  function drawPixelCluster(c, x, y, r, scale = 1) {
    c.save();
    c.translate(Math.round(x), Math.round(y));
    const u = Math.round(r / 5 * scale);
    const blocks = [
      [-4, 2, 2, 2, '#6a2be0', '#9a6bff'],
      [-2, 0, 2, 2, '#c21bf0', '#e07cff'],
      [0, -2, 2, 2, '#ff45b0', '#ff9fd8'],
      [0, 0, 2, 2, '#c21bf0', '#e07cff'],
      [2, 0, 2, 2, '#6a2be0', '#9a6bff'],
    ];
    c.fillStyle = '#2a0a7a';
    for (const [bx, by, bw, bh] of blocks) c.fillRect((bx + 1) * u, (by + 1) * u, bw * u, bh * u);
    for (const [bx, by, bw, bh, col, hi] of blocks) {
      c.fillStyle = col;
      c.fillRect(bx * u, by * u, bw * u, bh * u);
      c.fillStyle = hi;
      c.fillRect(bx * u, by * u, bw * u, u);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(bx * u, by * u, u, u);
    }
    c.restore();
  }

  function drawJoystick(c, x, y, r, tilt = 0) {
    const halfX = 10, halfY = 12;
    const u = (r * 2) / (halfX * 2 + 1);
    const cs = Math.max(1, Math.round(u));
    const bx = Math.round(tilt);
    const gx0 = Math.round(x - (halfX + 1) * u);
    const gy0 = Math.round(y - (halfY + 1) * u);
    const cell = (gx, gy, fill) => {
      c.fillStyle = fill;
      c.fillRect(gx0 + (gx + halfX + 1) * cs, gy0 + (gy + halfY + 1) * cs, cs, cs);
    };
    // 底座：3D 扁方体（正面 + 顶面 + 右侧面），本地立体重建后套用与歌词相同的
    // rotate(tiltDeg) + skewX(CFG.skew)，整体倾角与文字一致
    const th = CFG.tiltDeg * Math.PI / 180;
    const cosT = Math.cos(th), sinT = Math.sin(th), sk = CFG.skew;
    const toLocal = (X, Y) => {
      const x1 = X * cosT + Y * sinT;
      const y1 = -X * sinT + Y * cosT;
      return { x: x1 - sk * y1, y: y1 };
    };
    const fwd = (lx, ly) => {
      const x1 = lx + sk * ly;
      return { x: x1 * cosT - ly * sinT, y: x1 * sinT + ly * cosT };
    };
    const W = 7, Y0 = 0.9, Y1 = 5.3, D = 3.0, S = 2.4; // 半宽 / 正面上沿 / 下沿 / 顶面深度 / 顶面向右错位
    const hole = { x: S / 2, y: Y0 - D / 2, rx: 3.1, ry: 2.0 };
    const FRONT = ['#8a5cf6', '#7437ee', '#6026e2', '#4e1ad2', '#3f14b8'];
    const faceAt = (gx, gy) => {
      const p = toLocal(gx, gy);
      const rnd = 0.95;
      const topS = (Y0 - p.y) / D; // 0 前缘 -> 1 后缘
      if (topS >= 0 && topS <= 1) {
        const cx = S * topS;
        const dx = Math.abs(p.x - cx);
        if (dx <= W) {
          if (topS > 1 - rnd && dx > W - rnd && Math.hypot(dx - (W - rnd), (topS - (1 - rnd)) * D) > rnd) return null;
          const hx = (p.x - hole.x) / hole.rx, hy = (p.y - hole.y) / hole.ry;
          if (hx * hx + hy * hy <= 1) return { f: 'hole' };
          return { f: 'top', t: topS };
        }
      }
      if (p.y >= Y0 && p.y <= Y1 && Math.abs(p.x) <= W) {
        const t = (p.y - Y0) / (Y1 - Y0);
        const ax = Math.abs(p.x);
        if (p.y > Y1 - rnd && ax > W - rnd && Math.hypot(ax - (W - rnd), p.y - (Y1 - rnd)) > rnd) return null;
        return { f: 'front', t };
      }
      const rs = (p.x - W) / S; // 右侧面：深度 0..1
      if (rs >= 0 && rs <= 1) {
        const yf = p.y + D * rs; // 对应的前缘高度
        if (yf >= Y0 && yf <= Y1) return { f: 'side', t: (yf - Y0) / (Y1 - Y0) };
      }
      return null;
    };
    const colorOf = (gx, gy) => {
      const f = faceAt(gx, gy);
      if (!f) return null;
      if (f.f === 'hole') return '#1a0d3c';
      if (f.f === 'top') return f.t < 0.62 ? '#ffffff' : '#efebff';
      if (f.f === 'side') return f.t < 0.45 ? '#5f28dc' : '#4416bc';
      return FRONT[Math.min(FRONT.length - 1, Math.floor(f.t * FRONT.length))];
    };
    // 粉色描边（外扩一圈）
    for (let gy = -8; gy <= 8; gy++) {
      for (let gx = -12; gx <= 12; gx++) {
        if (faceAt(gx, gy)) continue;
        if (faceAt(gx + 1, gy) || faceAt(gx - 1, gy) || faceAt(gx, gy + 1) || faceAt(gx, gy - 1)) cell(gx, gy, '#ff2fb0');
      }
    }
    // 底座本体
    for (let gy = -8; gy <= 8; gy++) {
      for (let gx = -12; gx <= 12; gx++) {
        const col = colorOf(gx, gy);
        if (col) cell(gx, gy, col);
      }
    }
    // 球头位置：黑孔正上方；杆子从球心插进黑孔
    const hc = fwd(hole.x, hole.y);
    const byc = -11.0;
    const ballBx = hc.x + bx;
    const stickTop = Math.ceil(byc + 3);
    const stickBot = Math.ceil(hc.y) - 1;
    for (let gy = stickBot; gy >= stickTop; gy--) {
      const t = (gy - hc.y) / (byc - hc.y);
      const gx = Math.round(hc.x + bx * t);
      cell(gx, gy, '#cfd6f5');
      c.fillStyle = '#7c86b8';
      c.fillRect(gx0 + (gx + halfX + 1) * cs + cs * 0.6, gy0 + (gy + halfY + 1) * cs, cs * 0.4, cs);
    }
    const insideBall = (gx, gy) => Math.hypot(gx - ballBx, gy - byc) <= 2.9;
    for (let gy = -15; gy <= -3; gy++) {
      for (let gx = -8; gx <= 8; gx++) {
        if (insideBall(gx, gy)) continue;
        if (insideBall(gx + 1, gy) || insideBall(gx - 1, gy) || insideBall(gx, gy + 1) || insideBall(gx, gy - 1)) cell(gx, gy, '#ff2fb0');
      }
    }
    for (let gy = -15; gy <= -3; gy++) {
      for (let gx = -8; gx <= 8; gx++) {
        if (!insideBall(gx, gy)) continue;
        const d = Math.hypot(gx - ballBx, gy - byc);
        const col = (gx - ballBx <= -1 && gy - byc <= -1) ? '#ff9b9b' : (d <= 1.6 ? '#ff5a66' : '#e2263a');
        cell(gx, gy, col);
      }
    }
  }

  function drawConsole(c, x, y, r, t = 0) {
    const halfX = 8, halfY = 9;
    const u = (r * 2) / (halfX * 2 + 1);
    const body = (gx, gy) => {
      if (gy >= -8 && gy <= -6) return Math.abs(gx) <= 6;
      if (gy >= -5 && gy <= 0) return Math.abs(gx) <= 7;
      if (gy >= 1 && gy <= 3) return Math.abs(gx) <= 8;
      if (gy >= 4 && gy <= 8) return Math.abs(gx) <= 7;
      return false;
    };
    const blink = Math.floor(t * 3) % 2;
    const color = (gx, gy) => {
      if (gy === -8) return '#ff3fb0';
      if (gy === -7) return '#ffe91d';
      if (gy === -6) return '#ffb400';
      if (gy >= -5 && gy <= 0) {
        const inScreen = Math.abs(gx) <= 5 && gy >= -4 && gy <= -1;
        if (!inScreen) return gy === -5 ? '#8a4cf2' : (Math.abs(gx) === 6 ? '#5a22d8' : '#7a3ff0');
        if (gy === -3) return gx >= -4 && gx <= (blink ? 2 : 0) ? '#ff3fb0' : '#160a3c';
        if (gy === -2) return gx >= -4 && gx <= (blink ? 0 : -2) ? '#ffe91d' : '#160a3c';
        return '#160a3c';
      }
      if (gy >= 1 && gy <= 3) {
        if (gx >= -5 && gx <= -4 && gy >= 1 && gy <= 2) return gy === 1 ? '#ff6b75' : '#e2263a';
        if (gx === 2 && gy === 2) return '#ffe91d';
        if (gx === 4 && gy === 2) return '#ff3d4d';
        return gy === 3 ? '#5a22d8' : '#b98cff';
      }
      if (gy === 4) return '#7a3ff0';
      if ((gy === 5 || gy === 6) && Math.abs(gx) <= 6) return gy === 5 ? '#6fe6ff' : '#3ad2ff';
      if (gy === 7) return Math.abs(gx) <= 1 ? '#ffe91d' : '#4a1fc4';
      return '#3a15b0';
    };
    pixelArt(c, x, y, u, halfX, halfY, body, color, '#ff2fb0');
  }

  function drawGhost(c, x, y, r, look = 0, palette = 'yellow') {
    const halfX = 7, halfY = 8;
    const u = (r * 2) / (halfX * 2 + 1);
    const body = (gx, gy) => {
      if (Math.abs(gx) > 9 || Math.abs(gy) > 9) return false;
      if (gy <= -1) return Math.hypot(gx, gy + 1) <= 6.5 && gy >= -7;
      if (Math.abs(gx) > 6) return false;
      if (gy <= 4) return true;
      if (gy === 5) return !(Math.abs(gx) === 2 || Math.abs(gx) === 3);
      return false;
    };
    const pal = palette === 'pink'
      ? { hi: '#ff9fd8', mid: '#ff3fa8', lo: '#c21b8a', eye: '#ffffff', pupil: '#3a0b4a' }
      : { hi: '#fff89a', mid: '#ffe91d', lo: '#ffb400', eye: '#ffffff', pupil: '#1a0b3a' };
    pixelArt(c, x, y, u, halfX, halfY, body, (gx, gy) => {
      const ex = look;
      for (const shift of [-3, 2]) {
        const cx0 = shift + ex;
        if (gx >= cx0 && gx <= cx0 + 2 && gy >= -4 && gy <= -1) {
          const px0 = cx0 + (look > 0 ? 1 : 0);
          if (gx >= px0 && gx <= px0 + 1 && gy >= -2 && gy <= -1) return pal.pupil;
          return pal.eye;
        }
      }
      if (gy <= -5) return pal.hi;
      if (gy <= 1) return pal.mid;
      return pal.lo;
    }, '#ff2fb0');
  }

  function drawPixelSquare(c, x, y, r, scale = 1, flash = false, palette = 'pink') {
    const u = Math.round(r / 2 * scale);
    if (u <= 0) return;
    const pal = palette === 'purple'
      ? { main: '#9b3dff', flash: '#d27bff', hi: '#e0b0ff', hiFlash: '#fff89a' }
      : { main: '#ff45b0', flash: '#ff8ad0', hi: '#ff9fd8', hiFlash: '#fff89a' };
    c.fillStyle = '#2a0a7a';
    c.fillRect(Math.round(x - u) + u * 0.25, Math.round(y - u) + u * 0.25, u * 2, u * 2);
    c.fillStyle = flash ? pal.flash : pal.main;
    c.fillRect(Math.round(x - u), Math.round(y - u), u * 2, u * 2);
    c.fillStyle = flash ? pal.hiFlash : pal.hi;
    c.fillRect(Math.round(x - u), Math.round(y - u), u * 2, u * 0.4);
  }

  // 装饰摆位（逻辑坐标 1280×900）
  const DECOR = {
    burst:       { x: 228, y: 288, r: 50 },
    ghostPink:   { x: 150, y: 344, r: 22 },
    star1:       { x: 168, y: 480, r: 19 },
    clusterBig:  { x: 202, y: 528, r: 36 },
    joystick:    { x: 277, y: 559, r: 49 },
    console:     { x: 1013, y: 333, r: 32 },
    star3:       { x: 1111, y: 365, r: 21 },
    square:      { x: 1046, y: 432, r: 15 },
    squareTop:   { x: 1059, y: 231, r: 11 },
    squareG1:    { x: 252, y: 361, r: 18 },
    squareG2:    { x: 219, y: 381, r: 13 },
    squareG3:    { x: 244, y: 406, r: 19 },
    ghostYellow: { x: 1085, y: 535, r: 37 },
  };

  function drawDecor(c, t) {
    const T = Math.PI * 2;
    drawBurst(c, DECOR.burst.x, DECOR.burst.y, DECOR.burst.r, 1 + 0.14 * Math.sin(T * 0.9 * t));
    drawPixelStar(c, DECOR.star1.x, DECOR.star1.y, DECOR.star1.r, 0.7 + 0.3 * Math.abs(Math.sin(T * 1.1 * t)));
    drawPixelStar(c, DECOR.star3.x, DECOR.star3.y, DECOR.star3.r, 0.7 + 0.3 * Math.abs(Math.sin(T * 1.1 * t + 1.3)));
    drawPixelCluster(c, DECOR.clusterBig.x, DECOR.clusterBig.y + 5 * Math.sin(T * 0.6 * t), DECOR.clusterBig.r, 1);
    drawJoystick(c, DECOR.joystick.x, DECOR.joystick.y + 4 * Math.sin(T * 0.6 * t + 2.4), DECOR.joystick.r, 4 * Math.sin(T * 0.7 * t));
    drawConsole(c, DECOR.console.x, DECOR.console.y + 3 * Math.sin(T * 0.5 * t), DECOR.console.r, t);
    const look = Math.floor(t / 0.75) % 2 === 0 ? 1 : -1;
    drawGhost(c, DECOR.ghostYellow.x, DECOR.ghostYellow.y + 6 * Math.sin(T * 0.65 * t), DECOR.ghostYellow.r, look, 'yellow');
    drawGhost(c, DECOR.ghostPink.x, DECOR.ghostPink.y + 4 * Math.sin(T * 0.65 * t + 1.5), DECOR.ghostPink.r, -look, 'pink');
    drawPixelSquare(c, DECOR.square.x, DECOR.square.y + 3 * Math.sin(T * 0.9 * t + 1.6), DECOR.square.r,
      0.75 + 0.35 * Math.abs(Math.sin(T * 1.3 * t + 2.1)), Math.floor(t * 4 + 1) % 2 === 0);
    drawPixelSquare(c, DECOR.squareTop.x, DECOR.squareTop.y + 3 * Math.sin(T * 0.9 * t + 3.0), DECOR.squareTop.r,
      0.75 + 0.35 * Math.abs(Math.sin(T * 1.3 * t + 4.2)), Math.floor(t * 4 + 2) % 2 === 0, 'purple');
    drawPixelSquare(c, DECOR.squareG1.x, DECOR.squareG1.y + 3 * Math.sin(T * 0.9 * t + 0.8), DECOR.squareG1.r,
      0.75 + 0.35 * Math.abs(Math.sin(T * 1.3 * t + 0.9)), Math.floor(t * 4) % 2 === 1, 'purple');
    drawPixelSquare(c, DECOR.squareG2.x, DECOR.squareG2.y + 2 * Math.sin(T * 0.9 * t + 2.2), DECOR.squareG2.r,
      0.75 + 0.35 * Math.abs(Math.sin(T * 1.3 * t + 3.1)), Math.floor(t * 4 + 2) % 2 === 0, 'pink');
    drawPixelSquare(c, DECOR.squareG3.x, DECOR.squareG3.y + 4 * Math.sin(T * 0.9 * t + 3.7), DECOR.squareG3.r,
      0.75 + 0.35 * Math.abs(Math.sin(T * 1.3 * t + 5.0)), Math.floor(t * 4 + 3) % 2 === 1, 'purple');
  }

  // ================== 逐字加载绘制 ==================
  function drawChunk(c, chunk, lt, alpha, ep) {
    if (alpha <= 0) return;
    c.save();
    c.globalAlpha = alpha;
    c.translate(CX, CY + ep * -14);
    c.rotate(CFG.tiltDeg * Math.PI / 180);

    chunk.items.forEach((it, i) => {
      const local = lt - i * CHAR_STEP;
      if (local < 0) return;
      const s = it.sprite;
      c.save();
      c.translate(it.bx, it.by);
      if (local < LOAD_DUR) {
        // 加载中：像素格按随机顺序逐格淡入（不闪白），叠加由模糊到清晰的过渡
        const p = local / LOAD_DUR;
        const q = clamp01((p - 0.72) / 0.28);          // 最后阶段：清晰字淡入接管
        const blurPx = 3 * Math.pow(1 - p, 1.4) * (1 - q); // 模糊量（最大 3px）随加载递减到 0
        let sc = it.scratch;
        let sx = it.sctx;
        if (!sc) {
          sc = document.createElement('canvas');
          sc.width = s.S; sc.height = s.S;
          sx = sc.getContext('2d');
          it.scratch = sc; it.sctx = sx;
        }
        sx.setTransform(1, 0, 0, 1, 0, 0);
        sx.clearRect(0, 0, s.S, s.S);
        sx.translate(s.off, s.off);
        const cells = it.cells;
        for (let k = 0; k < cells.length; k++) {
          const cell = cells[k];
          if (p < cell.r) break;
          const a = clamp01((p - cell.r) / 0.10);     // 新亮格子柔和淡入，不闪白
          if (a <= 0) continue;
          sx.globalAlpha = a;
          sx.fillStyle = cell.col;
          sx.fillRect(cell.x, cell.y, cell.cs + 0.5, cell.cs + 0.5);
        }
        sx.globalAlpha = 1;
        c.save();
        c.globalAlpha = alpha * (1 - q);
        if (blurPx > 0.05) c.filter = 'blur(' + blurPx.toFixed(2) + 'px)';
        c.drawImage(sc, -s.off, -s.off);
        if (blurPx > 0.05) c.filter = 'none';
        c.restore();
        if (q > 0) {
          c.save();
          c.globalAlpha = alpha * q;
          c.drawImage(s.canvas, -s.off, -s.off);
          c.restore();
        }
      } else {
        // 拼满：清晰字
        c.drawImage(s.canvas, -s.off, -s.off);
      }
      c.restore();
    });
    c.restore();
  }

  // ================== 引擎入口 ==================
  function create(opts) {
    const host = opts.host;
    const clock = opts.clock;
    const W = opts.width || 880, H = opts.height || 618;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    host.appendChild(cv);
    const ctx = cv.getContext('2d');
    const sx = W / BASE_W, sy = H / BASE_H;

    let family = FONT_DEFAULT;
    let destroyed = false;
    let raf = 0;
    const cache = new Map();
    let cur = null;   // { key, text, chunk, startMs }
    let prev = null;  // { chunk, t0 } 上一句退场

    function getChunk(text, fam) {
      const key = fam + '|' + text;
      let ch = cache.get(key);
      if (!ch) {
        ch = buildChunk(text, SIZE, fam);
        cache.set(key, ch);
        if (cache.size > 16) cache.delete(cache.keys().next().value);
      }
      return ch;
    }

    function paint(t, pos) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      drawDecor(ctx, t);
      if (prev) {
        const ep = clamp01((t - prev.t0) / EXIT_DUR);
        if (ep >= 1) prev = null;
        else drawChunk(ctx, prev.chunk, 999, 1 - ep, ep);
      }
      if (cur) {
        const lt = Math.max(0, (pos - cur.startMs) / 1000);
        drawChunk(ctx, cur.chunk, lt, 1, 0);
      }
    }

    function setLine(line) {
      if (destroyed) return;
      const text = line && line.text != null ? String(line.text).trim() : '';
      if (!text) {
        if (cur) {
          prev = { chunk: cur.chunk, t0: nowSec() };
          cur = null;
        }
        return;
      }
      const key = line.start_ms + '|' + line.end_ms + '|' + text + '|' + family;
      if (cur && cur.key === key) return;
      const chunk = getChunk(text, family);
      if (cur) prev = { chunk: cur.chunk, t0: nowSec() };
      cur = { key, text, chunk, startMs: Number(line.start_ms) || 0, endMs: Number(line.end_ms) || 0 };
    }

    function setFont(fam) {
      const next = fam ? '"' + fam + '",' + FONT_DEFAULT : FONT_DEFAULT;
      if (next === family) return;
      family = next;
      if (cur) {
        cur.chunk = getChunk(cur.text, family);
        cur.key = cur.startMs + '|' + cur.endMs + '|' + cur.text + '|' + family;
      }
    }

    function loop() {
      if (destroyed) return;
      paint(nowSec(), clock ? Number(clock.position()) || 0 : 0);
      raf = requestAnimationFrame(loop);
    }

    function start() {
      if (destroyed || raf) return;
      raf = requestAnimationFrame(loop);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      cache.clear();
      cur = null;
      prev = null;
      if (cv.parentNode) cv.parentNode.removeChild(cv);
    }

    return { start, setLine, setFont, destroy, paint, canvas: cv };
  }

  window.ARCADE = { create };
})();
