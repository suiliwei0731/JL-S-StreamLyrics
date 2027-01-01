/* 星垂夜语（横版）· 渲染引擎
   透明底 Canvas：顶部/底部带长拖尾的星芒与柔化点光源、错峰斜掠字列的流星，
   上层横排单行、单字右斜、单句 11 字、字距 4px 的冷白发光歌词。
   播放位置与拆句统一来自 SDK（ctx.clock.position() / frame.line），本引擎不建第二套时钟。 */
window.SNW = (() => {
  "use strict";
  const BASE_W = 560, DESIGN_W = 700, DESIGN_H = 315;
  const PAD_X = (DESIGN_W - BASE_W) / 2; // 左右各加宽 70px，原 560 构图整体居中保留
  const SHIFT_X = 120 / BASE_W; // 顶部组累计左移、底部组累计右移（相对 560 基准，再外移 60px）
  const INWARD_X = 80 / BASE_W; // 主星往中间收后，点光源群跟随内移
  const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);

  // 歌词样式：与竖版同风格，横排单行；字重固定 normal（R17）
  const LYR = {
    size: 42,
    gap: 4,
    y: 0.52,
    skew: -0.22,
    in: 0.42,
    blur: 5,
    from: 0.4,
    font: '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif',
    fill: [
      [0, "#ffffff"],
      [0.6, "#f5fbff"],
      [1, "#d8eeff"],
    ],
    glow: { color: "rgba(176,226,255,.78)", blur: 10 },
    stroke: { color: "rgba(255,255,255,.45)", width: 0.6 },
    shadow: { color: "rgba(4,14,22,.95)", dx: 3, dy: 3 },
    spark: { min: 1, max: 2, size: 1.6, rgb: "210,240,255", squash: 0.7 },
  };

  // 上下两组点光源，跟着主星收拢，避开中间歌词带
  const dots = [
    [0.20, 0.205, 3.0, 18, 1.0], [0.28, 0.255, 4.2, 24, 1.4],
    [0.36, 0.220, 2.6, 15, 0.8], [0.24, 0.315, 2.4, 14, 0.6],
    [0.34, 0.345, 3.2, 19, 1.1], [0.43, 0.280, 2.2, 13, 0.5],
    [0.76, 0.720, 3.0, 18, 0.9], [0.94, 0.700, 2.6, 15, 0.7],
    [0.66, 0.795, 2.2, 13, 0.4],
  ].map(([x, y, r, halo, s], i) => ({
    x: Math.max(0.02, Math.min(0.98, x + (i < 6 ? -SHIFT_X : SHIFT_X) + (i < 6 ? INWARD_X : -INWARD_X))),
    y, r, halo, s, p: i * 1.37,
  }));

  const sparkCache = new Map();
  function pickSparks(ch, size, doc, font) {
    const side = Math.ceil(size * 1.7);
    const c = doc.createElement("canvas");
    c.width = c.height = side;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.font = `${size}px ${font}`; // normal 400
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fff";
    g.fillText(ch, side / 2, side / 2);
    let d;
    try {
      d = g.getImageData(0, 0, side, side).data;
    } catch {
      return [];
    }
    const at = (x, y) => d[(y * side + x) * 4 + 3];
    const edge = [];
    for (let y = 2; y < side - 2; y += 2)
      for (let x = 2; x < side - 2; x += 2)
        if (at(x, y) > 200 && (at(x - 3, y) < 50 || at(x + 3, y) < 50 ||
            at(x, y - 3) < 50 || at(x, y + 3) < 50))
          edge.push([x, y]);
    let seed = 4211 ^ (ch.codePointAt(0) || 0);
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const want = LYR.spark.min + Math.floor(rnd() * (LYR.spark.max - LYR.spark.min + 1));
    for (let i = edge.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [edge[i], edge[j]] = [edge[j], edge[i]];
    }
    const out = [], least = size * 0.5;
    for (const [x, y] of edge) {
      if (out.length >= want) break;
      if (out.some(([ox, oy]) => Math.hypot(x - ox, y - oy) < least)) continue;
      const dx = x - side / 2, dy = y - side / 2;
      const len = Math.hypot(dx, dy) || 1, push = size * 0.06;
      out.push([dx + (dx / len) * push, dy + (dy / len) * push,
        LYR.spark.size * (0.7 + rnd() * 0.8)]);
    }
    return out;
  }
  function sparksFor(ch, size, doc, font) {
    const key = font + "|" + ch + "|" + Math.round(size);
    let v = sparkCache.get(key);
    if (!v) { v = pickSparks(ch, size, doc, font); sparkCache.set(key, v); }
    return v;
  }

  function create({ host, clock }) {
    const W = BASE_W, H = DESIGN_H;
    const doc = host.ownerDocument;
    const win = doc.defaultView;
    host.style.width = DESIGN_W + "px";
    host.style.height = DESIGN_H + "px";
    const fit = Math.min((win.innerWidth || DESIGN_W) / DESIGN_W,
      (win.innerHeight || DESIGN_H) / DESIGN_H) || 1;
    host.style.transform = `scale(${fit})`;
    host.style.transformOrigin = "0 0";
    const dpi = Math.min(2, win.devicePixelRatio || 1);
    const bg = doc.getElementById("bg");
    const lyricCanvas = doc.getElementById("lyric");
    for (const c of [bg, lyricCanvas]) {
      c.width = Math.round(DESIGN_W * dpi);
      c.height = Math.round(DESIGN_H * dpi);
      c.style.cssText = `position:absolute;left:0;top:0;width:${DESIGN_W}px;height:${DESIGN_H}px;pointer-events:none`;
      c.setAttribute("aria-hidden", "true");
    }
    const g = bg.getContext("2d");
    const lg = lyricCanvas.getContext("2d");
    g.setTransform(dpi, 0, 0, dpi, 0, 0);
    lg.setTransform(dpi, 0, 0, dpi, 0, 0);
    let font = LYR.font;
    let line = null, lastPos = 0, raf = 0, t = 0, lastFrame = 0, destroyed = false;

    function glowEllipse(ctx, x, y, rx, ry, inner, outer) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const q = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      q.addColorStop(0, inner);
      q.addColorStop(1, outer);
      ctx.fillStyle = q;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    function starBurst(x, y, len, wid, alpha, haloR) {
      g.save();
      g.globalCompositeOperation = "lighter";
      glowEllipse(g, x, y, haloR, haloR,
        `rgba(232,248,255,${0.62 * alpha})`, "rgba(140,200,230,0)");
      const rays = [[0, -len, 1], [0, len * 0.72, 0.78],
        [-wid, 0, 0.82], [wid, 0, 0.82],
        [-wid * 0.55, -wid * 0.55, 0.45], [wid * 0.55, wid * 0.55, 0.45]];
      for (const [dx, dy, w] of rays) {
        const q = g.createLinearGradient(x, y, x + dx, y + dy);
        q.addColorStop(0, `rgba(255,255,255,${alpha})`);
        q.addColorStop(0.38, `rgba(210,240,255,${0.65 * alpha * w})`);
        q.addColorStop(1, "rgba(160,215,240,0)");
        g.strokeStyle = q;
        g.lineWidth = 2.4 * w;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + dx, y + dy);
        g.stroke();
      }
      glowEllipse(g, x, y, 6.5, 6.5,
        `rgba(255,255,255,${0.92 * alpha})`, "rgba(200,235,255,0)");
      g.restore();
    }
    function meteor(x1, y1, x2, y2, phase, period, strength, width) {
      const u = ((t + phase) % period) / period;
      const span = 0.52;
      if (u > span) return;
      const h = u / span;
      const s = Math.max(0, h - 0.68);
      const dx = x2 - x1, dy = y2 - y1;
      const hx = x1 + dx * h, hy = y1 + dy * h;
      const sx = x1 + dx * s, sy = y1 + dy * s;
      const fade = Math.sin(Math.PI * h) * strength;
      g.save();
      g.globalCompositeOperation = "lighter";
      const q = g.createLinearGradient(sx, sy, hx, hy);
      q.addColorStop(0, "rgba(150,210,240,0)");
      q.addColorStop(0.45, `rgba(175,225,250,${0.18 * fade})`);
      q.addColorStop(0.82, `rgba(210,240,255,${0.68 * fade})`);
      q.addColorStop(1, `rgba(248,253,255,${1.0 * fade})`);
      g.strokeStyle = q;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(hx, hy);
      g.stroke();
      glowEllipse(g, hx, hy, 6.5, 6.5,
        `rgba(235,248,255,${0.8 * fade})`, "rgba(150,210,240,0)");
      g.restore();
    }
    function drawBackdrop() {
      g.clearRect(0, 0, DESIGN_W, DESIGN_H); // 真透明，不铺底
      g.save();
      g.translate(PAD_X, 0);
      // 两条主流星：按蓝色标注的陡斜角自右上向左下掠过字列；头飞过才拖出尾迹
      meteor(W * 0.67, H * 0.12, W * 0.45, H * 0.50, 0.7, 2.6, 1.0, 2.0);
      meteor(W * 0.90, H * 0.13, W * 0.67, H * 0.48, 1.8, 3.2, 0.92, 1.9);
      // 两角弱流星点缀，避免画面只剩两条硬斜线
      meteor(W * 0.30, H * 0.06, W * 0.16, H * 0.22, 0.3, 3.7, 0.45, 1.2);
      meteor(W * 0.24, H * 0.66, W * 0.10, H * 0.82, 1.2, 4.1, 0.4, 1.1);

      const pulseTop = 0.86 + 0.14 * Math.sin(t * 1.1);
      const pulseBot = 0.86 + 0.14 * Math.sin(t * 1.1 + 2.1);
      // 左上主星：星芯在偏左位置，长拖尾水平向右伸到文字左侧（蓝色标注处）
      const tx = 80 - PAD_X, ty = H * 0.35;
      let q = g.createLinearGradient(tx - W * 0.02, ty, tx + W * 0.26, ty);
      q.addColorStop(0, "rgba(160,210,235,0)");
      q.addColorStop(0.05, `rgba(245,252,255,${0.92 * pulseTop})`);
      q.addColorStop(0.35, `rgba(200,235,252,${0.44 * pulseTop})`);
      q.addColorStop(1, "rgba(160,210,235,0)");
      g.strokeStyle = q;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(tx - W * 0.02, ty);
      g.lineTo(tx + W * 0.26, ty);
      g.stroke();
      // 右下主星：星芯在偏右位置，长拖尾水平向左伸到文字右侧（蓝色标注处）
      const bx = 640 - PAD_X, by = H * 0.62;
      q = g.createLinearGradient(bx + W * 0.02, by, bx - W * 0.24, by);
      q.addColorStop(0, "rgba(160,210,235,0)");
      q.addColorStop(0.07, `rgba(245,252,255,${0.9 * pulseBot})`);
      q.addColorStop(0.45, `rgba(200,235,252,${0.42 * pulseBot})`);
      q.addColorStop(1, "rgba(160,210,235,0)");
      g.strokeStyle = q;
      g.lineWidth = 1.9;
      g.beginPath();
      g.moveTo(bx + W * 0.02, by);
      g.lineTo(bx - W * 0.24, by);
      g.stroke();
      starBurst(tx, ty, H * 0.075 * pulseTop, W * 0.034 * pulseTop, pulseTop, 18);
      starBurst(bx, by, H * 0.072 * pulseBot, W * 0.030 * pulseBot, pulseBot, 16);
      for (const d of dots) {
        const a = d.s * (0.55 + 0.4 * Math.sin(t * 1.35 + d.p));
        const L = d.halo * (0.9 + 0.15 * Math.sin(t * 1.35 + d.p));
        const x = d.x * W, y = d.y * H;
        g.save();
        g.globalCompositeOperation = "lighter";
        glowEllipse(g, x, y, d.halo * 0.52, d.halo * 0.52,
          `rgba(215,242,255,${0.28 * a})`, "rgba(180,220,255,0)");
        for (const [dx, dy] of [[0, -L], [0, L], [-L * 0.7, 0], [L * 0.7, 0]]) {
          const ray = g.createLinearGradient(x, y, x + dx, y + dy);
          ray.addColorStop(0, `rgba(255,255,255,${0.7 * a})`);
          ray.addColorStop(1, "rgba(180,220,255,0)");
          g.strokeStyle = ray;
          g.lineWidth = 1.1;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + dx, y + dy);
          g.stroke();
        }
        glowEllipse(g, x, y, d.r * 2.6, d.r * 2.6,
          `rgba(255,255,255,${0.85 * a})`, "rgba(210,238,255,0)");
        g.restore();
      }
      g.restore();
    }

    function drawChar(ch, cx, cy, size, k, ctx2d) {
      ctx2d.save();
      ctx2d.translate(cx, cy);
      ctx2d.transform(1, 0, LYR.skew, 1, 0, 0); // 单字右斜，整行水平不倾斜
      const f = LYR.from + (1 - LYR.from) * k;
      ctx2d.scale(f, f);
      ctx2d.globalAlpha = Math.min(1, k * 1.5);
      ctx2d.font = `${size}px ${font}`; // normal 400（R17）
      ctx2d.textAlign = "center";
      ctx2d.textBaseline = "middle";
      if (k < 1) ctx2d.filter = `blur(${((1 - k) * LYR.blur).toFixed(2)}px)`;
      ctx2d.save();
      ctx2d.shadowColor = LYR.glow.color;
      ctx2d.shadowBlur = LYR.glow.blur * 1.7;
      ctx2d.fillStyle = LYR.glow.color;
      ctx2d.fillText(ch, 0, 0);
      ctx2d.restore();
      ctx2d.save();
      ctx2d.translate(LYR.shadow.dx, LYR.shadow.dy);
      ctx2d.fillStyle = LYR.shadow.color;
      ctx2d.fillText(ch, 0, 0);
      ctx2d.restore();
      const q = ctx2d.createLinearGradient(0, -size * 0.42, 0, size * 0.42);
      LYR.fill.forEach(([p, v]) => q.addColorStop(p, v));
      ctx2d.shadowColor = LYR.glow.color;
      ctx2d.shadowBlur = LYR.glow.blur;
      ctx2d.fillStyle = q;
      ctx2d.fillText(ch, 0, 0);
      ctx2d.shadowBlur = 0;
      ctx2d.shadowColor = "transparent";
      ctx2d.lineWidth = LYR.stroke.width;
      ctx2d.lineJoin = "round";
      ctx2d.strokeStyle = LYR.stroke.color;
      ctx2d.strokeText(ch, 0, 0);
      ctx2d.globalCompositeOperation = "lighter";
      for (const [sx, sy, r] of sparksFor(ch, size, doc, font)) {
        const spike = r * 2.8;
        const sq = ctx2d.createRadialGradient(sx, sy, 0, sx, sy, spike);
        sq.addColorStop(0, "rgba(255,255,250,.78)");
        sq.addColorStop(0.26, `rgba(${LYR.spark.rgb},.7)`);
        sq.addColorStop(0.55, `rgba(${LYR.spark.rgb},.26)`);
        sq.addColorStop(1, `rgba(${LYR.spark.rgb},0)`);
        ctx2d.save();
        ctx2d.translate(sx, sy);
        ctx2d.scale(1, LYR.spark.squash);
        ctx2d.fillStyle = sq;
        ctx2d.beginPath();
        ctx2d.moveTo(0, -spike);
        ctx2d.lineTo(r * 0.42, -r * 0.42);
        ctx2d.lineTo(spike, 0);
        ctx2d.lineTo(r * 0.42, r * 0.42);
        ctx2d.lineTo(0, spike);
        ctx2d.lineTo(-r * 0.42, r * 0.42);
        ctx2d.lineTo(-spike, 0);
        ctx2d.lineTo(-r * 0.42, -r * 0.42);
        ctx2d.closePath();
        ctx2d.fill();
        ctx2d.restore();
      }
      ctx2d.restore();
    }

    function drawLyric(pos) {
      lg.clearRect(0, 0, DESIGN_W, DESIGN_H);
      if (!line || !line.text) return;
      const text = Array.from(line.text);
      if (!text.length) return;
      lg.save();
      lg.translate(PAD_X, 0);
      // 单行居中，字距固定 4px；万一有超长句先按宽度收字号，不裁字
      const size = Math.min(LYR.size,
        (W * 0.92 - (text.length - 1) * LYR.gap) / Math.max(1, text.length));
      const total = text.length * size + (text.length - 1) * LYR.gap;
      const y = LYR.y * H;
      const base = Number.isFinite(line.start_ms) ? line.start_ms : 0;
      const ws = Array.isArray(line.words) ? line.words : [];
      text.forEach((ch, i) => {
        const w = ws[i];
        const at = w && Number.isFinite(w.start_ms) ? Math.max(0, w.start_ms - base) : 0;
        const k = easeOut(clamp((pos - base - at) / (LYR.in * 1000)));
        if (k > 0) {
          const x = (W - total) / 2 + size / 2 + i * (size + LYR.gap);
          drawChar(ch, x, y, size, k, lg);
        }
      });
      lg.restore();
    }

    function frame(now) {
      if (destroyed) return;
      if (lastFrame) t += Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      const pos = clock ? clock.position() : lastPos;
      drawBackdrop();
      drawLyric(pos);
      raf = win.requestAnimationFrame(frame);
    }
    raf = win.requestAnimationFrame(frame);

    return {
      setLine(l, pos) {
        line = l || null;
        lastPos = Number(pos) || 0;
      },
      applyFont(fam) {
        font = fam ? `"${fam}",${LYR.font}` : LYR.font;
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (raf) win.cancelAnimationFrame(raf);
        raf = 0;
        line = null;
        g.clearRect(0, 0, DESIGN_W, DESIGN_H);
        lg.clearRect(0, 0, DESIGN_W, DESIGN_H);
        host.innerHTML = "";
      },
    };
  }
  return { create, lyricStyle: LYR };
})();
