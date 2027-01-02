/* 鐑熸尝娴奖 路 绾唬鐮佺粯鍒剁殑鐑熼浘鍦烘櫙灞傦紙Canvas 2D 浜戠诞鐑熼浘锛?
   鍋氭硶鍙傝€冨紑婧愰」鐩?smoke.js锛坆ijection/smoke.js锛孧IT锛夌殑绮掑瓙鎬濊矾锛屽苟閽堝銆岀湡闆炬劅銆嶅仛浜嗕笁鐐规敼鍔細
   1) 绮剧伒涓嶆槸寰勫悜閽熷舰锛岃€屾槸鐢ㄥ垎褰㈠櫔澹扮儤鐒欑殑涓嶈鍒欎簯绲紙甯﹀煙鎵洸锛夛紝鏀惧ぇ鍚庢槸绲潡鑰屼笉鏄渾鏂戯紱
   2) 鍗曠墖 alpha 鏋佷綆锛?.05鈥?.09锛夛紝闈犲嚑鐧剧墖褰兼閲嶅彔鍙犲嚭杩炵画娴撴贰锛岄绮掓劅琚姽骞筹紱
   3) 涓婂崌鏋佹參锛堟瘡绉?6鈥?5 鍍忕礌锛夊苟閰嶄竴灞傞摵婊″叏灞忕殑闆惧簳锛岄浘鏄€屽讥婕€嶈€屼笉鏄€屼竴涓茬悆寰€涓婇銆嶃€?
   鏈枃浠朵负鑷瀹炵幇锛堟湭澶嶅埗鍏朵唬鐮侊級锛屽櫔澹颁笌绮掑瓙鍙傛暟鍧囦负鍥哄畾绉嶅瓙銆佸彲澶嶇幇銆?
   椤堕儴浠ョ旱鍚戞笎鍙樿挋鐗堥€愭笎閫忔槑锛堝乏鍙充笌涓嬪厑璁歌绐楀彛瑁佸垏锛夛紱鐑熶腑鏁ｅ竷缁嗗皬鐧借壊浜偣锛堜笂娴€侀棯鐑侊級銆?
   鏁寸獥浠呮湁鐧借壊銆傞€忔槑搴︽帶鍒讹細鐑熼浘鏁村眰鏈€楂?70% 涓嶉€忔槑搴︼紝浜偣鏈€楂?80%锛屽叾浣欏尯鍩熼€忔槑銆?
   鐑熼浘鍏堢敾鍦ㄥ崐鍒嗚鲸鐜囩灞忓眰鍐嶆斁澶у悎鎴愶紝鏃㈢渷寮€閿€涔熼『甯︽妸棰楃矑鎶规垚鐑熸劅銆?*/
(function () {
  'use strict';

  var DW = 907;        // 璁捐瀹?= 672 鐨?135%
  var DH = 378;
  var TAU = Math.PI * 2;
  var SMOKE_OPACITY = 0.90;
  var SPARK_OPACITY = 0.80;
  var SMOKE_SS = 0.5;    // 鐑熼浘绂诲睆灞傜浉瀵硅澶囧儚绱犵殑鍒嗚鲸鐜囩郴鏁?
  var CLOUD_TEX = 192;   // 浜戠诞璐村浘杈归暱锛坧x锛?
  var CLOUD_VARIANTS = 6;
  var HAZE_COUNT = 7;    // 閾烘弧鍏ㄥ睆鐨勯浘搴曠墖鏁?
  var TOP_FADE = 240;    // 椤堕儴娓愰殣楂樺害锛堣璁″潗鏍?px锛?
  var BOTTOM_FADE = 90;  // 底部渐隐高度（比顶部小，只弱化底边截断感）
  var PREWARM_MS = 34000; // 鍚姩鍓嶅厛绌鸿窇锛岃棣栧抚灏辨槸閾烘弧鐨勭儫
  var PREWARM_STEP = 100;
  var SMOKE_SPEED = 1.25;            // 鐑熼浘鏁翠綋閫熷害锛堢浉瀵瑰熀鍑?100%锛?
  var BEAM_SS = 0.5;    // 灏勭伅绂诲睆灞傜浉瀵硅澶囧儚绱犵殑鍒嗚鲸鐜囩郴鏁?
  var DECEL = 0.40;                   // 涓婂崌鍑忛€熸瘮渚嬶紙0 涓嶅噺閫燂紝1 瀵垮懡鏈仠浣忥級
  var TRAVEL_K = 1 - DECEL * 2 / 3;   // 瀹為檯浣嶇Щ = 鍒濋€?脳 瀵垮懡 脳 TRAVEL_K

  /* 色板：烟 / 光束 / 光波 / 灯头 / 浮尘统一染色（夜幕光场·暗紫） */
  var TINT = {
    smoke: [172, 128, 255],
    beam: [228, 198, 255],
    wave: [190, 144, 255],
    lamp: [243, 224, 255],
    spark: [224, 196, 255]
  };
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  function mkRnd(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smooth01(p) { p = clamp01(p); return p * p * (3 - 2 * p); }
  function easeInOut(p) {
    p = clamp01(p);
    return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  }
  function easeOutCubic(p) { p = clamp01(p); var q = 1 - p; return 1 - q * q * q; }
  function easeInCubic(p) { p = clamp01(p); return p * p * p; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, k) { return a + (b - a) * k; }

  function newCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /* 鈹€鈹€ 鍣０锛氭暣鏁板搱甯?value noise + fbm 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€ */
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

  /* 鈹€鈹€ 浜戠诞璐村浘锛氬煙鎵洸 fbm 闃堝€煎寲鍑虹诞鍧楋紝鍐嶄箻寰勫悜鏌斿寲锛堝洓杈瑰繀鐒朵负 0锛?鈹€鈹€鈹€ */
  function bakeCloud(seed) {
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
        var n = fbm(u * f * 1.1 + wx * 0.9, v * f * 1.1 + wy * 0.9, seed * 7 + 3, 4);
        var r = Math.sqrt(u * u + v * v);
        var e = 1 - r;
        var fall = e <= 0 ? 0 : e * e * (3 - 2 * e);
        var body = clamp01((n - 0.33) / 0.40);
        body = body * body * (3 - 2 * body);
        var a = body * fall;
        var i = (y * CLOUD_TEX + x) * 4;
        d[i] = TINT.smoke[0];
        d[i + 1] = TINT.smoke[1];
        d[i + 2] = TINT.smoke[2];
        d[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  var CLOUDS = [];
  for (var ci = 0; ci < CLOUD_VARIANTS; ci++) CLOUDS.push(bakeCloud(11 + ci * 13));

  /* 鈹€鈹€ 涓ょ被浜戠诞鍙戝皠鍣?鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
     鍗曚綅锛氶€熷害 px/ms锛坴y 鍚戜笂涓鸿礋锛寁x 涓烘í鍚戞紓绉讳笂闄愶紝sway 涓哄乏鍙虫憜鍔ㄩ€熷害骞呭害锛夛紝
     travel 涓轰竴鐗囦簯绲殑鎬讳笂鍗囪窛绂伙紙px锛夛紝鐢卞畠鍙嶆帹鍒濋€燂紝閬垮厤鍐插お蹇垨鎸ゅ湪涓婃柟锛?
     stretch 涓哄楂樻瘮闅忔満骞呭害锛堥浘绲病鏈夊浐瀹氭湞鍚戯級锛涙瘡鐗囬殢鏈哄彇璐村浘銆侀殢鏈烘棆杞笌缈昏浆銆?*/
  var EMITTERS = [
    { rate: 8.7, size: [210, 430], life: [18000, 30000], travel: [180, 400], vx: 0.004, sway: [0.006, 0.016], peak: 0.122, stretch: 0.22 },
    { rate: 11.6, size: [130, 220], life: [12000, 20000], travel: [160, 380], vx: 0.007, sway: [0.008, 0.020], peak: 0.101, stretch: 0.30 },
  ];

  var rnd = mkRnd(20261230);
  var lists = [[], []];
  var acc = [0, 0];
  var hazes = [];

  function pickCloud() { return CLOUDS[Math.floor(rnd() * CLOUD_VARIANTS) % CLOUD_VARIANTS]; }

  function spawn(E) {
    var life = lerp(E.life[0], E.life[1], rnd());
    var travel = lerp(E.travel[0], E.travel[1], rnd()) * SMOKE_SPEED;
    var st = 1 + (rnd() * 2 - 1) * E.stretch;
    return {
      tex: pickCloud(),
      flip: rnd() < 0.5,
      rot: rnd() * TAU,
      x: -0.2 * DW + rnd() * (DW * 1.4),
      y: DH - 40 + rnd() * 90,
      vx: (rnd() * 2 - 1) * E.vx,
      vy0: -travel / (life * TRAVEL_K),
      life: life,
      age: 0,
      size: lerp(E.size[0], E.size[1], rnd()),
      st: st,
      wf: 1 / st,
      peak: E.peak * (0.65 + 0.7 * rnd()),
      sway: lerp(E.sway[0], E.sway[1], rnd()),
      w: 0.0006 + rnd() * 0.0008,
      ph: rnd() * TAU,
    };
  }

  /* 闆惧簳鐗囷細姣斿睆骞曟洿澶х殑浜戠诞锛屾瀬鎱笂娴苟杞诲井宸﹀彸鎽嗗姩锛岀┛杩囧睆骞曞悗鍥炲埌涓嬫柟閲嶆潵 */
  function newHaze(fromBottom) {
    var h = (1.35 + rnd() * 0.5) * DH;
    return {
      tex: pickCloud(),
      flip: rnd() < 0.5,
      rot: rnd() * TAU,
      x: DW * 0.5 + (rnd() - 0.5) * DW * 0.5,
      y: fromBottom ? DH + h * 0.5 : 0,
      w: (1.25 + rnd() * 0.5) * DW,
      h: h,
      vy: -(0.006 + rnd() * 0.005) * SMOKE_SPEED, // 6鈥?1 px/s 鐨?125%
      swayAmp: 12 + rnd() * 22,
      swayW: 0.00012 + rnd() * 0.00014,
      ph: rnd() * TAU,
      peak: 0.23 + rnd() * 0.14,
    };
  }

  /* 鎺ㄨ繘涓€姝ワ細鐢熸垚鏂颁簯绲€佹洿鏂颁綅缃€佺ǔ瀹氶『搴忓墧闄ゅ缁堢矑瀛?*/
  function step(dt, t) {
    for (var e = 0; e < EMITTERS.length; e++) {
      var E = EMITTERS[e];
      var list = lists[e];
      acc[e] += E.rate * dt * 0.001;
      while (acc[e] >= 1) {
        acc[e] -= 1;
        list.push(spawn(E));
      }
      var w = 0;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        p.y += p.vy0 * (1 - DECEL * Math.sqrt(p.age / p.life)) * dt; // 涓婂崌骞惰交寰噺閫?
        p.x += (p.vx + p.sway * Math.cos(t * p.w + p.ph)) * dt;     // 杞诲井宸﹀彸鎽嗗姩锛屼笉鏂滃悜
        list[w++] = p;
      }
      list.length = w;
    }
    for (var j = 0; j < hazes.length; j++) {
      var hz = hazes[j];
      hz.y += hz.vy * dt;
      if (hz.y < -hz.h * 0.5) hazes[j] = newHaze(true);
    }
  }

  function drawHaze(g, t) {
    var kick = beamEnergy();
    for (var i = 0; i < hazes.length; i++) {
      var hz = hazes[i];
      var x = hz.x + Math.sin(t * hz.swayW + hz.ph) * hz.swayAmp;
      var ha = hz.peak;
      if (kick > 0) ha *= 1 + kick * 0.24 * Math.sin(t * 0.0043 + hz.ph * 1.9); // 灏勭伅鏈熼棿铏氬疄璧蜂紡
      g.globalAlpha = ha > 1 ? 1 : ha;
      g.save();
      g.translate(x, hz.y);
      g.rotate(hz.rot);
      if (hz.flip) g.scale(-1, 1);
      g.drawImage(hz.tex, -hz.w * 0.5, -hz.h * 0.5, hz.w, hz.h);
      g.restore();
    }
  }

  function drawPuffs(g, t) {
    var kick = beamEnergy();
    for (var e = 0; e < lists.length; e++) {
      var list = lists[e];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        var k = p.age / p.life;
        var s = p.size * (0.72 + 0.28 * Math.sqrt(k));               // 浣撶Н缂撴參鑸掑睍锛屼笉鍑虹幇銆屽皬鐞冩斁澶с€?
        var a = p.peak * smooth01(k / 0.22) * smooth01((1 - k) / 0.6); // 缂撴參娣″叆銆佺紦鎱㈡贰鍑?
        if (kick > 0) {
          // 灏勭伅鏈熼棿锛氳櫄瀹炲揩閫熻捣浼?+ 浣撶Н杞诲井鍛煎惛锛岃惀閫犲姩鎰?
          a *= 1 + kick * (0.42 * Math.sin(t * 0.0062 + p.ph * 2.3) + 0.16 * Math.sin(t * 0.0127 + p.ph * 5.1));
          s *= 1 + kick * 0.08 * Math.sin(t * 0.0049 + p.ph);
        }
        if (a <= 0.003) continue;
        if (a > 1) a = 1;
        var dw = s * p.wf;
        var dh = s * p.st;
        g.globalAlpha = a;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        if (p.flip) g.scale(-1, 1);
        g.drawImage(p.tex, -dw * 0.5, -dh * 0.5, dw, dh);
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  /* ── 射灯（新时间轴） ──────────────────────────────────────────────
     start 之后的时间轴（毫秒，hold = 15300）：
       0..500        起点圆点从底边升上来（上移 24px，只露出约 40% 圆面）
       300..920      四根射线按不同节奏慢速推出（每根 ~0.5s，前端带亮波头）
       350..1400     发射光波：一圈柔和亮波从灯头向外扩散并淡出
       300..13700    中段动作（三个落点各一套编排，见 computeRays）
       13700..14340  收起：合为单根宽亮梁，亮度从远端起以柔和梯度向灯头回收淡出（不直接截短）
       14420..15180  圆点被推下去（下移 24px，功率渐暗）*/
  var BEAM_HOLD_MS = 15300;
  var BEAM_GAP_MS = 45000;
  var BEAM_FIRST_MS = 3000;
  var BEAM_OPACITY = 0.85;
  var BEAM_TOP_FADE = 56;             // 射线自身顶部渐隐高度（设计 px）
  var BEAM_SLOTS = [0.14, 0.5, 0.86]; // 左下 / 中下 / 右下
  var BEAM_LAMP_Y = -5;               // 圆点圆心在底边下方 5px（半径 26 → 露出约 40% 圆面）
  var BEAM_RISE_MS = 500;
  var BEAM_RISE_PX = 24;              // 升起距离：刚好从完全隐蔽升到露出 40%
  var BEAM_OUT_PX = 24;               // 退场推下距离：推回完全隐蔽
  var BEAM_LAUNCH_MS = 300;
  var BEAM_LAUNCH_DUR = [560, 520, 540, 470];
  var BEAM_LAUNCH_STAGGER = [60, 0, 30, 0];
  var BEAM_WAVE_MS = 1000;
  var BEAM_WAVE_R = 660;
  var BEAM_RETRACT_START = 13700;
  var BEAM_RETRACT_MS = 640;
  var BEAM_RETRACT_SOFT = 0.30;   // 收起淡出梯度占光束长度的比例
  var BEAM_LEN = 1200;            // 光束几何长度（设计 px）：覆盖画布任意角落，末端渐隐推出画外
  var BEAM_LEN0 = DH * 1.6;       // 推出前段的屏幕尺度长度（沿用旧版节奏）
  var BEAM_RETRACT_FRONT = 1.03;  // 收起回收前沿起点（归一化到 BEAM_LEN，>最远角+渐变带）
  var BEAM_LAMP_OUT_START = 14420;
  var BEAM_LAMP_OUT_MS = 760;
  /* 射线几何（剖面锚点由录屏实测拟合，勿动）：
     偏角 0 为竖直向上；depth = near：0 远（细锐亮）/ 0.55 中 / 1 近（宽柔），>1 隐藏。
     剖面按「偏离射线轴的角度 δ（度）」定义，核心 + 一圈更宽的晕光：
       P(δ) = [ max(0, 1-(δ/hc)²)^ec + ah · max(0, 1-(δ/hg)²)^eg ] / (1+ah) */
  var BEAM_PROF_FAR = [2.60, 3.0, 7.0, 1.6, 0.65];   // hc, ec, hg, eg, ah（远）
  var BEAM_PROF_MID = [3.15, 2.5, 8.5, 2.0, 0.45];   // 中
  var BEAM_PROF_NEAR = [10.0, 3.4, 20.0, 1.7, 0.32]; // 近
  var BEAM_MID_D = 0.55;
  var BEAM_RAYS = [
    { a: 0.62, stops: [[0, 1], [0.2, 1], [0.6, 1], [0.9, 1], [1, 0]], aamp: 0.05, afreq: 7.0, aspeed: 0.0016, aph: 0.4 },
    { a: 0.62, stops: [[0, 1], [0.2, 1], [0.6, 1], [0.9, 1], [1, 0]], aamp: 0.05, afreq: 7.0, aspeed: 0.0016, aph: 1.7 },
    { a: 0.62, stops: [[0, 1], [0.2, 1], [0.6, 1], [0.9, 1], [1, 0]], aamp: 0.05, afreq: 7.0, aspeed: 0.0016, aph: 3.1 },
    { a: 0.62, stops: [[0, 1], [0.2, 1], [0.6, 1], [0.9, 1], [1, 0]], aamp: 0.05, afreq: 7.0, aspeed: 0.0016, aph: 4.6 },
  ];

  /* 软件光栅化缓冲（在 create() 里按离屏层像素尺寸分配）：
     beamBuf 浮点 alpha 叠加（多根叠加用 over 合成），beamImg 写入后 putImageData。 */
  var BEAM_LUT_N = 257;      // 横向剖面 LUT 点数（按 tan δ 均匀取样，运行时不作 atan/pow）
  var BEAM_ALONG_N = 65;     // 沿程明暗 LUT 点数
  var BEAM_DEG = 180 / Math.PI;
  var BEAM_PROF = [0, 0, 0, 0, 0];
  var BEAM_ACROSS = new Float32Array(BEAM_LUT_N);
  var BEAM_ACROSS_H = new Float32Array(BEAM_LUT_N); // 推出波头的加宽剖面
  var BEAM_ALONG = new Float32Array(BEAM_ALONG_N);
  var beamBuf = null;
  var beamImg = null;
  var beamMap = null; // 设计坐标 → 离屏层像素：px = x*beamMap.k + beamMap.x
  var beamPaintN = 0;
  /* 每帧由 computeRays 填充的四根射线状态 */
  var BEAM_RAY_N = 4;
  var beamAng = [0, 0, 0, 0];
  var beamDepth = [0, 0, 0, 0];
  var beamVis = [0, 0, 0, 0];
  var beamLpArr = [0, 0, 0, 0];
  var beamReachArr = [0, 0, 0, 0];
  var beamAny = false;
  var beamFront = 1;  // 收起回收前沿（沿光束长度归一化位置，1+SOFT 为满幅）
  var beamRetrP = 0;  // 收起进度 0..1

  /* depth → 剖面参数：0..0.55 由远态过渡到中态，0.55..1 由中态过渡到近态 */
  function beamProfAt(depth) {
    var A, B, k;
    if (depth <= BEAM_MID_D) { A = BEAM_PROF_FAR; B = BEAM_PROF_MID; k = depth / BEAM_MID_D; }
    else { A = BEAM_PROF_MID; B = BEAM_PROF_NEAR; k = (depth - BEAM_MID_D) / (1 - BEAM_MID_D); }
    k = clamp01(k);
    for (var i = 0; i < 5; i++) BEAM_PROF[i] = A[i] + (B[i] - A[i]) * k;
    return BEAM_PROF;
  }

  function sampleCurve(pts, v) {
    if (v <= pts[0][0]) return pts[0][1];
    for (var si = 1; si < pts.length; si++) {
      if (v <= pts[si][0]) {
        var sa = pts[si - 1];
        var sb = pts[si];
        var sk = (v - sa[0]) / ((sb[0] - sa[0]) || 1);
        sk = sk * sk * (3 - 2 * sk); // 平滑过渡，宽窄不出现折角
        return sa[1] + (sb[1] - sa[1]) * sk;
      }
    }
    return pts[pts.length - 1][1];
  }

  /* 光束长度随推出进度：前 55% 按旧屏幕尺度节奏伸出，后段延长到 BEAM_LEN 覆盖画布角落 */
  function beamLenAt(lp) {
    var ext = smooth01(clamp01((lp - 0.55) / 0.45));
    return (BEAM_LEN0 + (BEAM_LEN - BEAM_LEN0) * ext) * easeOutCubic(lp);
  }

  /* 按当前 beam.t 计算四根射线的角度 / 纵深 / 可见性 / 推出进度。
     三个落点各一套中段编舞（发射节奏 / 光波 / 收起共用）：
       slot0 左下：折扇摆荡 —— 整扇 S 形挥摆 + 开合呼吸，开扇细亮、合扇柔宽
       slot1 中下：双翼舒收 —— 左右镜像对称展开/收拢，翼内张合，左右翼纵深错拍
       slot2 右下：波浪穿行 —— 整体慢摆 + 扇面呼吸，涟漪沿四根光束依次传过
     两段完整乐句（每句 6.7s），只叠低阶谐波，主摆 + 呼吸 + 二号谐波拐弯，动作连贯不瞎晃。
     收起段：角度向均值并拢成单根宽梁、纵深统一为近态，亮度从远端起向灯头回收淡出。*/
  function computeRays(bt) {
    beamAny = false;
    beamRetrP = 0;
    beamFront = BEAM_RETRACT_FRONT;
    if (!beam.on || bt >= BEAM_HOLD_MS) return false;
    var retrP = clamp01((bt - BEAM_RETRACT_START) / BEAM_RETRACT_MS);
    beamRetrP = retrP;
    beamFront = BEAM_RETRACT_FRONT * (1 - retrP);
    if (bt < BEAM_LAUNCH_MS || retrP >= 1) return false;
    var u = clamp01((bt - BEAM_LAUNCH_MS) / (BEAM_RETRACT_START - BEAM_LAUNCH_MS));
    var slot = beam.slot >= 0 ? beam.slot % BEAM_SLOTS.length : 0;
    var i, mean = 0;
    var P = TAU * 2 * u; // 中段两段完整乐句（每句 6.7s）
    var shape = [-1.0, -0.36, 0.34, 0.98];
    if (slot === 1) {
      // 双翼镜像：左右关于中线对称舒收，翼内两根随呼吸张合，左右翼纵深错半拍起伏
      var sway = 9.5 * Math.sin(P) + 2.4 * Math.sin(2 * P + 0.85);
      var open = 25 - 9 * Math.cos(P);
      var gap = 6 + 3 * Math.sin(2 * P + 0.35);
      beamAng[0] = sway - (open + gap);
      beamAng[1] = sway - (open - gap);
      beamAng[2] = sway + (open - gap);
      beamAng[3] = sway + (open + gap);
      for (i = 0; i < BEAM_RAY_N; i++) {
        var side = i < 2 ? 0 : Math.PI;
        beamDepth[i] = 0.5 + 0.30 * Math.sin(P + 0.4 + side + (i % 2 ? 0.35 : -0.35));
        mean += beamAng[i];
      }
    } else if (slot === 2) {
      // 波浪穿行：整体慢摆 + 扇面呼吸 + 涟漪沿四根光束依次传过
      var sway2 = 14 + 11 * Math.sin(P - 0.6) + 2.5 * Math.sin(2 * P + 0.5);
      var spread2 = 21 + 8 * Math.sin(P + 0.9);
      for (i = 0; i < BEAM_RAY_N; i++) {
        beamAng[i] = sway2 + spread2 * shape[i] + 3.2 * Math.sin(2 * P - i * 1.25);
        beamDepth[i] = 0.5 + 0.28 * Math.sin(2 * P - i * 1.45 + 0.7);
        mean += beamAng[i];
      }
    } else {
      // 折扇摆荡：整扇像舞者挥袖做 S 形摆荡，同时开合呼吸，开扇时细亮、合扇时柔宽
      var sway0 = 14 + 12 * Math.sin(P + 0.4) + 3.2 * Math.sin(2 * P + 1.1);
      var spread0 = 22 + 9 * Math.sin(P - 1.2) + 2.6 * Math.sin(2 * P - 0.4);
      for (i = 0; i < BEAM_RAY_N; i++) {
        beamAng[i] = sway0 + spread0 * shape[i] + 1.8 * Math.sin(2 * P - i * 0.9);
        beamDepth[i] = 0.5 - 0.32 * Math.sin(P - 1.2 + i * 0.35);
        mean += beamAng[i];
      }
    }
    mean /= BEAM_RAY_N;
    var conv = retrP > 0 ? 1 - smooth01(clamp01(retrP / 0.3)) : 1; // 收起前 30% 角度并拢成单根宽梁
    for (i = 0; i < BEAM_RAY_N; i++) {
      var deg = mean + (beamAng[i] - mean) * conv;
      if (deg < -62) deg = -62;
      if (deg > 62) deg = 62;
      beamAng[i] = deg / BEAM_DEG;
      var dRaw = beamDepth[i];
      var vis = 1;
      if (dRaw > 1) {
        vis = (1.5 - dRaw) / 0.5;
        if (vis <= 0.004) vis = 0;
        dRaw = 1;
      }
      var depth = dRaw < 0 ? 0 : (dRaw > 1 ? 1 : dRaw);
      if (retrP > 0) { vis = 1; depth = 1; }
      beamDepth[i] = depth;
      beamVis[i] = vis;
      var lp = clamp01((bt - BEAM_LAUNCH_MS - BEAM_LAUNCH_STAGGER[i]) / BEAM_LAUNCH_DUR[i]);
      beamLpArr[i] = lp;
      var reach = beamLenAt(lp);
      beamReachArr[i] = reach;
      if (vis > 0.004 && reach > 0.004) beamAny = true;
    }
    return beamAny;
  }

  /* 光栅化：对每根射线按旋转坐标 (r, t) 增量扫描包围盒内像素，
     τ = t / r 查横向剖面 LUT，乘沿程 LUT 后 over 累加到 beamBuf。
     推出时段（lp < 1）在头部 38% 混入「更宽更亮」的波头。*/
  function rasterBeams(ox, oy) {
    beamBuf.fill(0);
    if (!beamAny) return false;
    var bt = beam.t;
    var kpx = beamMap.k, pox = beamMap.x, poy = beamMap.y;
    var invK = 1 / kpx;
    var bw = beamImg.width, bh = beamImg.height;
    var drew = false;
    for (var i = 0; i < BEAM_RAY_N; i++) {
      var vis = beamVis[i];
      var reach = beamReachArr[i];
      if (vis <= 0.004 || reach <= 0.004) continue;
      var R = BEAM_RAYS[i];
      var ang = beamAng[i];
      var len = reach;
      var jStep = (BEAM_ALONG_N - 1) / len;
      var lp = beamLpArr[i];
      var headAmt = lp < 1 ? 1 - smooth01(clamp01((lp - 0.72) / 0.28)) : 0;
      var prof = beamProfAt(beamDepth[i]);
      var wf = vis < 1 ? 0.82 + 0.18 * vis : 1;
      var hc = prof[0] * wf, ec = prof[1], hg = prof[2] * wf, eg = prof[3], ah = prof[4];
      var maxDeg = hg > hc ? hg : hc;
      var maxTan = Math.tan(maxDeg / BEAM_DEG);
      var aStep = (1 / maxTan) * (BEAM_LUT_N - 2);
      var norm = 1 / (1 + ah);
      var headOn = headAmt > 0.002;
      for (var li = 0; li < BEAM_LUT_N; li++) {
        var delta = Math.atan(li / (BEAM_LUT_N - 1) * maxTan) * BEAM_DEG;
        var c = delta < hc ? Math.pow(1 - (delta / hc) * (delta / hc), ec) : 0;
        var hgl = delta < hg ? Math.pow(1 - (delta / hg) * (delta / hg), eg) : 0;
        BEAM_ACROSS[li] = (c + ah * hgl) * norm;
      }
      var maxTanH = maxTan;
      var aStepH = aStep;
      if (headOn) {
        // 波头剖面：在正常剖面基础上整体加宽，圆滑归零，不留硬边
        var hcH = hc * 1.45 + 0.7, hgH = hg * 1.35, ahH = ah * 1.12;
        var maxDegH = hgH > hcH ? hgH : hcH;
        maxTanH = Math.tan(maxDegH / BEAM_DEG);
        aStepH = (1 / maxTanH) * (BEAM_LUT_N - 2);
        var normH = 1 / (1 + ahH);
        for (var lh = 0; lh < BEAM_LUT_N; lh++) {
          var dltH = Math.atan(lh / (BEAM_LUT_N - 1) * maxTanH) * BEAM_DEG;
          var cH = dltH < hcH ? Math.pow(1 - (dltH / hcH) * (dltH / hcH), ec) : 0;
          var gH = dltH < hgH ? Math.pow(1 - (dltH / hgH) * (dltH / hgH), eg) : 0;
          BEAM_ACROSS_H[lh] = (cH + ahH * gH) * normH;
        }
      }
      for (var lj = 0; lj < BEAM_ALONG_N; lj++) {
        var v = lj / (BEAM_ALONG_N - 1);
        var al = sampleCurve(R.stops, v) * (1 + R.aamp * Math.sin(v * R.afreq - bt * R.aspeed + R.aph));
        if (headAmt > 0.002 && v > 0.68) al += headAmt * smooth01((v - 0.68) / 0.32) * 0.9;
        if (beamRetrP > 0) {
          // 收起：几何长度不变，亮度由回收前沿按柔和梯度向灯头收拢淡出
          var rq = (beamFront - v) / BEAM_RETRACT_SOFT;
          if (rq <= 0) al = 0;
          else if (rq < 1) al *= rq * rq * (3 - 2 * rq);
        }
        BEAM_ALONG[lj] = al > 1 ? 1 : (al < 0 ? 0 : al);
      }
      var sa = Math.sin(ang), ca = Math.cos(ang);
      var tanBox = headOn ? maxTanH : maxTan;
      var hw = len * tanBox;
      var ex = len * sa, ey = -len * ca;
      var x2 = ox + ex - hw * ca, y2 = oy + ey - hw * sa;
      var x3 = ox + ex + hw * ca, y3 = oy + ey + hw * sa;
      var mnx = ox < x2 ? ox : x2; if (x3 < mnx) mnx = x3;
      var mxx = ox > x2 ? ox : x2; if (x3 > mxx) mxx = x3;
      var mny = oy < y2 ? oy : y2; if (y3 < mny) mny = y3;
      var mxy = oy > y2 ? oy : y2; if (y3 > mxy) mxy = y3;
      var px0 = Math.floor(pox + mnx * kpx), px1 = Math.ceil(pox + mxx * kpx);
      var py0 = Math.floor(poy + mny * kpx), py1 = Math.ceil(poy + mxy * kpx);
      if (px0 < 0) px0 = 0;
      if (py0 < 0) py0 = 0;
      if (px1 > bw - 1) px1 = bw - 1;
      if (py1 > bh - 1) py1 = bh - 1;
      if (px0 > px1 || py0 > py1) continue;
      drew = true;
      var amp = R.a * vis;
      var dr = invK * sa, dt = invK * ca;
      for (var py = py0; py <= py1; py++) {
        var dy = ((py + 0.5) - poy) * invK - oy;
        var dx = ((px0 + 0.5) - pox) * invK - ox;
        var r = dx * sa - dy * ca;
        var tt = dx * ca + dy * sa;
        var row = py * bw;
        for (var px = px0; px <= px1; px++) {
          if (r > 0 && r < len) {
            var tau = tt / r;
            var hMix = 0;
            if (headOn) {
              var rv = r / len;
              if (rv > 0.66) hMix = headAmt * smooth01((rv - 0.66) / 0.28);
            }
            var tLim = hMix > 0.002 ? maxTanH : maxTan;
            if (tau > -tLim && tau < tLim) {
              var ac = 0;
              if (tau > -maxTan && tau < maxTan) {
                var fi = (tau < 0 ? -tau : tau) * aStep;
                var i0 = fi | 0;
                ac = BEAM_ACROSS[i0] + (BEAM_ACROSS[i0 + 1] - BEAM_ACROSS[i0]) * (fi - i0);
              }
              if (hMix > 0.002) {
                var fiH = (tau < 0 ? -tau : tau) * aStepH;
                var iH = fiH | 0;
                var acH = BEAM_ACROSS_H[iH] + (BEAM_ACROSS_H[iH + 1] - BEAM_ACROSS_H[iH]) * (fiH - iH);
                ac += (acH - ac) * hMix;
              }
              if (ac > 0.002) {
                var fj = r * jStep;
                var j0 = fj | 0;
                if (j0 > BEAM_ALONG_N - 2) j0 = BEAM_ALONG_N - 2;
                var a = ac * (BEAM_ALONG[j0] + (BEAM_ALONG[j0 + 1] - BEAM_ALONG[j0]) * (fj - j0)) * amp * (1 + 0.55 * hMix);
                if (a > 1) a = 1;
                if (a > 0.002) {
                  var idx = row + px;
                  beamBuf[idx] = a + beamBuf[idx] * (1 - a);
                }
              }
            }
          }
          r += dr; tt += dt;
        }
      }
    }
    if (!drew) return false;
    var d = beamImg.data;
    for (var k = 0, p = 0; k < beamBuf.length; k++, p += 4) {
      var av = beamBuf[k];
      d[p + 3] = av >= 1 ? 255 : (av * 255 + 0.5) | 0;
    }
    return true;
  }

  var beamRnd = mkRnd(20261232);
  var beam = { on: false, t: 0, next: BEAM_FIRST_MS, gap: BEAM_GAP_MS, slot: -1, x: 0, ph: 0 };

  function startBeam() {
    beam.on = true;
    beam.t = 0;
    // 相邻两次必不相同：在其余位置里取
    beam.slot = beam.slot < 0
      ? Math.floor(beamRnd() * BEAM_SLOTS.length) % BEAM_SLOTS.length
      : (beam.slot + 1 + (Math.floor(beamRnd() * 2) % 2)) % BEAM_SLOTS.length;
    beam.x = DW * BEAM_SLOTS[beam.slot];
    beam.ph = beamRnd() * TAU;
  }

  function stepBeam(dt) {
    if (!beam.on) {
      beam.next -= dt;
      if (beam.next <= 0) startBeam();
      return;
    }
    beam.t += dt;
    if (beam.t >= BEAM_HOLD_MS) {
      beam.on = false;
      beam.next = beam.gap; // 间歇时间
    }
  }

  /* 射灯强度（0–1）：射灯期间用它驱动烟雾虚实快速起伏 */
  function beamEnergy() {
    if (!beam.on) return 0;
    return smooth01(beam.t / 700) * smooth01((BEAM_HOLD_MS - beam.t) / 700);
  }

  /* 起点圆点状态：升起 / 退场的位移与功率、发射与回吸收尾的脉冲 */
  function beamLampState(bt) {
    var rise = easeOutCubic(clamp01(bt / BEAM_RISE_MS));
    var lampY = BEAM_RISE_PX * (1 - rise);
    var power = 0.08 + 0.92 * rise;
    var out = easeInOut(clamp01((bt - BEAM_LAMP_OUT_START) / BEAM_LAMP_OUT_MS));
    lampY += BEAM_OUT_PX * out;
    power *= 1 - 0.78 * out;
    var fl = smooth01(clamp01((bt - (BEAM_LAUNCH_MS - 60)) / 150)) * (1 - smooth01(clamp01((bt - (BEAM_LAUNCH_MS + 110)) / 520)));
    var fr = smooth01(clamp01((bt - (BEAM_RETRACT_START + BEAM_RETRACT_MS - 220)) / 180)) * (1 - smooth01(clamp01((bt - (BEAM_RETRACT_START + BEAM_RETRACT_MS - 60)) / 420)));
    var flare = Math.max(fl * 0.9, fr * 0.55);
    return { lampY: lampY, power: power, flare: flare };
  }

  /* 发射光波：从灯头向外扩散的柔和亮盘，波前有一圈更亮的环，随后淡出 */
  function drawBeamWave(g, ox, oy, bt) {
    var wp = clamp01((bt - BEAM_LAUNCH_MS) / BEAM_WAVE_MS);
    if (wp <= 0) return;
    var env = smooth01(clamp01((bt - BEAM_LAUNCH_MS - 50) / 150)) * (1 - smooth01(clamp01((bt - BEAM_LAUNCH_MS - 420) / 900)));
    if (env <= 0.004) return;
    var r = BEAM_WAVE_R * Math.pow(wp, 0.9);
    var R = r + 190;
    var u = r / R;
    var a = env * 0.34;
    var gr = g.createRadialGradient(ox, oy, 0, ox, oy, R);
    gr.addColorStop(0, rgba(TINT.wave, (a * 0.45).toFixed(4)));
    gr.addColorStop(u * 0.72, rgba(TINT.wave, (a * 0.45).toFixed(4)));
    gr.addColorStop(u * 0.90, rgba(TINT.wave, (a * 0.78).toFixed(4)));
    gr.addColorStop(u, rgba(TINT.wave, a.toFixed(4)));
    gr.addColorStop(u + (1 - u) * 0.45, rgba(TINT.wave, (a * 0.26).toFixed(4)));
    gr.addColorStop(1, rgba(TINT.wave, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(ox, oy, R, 0, TAU);
    g.fill();
  }

  /* 推出波头在画布 2D 层的亮点（跟随每根射线前端） */
  function drawBeamHeads(g, ox, oy) {
    for (var i = 0; i < BEAM_RAY_N; i++) {
      var lp = beamLpArr[i];
      if (lp >= 1 || beamVis[i] <= 0.004 || beamReachArr[i] <= 0.004) continue;
      var hAmt = 1 - smooth01(clamp01((lp - 0.72) / 0.28));
      if (hAmt <= 0.01) continue;
      var len = beamReachArr[i];
      var tx = ox + len * Math.sin(beamAng[i]);
      var ty = oy - len * Math.cos(beamAng[i]);
      var R = 18 + 16 * hAmt;
      var a = clamp01(0.62 * hAmt * beamVis[i]);
      var gr = g.createRadialGradient(tx, ty, 0, tx, ty, R);
      gr.addColorStop(0, rgba(TINT.wave, a.toFixed(4)));
      gr.addColorStop(0.35, rgba(TINT.wave, (a * 0.55).toFixed(4)));
      gr.addColorStop(1, rgba(TINT.wave, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(tx, ty, R, 0, TAU);
      g.fill();
    }
  }

  /* 收起时沿光束回收的亮斑（跟随亮度淡出前沿向灯头移动） */
  function drawRetractHead(g, ox, oy) {
    if (beamRetrP <= 0 || beamRetrP >= 1) return;
    var a = Math.sin(Math.PI * beamRetrP) * 0.38;
    if (a <= 0.01) return;
    var sx = 0, sy = 0;
    for (var i = 0; i < BEAM_RAY_N; i++) {
      sx += Math.sin(beamAng[i]);
      sy -= Math.cos(beamAng[i]);
    }
    var l = Math.sqrt(sx * sx + sy * sy) || 1;
    var r = beamFront * BEAM_LEN;
    var tx = ox + sx / l * r;
    var ty = oy + sy / l * r;
    var R = 34 + 30 * beamRetrP;
    var gr = g.createRadialGradient(tx, ty, 0, tx, ty, R);
    gr.addColorStop(0, rgba(TINT.wave, a.toFixed(4)));
    gr.addColorStop(0.25, rgba(TINT.wave, (a * 0.55).toFixed(4)));
    gr.addColorStop(0.6, rgba(TINT.wave, (a * 0.16).toFixed(4)));
    gr.addColorStop(1, rgba(TINT.wave, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(tx, ty, R, 0, TAU);
    g.fill();
  }

  /* 光线起点：白色圆点（半径 26）；lampY 控制从底边升上来 / 结束后推下去，power/flare 微调亮度与光晕 */
  function drawBeamDot(g, ox, oy, lampY, power, flare) {
    var y = oy + lampY;
    var p = clamp01(power);
    var fl = clamp01(flare);
    var R = 26 + 4 * fl;
    var k = 0.70 + 0.30 * p;
    var gr = g.createRadialGradient(ox, y, 0, ox, y, R);
    gr.addColorStop(0, rgba(TINT.lamp, clamp01((0.95 + 0.05 * fl) * k).toFixed(3)));
    gr.addColorStop(0.16, rgba(TINT.lamp, clamp01(0.90 * k).toFixed(3)));
    gr.addColorStop(0.30, rgba(TINT.lamp, clamp01((0.30 + 0.18 * fl) * k).toFixed(3)));
    gr.addColorStop(1, rgba(TINT.lamp, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(ox, y, R, 0, TAU);
    g.fill();
  }



  var SPARKS = [];
  (function () {
    var r2 = mkRnd(20261231);
    for (var i = 0; i < 24; i++) {
      var roll = r2();
      SPARKS.push({
        x: 24 + r2() * (DW - 48),
        phase: ((i + r2() * 0.5) / 24) * (DH + 120),
        speed: 5 + r2() * 9,
        core: 0.55 + roll * roll * 1.1,
        halo: 2.8 + r2() * 3.6,
        ph: r2() * TAU,
        twk: 0.5 + r2() * 0.9,
        sway: 3 + r2() * 5,
      });
    }
  })();

  function drawSparks(g, t) {
    var span = DH + 120;
    for (var i = 0; i < SPARKS.length; i++) {
      var s = SPARKS[i];
      var prog = (s.phase + t * 0.001 * s.speed) % span;
      if (prog < 0) prog += span;
      var y = DH + 60 - prog;
      var env = smooth01(clamp01(prog / 30)) * smooth01(clamp01((span - prog) / 40)) * smooth01(clamp01((prog - 56) / 40));
      if (env <= 0.01) continue;
      var tw = 0.62 + 0.38 * Math.sin(t * 0.001 * s.twk + s.ph);
      var a = SPARK_OPACITY * env * tw;
      if (a <= 0.02) continue;
      var x = s.x + Math.sin(t * 0.0004 + s.ph) * s.sway;
      var R = s.halo * (0.82 + 0.28 * tw);
      var cr = clamp(s.core / R, 0.05, 0.35);
      var aa = Math.round(a * 1000) / 1000;
      var gr = g.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, rgba(TINT.spark, aa));
      gr.addColorStop(cr, rgba(TINT.spark, aa));
      gr.addColorStop(cr + (1 - cr) * 0.36, rgba(TINT.spark, Math.round(a * 0.30 * 1000) / 1000));
      gr.addColorStop(1, rgba(TINT.spark, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, R, 0, TAU);
      g.fill();
    }
  }

  function create(canvas, W, H, opts) {
    opts = opts || {};
    W = W || DW;
    H = H || DH;
    var ctx = canvas.getContext('2d');
    var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    var scale = Math.min(W / DW, H / DH);
    var offX = (W - DW * scale) / 2;
    var offY = (H - DH * scale) / 2;

    var smokeCanvas = newCanvas(
      Math.max(2, Math.round(canvas.width * SMOKE_SS)),
      Math.max(2, Math.round(canvas.height * SMOKE_SS))
    );
    var sctx = smokeCanvas.getContext('2d');
    var sk = dpr * SMOKE_SS;
    var beamCanvas = newCanvas(smokeCanvas.width, smokeCanvas.height);
    var bctx = beamCanvas.getContext('2d');
    beamBuf = new Float32Array(beamCanvas.width * beamCanvas.height);
    beamImg = bctx.createImageData(beamCanvas.width, beamCanvas.height);
    for (var bi4 = 0; bi4 < beamImg.data.length; bi4 += 4) {
      beamImg.data[bi4] = TINT.beam[0];
      beamImg.data[bi4 + 1] = TINT.beam[1];
      beamImg.data[bi4 + 2] = TINT.beam[2];
    }
    beamMap = { k: sk * scale, x: offX * sk, y: offY * sk };

    // 鍥哄畾绉嶅瓙閲嶇疆 + 棰勭儹锛氭瘡娆″垱寤洪兘鏄悓涓€鐗囩儫锛岄甯у嵆閾烘弧
    rnd = mkRnd(20261230);
    lists = [[], []];
    acc = [0, 0];
    hazes = [];
    for (var hi = 0; hi < HAZE_COUNT; hi++) {
      var hz = newHaze(false);
      hz.y = -0.35 * DH + (hi / HAZE_COUNT) * (DH * 1.9) + rnd() * 40;
      hazes.push(hz);
    }
    var simT = 0;
    beamRnd = mkRnd(20261232);
    beam = {
      on: false,
      t: 0,
      next: opts.beamFirst != null ? opts.beamFirst : BEAM_FIRST_MS,
      gap: opts.beamGap != null ? opts.beamGap : BEAM_GAP_MS,
      slot: -1,
      x: 0,
      ph: 0,
    };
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
    if (reduce) { startBeam(); beam.t = 1800; } // 闈欏抚锛氱洿鎺ュ仠鍦ㄥ皠鐏叏鎵囩ǔ鎬侊紙褰曞睆 f121 涓€甯︼級

    function renderSmoke() {
      sctx.setTransform(sk, 0, 0, sk, 0, 0);
      sctx.clearRect(0, 0, smokeCanvas.width / sk + 1, smokeCanvas.height / sk + 1);
      sctx.save();
      sctx.translate(offX, offY);
      sctx.scale(scale, scale);
      drawHaze(sctx, simT);
      drawPuffs(sctx, simT);
      sctx.restore();

      // 涓婃柟閫愭笎閫忔槑锛氭暣灞傚彔涓€閬撶旱鍚戞笎鍙樿挋鐗堬紙椤堕儴 0 鈫?绾?240px 澶勬仮澶?1锛夛紝
      // 宸﹀彸涓庝笅涓嶈钂欑増锛屽厑璁歌嚜鐒惰绐楀彛瑁佸垏
      applyTopFade(sctx);
      applyBottomFade(sctx);
    }

    function applyBottomFade(g) {
      var bf = BOTTOM_FADE * scale;
      if (bf <= 0.5) return;
      g.save();
      g.globalCompositeOperation = 'destination-in';
      var lg = g.createLinearGradient(0, H - bf, 0, H);
      lg.addColorStop(0, 'rgba(0,0,0,1)');
      lg.addColorStop(0.32, 'rgba(0,0,0,0.78)');
      lg.addColorStop(0.58, 'rgba(0,0,0,0.42)');
      lg.addColorStop(0.80, 'rgba(0,0,0,0.14)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg;
      g.fillRect(0, 0, g.canvas.width / sk + 1, g.canvas.height / sk + 1);
      g.restore();
    }

    function applyTopFade(g, topFade) {
      g.save();
      g.globalCompositeOperation = 'destination-in';
      var topF = offY + (topFade || TOP_FADE) * scale;
      var lg = g.createLinearGradient(0, offY, 0, H);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(clamp01(topF * 0.20 / H), 'rgba(0,0,0,0.14)');
      lg.addColorStop(clamp01(topF * 0.42 / H), 'rgba(0,0,0,0.42)');
      lg.addColorStop(clamp01(topF * 0.68 / H), 'rgba(0,0,0,0.78)');
      lg.addColorStop(clamp01(topF / H), 'rgba(0,0,0,1)');
      lg.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = lg;
      g.fillRect(0, 0, g.canvas.width / sk + 1, g.canvas.height / sk + 1);
      g.restore();
    }

    function renderBeam() {
      beamPaintN++;
      var ox = beam.x, oy = DH - BEAM_LAMP_Y;
      computeRays(beam.t);
      var rays = rasterBeams(ox, oy);
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      if (rays) bctx.putImageData(beamImg, 0, 0);
      else bctx.clearRect(0, 0, beamCanvas.width, beamCanvas.height);
      bctx.setTransform(sk, 0, 0, sk, 0, 0);
      bctx.save();
      bctx.translate(offX, offY);
      bctx.scale(scale, scale);
      drawBeamWave(bctx, ox, oy, beam.t);
      drawBeamHeads(bctx, ox, oy);
      drawRetractHead(bctx, ox, oy);
      var ls = beamLampState(beam.t);
      drawBeamDot(bctx, ox, oy, ls.lampY, ls.power, ls.flare);
      bctx.restore();
      applyTopFade(bctx, BEAM_TOP_FADE);
    }

    function draw(t) {
      lastT = t;
      renderSmoke();

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width / dpr + 1, canvas.height / dpr + 1);

      // 鐑熼浘鏁村眰浠?70% 涓嶉€忔槑搴﹀帇鍒颁富鐢诲竷锛氭祿澶勫皝椤?0.70锛岀█澶勮嚜鐒舵洿閫?
      ctx.save();
      ctx.globalAlpha = SMOKE_OPACITY;
      ctx.drawImage(smokeCanvas, 0, 0, W, H);
      ctx.restore();

      // 灏勭伅锛氫綅浜庣儫闆句箣涓娿€佷寒鐐逛箣涓?
      if (beam.on) {
        renderBeam();
        ctx.save();
        ctx.globalAlpha = BEAM_OPACITY;
        ctx.drawImage(beamCanvas, 0, 0, W, H);
        ctx.restore();
      }

      // 浜偣浣嶄簬鐑熼浘涔嬩笂锛屽崟鐐规渶楂?80%
      ctx.save();
      ctx.translate(offX, offY);
      ctx.scale(scale, scale);
      drawSparks(ctx, t);
      ctx.restore();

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
      stepBeam(dt);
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
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, beamCanvas.width, beamCanvas.height);
      lists = [[], []];
      hazes = [];
      beam = { on: false, t: 0, next: BEAM_GAP_MS, gap: BEAM_GAP_MS, slot: -1, x: 0, ph: 0 };
    }

    return {
      W: W,
      H: H,
      canvas: canvas,
      start: start,
      stop: stop,
      destroy: destroy,
      draw: draw,
      get frames() { return frames; },
      get time() { return lastT; },
      get beamT() { return beam.t; },
      // 璋冭瘯锛氬喕缁撳悗鎶婂皠鐏嫧鍒版寚瀹氭椂鍒诲苟鍚屾閲嶇粯涓€甯э紙閫愬抚澶嶆牳鑴氭湰 _probe_vid.mjs 鐢級
      seek: function (ms, slot) {
        if (!beam.on) startBeam();
        if (slot != null) {
          beam.slot = ((slot % BEAM_SLOTS.length) + BEAM_SLOTS.length) % BEAM_SLOTS.length;
          beam.x = DW * BEAM_SLOTS[beam.slot];
        }
        beam.t = ms;
        lastNow = 0;
        draw(simT);
      },
      get disposed() { return disposed; },
      get particles() { return lists[0].length + lists[1].length; },
    };
  }

  window.SMOKE_SCENE = { create: create };
})();
