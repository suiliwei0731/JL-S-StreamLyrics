/* 粒子共用范围框，不读正式动效资源。 */
const ParticleLayer = (() => {
  const directions = Object.freeze({
    up: [0, -1],
    ne: [1, -1],
    right: [1, 0],
    se: [1, 1],
    down: [0, 1],
    sw: [-1, 1],
    left: [-1, 0],
    nw: [-1, -1],
  });
  const labels = Object.freeze({
    none: "未设置",
    glow: "背景斑点光晕",
    lantern: "红黄孔明灯",
    shimmer: "粒子光耀",
    rim: "线光晕（红金）",
    firework: "烟花",
  });
  const valid = (l) =>
    Object.hasOwn(labels, l.effect) &&
    Object.hasOwn(directions, l.wind) &&
    [l.x, l.y, l.w, l.h].every(Number.isFinite) &&
    l.w >= 0.005 &&
    l.h >= 0.005 &&
    l.w <= 1 &&
    l.h <= 1;

  function lantern(doc, red) {
    const c = doc.createElement("canvas");
    c.width = 48;
    c.height = 64;
    const g = c.getContext("2d");
    const paper = g.createLinearGradient(0, 5, 0, 53);
    paper.addColorStop(0, red ? "#ad3830" : "#d88834");
    paper.addColorStop(0.55, red ? "#f87742" : "#ffc75f");
    paper.addColorStop(1, "#fff2ac");
    g.fillStyle = paper;
    g.beginPath();
    g.moveTo(6, 12);
    g.bezierCurveTo(5, 2, 42, 2, 42, 12);
    g.bezierCurveTo(43, 25, 36, 44, 32, 52);
    g.quadraticCurveTo(24, 57, 16, 52);
    g.bezierCurveTo(12, 44, 5, 25, 6, 12);
    g.fill();
    g.strokeStyle = "#fff2ab75";
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(16, 9);
    g.quadraticCurveTo(15, 31, 20, 50);
    g.stroke();
    g.fillStyle = "#a65a2f";
    g.beginPath();
    g.ellipse(24, 52, 8, 2.6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff4b5";
    g.beginPath();
    g.ellipse(24, 50, 2, 4, 0, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  function shimmer(field, l, play, rand, { layers, width, height }) {
    const doc = field.ownerDocument,
      paths = [],
      W = l.w * width,
      H = l.h * height;
    for (const layer of layers) {
      if (
        layer.vis === false ||
        layer.visible === false ||
        layer.motion?.type !== "ribbon" ||
        !LayerMotion.validRig(layer.motion.rig)
      )
        continue;
      const [sw, sh] = layer.src_size || [layer.sw, layer.sh];
      if (!(sw > 0 && sh > 0)) continue;
      const w = layer.w * width,
        h = (w * sh) / sw;
      // 骨线形状映射到粒子框内，框的平移由外层负责。
      paths.push(
        layer.motion.rig.bone.map(([u, v]) => [
          (layer.x + (u * w) / width) * W,
          (layer.y + (v * h) / height) * H,
        ]),
      );
    }
    if (!paths.length)
      paths.push(
        Array.from({ length: 25 }, (_, i) => [
          (W * i) / 24,
          H * (0.5 + 0.1 * Math.sin(i / 4)),
        ]),
      );
    const [dx, dy] = directions[l.wind];
    const moving =
      play &&
      !doc.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;
    paths.forEach((points) => {
      // 按弧长撒点，避免手绘点密集处堆成一团。
      const distances = [0];
      for (let j = 1; j < points.length; j++)
        distances.push(
          distances[j - 1] +
            Math.hypot(
              points[j][0] - points[j - 1][0],
              points[j][1] - points[j - 1][1],
            ),
        );
      const length = distances.at(-1);
      if (!length) return;
      const count = 76;
      for (let i = 0; i < count; i++) {
        const u = (i + rand()) / count,
          d = u * length;
        const j = Math.max(
            1,
            distances.findIndex((v) => v > d),
          ),
          a = points[j - 1],
          b = points[j];
        const t = (d - distances[j - 1]) / (distances[j] - distances[j - 1]),
          spread = (rand() - 0.5) * 22;
        const x = a[0] + (b[0] - a[0]) * t,
          y = a[1] + (b[1] - a[1]) * t + spread;
        const n = doc.createElement("i"),
          r = 1.2 + rand() * 2.2,
          drift = 4 + rand() * 9;
        n.style.cssText = `position:absolute;left:${(100 * x) / W}%;top:${(100 * y) / H}%;width:${r}px;height:${r}px;border-radius:50%;background:#fff1b6;box-shadow:0 0 ${r * 1.7}px #ffb64d`;
        field.append(n);
        const period = 4500,
          phase =
            ((x * dx + y * dy) / Math.max(1, Math.hypot(W, H)) +
              0.12 * rand() +
              2) %
            1;
        const poses = [0, 0.25, 0.5, 0.75, 1].map((k) => ({
          opacity: [0, 0.28, 1, 0.18, 0][Math.round(4 * k)],
          transform: `translate(${dx * (k - 0.5) * drift}px,${dy * (k - 0.5) * drift + 2 * Math.sin(2 * Math.PI * k)}px) scale(${0.64 + 0.36 * Math.sin(Math.PI * k)})`,
        }));
        n.style.opacity = 0.15 + 0.78 * Math.pow(Math.sin(Math.PI * phase), 4);
        if (moving)
          n.animate(poses, {
            duration: period,
            delay: -(1 - phase) * period,
            iterations: Infinity,
          });
      }
    });
  }
  function lineGlow(field, l, play, { width, height }, ribbon = null) {
    const win = field.ownerDocument.defaultView,
      W = l.w * width,
      H = l.h * height;
    const dpi = Math.min(2, win.devicePixelRatio || 1) / 2,
      lines = [],
      sin = Math.sin;
    let pad = 0;
    const [wx, wy] = directions[l.wind],
      norm = Math.hypot(wx, wy);
    const project = ([x, y]) => (x * wx + y * wy) / norm;
    if (ribbon) {
      const layer = ribbon;
      const rig = layer.motion?.rig;
      if (!LayerMotion.validRig(rig)) return;
      const [sw, sh] = layer.src_size || [layer.sw, layer.sh];
      if (!(sw > 0 && sh > 0)) return;
      const w = width * layer.w,
        h = (w * sh) / sw;
      const refined = LayerMotion.refineRig(rig, h / w);
      const point = ([u, v]) => [
        (layer.x - l.x) * width + u * w,
        (layer.y - l.y) * height + v * h,
      ];
      const bone = refined.bone.map(point),
        anchor = bone[0],
        seg = [];
      let total = 0;
      for (let i = 1; i < bone.length; i++) {
        const [x, y] = bone[i - 1],
          dx = bone[i][0] - x,
          dy = bone[i][1] - y,
          len = Math.hypot(dx, dy);
        if (len) {
          seg.push({ x, y, dx, dy, len, start: total });
          total += len;
        }
      }
      if (!total) return;
      // 用相邻单位切线的平分线求法向；只绘制偏移轨迹，骨线和轮廓不入画。
      const offset = Math.min((26 * w) / 672, total * 0.12),
        amplitude = Math.min(0.014 * w, 0.055 * h) * 1.76;
      const track = Array.from({ length: seg.length + 1 }, (_, i) => {
        const s = seg[Math.max(0, i - 1)],
          q = seg[Math.min(i, seg.length - 1)];
        let tx = s.dx / s.len + q.dx / q.len,
          ty = s.dy / s.len + q.dy / q.len;
        if (Math.hypot(tx, ty) < 1e-5) {
          tx = q.dx / q.len;
          ty = q.dy / q.len;
        }
        const norm = Math.hypot(tx, ty),
          nx = -ty / norm,
          ny = tx / norm;
        const a = i < seg.length ? q.start / total : 1,
          amp = amplitude * sin((a * Math.PI) / 2);
        const x = i < seg.length ? q.x : s.x + s.dx,
          y = i < seg.length ? q.y : s.y + s.dy;
        return [
          x + nx * offset,
          y + ny * offset,
          -nx * amp,
          -ny * amp,
          a * a * (3 - 2 * a),
        ];
      });
      // 给偏移、风摆和模糊留出绘制空间，骨线仍用原图层坐标。
      pad = Math.ceil(
        (offset + amplitude) * 1.012 +
          0.012 * Math.hypot(w, h) +
          offset * 0.38 +
          12 / dpi,
      );
      lines.push({
        track,
        anchor,
        offset,
        clock: LayerMotion.ribbonClock(layer.id),
      });
    } else {
      // 固定三次贝塞尔：四个控制点随范围框缩放，时间只影响亮度与光峰位置。
      const path = Array.from({ length: 65 }, (_, i) => {
        const t = i / 64,
          s = 1 - t;
        return [
          W *
            (0.02 * s ** 3 +
              3 * 0.32 * s * s * t +
              3 * 0.68 * s * t * t +
              0.98 * t ** 3),
          H *
            (0.62 * s ** 3 +
              3 * 0.08 * s * s * t +
              3 * 0.92 * s * t * t +
              0.38 * t ** 3),
          0,
          0,
          0,
        ];
      });
      lines.push({
        track: path,
        offset: 26,
        anchor: path[0],
        clock: () => ({ body: 0, tail: 0, scale: 1 }),
      });
    }
    const c = field.ownerDocument.createElement("canvas"),
      spanW = W + 2 * pad,
      spanH = H + 2 * pad;
    c.width = Math.max(1, Math.ceil(spanW * dpi));
    c.height = Math.max(1, Math.ceil(spanH * dpi));
    c.style.cssText = "width:100%;height:100%;mix-blend-mode:plus-lighter";
    if (pad)
      Object.assign(c.style, {
        position: "absolute",
        left: `${(-100 * pad) / W}%`,
        top: `${(-100 * pad) / H}%`,
        width: `${(100 * spanW) / W}%`,
        height: `${(100 * spanH) / H}%`,
      });
    field.append(c);
    const g = c.getContext("2d"),
      sx = c.width / spanW,
      sy = c.height / spanH;
    // 用图层 ID 固定速度和起点，不受预览重开或图层排序影响。
    let seed = 2166136261;
    for (const ch of ribbon?.id ?? l.id)
      seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
    const period = 6.8 + (4.6 * (seed & 65535)) / 65535,
      phase = (seed >>> 16) / 65536;
    const reach = 0.31;
    const rgba = (rgb, a) => `rgba(${rgb},${a})`;
    function draw(ms) {
      const t = ms / 1000;
      g.setTransform(sx, 0, 0, sy, pad * sx, pad * sy);
      g.clearRect(-pad, -pad, spanW, spanH);
      g.globalCompositeOperation = "lighter";
      lines.forEach(({ track, offset, anchor, clock }) => {
        const { body, tail, scale } = play
          ? clock(ms)
          : { body: 0, tail: 0, scale: 1 };
        const warp = ([x, y, nx, ny, k]) => {
          const a = body + (tail - body) * k;
          return [
            anchor[0] + (x + nx * a - anchor[0]) * scale,
            anchor[1] + (y + ny * a - anchor[1]) * scale,
          ];
        };
        const spine = track.map(warp),
          coords = spine.map(project),
          lo = Math.min(...coords),
          span = Math.max(1, Math.max(...coords) - lo);
        const gradient = (start, end) =>
          g.createLinearGradient(
            (wx * start) / norm,
            (wy * start) / norm,
            (wx * end) / norm,
            (wy * end) / norm,
          );
        const time = t / period + phase,
          center = -reach + (time % 1) * (1 + 2 * reach);
        const pulse = 2 * Math.PI * time;
        function fade(alpha, jit) {
          const grad = gradient(
              lo - 2 * reach * span,
              lo + (1 + 2 * reach) * span,
            ),
            v = alpha * (0.88 + 0.12 * jit);
          for (const [d, rgb, a] of [
            [-reach, "255,128,43", 0],
            [-0.22, "255,186,84", 0.58],
            [-0.145, "255,232,169", 1],
            [0.145, "255,232,169", 1],
            [0.22, "255,186,84", 0.58],
            [reach, "255,128,43", 0],
          ])
            grad.addColorStop(
              (center + d + 2 * reach) / (1 + 4 * reach),
              rgba(rgb, a * v),
            );
          return grad;
        }
        function under(rgb, alpha) {
          const grad = gradient(lo, lo + span);
          for (const [u, a] of [
            [0, 0],
            [0.07, 0.78],
            [0.23, 1],
            [0.77, 1],
            [0.93, 0.78],
            [1, 0],
          ])
            grad.addColorStop(u, rgba(rgb, alpha * a));
          return grad;
        }
        const core = new Path2D();
        core.moveTo(...spine[0]);
        spine.slice(1).forEach((p) => core.lineTo(...p));
        function band(k) {
          const p = new Path2D(),
            lower = [];
          spine.forEach(([x, y], i) => {
            const u = i / (spine.length - 1),
              hw =
                k *
                Math.min(offset * 0.38, 0.8 + 14 * sin(Math.PI * u) ** 1.4) *
                (0.82 + 0.18 * sin(u * 6.4 - t * 1.35));
            const a = spine[Math.max(0, i - 1)],
              b = spine[Math.min(spine.length - 1, i + 1)],
              dx = b[0] - a[0],
              dy = b[1] - a[1],
              n = Math.hypot(dx, dy) || 1;
            p[i ? "lineTo" : "moveTo"](x - (dy / n) * hw, y + (dx / n) * hw);
            lower.push([x + (dy / n) * hw, y - (dx / n) * hw]);
          });
          lower.reverse().forEach((v) => p.lineTo(...v));
          p.closePath();
          return p;
        }
        g.filter = "blur(2.6px)";
        const wide = band(1);
        g.fillStyle = under("255,118,34", 0.48);
        g.fill(wide);
        g.fillStyle = fade(0.52, 0.5 + 0.5 * sin(pulse * 2));
        g.fill(wide);
        g.fillStyle = fade(0.66, 0.5 + 0.5 * sin(pulse * 2 + 0.4));
        g.fill(band(0.42));
        g.lineCap = g.lineJoin = "round";
        g.filter = "blur(1.2px)";
        g.strokeStyle = under("255,155,52", 0.75);
        g.lineWidth = 3.4;
        g.stroke(core);
        g.strokeStyle = fade(0.78, 0.5 + 0.5 * sin(pulse * 3));
        g.lineWidth = 3.6;
        g.stroke(core);
        g.filter = "blur(.45px)";
        g.strokeStyle = under("255,193,88", 0.9);
        g.lineWidth = 1.8;
        g.stroke(core);
        g.strokeStyle = fade(0.92, 0.5 + 0.5 * sin(pulse * 3 + 0.7));
        g.stroke(core);
        g.filter = "none";
      });
    }
    draw(0);
    if (play && !win.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      function frame(ms) {
        if (!field.isConnected || win.closed) return;
        draw(ms);
        win.requestAnimationFrame(frame);
      }
      win.requestAnimationFrame(frame);
    }
  }
  // 烟花：在范围框内预排若干朵放射状礼花，按固定周期依次炸开、铺开、熄灭；
  // 每枚光点用预渲染的发光贴图缩放绘制（加色叠加），静态预览只画一帧。
  function firework(field, l, play, rand, { width, height }) {
    const doc = field.ownerDocument,
      win = doc.defaultView,
      W = Math.max(1, l.w * width),
      H = Math.max(1, l.h * height);
    const c = doc.createElement("canvas"),
      dpi = Math.min(2, win.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(W * dpi));
    c.height = Math.max(1, Math.round(H * dpi));
    c.style.cssText = "width:100%;height:100%;mix-blend-mode:plus-lighter";
    field.append(c);
    const g = c.getContext("2d");
    g.scale(dpi, dpi);
    const sprite = (rgb) => {
      const s = doc.createElement("canvas"),
        R = 24;
      s.width = s.height = R * 2;
      const x = s.getContext("2d"),
        grad = x.createRadialGradient(R, R, 0, R, R, R);
      grad.addColorStop(0, "rgba(255,254,244,1)");
      grad.addColorStop(0.1, `rgba(${rgb},1)`);
      grad.addColorStop(0.24, `rgba(${rgb},.8)`);
      grad.addColorStop(0.55, `rgba(${rgb},.28)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      x.fillStyle = grad;
      x.fillRect(0, 0, R * 2, R * 2);
      return s;
    };
    const palettes = {
      gold: "255,200,96",
      amber: "255,150,58",
      peach: "255,176,124",
      red: "255,92,68",
      rose: "255,130,152",
      pale: "255,238,190",
    };
    const sprites = Object.fromEntries(
      Object.entries(palettes).map(([k, v]) => [k, sprite(v)]),
    );
    // 每个范围框里 4 朵花依次错开取不同配色与不同花型；偏移由种子决定，两个烟花框搭配也不同
    // 每朵花三色一组（主色/副色/点缀色），同一朵里就能看出颜色变化
    const triples = [
      ["gold", "red", "pale"],
      ["rose", "gold", "pale"],
      ["amber", "rose", "gold"],
      ["red", "pale", "rose"],
      ["peach", "gold", "red"],
      ["rose", "pale", "gold"],
    ];
    const styles = ["chrysanthemum", "peony", "double", "comet"];
    // 沿射线撒的尾迹点：[位置比例, 亮度, 尺寸]
    const trails = {
      full: [
        [1, 1, 1.15],
        [0.9, 0.78, 0.88],
        [0.78, 0.52, 0.7],
        [0.66, 0.32, 0.56],
        [0.54, 0.18, 0.46],
      ],
      short: [
        [1, 1, 1.2],
        [0.8, 0.72, 0.85],
        [0.6, 0.34, 0.66],
      ],
    };
    const count = 4,
      R0 = Math.min(W, H);
    const styleOff = Math.floor(rand() * styles.length),
      tripleOff = Math.floor(rand() * triples.length);
    const bursts = Array.from({ length: count }, (_, i) => {
      const col = i % 2,
        row = Math.floor(i / 2),
        R = R0 * (0.26 + rand() * 0.13),
        cx = Math.min(
          W - R * 0.55,
          Math.max(R * 0.55, W * (col ? 0.7 : 0.3) + (rand() - 0.5) * W * 0.16),
        ),
        cy = Math.min(
          H - R * 0.42,
          Math.max(
            R * 0.42,
            H * (row ? 0.64 : 0.3) + (rand() - 0.5) * H * 0.16,
          ),
        );
      const style = styles[(i + styleOff) % styles.length],
        triple = triples[(i + tripleOff) % triples.length];
      // 花型参数：射线数 n、长度 lenA+rand*lenB、点径 sizeA+rand*sizeB、下垂系数 droop、
      // 尾迹 trail、线宽倍数 lineK、火星数 sparksN；altLen>0 时奇数射线取内圈长度（双环）
      let n = 44 + Math.floor(rand() * 16),
        lenA = 0.62,
        lenB = 0.38,
        sizeA = 0.55,
        sizeB = 0.95,
        droop = 0.42,
        trail = "full",
        lineK = 1,
        sparksN = 16,
        jit = 0.16,
        altLen = 0;
      if (style === "peony") {
        // 牡丹：大点粗粒、短尾，密实的一团
        n = 24 + Math.floor(rand() * 10);
        lenA = 0.52;
        lenB = 0.24;
        sizeA = 0.85;
        sizeB = 0.75;
        droop = 0.3;
        trail = "short";
        lineK = 1.5;
        sparksN = 10;
      } else if (style === "double") {
        // 双层：外圈长射线、内圈短一层，两层都带光丝和尾点
        n = 32 + Math.floor(rand() * 10);
        lenA = 0.98;
        lenB = 0.05;
        sizeA = 0.55;
        sizeB = 0.75;
        droop = 0.3;
        trail = "full";
        lineK = 1.2;
        sparksN = 14;
        altLen = 0.52;
      } else if (style === "comet") {
        // 彗星：少量大亮头拖着光尾，粒大而亮
        n = 18 + Math.floor(rand() * 8);
        lenA = 0.7;
        lenB = 0.3;
        sizeA = 1.05;
        sizeB = 0.8;
        droop = 0.35;
        trail = "full";
        lineK = 1.3;
        sparksN = 14;
        jit = 0.14;
      }
      const rays = Array.from({ length: n }, (_, j) => ({
        ang: (j / n) * Math.PI * 2 + (rand() - 0.5) * jit,
        len: altLen && j % 2 ? altLen + rand() * 0.08 : lenA + rand() * lenB,
        size: sizeA + rand() * sizeB,
        pal: triple[rand() < 0.45 ? 0 : rand() < 0.55 ? 1 : 2],
        tw: rand() * 6.28,
      }));
      return {
        cx,
        cy,
        R,
        period: 4.6 + rand() * 3.2,
        phase: (i / count + rand() * 0.1) % 1,
        rays,
        droop,
        trail,
        lineK,
        triple,
        sparks: Array.from({ length: sparksN }, () => ({
          ang: rand() * Math.PI * 2,
          len: 0.22 + rand() * 0.5,
          size: 0.35 + rand() * 0.45,
          pal: triple[rand() < 0.5 ? 0 : rand() < 0.6 ? 1 : 2],
          tw: rand() * 6.28,
        })),
      };
    });
    function draw(ms) {
      const t = ms / 1000;
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      for (const b of bursts) {
        const u = (((t / b.period + b.phase) % 1) + 1) % 1,
          life = 0.7;
        if (u >= life) continue;
        const a = u / life,
          ease = 1 - Math.pow(1 - a, 2.6),
          fade = Math.pow(1 - a, 1.35);
        const rad = b.R * (0.06 + 0.94 * ease),
          drop = b.R * b.droop * a * a,
          base = 5.4 + b.R * 0.03;
        // 炸开瞬间的中心闪光（取这朵花的主色）
        if (a < 0.24) {
          const f = 1 - a / 0.24,
            d = base * 7 * (0.4 + f * 0.6);
          g.globalAlpha = 0.62 * f;
          g.drawImage(sprites[b.triple[0]], b.cx - d / 2, b.cy - d / 2, d, d);
        }
        // 每条射线先画一根从暗到亮的光丝，再在末端叠亮芯与尾点，读起来才是放射状礼花
        for (const ray of b.rays) {
          ray.cos = Math.cos(ray.ang);
          ray.sin = Math.sin(ray.ang);
          ray.twk = 0.72 + 0.28 * Math.sin(t * 11 + ray.tw);
        }
        g.lineCap = "round";
        for (const ray of b.rays) {
          const r = rad * ray.len,
            x0 = b.cx + ray.cos * r * 0.12,
            y0 = b.cy + ray.sin * r * 0.12,
            x1 = b.cx + ray.cos * r,
            y1 = b.cy + ray.sin * r + drop;
          g.globalAlpha = Math.min(1, fade * ray.twk * 0.5);
          g.strokeStyle = `rgb(${palettes[ray.pal]})`;
          g.lineWidth = (0.75 + ray.size * 0.7) * b.lineK;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.stroke();
        }
        const dot = (ray, k, al, sz) => {
          const r = rad * ray.len * k,
            x = b.cx + ray.cos * r,
            y = b.cy + ray.sin * r + drop * k * k;
          const d = base * ray.size * sz * (0.78 + 0.22 * ease),
            tw = 0.7 + 0.3 * Math.sin(t * 13 + ray.tw);
          g.globalAlpha = Math.min(1, fade * tw * al);
          g.drawImage(sprites[ray.pal], x - d / 2, y - d / 2, d, d);
        };
        const tail = trails[b.trail];
        for (const ray of b.rays)
          for (const [k, al, sz] of tail) dot(ray, k, al, sz);
        if (a > 0.14)
          for (const ray of b.sparks) {
            ray.cos = Math.cos(ray.ang);
            ray.sin = Math.sin(ray.ang);
            dot(ray, 1, 0.75, 0.58);
          }
        // 中心亮点与余辉
        const ca = Math.max(0, 1 - a * 2.6);
        if (ca > 0) {
          const d = base * 5.5 * (0.6 + 0.4 * ease);
          g.globalAlpha = 0.7 * ca;
          g.drawImage(sprites.pale, b.cx - d / 2, b.cy - d / 2, d, d);
        }
        const cd = base * 3.4;
        g.globalAlpha = 0.3 * fade;
        g.drawImage(sprites[b.triple[0]], b.cx - cd / 2, b.cy - cd / 2, cd, cd);
      }
      g.globalAlpha = 1;
    }
    const still = win.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!play || still) {
      draw(1900);
      return;
    }
    function frame(ms) {
      if (!field.isConnected || win.closed) return;
      draw(ms);
      win.requestAnimationFrame(frame);
    }
    win.requestAnimationFrame(frame);
  }
  function mount(host, l, play, scene) {
    if (l.effect === "none") return;
    const doc = host.ownerDocument,
      win = doc.defaultView,
      lights = l.effect === "glow";
    const field = doc.createElement("div");
    field.style.cssText =
      "position:absolute;inset:0;overflow:hidden;container-type:size;pointer-events:none";
    field.setAttribute("aria-hidden", "true");
    host.append(field);
    let seed = 73;
    for (const ch of l.id) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
    const rand = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    if (l.effect === "firework") {
      firework(field, l, play, rand, scene);
      return;
    }
    if (l.effect === "shimmer") {
      shimmer(field, l, play, rand, scene);
      return;
    }
    if (l.effect === "rim") {
      lineGlow(field, l, play, scene);
      return;
    }
    const [dx, dy] = directions[l.wind],
      count = lights ? 11 : 6;
    for (let i = 0; i < count; i++) {
      const red = i % 2 === 1,
        sprite = lights ? doc.createElement("div") : lantern(doc, red);
      const size = lights ? 14 + rand() * 30 : 9 + rand() * 10,
        lane = (i + rand()) / count;
      const phase = (i * 0.618 + rand() * 0.17) % 1,
        duration = (lights ? 28 : 16) + rand() * 13;
      sprite.style.cssText = `position:absolute;left:0;top:0;width:${size}px;`;
      if (lights) {
        sprite.style.height = `${size}px`;
        sprite.style.background = `radial-gradient(closest-side,rgba(255,213,135,.8),rgba(255,179,91,.42) 55%,transparent)`;
      }
      field.append(sprite);
      const pose = (u) => {
        const sway = Math.sin(2 * Math.PI * u + phase * 6),
          along = u * 1.14 - 0.57;
        const x =
          0.5 +
          dx * along +
          (dx === 0 ? lane - 0.5 : dy !== 0 ? (lane - 0.5) * 0.78 : 0) -
          dy * 0.025 * sway;
        const y =
          0.5 +
          dy * along +
          (dy === 0
            ? lane - 0.5
            : dx !== 0
              ? -(lane - 0.5) * 0.78 * dx * dy
              : 0) +
          dx * 0.025 * sway;
        return {
          transform: `translate(${100 * x}cqw,${100 * y}cqh) translate(-50%,-50%) rotate(${lights ? 0 : 10 * sway}deg)`,
          opacity: Math.sin(Math.PI * u) * (lights ? 0.9 : 0.87),
        };
      };
      Object.assign(sprite.style, pose(phase));
      if (play && !win.matchMedia("(prefers-reduced-motion: reduce)").matches)
        sprite.animate(
          Array.from({ length: 33 }, (_, k) => pose(k / 32)),
          {
            duration: duration * 1000,
            delay: -phase * duration * 1000,
            iterations: Infinity,
            easing: "linear",
          },
        );
    }
  }
  function ribbonGlow(host, layer, play, width, height) {
    const field = host.ownerDocument.createElement("div");
    field.style.cssText = "position:absolute;inset:0;pointer-events:none";
    host.append(field);
    lineGlow(
      field,
      { x: 0, y: 0, w: 1, h: 1, wind: "right" },
      play,
      { width, height },
      { ...layer, x: 0, y: 0, w: 1 },
    );
  }
  return { valid, mount, ribbonGlow, labels, limit: 15 };
})();
