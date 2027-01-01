/* 「岁华新启 · 横版」场景渲染：按 layout.js 的图层顺序搭出 DOM 场景（图片层 / 粒子层），再压一层歌词。
   与竖版同一套渲染（layer-motion / particle-layer / lyric-layer），
   区别只在这里直接读内嵌的 window.CB_LAYOUT，且不铺黑底 —— 动效窗口必须是真透明。
   场景只搭一次，由 skin.js 的 mount 调用本函数（只移动执行时机，内部顺序不变）；
   歌词由 SDK 的 render 经 skin.js 按播放位置驱动 window.__fx。 */
window.CB_BUILD_SCENE = function (clock) {
  "use strict";
  const L = window.CB_LAYOUT;
  const W = L.canvas.w,
    H = L.canvas.h;
  const stage = document.getElementById("stage");
  // 横版按 900×480 设计画布排图层，浮窗按 effect.json 的 size 等比缩放；
  // 这里把整张设计画布等比缩放塞进窗口：图层、粒子、歌词一起缩，内部尺寸与摆位比例不动。
  const win = stage.ownerDocument.defaultView;
  const fit = Math.min(win.innerWidth / W, win.innerHeight / H) || 1;
  stage.style.cssText =
    `width:${W}px;height:${H}px;transform:scale(${fit});transform-origin:0 0;` +
    stage.style.cssText;

  // 粒子区域使用布局框；图片只指定宽度，实际高度由原图比例自动计算。
  // 不把布局中的 w/h 两个独立尺寸同时强加给 PNG，也不为光带保留拉伸例外。
  function position(d, it) {
    d.style.left = it.x * 100 + "%";
    d.style.top = it.y * 100 + "%";
    d.style.width = it.w * W + "px";
    if (it.kind === "particle") {
      if (Number.isFinite(it.h)) d.style.height = it.h * H + "px";
    } else {
      d.style.height = "auto";
      d.style.objectFit = "contain";
      d.style.display = "block";
    }
    if (Number.isFinite(it.rot) && it.rot) d.style.rotate = it.rot + "deg";
  }

  // 数组顺序就是绘制顺序：先搭的在下面
  for (const it of L.items) {
    if (it.visible === false) continue;
    if (it.kind === "particle") {
      const host = document.createElement("div");
      host.style.position = "absolute";
      position(host, it);
      stage.append(host);
      ParticleLayer.mount(host, it, true, { layers: L.items, width: W, height: H });
      continue;
    }
    const im = document.createElement("img");
    im.alt = it.id;
    im.style.cssText = "position:absolute";
    position(im, it);
    im.src = it.src;
    stage.append(im);
    LayerMotion.play(im, it);
  }

  // 歌词压在所有图层之上。assets/ 与页面同目录，歌词素材按相对路径取。
  const fx = LyricLayer.mount(stage, {
    width: W,
    height: H,
    lyricTheme: "fu-lantern-h",
    assets: "assets/",
    clock: clock,
  });
  window.__fx = fx;
};
