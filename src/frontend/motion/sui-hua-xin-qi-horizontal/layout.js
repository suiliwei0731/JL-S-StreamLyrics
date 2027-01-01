/* 「岁华新启 · 横版」布局：把竖版的上下结构改成左右结构。
   画布 900×480 —— 左边灯笼与梅枝，中间横排歌词，右边福字与梅枝；
   烟花铺在两侧空白处，与竖版同一套粒子层与图片素材。
   图片渲染只指定宽度，高度由原图自动计算；h 仅用于记录布局尺寸，不拉伸。 */
window.CB_LAYOUT = {
  canvas: {
    w: 900,
    h: 480,
  },
  items: [
    /* ── 粒子层 ── */
    {
      kind: "particle",
      id: "烟花左",
      effect: "firework",
      wind: "up",
      x: 0,
      y: 0,
      w: 0.34,
      h: 1,
      visible: true,
    },
    {
      kind: "particle",
      id: "烟花右",
      effect: "firework",
      wind: "up",
      x: 0.62,
      y: 0,
      w: 0.38,
      h: 1,
      visible: true,
    },
    {
      kind: "particle",
      id: "点光源",
      effect: "glow",
      wind: "up",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      visible: true,
    },

    /* ── 左上：翻转梅枝先绘制，大小灯笼盖在梅枝上层 ── */
    {
      id: "梅枝上",
      visible: true,
      src: "assets/plum_branch_flip.png",
      motion: {
        type: "bob",
        amp: 3.2,
        dur: 5200,
      },
      x: 0.090,
      y: 0.100,
      w: 0.2018,
      h: 0.1992,
      src_size: [386, 203],
      content_box: [3, 2, 380, 198],
    },
    {
      id: "大灯笼",
      visible: true,
      src: "assets/lantern_big.png",
      motion: {
        type: "sway",
        amp: 2.8,
        dur: 5600,
      },
      x: 0.018,
      y: 0.035,
      w: 0.1424,
      h: 0.4219,
      src_size: [202, 319],
      content_box: [3, 0, 197, 317],
    },
    {
      id: "小灯笼",
      visible: true,
      src: "assets/lantern_small.png",
      motion: {
        type: "sway",
        amp: 3.4,
        dur: 4700,
      },
      x: 0.140,
      y: 0.155,
      w: 0.0765,
      h: 0.2875,
      src_size: [126, 253],
      content_box: [3, 4, 121, 246],
    },

    /* ── 右下：梅枝上移、福字下移；后绘制的福字盖在梅枝上层 ── */
    {
      id: "梅枝右下",
      visible: true,
      src: "assets/plum_branch.png",
      motion: {
        type: "bob",
        amp: 3.2,
        dur: 4400,
      },
      x: 0.735,
      y: 0.620,
      w: 0.2018,
      h: 0.1992,
      src_size: [386, 203],
      content_box: [3, 2, 380, 198],
    },
    {
      id: "福字",
      visible: true,
      src: "assets/fu.png",
      motion: {
        type: "pulse",
        dur: 5200,
      },
      rot: 8,
      x: 0.855,
      y: 0.480,
      w: 0.1175,
      h: 0.3750,
      src_size: [181, 309],
      content_box: [2, 2, 177, 301],
    },

    /* ── 横向金色光晕：原图等比缩放后旋转 90°，横置于歌词下方，不拉伸 ── */
    {
      id: "金线横",
      visible: true,
      src: "assets/light_v.png",
      motion: {
        type: "pulse",
      },
      rot: 90,
      // 旋转前保持原图 27:524；旋转后长 640px，中心位于画布 (450, 288)。
      x: (900 - 640 * 27 / 524) / 2 / 900,
      y: (480 * 0.60 - 640 / 2) / 480,
      w: (640 * 27 / 524) / 900,
      h: 640 / 480,
      src_size: [27, 524],
      content_box: [2, 0, 24, 524],
    },

    /* ── 散梅：飘在两侧空白处 ── */
    {
      id: "散梅1",
      visible: true,
      src: "assets/plum_flower.png",
      motion: {
        type: "float",
      },
      x: 0.245,
      y: 0.115,
      w: 0.0306,
      h: 0.0542,
      src_size: [53, 50],
      content_box: [4, 3, 45, 45],
    },
    {
      id: "散梅2",
      visible: true,
      src: "assets/plum_flower.png",
      motion: {
        type: "float",
      },
      x: 0.320,
      y: 0.215,
      w: 0.0212,
      h: 0.0375,
      src_size: [53, 50],
      content_box: [4, 3, 45, 45],
    },
    {
      id: "散梅3",
      visible: true,
      src: "assets/plum_flower.png",
      motion: {
        type: "float",
      },
      x: 0.255,
      y: 0.850,
      w: 0.0188,
      h: 0.0333,
      src_size: [53, 50],
      content_box: [4, 3, 45, 45],
    },
    {
      id: "散梅4",
      visible: true,
      src: "assets/plum_flower.png",
      motion: {
        type: "float",
      },
      x: 0.560,
      y: 0.075,
      w: 0.0165,
      h: 0.0292,
      src_size: [53, 50],
      content_box: [4, 3, 45, 45],
    },
  ],
};
