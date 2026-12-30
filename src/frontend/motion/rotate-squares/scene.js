/* 旋转方框 · 背景层（Canvas 2D 程序化绘制，无素材）
   背景一条北极光（绿/青/蓝紫帘幕，缓慢漂移 + 竖向射线闪烁，四边渐隐）；
   前景三个描边正方形：左边一个大的 + 右上/右下各一个小号；
   三个都持续旋转，尺寸在 [min, max] 间循环呼吸（不消失）：
   尺寸 ↔ 虚实联动：最小时清晰（实），最大时带轻微模糊（虚，但不过火）；
   最小时不透明度 100%，最大时 70%（随尺寸线性联动）；
   除极光与方框外其余区域透明透出直播画面。 */
(function () {
  'use strict';

  var DW = 672, DH = 378;

  // 设计坐标（672×378）：cx/cy 中心、min/max 边长、period 呼吸周期(秒)、phase 相位(0..1)、
  // rot0 初始角(度)、spin 角速度(度/秒，一个呼吸周期约转 90°)、lw 线宽、alpha 线色基础不透明度
  // 左边大方框中心 x 从 54 移到 108：最大边长时旋转外接半径 ≈ 138/√2 ≈ 98，
  // 留在窗内（左缘 ≥ 10）不被窗口裁掉、不被遮挡
  var SQUARES = [
    { cx: 108, cy: 187, min: 92, max: 138, period: 5.6, phase: 0.15, rot0: -18, spin:  16.1, lw: 2.2, alpha: 0.56 }, // 左边大
    { cx: 467, cy: 146, min: 36, max: 52,  period: 4.3, phase: 0.55, rot0: -12, spin: -20.9, lw: 1.8, alpha: 0.56 }, // 右上小
    { cx: 585, cy: 224, min: 38, max: 56,  period: 4.9, phase: 0.85, rot0:  28, spin:  18.4, lw: 1.8, alpha: 0.56 }, // 右下小
  ];
  var LINE_RGB = '240,246,255';
  var BLUR_K = 0.62; // 最大虚化量 = 线宽 × BLUR_K（设计像素），大约 1.1~1.4px，虚而不糊

  /* ── 北极光（背景层）────────────────────────────────────
     算法：优先 WebGL 流场 GLSL 实时渲染（每帧在 1/2 分辨率离屏画布生成，无素材），
     WebGL 不可用或编译失败时退回 Canvas 2D「云团遮罩 + 竖向光丝」渲染：
     · 流场扭曲三角噪声：每个八度按上一级噪声梯度位移坐标（domain warping），
       叠加成丝缕状软边云团；像素沿仰视视线 rd 在极光薄纱上分 26 步采样，
       自然形成多条分散光幕与竖向帘纹（无横贯全屏的亮边线，也不是单一一条带子）；
     · 颜色随步进深度从鲜绿过渡到青绿 / 青蓝；按亮度转 alpha，暗处透明露出夜空；
     · 高度权重略偏中下部、四边留出宽衰减带渐隐，光幕在窗口内自然散尽不被上下截断；
     · 最后把低分辨率极光图放大（轻模糊、lighter 加色）叠到主画布，并整幅缓慢漂移摇摆。 */
  var AUR_W = 336, AUR_H = 189;
  // 高度色阶（t=0 下部 → t=1 天顶）：鲜绿 → 青绿 → 青蓝（仅 Canvas 2D 回退渲染使用）
  var AUR_KEY = [
    [0.00,  92, 240, 168],
    [0.22,  52, 228, 148],
    [0.50,  36, 196, 154],
    [0.78,  46, 150, 176],
    [1.00,  74, 116, 190],
  ];
  var AUR_LUT = (function () {
    var N = 64, out = new Float32Array(N * 3), ki = 0;
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1);
      while (ki < AUR_KEY.length - 2 && t > AUR_KEY[ki + 1][0]) ki++;
      var a = AUR_KEY[ki], b = AUR_KEY[ki + 1];
      var k = (t - a[0]) / (b[0] - a[0]);
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      out[i * 3] = a[1] + (b[1] - a[1]) * k;
      out[i * 3 + 1] = a[2] + (b[2] - a[2]) * k;
      out[i * 3 + 2] = a[3] + (b[3] - a[3]) * k;
    }
    return out;
  })();

  /* ── 流场极光 GLSL（WebGL1，半分辨率离屏画布）─────────────────────
     算法（流场扭曲三角噪声 + 沿线步进积分）：
     · flowNoise：三角波噪声用上一级噪声梯度作为流场位移坐标（domain warping），
       逐级缩放叠加，得到丝缕状、软边的云团密度；
     · 每个像素按仰视视线方向 rd 沿极光薄纱步进采样（约 26 步），采样点 p=rd.zx*pt
       在薄纱平面上向外推进，得到自然的前后层次与竖向帘纹；
     · 颜色按步进深度从鲜绿渐变到青蓝，累积时按距离衰减 + 前 5 步淡入；
     · 输出 alpha = 亮度，rgb 为归一的色相（无硬边亮线，也不是单条带）。 */
  var AUR_VERT =
    'attribute vec2 aPos;\n' +
    'void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';
  var AUR_FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }',
    'float tri(float x) { return clamp(abs(fract(x) - 0.5), 0.01, 0.49); }',
    'vec2 tri2(vec2 p) { return vec2(tri(p.x) + tri(p.y), tri(p.y + tri(p.x))); }',
    // 流场扭曲三角噪声：每个八度按上一级梯度位移坐标（domain warping）+ 旋转，叠加成丝缕状密度
    'float flowNoise(vec2 p) {',
    '  float z = 1.8, z2 = 2.5, rz = 0.0;',
    '  p *= rot(p.x * 0.06);',
    '  vec2 bp = p;',
    '  for (int i = 0; i < 5; i++) {',
    '    vec2 dg = tri2(bp * 1.85) * 0.75;',
    '    dg *= rot(uTime * 0.06);',
    '    p -= dg / z2;',
    '    bp *= 1.3;',
    '    z2 *= 0.45;',
    '    z *= 0.42;',
    '    p *= 1.21 + (rz - 1.0) * 0.02;',
    '    rz += tri(p.x + tri(p.y)) * z;',
    '    p *= rot(2.94);',
    '  }',
    '  return clamp(1.0 / pow(rz * 29.0, 1.3), 0.0, 0.55);',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  vec2 q = uv * 2.0 - 1.0;',
    '  q.x *= uRes.x / uRes.y;',
    // 仰视视线：rd.y 恒正且上下变化缓，整幅画面均匀落在极光薄纱上（不偏堆底边）
    '  vec3 rd = normalize(vec3(q.x * 0.55, q.y * 0.30 + 0.55, 1.0));',
    '  vec4 acc = vec4(0.0);',
    '  vec4 avg = vec4(0.0);',
    '  for (int i = 0; i < 26; i++) {',
    '    float fi = float(i);',
    '    float pt = (0.8 + pow(fi + 0.001, 1.4) * 0.0045) / (rd.y * 2.0 + 0.4);',
    '    vec2 p = rd.zx * pt * 1.9;',
    '    float rzt = flowNoise(p);',
    '    vec4 c2 = vec4(mix(vec3(0.10, 0.93, 0.50), vec3(0.08, 0.55, 0.80), clamp(fi / 18.0, 0.0, 1.0)), 0.0) * rzt;',
    '    avg = mix(avg, c2, 0.5);',
    '    acc += avg * exp2(-fi * 0.075 - 2.4) * smoothstep(0.0, 5.0, fi);',
    '  }',
    '  acc.rgb *= 1.15;',
    '  vec3 col = acc.rgb;',
    '  float lum = max(max(col.r, col.g), col.b);',
    // 阈值 + 柔化拉开对比：亮处成团成丝，暗处退回透明露出夜空（不做成满屏灰绿）
    // 起亮阈值压低、增益加大：叠在直播画面（含明亮背景）上仍能看清光幕，不被压成几乎透明
    '  float a = clamp((lum - 0.05) * 3.2, 0.0, 1.0);',
    '  a = a * a * (3.0 - 2.0 * a);',
    '  vec3 rgb = lum > 1e-4 ? col / lum : vec3(0.0);',
    // 高度权重：轻微偏向中下部，天顶仍保留光幕（不把上部压死）
    '  a *= 0.48 + 0.52 * smoothstep(1.02, 0.45, uv.y);',
    // 四边渐隐：上下留出足够宽的衰减带，让光幕在窗口内自然散尽而不被边缘截断
    '  a *= smoothstep(0.0, 0.17, uv.x) * smoothstep(1.0, 0.83, uv.x)',
    '     * smoothstep(0.0, 0.18, uv.y) * smoothstep(1.0, 0.82, uv.y);',
    '  gl_FragColor = vec4(rgb, a);',
    '}',
  ].join('\n');

  /* ── 星空：细碎星点（位置固定，逐帧轻微闪烁） ── */
  var STARS = (function () {
    var arr = [];
    for (var i = 0; i < 72; i++) {
      arr.push({
        x: hash2(i, 1, 91) * DW,
        y: hash2(i, 2, 113) * (DH * 0.74),
        r: 0.7 + hash2(i, 3, 127) * 1.0,
        ph: hash2(i, 4, 139) * 6.283,
        sp: 0.6 + hash2(i, 5, 149) * 1.8,
        a: 0.20 + hash2(i, 6, 157) * 0.52,
      });
    }
    return arr;
  })();

  function ss01(v) { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); }
  /* ── 2D 噪声：整数哈希 value noise + fbm（与雾光皮肤同一套） ── */
  function hash2(ix, iy, s) {
    var h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vn2(x, y, s) {
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s);
    var c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm2(x, y, s, oct) {
    var sum = 0, amp = 0.5, norm = 0;
    for (var o = 0; o < oct; o++) {
      sum += amp * vn2(x, y, s + o * 31);
      norm += amp;
      x = x * 2.03 + 17.1;
      y = y * 2.03 - 9.3;
      amp *= 0.5;
    }
    return sum / norm;
  }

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

    var raf = 0;
    var t0 = performance.now();
    var lastT = 0;
    var frames = 0;
    var disposed = false;
    var paused = false;
    var reduce = false;
    try {
      reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduce = false; }

    /* ── 极光：优先 WebGL 流场 GLSL 离屏画布；失败时用 2D 云团遮罩渲染 ── */
    var aurCv = document.createElement('canvas');
    aurCv.width = AUR_W; aurCv.height = AUR_H;
    var aurCtx = aurCv.getContext('2d');
    var aurImg = aurCtx.createImageData(AUR_W, AUR_H);
    var aurData = aurImg.data;
    var glCv = document.createElement('canvas');
    glCv.width = AUR_W; glCv.height = AUR_H;
    var gl = null, uResLoc = null, uTimeLoc = null;
    try {
      var glOpts = { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true };
      gl = glCv.getContext('webgl', glOpts) || glCv.getContext('experimental-webgl', glOpts);
    } catch (e0) { gl = null; }
    if (gl) {
      try {
        var mkShader = function (type, src) {
          var sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
          return sh;
        };
        var prog = gl.createProgram();
        gl.attachShader(prog, mkShader(gl.VERTEX_SHADER, AUR_VERT));
        gl.attachShader(prog, mkShader(gl.FRAGMENT_SHADER, AUR_FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
        gl.useProgram(prog);
        var triBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var aPosLoc = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(aPosLoc);
        gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);
        uResLoc = gl.getUniformLocation(prog, 'uRes');
        uTimeLoc = gl.getUniformLocation(prog, 'uTime');
        gl.viewport(0, 0, AUR_W, AUR_H);
        gl.uniform2f(uResLoc, AUR_W, AUR_H);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
      } catch (e1) { gl = null; }
    }
    /* WebGL 路径：每帧只更新 uTime 后画全屏三角 */
    function renderAuroraGL(ts) {
      gl.uniform1f(uTimeLoc, ts);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return glCv;
    }
    // 四边渐隐系数：只压边缘亮度，避免窗口边缘硬截断（仅 2D 回退渲染使用）
    var fadeX = new Float32Array(AUR_W), fadeY = new Float32Array(AUR_H);
    for (var fi = 0; fi < AUR_W; fi++) {
      var fu = (fi + 0.5) / AUR_W;
      fadeX[fi] = ss01(fu / 0.17) * ss01((1 - fu) / 0.17);
    }
    for (var fj = 0; fj < AUR_H; fj++) {
      var fv = (fj + 0.5) / AUR_H;
      fadeY[fj] = ss01(fv / 0.18) * ss01((1 - fv) / 0.18);
    }

    /* 每帧渲染整幅极光（WebGL 回退）：云团遮罩 → 竖向光丝 × 细碎云雾 → 低分辨率贴图 */
    function renderAurora(ts) {
      var x, y, u, v, qi;
      for (y = 0; y < AUR_H; y++) {
        v = (y + 0.5) / AUR_H;
        var fy = fadeY[y];
        var row = y * AUR_W * 4;
        // 高度权重：中下部最亮、天顶与最底渐隐
        var hw = ss01((v - 0.10) / 0.34) * ss01((1.04 - v) / 0.22);
        // 高度色阶：越高越偏青蓝
        var tc = (v - 0.30) / 0.62;
        if (tc < 0) tc = 0; else if (tc > 1) tc = 1;
        var o = ((tc * 63.99) | 0) * 3;
        var cr = AUR_LUT[o], cg = AUR_LUT[o + 1], cb = AUR_LUT[o + 2];
        for (x = 0; x < AUR_W; x++) {
          u = (x + 0.5) / AUR_W;
          qi = row + x * 4;
          // 云团遮罩：两层低频 fbm 叠加，缓慢漂移，形成分散的多团极光而非单一带子
          var n1 = fbm2(u * 3.0 + ts * 0.016, v * 2.3 - ts * 0.011, 301, 3);
          var n2 = fbm2(u * 4.1 - ts * 0.013, v * 2.9 + ts * 0.009, 337, 2);
          var e = (n1 * 0.68 + n2 * 0.32 - 0.44) / 0.22;
          if (e <= 0) { aurData[qi] = 0; aurData[qi + 1] = 0; aurData[qi + 2] = 0; aurData[qi + 3] = 0; continue; }
          if (e > 1) e = 1;
          e = e * e * (3 - 2 * e);
          // 竖向光丝：x 高频、y 低频的 2D value noise（粗丝 + 细丝），低对比、柔和起伏
          var r1 = vn2(u * 58 + ts * 0.05, v * 1.4 - ts * 0.09, 401);
          var r2 = vn2(u * 131 - ts * 0.04, v * 2.1 + ts * 0.05, 431);
          var ray = r1 * 0.62 + r2 * 0.38;
          ray = 0.42 + 0.95 * ss01((ray - 0.28) / 0.44);
          // 细碎云雾扰动：让纱面有明暗起伏
          var wisp = fbm2(u * 9.0 + ts * 0.03, v * 3.6 - ts * 0.02, 467, 2);
          wisp = 0.55 + 0.80 * ss01((wisp - 0.34) / 0.34);
          // 与 WebGL 路径同口径提高可见度：叠在直播画面上也能看清光幕
          var I = e * hw * ray * wisp * 5.0;
          if (I <= 0.003) { aurData[qi] = 0; aurData[qi + 1] = 0; aurData[qi + 2] = 0; aurData[qi + 3] = 0; continue; }
          aurData[qi] = cr; aurData[qi + 1] = cg; aurData[qi + 2] = cb;
          var aO = I * fadeX[x] * fy;
          aurData[qi + 3] = (aO > 1 ? 1 : aO) * 255;
        }
      }
      aurCtx.putImageData(aurImg, 0, 0);
      return aurCv;
    }

    function draw(t) {
      lastT = t;
      var ts = t / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.translate(offX, offY);
      ctx.scale(scale, scale);

      // 北极光：底景（WebGL 流场 GLSL 优先，退化时用 2D 云团遮罩），模糊放大、加色叠在透明画布上
      var aur = gl ? renderAuroraGL(ts) : renderAurora(ts);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      try { ctx.filter = 'blur(' + (1.5 * scale * dpr).toFixed(2) + 'px)'; } catch (e) { /* 无滤镜支持 */ }
      ctx.translate(DW / 2 + Math.sin(ts * 0.11) * 10, DH / 2 + Math.sin(ts * 0.07 + 1.2) * 4);
      ctx.rotate(Math.sin(ts * 0.05 + 0.5) * 0.012);
      var az = 1.05;
      ctx.drawImage(aur, -DW * az / 2, -DH * az / 2, DW * az, DH * az);
      ctx.restore();

      // 星空：极光之上的细碎星点（轻微闪烁）
      for (var si = 0; si < STARS.length; si++) {
        var st = STARS[si];
        var tw = st.a * (0.55 + 0.45 * Math.sin(ts * st.sp + st.ph));
        ctx.fillStyle = 'rgba(205,225,255,' + tw.toFixed(3) + ')';
        ctx.fillRect(st.x - st.r * 0.5, st.y - st.r * 0.5, st.r, st.r);
      }

      for (var i = 0; i < SQUARES.length; i++) {
        var q = SQUARES[i];
        var u = 0.5 - 0.5 * Math.cos(((ts / q.period + q.phase) % 1) * Math.PI * 2); // 0 最小 → 1 最大
        var size = q.min + (q.max - q.min) * u;
        var opacity = 1 - 0.3 * u; // 最小 100% → 最大 70%
        var blur = q.lw * BLUR_K * Math.pow(u, 1.6); // 小（实）→ 大（虚），中段仍偏实
        var rot = (q.rot0 + q.spin * ts) * Math.PI / 180;
        ctx.save();
        ctx.translate(q.cx, q.cy);
        ctx.rotate(rot);
        ctx.lineWidth = q.lw;
        ctx.strokeStyle = 'rgba(' + LINE_RGB + ',' + (q.alpha * opacity).toFixed(3) + ')';
        // 滤镜按画布设备像素计，乘 dpr×scale 换算成设计像素的虚化量
        if (blur > 0.03) ctx.filter = 'blur(' + (blur * dpr * scale).toFixed(2) + 'px)';
        ctx.strokeRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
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
      if (reduce) { draw(lastT); return; }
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
    }

    return {
      W: W, H: H, canvas: canvas,
      start: start, stop: stop, destroy: destroy, draw: draw,
      get frames() { return frames; },
      get time() { return lastT; },
      get disposed() { return disposed; },
      get ready() { return true; },
    };
  }

  window.SQ_SCENE = { create: create };
})();
